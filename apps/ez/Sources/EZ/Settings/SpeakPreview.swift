import AVFoundation
import EZCore
import SaulNativeValues
import SwiftUI

struct SpeakPreview: View {
    @ObservedObject var model: AppModel
    let preset: ModelPreset
    let saved: Bool
    @State private var text = "Hello. This is a speech preview."
    @State private var phase: Phase = .idle

    private enum Phase {
        case idle
        case generating(Task<Void, Never>)
        case ready(AVAudioPlayer)
        case stopped
        case failed(String)

        var isGenerating: Bool {
            if case .generating = self { return true }
            return false
        }
    }

    private var canGenerate: Bool {
        saved && model.allowsExternalServices && !phase.isGenerating
            && model.presetIssue(preset) == nil && model.lookup.connectionIssue(for: preset) == nil
            && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.utf16.count <= 512
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SettingsTextEditor(label: "Speech text", text: $text, height: 80)
                .disabled(phase.isGenerating)
            Text("AI-generated audio · OpenAI API billing").font(AppStyle.caption).foregroundStyle(
                AppStyle.secondaryText)
            if !saved { Text("Save changes before generating speech.").font(AppStyle.caption) }
            HStack {
                if phase.isGenerating {
                    CommandButton(.stop, "Stop generating speech", caption: "Stop") {
                        stop(andShow: .stopped)
                    }
                } else {
                    Button("Generate") { generate() }.disabled(!canGenerate)
                }
                if case .ready(let player) = phase {
                    CommandButton(.run, "Play") {
                        player.currentTime = 0
                        player.play()
                    }
                    CommandButton(.stop, "Stop playback") { player.stop() }
                }
            }
            switch phase {
            case .idle: EmptyView()
            case .generating: Text("Generating speech…").font(AppStyle.caption)
            case .ready: Text("Speech ready. Press Play to listen.").font(AppStyle.caption)
            case .stopped: Text("Stopped.").font(AppStyle.caption)
            case .failed(let error):
                AppNotice(message: error, tone: .danger)
            }
            if !model.allowsExternalServices {
                Text("Speech generation is unavailable in the offline preview.").font(AppStyle.caption)
            } else if let issue = model.lookup.connectionIssue(for: preset) {
                AppNotice(message: issue, tone: .danger)
            }
        }
        .onDisappear { stop() }
        .onChange(of: preset) { _, _ in stop() }
        .onChange(of: model.settingsSection) { _, section in
            if section != .configuration { stop() }
        }
    }

    private func stop(andShow next: Phase = .idle) {
        switch phase {
        case .generating(let task): task.cancel()
        case .ready(let player): player.stop()
        default: break
        }
        phase = next
    }

    private func generate() {
        guard canGenerate else { return }
        stop()
        let input = text
        phase = .generating(
            Task {
                do {
                    guard let speak = model.speak else { throw EZError("Speech preview is unavailable.") }
                    let data = try await speak(preset, input)
                    try Task.checkCancellation()
                    let player = try AVAudioPlayer(data: data)
                    player.prepareToPlay()
                    phase = .ready(player)
                } catch {
                    if !Task.isCancelled { phase = .failed(error.localizedDescription) }
                }
            })
    }
}
