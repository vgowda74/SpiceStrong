import AVFoundation
import ExpoModulesCore
import UIKit
import Vision

public class BodyPoseCameraModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BodyPoseCamera")
    // JS must negotiate this API before offering Body Scan360. An older
    // installed module must not be mistaken for this guided capture pipeline.
    AsyncFunction("getGuidedCaptureCapabilities") { () -> [String: Int] in ["version": 2] }
    View(BodyPoseCameraView.self) {
      Events("onCameraReady", "onPoseDetected", "onCameraError")
      Prop("active") { (view: BodyPoseCameraView, active: Bool) in view.setActive(active) }
      AsyncFunction("captureStill") { (view: BodyPoseCameraView) async throws -> String in try await view.captureStill() }
      AsyncFunction("captureGuidedStill") { (view: BodyPoseCameraView, pose: String) async throws -> String in
        guard ["sideOne", "back", "sideTwo"].contains(pose) else { throw Self.scanError("Choose a supported guided view.") }
        // Full-body quality is checked here; JS guides the pose and analysis
        // checks the actual orientation. This is not an angle classifier.
        return try await view.captureStill(requireFront: false)
      }
      AsyncFunction("startRotationRecording") { (view: BodyPoseCameraView) async throws in try await view.startRotationRecording() }
      AsyncFunction("stopRotationRecording") { (view: BodyPoseCameraView) async throws -> String in try await view.stopRotationRecording() }
    }
    AsyncFunction("extractRotationFrames") { (videoUri: String, frameCount: Int) async throws -> [String] in
      try await Self.extractFrames(videoUri: videoUri, frameCount: frameCount)
    }
  }

  private static func extractFrames(videoUri: String, frameCount: Int) async throws -> [String] {
    try Task.checkCancellation()
    let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].standardizedFileURL.resolvingSymlinksInPath()
    let input = videoUri.hasPrefix("file://") ? URL(string: videoUri) : URL(fileURLWithPath: videoUri)
    guard let input, input.isFileURL else { throw scanError("Choose a locally recorded body-scan video.") }
    let url = input.standardizedFileURL.resolvingSymlinksInPath()
    guard url.path.hasPrefix(cache.path + "/"), url.lastPathComponent.hasPrefix("body-scan-rotation-"),
          let size = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber,
          size.int64Value > 0, size.int64Value <= 120_000_000 else {
      throw scanError("The scan recording is unavailable or too large. Please record the turn again.")
    }
    let asset = AVURLAsset(url: url)
    let duration = CMTimeGetSeconds(try await asset.load(.duration))
    try Task.checkCancellation()
    guard duration.isFinite, duration >= 3, duration <= 60 else {
      throw scanError("Record a slow turn lasting between 3 and 45 seconds.")
    }
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    generator.requestedTimeToleranceBefore = CMTime(seconds: 0.08, preferredTimescale: 600)
    generator.requestedTimeToleranceAfter = CMTime(seconds: 0.08, preferredTimescale: 600)
    let count = max(8, min(frameCount, 12))
    var written: [URL] = []
    var succeeded = false
    let started = ProcessInfo.processInfo.systemUptime
    defer {
      generator.cancelAllCGImageGeneration()
      if !succeeded { for file in written { try? FileManager.default.removeItem(at: file) } }
    }
    // Select the best usable frame in each chronological window. These are
    // time-distributed views, not proof of any angle or a completed 360° turn.
    for index in 0..<count {
      try Task.checkCancellation()
      if ProcessInfo.processInfo.systemUptime - started > 22 { break }
      var best: (image: CGImage, score: Double)?
      for offset in [0.32, 0.68] {
        if ProcessInfo.processInfo.systemUptime - started > 22 { break }
        let seconds = duration * (Double(index) + offset) / Double(count)
        let candidate = try? await imageFrame(generator, at: CMTime(seconds: seconds, preferredTimescale: 600))
        try Task.checkCancellation()
        guard let image = candidate else { continue }
        let score = autoreleasepool { BodyPoseFrameUtilities.usableFrameScore(image) }
        if let score, score > (best?.score ?? -1) { best = (image, score) }
      }
      guard let best,
            let data = BodyPoseFrameUtilities.jpegData(UIImage(cgImage: best.image), maximumEdge: 1280, quality: 0.82),
            data.count <= 1_500_000 else { continue }
      let file = cache.appendingPathComponent("body-scan-frame-\(UUID().uuidString).jpg")
      // Register before writing so a partial failed write is also cleaned up.
      written.append(file)
      try data.write(to: file, options: .atomic)
    }
    guard written.count >= 8 else {
      throw scanError("We could not find eight clear full-body views. Keep your head and feet visible, use brighter light, and turn slowly before trying again.")
    }
    try Task.checkCancellation()
    succeeded = true
    return written.map(\.absoluteString)
  }

  private static func imageFrame(_ generator: AVAssetImageGenerator, at time: CMTime) async throws -> CGImage {
    let request = BodyPoseFrameRequest(generator: generator)
    return try await withTaskCancellationHandler(operation: {
      try await withCheckedThrowingContinuation { continuation in request.start(at: time, continuation: continuation) }
    }, onCancel: { request.cancel() })
  }

  private static func scanError(_ message: String) -> NSError {
    NSError(domain: "BodyPoseCamera", code: 2, userInfo: [NSLocalizedDescriptionKey: message])
  }
}

