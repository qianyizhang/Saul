import AppKit
import SaulNativeValues
import SwiftUI

struct ConnectionsView: View {
    @ObservedObject var model: AppModel
    @Binding var hasUnsavedChanges: Bool
    let visible: Bool
    let otherDraftIsDirty: Bool
    @StateObject private var editor = ConnectionEditor()
    @State private var management:
        (connection: ConnectionDefinition, action: ConnectionManagementView.Action)?
    @State private var showsHelper = false
    private var helperStatus: String { model.sharedCredentialsConnected ? "Connected" : "Disconnected" }
    private var credentialHelper: some View {
        VStack(alignment: .leading) {
            SettingsDestination(
                name: "Credential helper",
                value: helperStatus,
                icon: NativeSymbol.credentials.rawValue,
                trailing: showsHelper ? .chevronDown : .chevronRight
            ) {
                showsHelper.toggle()
            }
            .accessibilityValue(helperStatus + (showsHelper ? ", Expanded" : ", Collapsed"))

            if showsHelper {
                HStack {
                    Text(
                        model.sharedCredentialsConnected
                            ? "Disconnecting EZ keeps credentials available to Saul."
                            : "Use shared sign-in and API keys from this Mac’s Keychain."
                    )
                    .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                    Spacer()
                    Button(model.sharedCredentialsConnected ? "Disconnect helper" : "Connect helper") {
                        if model.sharedCredentialsConnected {
                            model.disconnectCredentials()
                        } else {
                            Task { await model.connectCredentials() }
                        }
                    }
                }.disabled(busy)
            }
        }.onAppear { showsHelper = !model.sharedCredentialsConnected }
            .onChange(of: model.sharedCredentialsConnected) { _, connected in showsHelper = !connected }
    }
    private var busy: Bool { model.credentialBusy }
    @State private var remoteSetups: [SharedConnectionSetup] = []
    @State private var managementDirty = false
    @State private var confirmation: ConnectionConfirmation?

    private enum ConnectionConfirmation {
        case release(SharedConnectionSetup)
        case disconnect(ConnectionDefinition)
        case discard(ConnectionSetup)

        var title: String {
            switch self {
            case .release: "Release setup from Saul?"
            case .disconnect(let connection): "Disconnect \(connection.name)?"
            case .discard(let setup): "Discard setup for \(setup.definition.name)?"
            }
        }

        var action: String {
            switch self {
            case .release: "Release setup"
            case .disconnect: "Disconnect"
            case .discard: "Discard setup"
            }
        }

