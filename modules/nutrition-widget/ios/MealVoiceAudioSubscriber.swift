import AVFAudio
import ExpoModulesCore
import WebRTC

public final class MealVoiceAudioSubscriber: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    // WebRTC applies these options when it opens its own audio session.
    let configuration = RTCAudioSessionConfiguration.webRTC()
    configuration.categoryOptions.insert(.defaultToSpeaker)
    RTCAudioSessionConfiguration.setWebRTC(configuration)
  }
}