/** Each asynchronous extraction resolves once, including cancellation/timeouts. */
private final class BodyPoseFrameRequest: @unchecked Sendable {
  private let lock = NSLock()
  private let generator: AVAssetImageGenerator
  private var continuation: CheckedContinuation<CGImage, Error>?
  private var timeout: DispatchWorkItem?
  private var completed: Result<CGImage, Error>?

  init(generator: AVAssetImageGenerator) { self.generator = generator }

  func start(at time: CMTime, continuation: CheckedContinuation<CGImage, Error>) {
    let timer = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.finish(.failure(NSError(domain: "BodyPoseCamera", code: 7,
        userInfo: [NSLocalizedDescriptionKey: "Reading a video frame timed out."])), cancelGeneration: true)
    }
    lock.lock()
    if let completed { lock.unlock(); continuation.resume(with: completed); return }
    self.continuation = continuation; timeout = timer
    DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 3, execute: timer)
    generator.generateCGImagesAsynchronously(forTimes: [NSValue(time: time)]) { [self] _, image, _, result, error in
      if result == .succeeded, let image { finish(.success(image)) }
      else { finish(.failure(error ?? NSError(domain: "BodyPoseCamera", code: 7,
        userInfo: [NSLocalizedDescriptionKey: "The video frame could not be read."]))) }
    }
    lock.unlock()
  }

  func cancel() { finish(.failure(CancellationError()), cancelGeneration: true) }

  private func finish(_ result: Result<CGImage, Error>, cancelGeneration: Bool = false) {
    lock.lock()
    guard completed == nil else { lock.unlock(); return }
    completed = result
    let pending = continuation; continuation = nil
    let timer = timeout; timeout = nil
    lock.unlock()
    timer?.cancel()
    // Only the winning timeout/cancellation may stop this generator, before resuming the
    // caller. A late timeout must not cancel the next window's frame request.
    if cancelGeneration { generator.cancelAllCGImageGeneration() }
    pending?.resume(with: result)
  }
}

enum BodyPoseFrameUtilities {
  static let jointNames: [(String, VNHumanBodyPoseObservation.JointName)] = [
    ("nose", .nose), ("neck", .neck), ("leftShoulder", .leftShoulder), ("rightShoulder", .rightShoulder),
    ("leftElbow", .leftElbow), ("rightElbow", .rightElbow), ("leftWrist", .leftWrist), ("rightWrist", .rightWrist),
    ("leftHip", .leftHip), ("rightHip", .rightHip), ("leftKnee", .leftKnee), ("rightKnee", .rightKnee),
    ("leftAnkle", .leftAnkle), ("rightAnkle", .rightAnkle),
  ]

