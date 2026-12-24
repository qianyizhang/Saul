import EZCore
import SaulNativeValues
import SwiftUI

struct ConfigurationView: View {
    @ObservedObject var model: AppModel
    @Binding var edits: ConfigurationEditor
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error = model.configurationError {
                    AppNotice(message: error, tone: .danger)
                    Button("Reload saved settings") { edits.request(.reload, model: model) }
                }
                if model.settingsSection == .actions {
                    ActionsSettingsView(model: model, edits: $edits)
                } else if model.settingsSection == .models {
                    PresetsSettingsView(model: model, edits: $edits)
                }
            }.padding(24)
        }.id(
            model.settingsSection.rawValue + (edits.action?.id.uuidString ?? "")
                + (edits.preset?.id.uuidString ?? "")
        )
        .task(id: "\(model.settingsSection.rawValue):\(edits.preset?.connectionKey ?? "")") {
            if model.settingsSection == .models,
                let connection = model.configuration.connections.first(where: {
                    $0.key == edits.preset?.connectionKey
                })
            {
                await model.refreshConnection(connection)
            }
        }
        .onChange(of: model.settingsPresetID, initial: true) { _, id in
            guard id != nil else { return }
            model.settingsPresetID = nil
            if let chosen = model.configuration.presets.first(where: { $0.id == id }) {
                edits.request(.preset(chosen), model: model)
            }
        }
        .alert(
            "Discard unsaved edits?",
            isPresented: Binding(get: { edits.needsDiscard }, set: { if !$0 { edits.keepEditing() } })
        ) {
            Button("Keep", role: .cancel) { edits.keepEditing() }
            Button("Discard", role: .destructive) { edits.discardAndContinue(model: model) }
        } message: {
            Text(edits.discardMessage)
        }
    }

}