        var message: String {
            switch self {
            case .release:
                "Releasing keeps the current credential and saved connection. Saul may already have changed the credential."
            case .disconnect:
                "This disconnects the account or key in both Saul and EZ. Presets keep this connection and will show that setup is required."
            case .discard:
                "Discard the setup recovery record. Review the connection before running a new request."
            }
        }
    }
    private var recovery: ConnectionSetup? {
        editor.recovery(in: model.session.pendingSetups)
    }
    private var editorOpen: Bool { editor.isOpen || management != nil }
    private var managementDisabled: Bool { model.configurationLocked || otherDraftIsDirty }
    private func connectionName(_ key: String) -> String {
        model.configuration.connections.first { $0.key == key }?.name ?? key
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                SettingsPageHeader(title: "Connections") {
                    if !editorOpen {
                        Menu {
                            Button("ChatGPT plan") { editor.open(nil, using: model) }
                            Button("OpenAI API") { editor.open(nil, kind: .openAIAPI, using: model) }
                            Button("Custom endpoint") {
                                editor.open(nil, kind: .customEndpoint, using: model)
                            }
                        } label: {
                            ControlLabel(symbol: .add, title: "Add connection", iconOnly: false)
                        }
                        .controlHint("Add connection")
                        .disabled(
                            busy || editor.isSigningIn || model.configurationLocked
                                || !model.sharedCredentialsConnected
                                || model.configuration.connections.count >= 32)
                    }
                }
                if !model.allowsExternalServices {
                    AppNotice(
                        message:
                            "Offline preview. Connection status is simulated. Live checks and sign-in are unavailable.",
                        tone: .info)
                }
                if let error = editor.error { AppNotice(message: error, tone: .danger) }
                if editor.isSigningIn {
                    Button("Cancel sign-in") { editor.cancelSignIn() }
                }
                if !editorOpen {
                    credentialHelper
                    ForEach(remoteSetups.filter { $0.origin == "saul" }) { reservation in
                        HStack {
                            Text(
                                "\(reservation.active ? "Active in Saul" : "Saul setup") · \(connectionName(reservation.connectionKey))"
                            )
                            Spacer()
                            if reservation.active {
                                CommandButton(.refresh, "Check again") {
                                    Task { await refreshReservations() }
                                }
                            } else {
                                Button("Release setup") { confirmation = .release(reservation) }
                                    .disabled(managementDisabled)
                            }
                        }
                    }
                    if let pending = recovery {
                        setupRecovery(pending)
                        ForEach(model.session.pendingSetups.filter { $0.id != pending.id }, id: \.id) {
                            record in
                            HStack {
                                Text(record.definition.name)
                                Spacer()
                                Button("Review setup") { editor.review(record) }
                                    .accessibilityLabel("Review setup for \(record.definition.name)")
                            }
                        }
                    }
                }
                if let management {
                    ConnectionManagementView(
                        action: management.action, connection: management.connection,
                        configuration: model.configuration,
                        disabled: managementDisabled, hasUnsavedChanges: $managementDirty,
                        commit: { try model.manageConnection(management.connection, $0) },
                        close: {
                            self.management = nil
                            managementDirty = false
                        },
                        openMove: { self.management = (management.connection, .move) }
                    ).id(management.action)
                } else if let draft = editor.draft {
                    setupForm(draft)
                } else {
                    ForEach(model.configuration.connections) { connection in
                        connectionRow(connection)
                        Divider()
                    }
                }
            }.padding(24)
        }
        .task(id: visible) {
            guard visible else { return }
            await refreshReservations()
            for connection in model.configuration.connections {
                guard !Task.isCancelled else { return }
                await model.refreshConnection(connection)
            }
        }
        .onChange(of: model.session.pendingSetups) { previous, current in
            editor.setupsChanged(from: previous, to: current)
        }
        .onChange(of: editor.hasUnsavedChanges || managementDirty, initial: true) { _, value in
            hasUnsavedChanges = value
        }
        .onDisappear { editor.close() }
        .alert(
            confirmation?.title ?? "",
            isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }),
            presenting: confirmation
        ) { item in
            Button(item.action, role: .destructive) {
                Task { await apply(item) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { item in
            Text(item.message)
        }
    }

    private func apply(_ confirmation: ConnectionConfirmation) async {
        editor.error = nil
        do {
            switch confirmation {
            case .release(let reservation):
                try await model.session.releaseSharedSetup(reservation)
                await refreshReservations()
            case .disconnect(let connection):
                try await model.removeConnectionCredential(connection)
            case .discard(let pending):
                try await model.discardConnectionSetup(pending.id, phase: pending.phase)
                editor.close()
            }
        } catch { editor.error = error.localizedDescription }
    }

    private func refreshReservations() async {
        do {
            remoteSetups = try await model.session.sharedSetups()
        } catch {
            // The signed helper can be absent before the user opts in.
            remoteSetups = []
        }
    }

    private func setupRecovery(_ pending: ConnectionSetup) -> some View {
        let repair = model.session.repairChoice(for: pending.id)
        let requestingKey =
            pending.definition.kind == .openAIAPI && (pending.phase == .credential || repair == .replaceKey)
        return VStack(alignment: .leading, spacing: 8) {
            Text("Finish setting up \(pending.definition.name)").font(AppStyle.heading)
            if pending.definition.kind == .chatGPTPlan {
                let profile = model.profiles.first { $0.id == pending.definition.accountId }
                MetadataRow("Account", value: profile?.label ?? "Saved ChatGPT account")
            } else {
                MetadataRow("Endpoint", value: pending.definition.endpoint)
            }
            if pending.phase == .credential {
                Text("The credential change was not confirmed. Review before submitting it again.")
            } else if repair == nil {
                Text(
                    pending.definition.kind == .openAIAPI
                        ? "The helper accepted the key. Finish setup checks it and saves the connection."
                        : "The credential step finished. Finish setup checks plan access and saves the connection."
                )
            }
            if requestingKey {
                SettingsFieldRow("API key") {
                    SecureField("API key", text: $editor.recoveryKey).textFieldStyle(.roundedBorder)
                }
            }
            HStack {
                Button(pending.phase == .settings ? "Finish setup" : "Submit again") {
                    editor.continueSetup(
                        pending, requiresKey: pending.phase == .credential, repair: nil, using: model)
                }
                if let repair {
                    Button(repair.title) {
                        editor.continueSetup(
                            pending, requiresKey: requestingKey, repair: repair, using: model)
                    }
                }
                Button("Discard setup…") { confirmation = .discard(pending) }
            }
        }.disabled(managementDisabled || !model.sharedCredentialsConnected)
    }

    private func connectionRow(_ connection: ConnectionDefinition) -> some View {
        let presetCount = model.configuration.presets(using: connection.key).count
        let pending = model.session.pendingSetups.contains { $0.definition.key == connection.key }
        let checks = model.session.checks
        let report = checks.report(connection.key)
        let status = report?.status
        let checking = checks.checkingKeys.contains(connection.key)
        let checkingExplicitly = checks.isCheckingExplicitly(connection.key)
        let problem = report?.error
        let warning = checks.logoutWarning(for: connection)
        let connected = status?.connected == true
        let canManageCredential = connection.kind != .chatGPTPlan || model.allowsExternalServices
        let canCheck =
            model.allowsExternalServices
            && (connected
                || (status == nil && (connection.kind == .openAIAPI || connection.accountId != nil)))
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(connection.name).font(AppStyle.heading)
                if !model.minimumMode {
                    Text(presetCount == 1 ? "1 preset" : "\(presetCount) presets")
                        .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                }
                Spacer()
                Menu {
                    Button("Rename connection") { openManagement(.rename, for: connection) }
                        .disabled(managementDisabled)
                    if presetCount > 0 {
                        Button("Move presets") { openManagement(.move, for: connection) }
                            .disabled(managementDisabled)
                    }
                    if canManageCredential {
                        Button(connection.kind == .chatGPTPlan ? "Sign in" : "Replace key") {
                            editor.open(connection, using: model)
                        }
                    }
                    if connection.kind == .chatGPTPlan && model.allowsExternalServices {
                        Link("Usage", destination: URL(string: "https://chatgpt.com/settings/usage")!)
                    }
                    if canManageCredential {
                        Button(
                            connection.kind == .chatGPTPlan ? "Sign out" : "Remove key", role: .destructive
                        ) {
                            confirmation = .disconnect(connection)
                        }
                    }
                    Button("Delete connection", role: .destructive) {
                        openManagement(.delete, for: connection)
                    }
                    .disabled(managementDisabled)
                } label: {
                    ControlLabel(symbol: .more).frame(width: 28, height: 24)
                }
                .menuStyle(.borderlessButton).fixedSize().controlHint("More for \(connection.name)")
                .disabled(busy || pending || model.configurationLocked)
            }
            HStack {
                let account = identity(connection, status: status)
                if account != connection.name { Text(account).textSelection(.enabled) }
                Text(connection.capabilities.map(\.name).joined(separator: " · ")).foregroundStyle(
                    AppStyle.secondaryText)
                Spacer()
                if checking { ProgressView().controlSize(.small) }
                Text(
                    !model.sharedCredentialsConnected
                        ? "Helper disconnected"
                        : status?.signedIn == false
                            ? "Signed out"
                            : checking
                                ? "Checking…"
                                : problem != nil
                                    ? "Needs attention" : connected ? "Connected" : "Not set up"
                )
                .font(.callout).foregroundStyle(problem != nil ? DesignTokens.danger : .primary)
                if model.sharedCredentialsConnected && canCheck {
                    CommandButton(.refresh, "Check \(connection.name)", caption: "Check") {
                        Task { await model.refreshConnection(connection, intent: .check) }
                    }
                    .disabled(checkingExplicitly || busy)
                } else if model.sharedCredentialsConnected && !connected && canManageCredential {
                    Button(
                        connection.kind == .chatGPTPlan && connection.accountId != nil
                            ? "Sign in" : "Set up"
                    ) {
                        editor.open(connection, using: model)
                    }.disabled(busy)
                }
            }.font(AppStyle.caption)
            if let problem {
                AppNotice(message: problem, tone: .danger)
            }
            if let warning {
                AppNotice(message: warning, tone: .warning)
            }
        }.padding(.vertical, 8)
    }
    private func openManagement(
        _ action: ConnectionManagementView.Action, for connection: ConnectionDefinition
    ) {
        editor.error = nil
        management = (connection, action)
    }
    private func identity(_ connection: ConnectionDefinition, status: ConnectionStatus?) -> String {
        if connection.kind == .chatGPTPlan {
            return status?.identity
                ?? (connection.accountId == nil ? "No account selected" : "Loading account…")
        }
        return connection.endpoint + (status?.keySuffix.map { " · sk-***\($0)" } ?? "")
    }
    private func setupForm(_ draft: ConnectionEditor.Draft) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            if draft.kind == .plan {
                if let registration = draft.registration, registration.accountID == nil {
                    registrationForm(registration.name)
                } else {
                    planForm(draft)
                }
            } else {
                Text(
                    draft.target.map { "Set up \($0.name)" }
                        ?? (draft.kind == .openAIAPI ? "Add OpenAI API" : "Add custom endpoint")
                )
                .font(AppStyle.heading)
                if draft.target == nil { connectionNameField(draft.kind) }
                if draft.kind == .customEndpoint {
                    SettingsFieldRow("Endpoint") {
                        TextField("https://example.com/v1", text: $editor.endpoint).textFieldStyle(
                            .roundedBorder
                        )
                        .disabled(draft.target?.baseUrl != nil)
                    }
                }
                SettingsFieldRow("API key") {
                    SecureField(
                        draft.kind == .customEndpoint ? "Optional for localhost" : "API key",
                        text: $editor.key
                    ).textFieldStyle(.roundedBorder)
                }
                Text(
                    draft.kind == .openAIAPI
                        ? "OpenAI API billing is separate from your ChatGPT plan."
                        : "Uses this endpoint's billing. Keys stay bound to this endpoint."
                )
                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                HStack {
                    saveButton
                    Button("Cancel") { editor.close() }
                }
            }
            if editor.isSigningIn { ProgressView("Waiting for ChatGPT…").controlSize(.small) }
        }
        .frame(maxWidth: 480, alignment: .leading)
        .disabled(busy || editor.isSigningIn || model.configurationLocked)
    }

    private func connectionNameField(_ kind: ConnectionEditor.Kind) -> some View {
        SettingsFieldRow("Connection name") {
            TextField(
                "Connection name", text: $editor.name,
                prompt: Text(kind == .plan ? editor.defaultPlanName(in: model) : "Name")
            )
            .textFieldStyle(.roundedBorder)
        }
    }

    private func planForm(_ draft: ConnectionEditor.Draft) -> some View {
        let target = draft.target
        let registration = draft.registration
        let profiles = editor.eligibleProfiles(in: model)
        let selectedProfile = profiles.first { $0.id == draft.accountID }
        let planReady = selectedProfile?.signedIn == true && selectedProfile?.planEnabled == true
        let needsPlanPermission = selectedProfile?.signedIn == true && selectedProfile?.planEnabled == false
        return VStack(alignment: .leading, spacing: 16) {
            Text(
                registration?.accountID != nil
                    ? "Finish ChatGPT setup" : (target.map { "Set up \($0.name)" } ?? "Add ChatGPT plan")
            ).font(AppStyle.heading)
            if target?.accountId != nil || registration?.accountID != nil {
                MetadataRow("Account", value: selectedProfile?.label ?? "Saved ChatGPT account")
            } else {
                SettingsFieldRow("Account") {
                    Picker(
                        "Account",
                        selection: Binding(
                            get: { editor.draft?.accountID ?? "" },
                            set: { editor.selectAccount($0) }
                        )
                    ) {
                        Text("Choose an account").tag("")
                        ForEach(profiles) { profile in Text(profile.label).tag(profile.id) }
                    }.labelsHidden()
                }
            }
            if target?.accountId == nil && planReady {
                if let name = registration?.name {
                    Toggle("I used \(name) in ChatGPT", isOn: $editor.registrationConfirmed)
                }
                if target == nil { connectionNameField(draft.kind) }
            }
            HStack {
                if target?.accountId == nil && planReady {
                    saveButton
                } else if selectedProfile != nil || target?.accountId != nil {
                    Button(needsPlanPermission ? "Enable plan" : "Sign in") {
                        editor.signIn(using: model)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!model.allowsExternalServices)
                }
                Button("Cancel") { editor.close() }
            }
            if target?.accountId == nil && registration == nil {
                Divider()
                Button("Register app") {
                    editor.prepareRegistration()
                }.disabled(!model.allowsExternalServices)
            }
        }
    }

    private func registrationForm(_ name: String) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Register with ChatGPT").font(AppStyle.heading)
            VStack(alignment: .leading, spacing: 8) {
                Text("Name to paste in ChatGPT").font(AppStyle.caption).foregroundStyle(
                    AppStyle.secondaryText)
                Text(name).font(.body.monospaced()).textSelection(.enabled)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(DesignTokens.subtle, in: RoundedRectangle(cornerRadius: 8))
            Text("ChatGPT starts with Saul. Replace it with the copied name before you approve.")
                .font(.callout).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                CopyButton(
                    text: name, title: "Copy name and open ChatGPT", iconOnly: false,
                    onCopy: { editor.signIn(using: model, suggestedAppName: name) }
                ).disabled(!model.allowsExternalServices)
                CommandButton(.previous, "Back") { editor.discardRegistration() }
            }
        }
    }

    private var saveButton: some View {
        CommandButton(.save, "Save connection") {
            Task { await editor.save(using: model) }
        }.buttonStyle(.borderedProminent)
    }
}
