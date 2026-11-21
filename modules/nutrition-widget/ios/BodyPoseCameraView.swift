import AVFoundation
import ExpoModulesCore
import Vision
import ImageIO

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
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private let request = VNDetectHumanBodyPoseRequest()
  private var lastPoseTimestamp: TimeInterval = 0
  private var cameraConfigured = false
  private var stillContinuation: CheckedContinuation<String, Error>?
  private var recordingContinuation: CheckedContinuation<String, Error>?
  private var recordingUrl: URL?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    previewLayer.videoGravity = .resizeAspectFill
    layer.insertSublayer(previewLayer, at: 0)
    configureSession()
  }

  deinit {
    sessionQueue.async { [session] in
      if session.isRunning { session.stopRunning() }
    }
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    previewLayer.frame = bounds
  }

  private func configureSession() {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      self.session.beginConfiguration()
      self.session.sessionPreset = .high

      guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
            let input = try? AVCaptureDeviceInput(device: device),
            self.session.canAddInput(input) else {
        self.session.commitConfiguration()
        self.emitCameraError("The front camera is unavailable.")
        return
      }
      self.session.addInput(input)

      guard self.session.canAddOutput(self.photoOutput),
            self.session.canAddOutput(self.videoOutput),
            self.session.canAddOutput(self.movieOutput) else {
        self.session.commitConfiguration()
        self.emitCameraError("The camera could not start pose tracking.")
        return
      }
      self.session.addOutput(self.photoOutput)
      self.videoOutput.alwaysDiscardsLateVideoFrames = true
      self.videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
      self.videoOutput.setSampleBufferDelegate(self, queue: self.frameQueue)
      self.session.addOutput(self.videoOutput)
      self.session.addOutput(self.movieOutput)

      if let connection = self.videoOutput.connection(with: .video) {
        if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
        if connection.isVideoMirroringSupported {
          connection.automaticallyAdjustsVideoMirroring = false
          connection.isVideoMirrored = false
        }
      }
      if let connection = self.photoOutput.connection(with: .video), connection.isVideoOrientationSupported {
        connection.videoOrientation = .portrait
      }
      if let connection = self.movieOutput.connection(with: .video), connection.isVideoOrientationSupported {
        connection.videoOrientation = .portrait
      }
      self.session.commitConfiguration()
      self.cameraConfigured = true
      self.previewLayer.session = self.session
      self.session.startRunning()
      DispatchQueue.main.async { self.onCameraReady([:]) }
    }
  }

  private func emitCameraError(_ message: String) {
    DispatchQueue.main.async { self.onCameraError(["message": message]) }
  }

  public func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard output === videoOutput, cameraConfigured else { return }
    let timestamp = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
    guard timestamp - lastPoseTimestamp >= 0.18 else { return }
    lastPoseTimestamp = timestamp

    do {
      let handler = VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: .right, options: [:])
      try handler.perform([request])
      guard let observation = request.results?.first else {
        DispatchQueue.main.async { self.onPoseDetected(["detected": false, "joints": [:]]) }
        return
      }

      let names: [(String, VNHumanBodyPoseObservation.JointName)] = [
        ("nose", .nose), ("neck", .neck),
        ("leftShoulder", .leftShoulder), ("rightShoulder", .rightShoulder),
        ("leftElbow", .leftElbow), ("rightElbow", .rightElbow),
        ("leftWrist", .leftWrist), ("rightWrist", .rightWrist),
        ("leftHip", .leftHip), ("rightHip", .rightHip),
        ("leftKnee", .leftKnee), ("rightKnee", .rightKnee),
        ("leftAnkle", .leftAnkle), ("rightAnkle", .rightAnkle),
      ]
      var joints: [String: [String: Double]] = [:]
      for (key, name) in names {
        guard let point = try? observation.recognizedPoint(name), point.confidence >= 0.18 else { continue }
        joints[key] = ["x": Double(point.location.x), "y": Double(point.location.y), "confidence": Double(point.confidence)]
      }
      DispatchQueue.main.async { self.onPoseDetected(["detected": true, "joints": joints]) }
    } catch {
      DispatchQueue.main.async { self.onPoseDetected(["detected": false, "joints": [:]]) }
    }
  }

  public func captureStill() async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      sessionQueue.async { [weak self] in
        guard let self else {
          continuation.resume(throwing: NSError(domain: "BodyPoseCamera", code: 3, userInfo: [NSLocalizedDescriptionKey: "Camera is unavailable."]))
          return
        }
        self.stillContinuation = continuation
        self.photoOutput.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
      }
    }
  }

  public func startRotationRecording() throws {
    guard session.isRunning, !movieOutput.isRecording else {
      throw NSError(domain: "BodyPoseCamera", code: 4, userInfo: [NSLocalizedDescriptionKey: "The camera is not ready to record."])
    }
    let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("body-scan-rotation-\(UUID().uuidString).mov")
    recordingUrl = url
    movieOutput.startRecording(to: url, recordingDelegate: self)
  }

  public func stopRotationRecording() async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      sessionQueue.async { [weak self] in
        guard let self, self.movieOutput.isRecording else {
          continuation.resume(throwing: NSError(domain: "BodyPoseCamera", code: 5, userInfo: [NSLocalizedDescriptionKey: "No rotation video is recording."]))
          return
        }
        self.recordingContinuation = continuation
        self.movieOutput.stopRecording()
      }
    }
  }

  public func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    guard let continuation = stillContinuation else { return }
    stillContinuation = nil
    if let error {
      continuation.resume(throwing: error)
      return
    }
    guard let data = photo.fileDataRepresentation() else {
      continuation.resume(throwing: NSError(domain: "BodyPoseCamera", code: 6, userInfo: [NSLocalizedDescriptionKey: "Could not save the scan photo."]))
      return
    }
    let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("body-scan-front-\(UUID().uuidString).jpg")
    do {
      try data.write(to: url, options: .atomic)
      continuation.resume(returning: url.absoluteString)
    } catch {
      continuation.resume(throwing: error)
    }
  }

  public func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
    guard let continuation = recordingContinuation else { return }
    recordingContinuation = nil
    if let error {
      continuation.resume(throwing: error)
    } else {
      continuation.resume(returning: outputFileURL.absoluteString)
    }
  }
}
