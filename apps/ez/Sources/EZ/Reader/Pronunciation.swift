import AVFAudio
import Combine

@MainActor final class PronunciationPlayer: ObservableObject {
    private var synthesizer: AVSpeechSynthesizer?
    @Published var unavailable = false

    func play(
        _ word: String, language: String,
        voiceForLanguage: (String) -> AVSpeechSynthesisVoice? = AVSpeechSynthesisVoice.init(language:)
    ) {
        stop()
        guard let voice = voiceForLanguage(language), voice.language == language else {
            unavailable = true
            return
        }
        let speech = synthesizer ?? AVSpeechSynthesizer()
        synthesizer = speech
        let utterance = AVSpeechUtterance(string: word)
        utterance.voice = voice
        speech.speak(utterance)
    }

    func stop() {
        synthesizer?.stopSpeaking(at: .immediate)
        unavailable = false
    }
}
