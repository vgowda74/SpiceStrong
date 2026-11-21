import AVFoundation
import ExpoModulesCore
import UIKit

public class BodyPoseCameraModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BodyPoseCamera")

    View(BodyPoseCameraView.self) {
      Events("onCameraReady", "onPoseDetected", "onCameraError")

      AsyncFunction("captureStill") { (view: BodyPoseCameraView) async throws -> String in
        try await view.captureStill()
      }

      AsyncFunction("startRotationRecording") { (view: BodyPoseCameraView) throws in
        try view.startRotationRecording()
      }

      AsyncFunction("stopRotationRecording") { (view: BodyPoseCameraView) async throws -> String in
        try await view.stopRotationRecording()
      }
    }

    AsyncFunction("extractRotationFrames") { (videoUri: String, frameCount: Int) throws -> [String] in
      try Self.extractFrames(videoUri: videoUri, frameCount: frameCount)
    }
  }

  private static func extractFrames(videoUri: String, frameCount: Int) throws -> [String] {
    let url = videoUri.hasPrefix("file://")
      ? (URL(string: videoUri) ?? URL(fileURLWithPath: videoUri))
      : URL(fileURLWithPath: videoUri)
    let asset = AVURLAsset(url: url)
    let duration = CMTimeGetSeconds(asset.duration)
    guard duration.isFinite, duration > 0 else {
      throw NSError(domain: "BodyPoseCamera", code: 1, userInfo: [NSLocalizedDescriptionKey: "The rotation video has no readable duration."])
    }

    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 10)
    let count = max(3, min(frameCount, 16))
    let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    var frameUris: [String] = []

    for index in 0..<count {
      let seconds = duration * (Double(index) + 0.5) / Double(count)
      let time = CMTime(seconds: seconds, preferredTimescale: 600)
      let image = try generator.copyCGImage(at: time, actualTime: nil)
      guard let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.82) else { continue }
      let frameUrl = directory.appendingPathComponent("body-scan-frame-\(UUID().uuidString).jpg")
      try data.write(to: frameUrl, options: .atomic)
      frameUris.append(frameUrl.absoluteString)
    }

    guard frameUris.count >= 3 else {
      throw NSError(domain: "BodyPoseCamera", code: 2, userInfo: [NSLocalizedDescriptionKey: "Could not extract enough frames from the rotation video."])
    }
    return frameUris
  }
}