  static func jpegData(_ image: UIImage, maximumEdge: CGFloat, quality: CGFloat) -> Data? {
    guard image.size.width > 0, image.size.height > 0 else { return nil }
    let scale = min(1, maximumEdge / max(image.size.width, image.size.height))
    let size = CGSize(width: max(1, image.size.width * scale), height: max(1, image.size.height * scale))
    let format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
      .jpegData(compressionQuality: quality)
  }

  static func usableFrameScore(_ image: CGImage, requireFront: Bool = false) -> Double? {
    let request = VNDetectHumanBodyPoseRequest()
    do {
      try VNImageRequestHandler(cgImage: image, orientation: .up, options: [:]).perform([request])
      guard let people = request.results, people.count == 1, let person = people.first else { return nil }
      // Side views may expose only one joint of each bilateral pair.
      let groups: [[VNHumanBodyPoseObservation.JointName]] = requireFront ? [
        [.nose], [.leftShoulder], [.rightShoulder], [.leftHip], [.rightHip],
        [.leftKnee], [.rightKnee], [.leftAnkle], [.rightAnkle],
      ] : [
        [.nose, .neck], [.leftShoulder, .rightShoulder], [.leftHip, .rightHip],
        [.leftKnee, .rightKnee], [.leftAnkle, .rightAnkle],
      ]
      var visible: [VNRecognizedPoint] = []
      for group in groups {
        let points = group.compactMap { try? person.recognizedPoint($0) }.filter { $0.confidence >= 0.22 }
        guard let point = points.max(by: { $0.confidence < $1.confidence }),
              point.location.x >= 0.025, point.location.x <= 0.975,
              point.location.y >= 0.025, point.location.y <= 0.975 else { return nil }
        visible.append(point)
      }
      guard let minX = visible.map({ $0.location.x }).min(), let maxX = visible.map({ $0.location.x }).max(),
            let minY = visible.map({ $0.location.y }).min(), let maxY = visible.map({ $0.location.y }).max(),
            maxY - minY >= 0.42 else { return nil }
      let confidence = visible.reduce(0) { $0 + Double($1.confidence) } / Double(visible.count)
      guard confidence >= 0.3 else { return nil }
      let width = CGFloat(image.width), height = CGFloat(image.height)
      let centerX = (minX + maxX) / 2
      let bodyWidth = max(0.2, maxX - minX + 0.16)
      let rect = CGRect(x: (centerX - bodyWidth / 2) * width, y: (1 - maxY - 0.04) * height,
        width: bodyWidth * width, height: (maxY - minY + 0.08) * height)
        .intersection(CGRect(x: 0, y: 0, width: width, height: height)).integral
      guard let crop = image.cropping(to: rect), let sharpness = sharpnessScore(crop) else { return nil }
      return log1p(sharpness) * confidence
    } catch { return nil }
  }

  private static func sharpnessScore(_ image: CGImage) -> Double? {
    let size = 192
    var pixels = [UInt8](repeating: 0, count: size * size)
    let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
      guard let context = CGContext(data: buffer.baseAddress, width: size, height: size, bitsPerComponent: 8,
        bytesPerRow: size, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
      context.interpolationQuality = .medium
      context.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size)); return true
    }
    guard drawn else { return nil }
    let brightness = pixels.reduce(0.0) { $0 + Double($1) } / Double(pixels.count)
    guard brightness >= 25, brightness <= 235 else { return nil }
    var sum = 0.0, squared = 0.0, count = 0.0
    for y in 1..<(size - 1) {
      for x in 1..<(size - 1) {
        let i = y * size + x
        let laplacian = Double(Int(pixels[i - 1]) + Int(pixels[i + 1]) + Int(pixels[i - size]) + Int(pixels[i + size]) - 4 * Int(pixels[i]))
        sum += laplacian; squared += laplacian * laplacian; count += 1
      }
    }
    let variance = max(0, squared / count - pow(sum / count, 2))
    // Conservative blur/exposure heuristic, not a validated image-quality score.
    return variance >= 12 ? variance : nil
  }
}
