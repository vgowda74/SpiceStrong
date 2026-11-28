import AVFoundation
import CoreMotion
import CoreVideo
import ExpoModulesCore
import Vision
import ImageIO
import UIKit

public final class BodyPoseCameraView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate {
  let onCameraReady = EventDispatcher()
  let onPoseDetected = EventDispatcher()
  let onCameraError = EventDispatcher()
  private let session = AVCaptureSession()
  private let photoOutput = AVCapturePhotoOutput()
  private let videoOutput = AVCaptureVideoDataOutput()
  private let movieOutput = AVCaptureMovieFileOutput()
  private let sessionQueue = DispatchQueue(label: "app.spicestrong.body-pose-session")
  private let frameQueue = DispatchQueue(label: "app.spicestrong.body-pose-frames", qos: .userInitiated)
  private let frameStateLock = NSLock()
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private let request = VNDetectHumanBodyPoseRequest()
  private let motionManager = CMMotionManager()
  private let motionLock = NSLock()
  private var motionSnapshot: [String: Any] = ["available": false]
  private var lifecycleObservers: [NSObjectProtocol] = []
  private var activeProp = true // Main-thread view state.
  private var appActive = true
  private var wantsSession = false // Session-queue state.
  private var cameraConfigured = false
  private var sessionGeneration = 0
  private var frameGeneration = 0
  private var framesActive = false
  private var lastPoseTimestamp: TimeInterval = 0 // Frame queue only.
  // Live quality state is confined to frameQueue, just like pose processing.
  private var qualityGeneration: Int?
  private var qualityPreviousLuma: [Double] = []
  private var qualityPreviousUptime: TimeInterval = 0
  private var qualityExposure = "ok"
  private var qualityExposureCandidate = "ok"
  private var qualityExposureSince: TimeInterval = 0
  private var qualitySharpness = "ok"
  private var qualityLowDetailSince: TimeInterval?
  private var qualityRecoverySince: TimeInterval?
  private var stillContinuation: CheckedContinuation<String, Error>?
  private var stillRequestId: Int64?
  private var stillTimeout: DispatchWorkItem?
  private var stillRequiresFront = true // Session queue, scoped to stillRequestId.
  private var recordingStartContinuation: CheckedContinuation<Void, Error>?
  private var recordingContinuation: CheckedContinuation<String, Error>?
  private var recordingURL: URL?
  private var recordingCanceled = false
  private var recordingTimeout: DispatchWorkItem?
  private var maximumRecordingTimeout: DispatchWorkItem?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    previewLayer.videoGravity = .resizeAspectFill
    previewLayer.session = session
    layer.insertSublayer(previewLayer, at: 0)
    appActive = UIApplication.shared.applicationState == .active
    let center = NotificationCenter.default
    lifecycleObservers = [
      center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
        self?.appActive = false; self?.updateCameraActivity()
      },
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
        self?.appActive = true; self?.updateCameraActivity()
      },
      center.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil) { [weak self] _ in
        self?.sessionQueue.async { [weak self] in
          guard let self else { return }
          self.suspendSession(message: "The camera stopped. Close the scan and try again.")
          self.emitCameraError("The camera stopped. Close the scan and try again.")
        }
      },
      center.addObserver(forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: nil) { [weak self] _ in
        self?.sessionQueue.async { [weak self] in
          guard let self else { return }
          self.suspendSession(message: "Camera access was interrupted. Please try the scan again.")
          self.emitCameraError("Camera access was interrupted. Please try the scan again.")
        }
      },
    ]
  }

  deinit {
    for observer in lifecycleObservers { NotificationCenter.default.removeObserver(observer) }
    stillTimeout?.cancel(); recordingTimeout?.cancel(); maximumRecordingTimeout?.cancel()
    let error = Self.cameraError(3, "The scan camera was closed.")
    stillContinuation?.resume(throwing: error)
    recordingStartContinuation?.resume(throwing: error)
    recordingContinuation?.resume(throwing: error)
    motionManager.stopDeviceMotionUpdates()
    videoOutput.setSampleBufferDelegate(nil, queue: nil)
    sessionQueue.async { [session, movieOutput, recordingURL] in
      if movieOutput.isRecording { movieOutput.stopRecording() }
      if session.isRunning { session.stopRunning() }
      if let recordingURL { try? FileManager.default.removeItem(at: recordingURL) }
    }
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow(); updateCameraActivity()
  }

  public override func layoutSubviews() {
    super.layoutSubviews(); previewLayer.frame = bounds; configurePreviewConnection()
  }

  public func setActive(_ active: Bool) {
    if !Thread.isMainThread { DispatchQueue.main.async { [weak self] in self?.setActive(active) }; return }
    activeProp = active; updateCameraActivity()
  }

  private func updateCameraActivity() {
    let shouldRun = activeProp && appActive && window != nil
    sessionQueue.async { [weak self] in
      guard let self else { return }
      guard shouldRun else { self.suspendSession(message: "The scan camera was closed."); return }
      guard !self.wantsSession else { return }
      self.wantsSession = true; self.sessionGeneration += 1
      let generation = self.sessionGeneration
      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .authorized: self.startSession(generation: generation)
      case .notDetermined:
        AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
          self?.sessionQueue.async { [weak self] in
            guard let self, self.wantsSession, self.sessionGeneration == generation else { return }
            if allowed { self.startSession(generation: generation) }
            else { self.wantsSession = false; self.emitCameraError("Allow camera access in Settings to use the guided body scan.") }
          }
        }
      default:
        self.wantsSession = false
        self.emitCameraError("Allow camera access in Settings to use the guided body scan.")
      }
    }
  }

  private func startSession(generation: Int) {
    guard wantsSession, generation == sessionGeneration else { return }
    if !cameraConfigured && !configureSession() { wantsSession = false; return }
    setFramesActive(true, generation: generation)
    if !session.isRunning { session.startRunning() }
    guard session.isRunning else {
      suspendSession(message: "The camera could not start.")
      emitCameraError("The camera could not start. Please try again."); return
    }
    startMotionUpdates(generation: generation)
    DispatchQueue.main.async { [weak self] in
      guard let self, self.activeProp, self.appActive, self.window != nil, self.isCurrentFrameGeneration(generation) else { return }
      self.configurePreviewConnection()
      self.onCameraReady(["timestamp": Date().timeIntervalSince1970 * 1000, "session": generation])
    }
  }

  private func configureSession() -> Bool {
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    session.sessionPreset = session.canSetSessionPreset(.hd1280x720) ? .hd1280x720 : .high
    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
          let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
      emitCameraError("The front camera is unavailable."); return false
    }
    session.addInput(input)
    let outputs: [AVCaptureOutput] = [photoOutput, videoOutput, movieOutput]
    for output in outputs {
      guard session.canAddOutput(output) else {
        for added in session.outputs { session.removeOutput(added) }
        session.removeInput(input)
        emitCameraError("This device could not start guided pose tracking."); return false
      }
      session.addOutput(output)
    }
    videoOutput.alwaysDiscardsLateVideoFrames = true
    videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    videoOutput.setSampleBufferDelegate(self, queue: frameQueue)
    // Data output physically rotates buffers to portrait: Vision receives .up,
    // rather than rotating the portrait image a second time with .right.
    for output in outputs {
      guard let connection = output.connection(with: .video) else { continue }
      if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
      if connection.isVideoMirroringSupported {
        connection.automaticallyAdjustsVideoMirroring = false; connection.isVideoMirrored = false
      }
    }
    movieOutput.maxRecordedDuration = CMTime(seconds: 45, preferredTimescale: 600)
    cameraConfigured = true
    return true
  }

  private func configurePreviewConnection() {
    guard let connection = previewLayer.connection else { return }
    if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false; connection.isVideoMirrored = true
    }
  }

  private func setFramesActive(_ active: Bool, generation: Int) {
    frameStateLock.lock(); framesActive = active; frameGeneration = generation; frameStateLock.unlock()
  }

  private func isCurrentFrameGeneration(_ generation: Int) -> Bool {
    frameStateLock.lock(); defer { frameStateLock.unlock() }
    return framesActive && frameGeneration == generation
  }

  private func suspendSession(message: String) {
    wantsSession = false; sessionGeneration += 1
    setFramesActive(false, generation: sessionGeneration)
    failStill(Self.cameraError(3, message)); cancelRecording(Self.cameraError(5, message))
    motionManager.stopDeviceMotionUpdates()
    motionLock.lock(); motionSnapshot = ["available": false]; motionLock.unlock()
    if session.isRunning { session.stopRunning() }
  }

  private func startMotionUpdates(generation: Int) {
    // Older binaries without a motion purpose string stay safe and honest.
    guard motionManager.isDeviceMotionAvailable,
          let usage = Bundle.main.object(forInfoDictionaryKey: "NSMotionUsageDescription") as? String,
          !usage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
    motionManager.deviceMotionUpdateInterval = 0.1
    motionManager.startDeviceMotionUpdates(to: .main) { [weak self] motion, _ in
      guard let self, self.activeProp, self.appActive, self.window != nil,
            self.isCurrentFrameGeneration(generation), let motion else { return }
      let gravity = motion.gravity
      let roll = atan2(gravity.x, -gravity.y) * 180 / Double.pi
      let pitch = atan2(gravity.z, hypot(gravity.x, gravity.y)) * 180 / Double.pi
      // CoreMotion timestamps describe the measurement, not this main-queue
      // delivery. A delayed callback must not make an old level look fresh.
      let age = ProcessInfo.processInfo.systemUptime - motion.timestamp
      guard roll.isFinite, pitch.isFinite, age.isFinite, age >= 0 else { return }
      let measuredAt = Date().timeIntervalSince1970 * 1000 - age * 1000
      self.motionLock.lock()
      self.motionSnapshot = ["available": true, "timestamp": measuredAt,
        "rollDegrees": roll, "pitchDegrees": pitch, "level": age <= 0.75 && abs(roll) <= 6 && abs(pitch) <= 10, "source": "device-gravity"]
      self.motionLock.unlock()
    }
  }

  private func currentMotion(at timestamp: Double) -> [String: Any] {
    motionLock.lock(); defer { motionLock.unlock() }
    guard let measuredAt = motionSnapshot["timestamp"] as? Double else { return ["available": false] }
    var snapshot = motionSnapshot
    if abs(timestamp - measuredAt) > 750 {
      // A stalled sensor remains available but stale, so JS cannot bypass its
      // freshness/level gate by treating it as unsupported hardware.
      snapshot["level"] = false; snapshot["stale"] = true
    }
    return snapshot
  }

  private func emitCameraError(_ message: String) {
    DispatchQueue.main.async { [weak self] in self?.onCameraError(["message": message]) }
  }

  private func resetLiveQuality(generation: Int) {
    qualityGeneration = generation
    qualityPreviousLuma.removeAll(keepingCapacity: true); qualityPreviousUptime = 0
    qualityExposure = "ok"; qualityExposureCandidate = "ok"; qualityExposureSince = 0
    qualitySharpness = "ok"; qualityLowDetailSince = nil; qualityRecoverySince = nil
  }

  /** A conservative low-detail signal, not proof of blur or clothing suitability. */
  private func liveImageQuality(_ pixels: CVPixelBuffer, timestamp: Double, uptime: TimeInterval, generation: Int) -> [String: Any] {
    if qualityGeneration != generation { resetLiveQuality(generation: generation) }
    guard let sample = Self.sampleLiveQuality(pixels) else {
      resetLiveQuality(generation: generation)
      return ["available": false, "timestamp": timestamp]
    }
    let continuous = qualityPreviousLuma.count == sample.luma.count && uptime - qualityPreviousUptime <= 0.8
    let movement: Double
    if continuous {
      movement = zip(sample.luma, qualityPreviousLuma).reduce(0.0) { $0 + abs($1.0 - $1.1) } / Double(sample.luma.count)
    } else {
      movement = .infinity; qualityLowDetailSince = nil; qualityRecoverySince = nil; qualitySharpness = "ok"
    }
    qualityPreviousLuma = sample.luma; qualityPreviousUptime = uptime

    // Enter only on persistent, clearly poor exposure; broader release bands
    // avoid toggling as automatic exposure settles or the person turns.
    let dark = sample.mean < 42 || (sample.darkFraction > 0.60 && sample.mean < 75)
      || (qualityExposure == "dark" && (sample.mean < 58 || (sample.darkFraction > 0.45 && sample.mean < 85)))
    let bright = sample.mean > 220 || (sample.brightFraction > 0.62 && sample.mean > 185)
      || (qualityExposure == "bright" && (sample.mean > 205 || (sample.brightFraction > 0.48 && sample.mean > 175)))
    let exposure = dark ? "dark" : bright ? "bright" : "ok"
    if exposure != qualityExposureCandidate {
      qualityExposureCandidate = exposure; qualityExposureSince = uptime
    } else if uptime - qualityExposureSince >= (exposure == "ok" ? 0.8 : 0.55) {
      qualityExposure = exposure
    }

    // Very low spatial detail must persist in adequate light while the image
    // is still. Motion during a turn cannot itself trigger a blur warning.
    let lowDetail = exposure == "ok" && sample.gridContrast < 2.0 && sample.localDetail < 1.1 && movement < 2.5
    if lowDetail {
      qualityRecoverySince = nil
      if qualityLowDetailSince == nil { qualityLowDetailSince = uptime }
      if uptime - (qualityLowDetailSince ?? uptime) >= 1.5 { qualitySharpness = "lowDetail" }
    } else {
      qualityLowDetailSince = nil
      let recovered = exposure != "ok" || sample.gridContrast > 3.0 || sample.localDetail > 1.8 || movement > 4.0
      if recovered {
        if qualityRecoverySince == nil { qualityRecoverySince = uptime }
        if uptime - (qualityRecoverySince ?? uptime) >= 0.6 { qualitySharpness = "ok" }
      } else { qualityRecoverySince = nil }
    }
    return ["available": true, "timestamp": timestamp, "exposure": qualityExposure, "sharpness": qualitySharpness]
  }

  private struct LiveQualitySample {
    let luma: [Double]
    let mean: Double
    let darkFraction: Double
    let brightFraction: Double
    let gridContrast: Double
    let localDetail: Double
  }

  /** At most 36x48 grid points; no full-resolution image copy or pixel logging. */
  private static func sampleLiveQuality(_ pixels: CVPixelBuffer) -> LiveQualitySample? {
    guard CVPixelBufferGetPixelFormatType(pixels) == kCVPixelFormatType_32BGRA,
          !CVPixelBufferIsPlanar(pixels), CVPixelBufferLockBaseAddress(pixels, .readOnly) == kCVReturnSuccess else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
    let width = CVPixelBufferGetWidth(pixels), height = CVPixelBufferGetHeight(pixels)
    let stride = CVPixelBufferGetBytesPerRow(pixels), dataSize = CVPixelBufferGetDataSize(pixels)
    guard width >= 4, height >= 4, width <= Int.max / 4, stride >= width * 4,
          stride > 0, height <= dataSize / stride, let base = CVPixelBufferGetBaseAddress(pixels) else { return nil }
    let bytes = base.assumingMemoryBound(to: UInt8.self)
    func luma(_ x: Int, _ y: Int) -> Double {
      let offset = y * stride + x * 4
      // BGRA bytes, integer BT.601-style luma approximation in [0, 255].
      return Double((29 * Int(bytes[offset]) + 150 * Int(bytes[offset + 1]) + 77 * Int(bytes[offset + 2])) >> 8)
    }
    let columns = min(36, width - 2), rows = min(48, height - 2)
    var values: [Double] = []; values.reserveCapacity(columns * rows)
    var total = 0.0, dark = 0, bright = 0, localDetail = 0.0, gridContrast = 0.0, edges = 0
    for row in 0..<rows {
      let y = min(height - 2, max(1, Int((Double(row) + 0.5) * Double(height) / Double(rows))))
      for column in 0..<columns {
        let x = min(width - 2, max(1, Int((Double(column) + 0.5) * Double(width) / Double(columns))))
        let value = luma(x, y)
        total += value
        if value <= 20 { dark += 1 }
        if value >= 240 { bright += 1 }
        localDetail += abs(4 * value - luma(x - 1, y) - luma(x + 1, y) - luma(x, y - 1) - luma(x, y + 1)) / 4
        if column > 0 { gridContrast += abs(value - values[values.count - 1]); edges += 1 }
        if row > 0 { gridContrast += abs(value - values[values.count - columns]); edges += 1 }
        values.append(value)
      }
    }
    let count = Double(values.count)
    guard count > 0, edges > 0 else { return nil }
    return LiveQualitySample(luma: values, mean: total / count, darkFraction: Double(dark) / count,
      brightFraction: Double(bright) / count, gridContrast: gridContrast / Double(edges), localDetail: localDetail / count)
  }

  public func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard output === videoOutput, let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    frameStateLock.lock(); let active = framesActive; let generation = frameGeneration; frameStateLock.unlock()
    guard active else { return }
    let uptime = ProcessInfo.processInfo.systemUptime
    guard uptime - lastPoseTimestamp >= 0.18 else { return }
    lastPoseTimestamp = uptime
    let timestamp = Date().timeIntervalSince1970 * 1000
    let imageWidth = CVPixelBufferGetWidth(pixels), imageHeight = CVPixelBufferGetHeight(pixels)
    let imageQuality = liveImageQuality(pixels, timestamp: timestamp, uptime: uptime, generation: generation)
    var joints: [String: [String: Double]] = [:]
    var personCount = 0
    do {
      try VNImageRequestHandler(cvPixelBuffer: pixels, orientation: .up, options: [:]).perform([request])
      let observations = request.results ?? []; personCount = observations.count
      if let observation = observations.max(by: { $0.confidence < $1.confidence }) {
        for (key, name) in BodyPoseFrameUtilities.jointNames {
          guard let point = try? observation.recognizedPoint(name), point.confidence >= 0.18 else { continue }
          joints[key] = ["x": Double(point.location.x), "y": Double(point.location.y), "confidence": Double(point.confidence)]
        }
      }
    } catch { /* Emit an explicit fresh no-pose event below. */ }
    DispatchQueue.main.async { [weak self] in
      guard let self, self.activeProp, self.appActive, self.window != nil, self.isCurrentFrameGeneration(generation) else { return }
      let width = self.bounds.width, height = self.bounds.height
      guard width > 0, height > 0 else { return }
      let scale = max(width / CGFloat(imageWidth), height / CGFloat(imageHeight))
      let fittedWidth = CGFloat(imageWidth) * scale, fittedHeight = CGFloat(imageHeight) * scale
      let offsetX = (width - fittedWidth) / 2, offsetY = (height - fittedHeight) / 2
      var previewJoints: [String: [String: Double]] = [:]
      for (key, joint) in joints {
        guard let x = joint["x"], let y = joint["y"] else { continue }
        // Actual mirrored aspect-fill preview coordinates; do not clamp crops.
        previewJoints[key] = ["x": Double((CGFloat(1 - x) * fittedWidth + offsetX) / width),
          "y": Double((CGFloat(1 - y) * fittedHeight + offsetY) / height), "confidence": joint["confidence"] ?? 0]
      }
      self.onPoseDetected(["detected": !joints.isEmpty, "personCount": personCount,
        "joints": joints, "previewJoints": previewJoints, "timestamp": timestamp, "session": generation,
        "imageWidth": imageWidth, "imageHeight": imageHeight, "previewWidth": Double(width), "previewHeight": Double(height),
        "coordinateSpace": "image-normalized", "previewCoordinateSpace": "preview-normalized", "previewMirrored": true,
        "motion": self.currentMotion(at: Date().timeIntervalSince1970 * 1000), "imageQuality": imageQuality])
    }
  }

  public func captureStill(requireFront: Bool = true) async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      sessionQueue.async { [weak self] in
        guard let self, self.wantsSession, self.session.isRunning, self.cameraConfigured else {
          continuation.resume(throwing: Self.cameraError(3, "The camera is not ready. Please try again.")); return
        }
        guard self.stillContinuation == nil, self.recordingURL == nil else {
          continuation.resume(throwing: Self.cameraError(4, "A capture is already in progress.")); return
        }
        let settings = AVCapturePhotoSettings()
        self.stillContinuation = continuation; self.stillRequestId = settings.uniqueID
        self.stillRequiresFront = requireFront
        let actualId = settings.uniqueID
        let timeout = DispatchWorkItem { [weak self] in
          guard let self, self.stillRequestId == actualId else { return }
          self.failStill(Self.cameraError(6, "Taking the photo timed out. Please try again."))
        }
        self.stillTimeout = timeout; self.sessionQueue.asyncAfter(deadline: .now() + 12, execute: timeout)
        self.photoOutput.capturePhoto(with: settings, delegate: self)
      }
    }
  }

  private func failStill(_ error: Error) {
    stillTimeout?.cancel(); stillTimeout = nil; stillRequestId = nil
    stillRequiresFront = true
    let continuation = stillContinuation; stillContinuation = nil
    continuation?.resume(throwing: error)
  }

  public func startRotationRecording() async throws {
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      sessionQueue.async { [weak self] in
        guard let self, self.wantsSession, self.session.isRunning, self.cameraConfigured else {
          continuation.resume(throwing: Self.cameraError(4, "The camera is not ready to record.")); return
        }
        guard self.recordingURL == nil, !self.movieOutput.isRecording, self.stillContinuation == nil else {
          continuation.resume(throwing: Self.cameraError(4, "A capture is already in progress.")); return
        }
        let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
          .appendingPathComponent("body-scan-rotation-\(UUID().uuidString).mov")
        self.recordingURL = url; self.recordingCanceled = false; self.recordingStartContinuation = continuation
        let timeout = DispatchWorkItem { [weak self] in
          guard let self, self.recordingURL == url, self.recordingStartContinuation != nil else { return }
          self.cancelRecording(Self.cameraError(4, "The video did not start. Please try again."))
          self.emitCameraError("The video did not start. Please reopen the scan camera.")
        }
        self.recordingTimeout = timeout; self.sessionQueue.asyncAfter(deadline: .now() + 6, execute: timeout)
        self.movieOutput.startRecording(to: url, recordingDelegate: self)
      }
    }
  }

  public func stopRotationRecording() async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      sessionQueue.async { [weak self] in
        guard let self, let url = self.recordingURL, !self.recordingCanceled, self.recordingStartContinuation == nil else {
          continuation.resume(throwing: Self.cameraError(5, "No rotation video is recording.")); return
        }
        guard self.recordingContinuation == nil else {
          continuation.resume(throwing: Self.cameraError(5, "The rotation video is already being saved.")); return
        }
        self.recordingContinuation = continuation; self.recordingTimeout?.cancel()
        let timeout = DispatchWorkItem { [weak self] in
          guard let self, self.recordingURL == url, self.recordingContinuation != nil else { return }
          self.cancelRecording(Self.cameraError(5, "Saving the rotation video timed out. Please record the turn again."))
          self.emitCameraError("The video could not be saved. Please reopen the scan camera.")
        }
        self.recordingTimeout = timeout; self.sessionQueue.asyncAfter(deadline: .now() + 12, execute: timeout)
        if self.movieOutput.isRecording { self.movieOutput.stopRecording() }
      }
    }
  }

  private func cancelRecording(_ error: Error) {
    recordingTimeout?.cancel(); recordingTimeout = nil
    maximumRecordingTimeout?.cancel(); maximumRecordingTimeout = nil
    recordingCanceled = true
    let start = recordingStartContinuation, stop = recordingContinuation
    recordingStartContinuation = nil; recordingContinuation = nil
    start?.resume(throwing: error); stop?.resume(throwing: error)
    if movieOutput.isRecording { movieOutput.stopRecording() }
    // Keep the URL until its delegate callback, preventing a delayed start
    // from being mistaken for a newer recording on this same native view.
  }

  public func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    sessionQueue.async { [weak self] in
      guard let self, self.stillRequestId == photo.resolvedSettings.uniqueID, self.stillContinuation != nil else { return }
      if let error { self.failStill(error); return }
      guard let raw = photo.fileDataRepresentation(), let image = UIImage(data: raw),
            let data = BodyPoseFrameUtilities.jpegData(image, maximumEdge: 1600, quality: 0.86) else {
        self.failStill(Self.cameraError(6, "Could not save the scan photo.")); return
      }
      let requireFront = self.stillRequiresFront
      guard let upright = UIImage(data: data)?.cgImage,
            BodyPoseFrameUtilities.usableFrameScore(upright, requireFront: requireFront) != nil else {
        let instruction = requireFront
          ? "Face forward, keep your head and both feet visible, and hold still in good light."
          : "Hold the requested pose with your head and feet visible, and keep still in good light."
        self.failStill(Self.cameraError(6, "The photo was not clear enough. " + instruction)); return
      }
      let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("body-scan-\(requireFront ? "front" : "frame")-\(UUID().uuidString).jpg")
      do {
        try data.write(to: url, options: .atomic)
        self.stillTimeout?.cancel(); self.stillTimeout = nil; self.stillRequestId = nil
        self.stillRequiresFront = true
        let continuation = self.stillContinuation; self.stillContinuation = nil
        continuation?.resume(returning: url.absoluteString)
      } catch { try? FileManager.default.removeItem(at: url); self.failStill(error) }
    }
  }

  public func photoOutput(_ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings, error: Error?) {
    guard let error else { return }
    sessionQueue.async { [weak self] in
      guard let self, self.stillRequestId == resolvedSettings.uniqueID else { return }; self.failStill(error)
    }
  }

  public func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      guard self.recordingURL == fileURL, !self.recordingCanceled, self.wantsSession else {
        if self.movieOutput.isRecording { self.movieOutput.stopRecording() }; return
      }
      self.recordingTimeout?.cancel(); self.recordingTimeout = nil
      let continuation = self.recordingStartContinuation; self.recordingStartContinuation = nil
      continuation?.resume()
      let timeout = DispatchWorkItem { [weak self] in
        guard let self, self.recordingURL == fileURL else { return }
        self.cancelRecording(Self.cameraError(5, "The recording reached its time limit. Please try a shorter, slow turn."))
        self.emitCameraError("The recording reached its time limit. Please try a shorter, slow turn.")
      }
      self.maximumRecordingTimeout = timeout; self.sessionQueue.asyncAfter(deadline: .now() + 44, execute: timeout)
    }
  }

  public func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
    sessionQueue.async { [weak self] in
      guard let self else { try? FileManager.default.removeItem(at: outputFileURL); return }
      guard self.recordingURL == outputFileURL else { try? FileManager.default.removeItem(at: outputFileURL); return }
      self.recordingTimeout?.cancel(); self.recordingTimeout = nil
      self.maximumRecordingTimeout?.cancel(); self.maximumRecordingTimeout = nil
      let start = self.recordingStartContinuation, stop = self.recordingContinuation
      let canceled = self.recordingCanceled
      self.recordingStartContinuation = nil; self.recordingContinuation = nil; self.recordingURL = nil; self.recordingCanceled = false
      let captureError = error.map { $0 as NSError }
      let completed = captureError == nil || (captureError?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool == true)
      guard !canceled, completed, stop != nil else {
        try? FileManager.default.removeItem(at: outputFileURL)
        let failure = error ?? Self.cameraError(5, "The recording stopped before it was saved. Please try again.")
        start?.resume(throwing: failure); stop?.resume(throwing: failure); return
      }
      start?.resume(throwing: Self.cameraError(5, "The video stopped before it started."))
      stop?.resume(returning: outputFileURL.absoluteString)
    }
  }

  private static func cameraError(_ code: Int, _ message: String) -> NSError {
    NSError(domain: "BodyPoseCamera", code: code, userInfo: [NSLocalizedDescriptionKey: message])
  }
}
