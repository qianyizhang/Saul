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
                }
                if model.settingsSection == .actions {
                    ActionsSettingsView(model: model, edits: $edits)
                } else {
                    PresetsSettingsView(model: model, edits: $edits)
                }
            }.padding(24)
        }.onAppear {
            edits.open(model.configuration)
        }
        .task(id: "\(model.settingsSection.rawValue):\(edits.preset?.connectionKey ?? "")") {
            if model.settingsSection == .configuration,
                let connection = model.configuration.connections.first(where: {
                    $0.key == edits.preset?.connectionKey
                })
            {
                await model.refreshConnection(connection)
            }
        }
        .onChange(of: model.settingsPresetID, initial: true) { _, id in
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
            Text("Reloading or switching items will discard changes that you have not saved.")
        }
    }

}
