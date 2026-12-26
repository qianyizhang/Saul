import CryptoKit
import EZAgent
import EZCore
import SaulNativeValues
import SwiftUI

@testable import EZApplication
@testable import EZFixtureSupport

@main enum EZSurfacePreviewEntry {
    @MainActor static func main() {
        guard let flag = CommandLine.arguments.firstIndex(of: "--capture") else {
            EZSurfacePreview.main()
            return
        }
        let application = NSApplication.shared
        application.setActivationPolicy(.accessory)
        let preview = EZSurfacePreview()
        let arguments = Array(CommandLine.arguments.dropFirst(flag + 1))
        Task { await preview.capture(arguments) }
        application.run()
    }
}

private let recoveryConnection = ConnectionDefinition(
    key: "fixture-recovery", name: "Offline custom endpoint", kind: .openAIAPI,
    baseUrl: "https://fixture.example/v1")

// Production surfaces, disposable storage, no auth connection or global shortcut.
private struct EZSurfacePreview: App {
    private let model: AppModel
    private let controller: QuickLookupController
    private let syntheticAttempt: Bool
    private let fixtures = FixtureConnections()

    init() {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("ez-surface-preview-\(UUID())", isDirectory: true)
        let failFirstSave = CommandLine.arguments.contains("--unsaved-attempt")
        syntheticAttempt = failFirstSave || CommandLine.arguments.contains("--actions")
        let execution: AttemptExecution?
        do {
            let writer = HistoryWriter(directory: directory)
            var failedTerminal = false
            execution = AttemptExecution(
                generate: { entry, update in
                    if entry.capability == .draw {
                        if entry.query.contains("[slow]") { try await Task.sleep(for: .seconds(120)) }
                        if entry.query.contains("[fail]") {
                            throw EZError("Synthetic image request failure. Your draft is retained.")
                        }
                        if entry.presetSnapshot?.imageOptions?.outputFormat == "gif" {
                            let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                                .appendingPathComponent("../../../../contracts/fixtures/animation.gif")
                            return .image(try Data(contentsOf: url))
                        }
                        return .image(try previewPNG())
                    }
                    if entry.usesWebSearch {
                        var result = ResponseAccumulator()
                        try result.consume(Data(#"{"type":"response.web_search_call.searching"}"#.utf8))
                        update(result)
                        if entry.query.contains("[slow]") { try await Task.sleep(for: .seconds(120)) }
                        if entry.query.contains("[fail]") {
                            throw EZError("Synthetic search failed. Your draft is retained.")
                        }
                        let text = "The sketch becomes a meme through an image edit. OpenAI documentation"
                        try result.consume(
                            JSONSerialization.data(withJSONObject: [
                                "type": "response.completed",
                                "response": [
                                    "status": "completed",
                                    "output": [
                                        [
                                            "type": "web_search_call", "status": "completed",
                                            "action": ["type": "search"],
                                        ],
                                        [
                                            "type": "message",
                                            "content": [
                                                [
                                                    "type": "output_text", "text": text,
                                                    "annotations": [
                                                        [
                                                            "type": "url_citation",
                                                            "start_index": text.unicodeScalars.count
                                                                - "OpenAI documentation".unicodeScalars.count,
                                                            "end_index": text.unicodeScalars.count,
                                                            "url":
                                                                "https://developers.openai.com/api/docs/guides/image-generation",
                                                            "title": "OpenAI image generation",
                                                        ]
                                                    ],
                                                ]
                                            ],
                                        ],
                                    ],
                                ],
                            ]))
                        return .text(result)
                    }
                    if entry.query.contains("[waiting]") || entry.query.contains("[thinking]")
                        || entry.query.contains("[streaming]")
                    {
                        var sample = ResponseAccumulator()
                        if entry.query.contains("[thinking]") {
                            try sample.consume(
                                Data(
                                    #"{"type":"response.output_item.added","item":{"type":"reasoning"}}"#.utf8
                                ))
                        }
                        if entry.query.contains("[streaming]") {
                            try sample.consume(
                                Data(
                                    #"{"type":"response.output_text.delta","delta":"Serendipity means finding something valuable or pleasant by chance."}"#
                                        .utf8))
                        }
                        update(sample)
                        try await Task.sleep(for: .seconds(120))
                    }
                    if entry.query.contains("[slow]") { try await Task.sleep(for: .seconds(120)) }
                    if entry.query.contains("[fail]") {
                        throw EZError("Synthetic text request failure. Your draft is retained.")
                    }
                    var result = ResponseAccumulator()
                    try result.consume(
                        JSONSerialization.data(withJSONObject: [
                            "type": "response.output_text.delta",
                            "delta":
                                "**Serendipity** /ˌsɛrənˈdɪpəti/ means finding something valuable or pleasant by chance.\n\nThis synthetic answer exercises recovery without network or account access.",
                        ]))
                    try result.consume(
                        JSONSerialization.data(withJSONObject: [
                            "type": "response.completed", "response": ["status": "completed"],
                        ]))
                    update(result)
                    return .text(result)
                },
                append: { entry in
                    if entry.status != "pending", entry.query.contains("[saving]") {
                        try await Task.sleep(for: .seconds(10))
                    }
                    if entry.status != "pending", !failedTerminal, failFirstSave,
                        !entry.query.contains("[saving]")
                    {
                        failedTerminal = true
                        throw EZError("Synthetic final-save failure.")
                    }
                    try await writer.append(entry)
                },
                delete: { try await writer.discard($0) })
        }
        var recoveryKeyAccepted = false
        let model = fixtureModel(
            directory: directory, attemptExecution: execution, connections: fixtures,
            client: .init(
                saveKey: { connection, key, _ in
                    guard connection.key == recoveryConnection.key else {
                        throw EZError("Credential storage is unavailable.")
                    }
                    recoveryKeyAccepted = key == "fixture-repair"
                },
                keyStatus: { connection in
                    guard connection.key == recoveryConnection.key else {
                        throw EZError("Credential status is unavailable.")
                    }
                    return ConnectionStatus(connected: recoveryKeyAccepted, endpoint: connection.endpoint)
                }),
            includesLibrary: true)
        do {
            let storage = try HistoryStore(directory: directory)
            for question in [
                "Recently deleted fixture",
                "Restoring this synthetic lookup preserves its answer and original position",
            ] {
                var entry = HistoryEntry(
                    mode: .ask, query: question, model: "fixture", effort: "", requestedServiceTier: nil)
                entry.status = "completed"
                entry.response = "Only synthetic history is used by this preview."
                try storage.append(entry)
                try storage.delete(entry.recordID)
            }
        } catch { model.error = error.localizedDescription }
        self.model = model
        controller = QuickLookupController(model: model)
    }

    func capture(_ arguments: [String]) async {
        await SurfacePreviewControls(
            model: model, controller: controller, syntheticAttempt: syntheticAttempt, fixtures: fixtures
        ).captureSurfaces(arguments)
    }

    var body: some Scene {
        Window("EZ Surface Preview", id: "main") {
            SurfacePreviewControls(
                model: model, controller: controller, syntheticAttempt: syntheticAttempt, fixtures: fixtures
            )
            .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) {
                _ in
                controller.shutdown()
                model.shutdown()
                try? FileManager.default.removeItem(at: model.directory)
            }
        }.defaultSize(width: 780, height: 640)
    }
}

private struct SurfacePreviewControls: View {
    @ObservedObject var model: AppModel
    @ObservedObject var controller: QuickLookupController
    @Environment(\.openWindow) private var openWindow
    let syntheticAttempt: Bool
    let fixtures: FixtureConnections
    @State private var scenario = "Empty"
    @State private var dark = false
    @State private var reduceMotion = false
    init(
        model: AppModel, controller: QuickLookupController, syntheticAttempt: Bool,
        fixtures: FixtureConnections
    ) {
        self.model = model
        self.controller = controller
        self.syntheticAttempt = syntheticAttempt
        self.fixtures = fixtures
        _scenario = State(
            initialValue: CommandLine.arguments.contains("--connection-recovery")
                ? "Connection recovery"
                : CommandLine.arguments.contains("--meme")
                    ? "Meme blank"
                    : CommandLine.arguments.contains("--actions")
                        ? "Draw" : syntheticAttempt ? "Unsaved" : "Empty")
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Picker("Fixture", selection: $scenario) {
                    ForEach(
                        [
                            "Empty", "Signed out", "Two inputs", "Many inputs", "Answer", "Long query",
                            "Retained draft",
                            "Waiting",
                            "Thinking",
                            "Streaming", "Blocked", "Prose corrections",
                            "No actions", "Selector hitboxes", "Long metadata", "Legacy answer",
                            "Connection recovery",
                            "Draw", "Draw result", "Draw GIF", "Draw waiting", "Draw error",
                            "Research", "Research result", "Research waiting", "Research error",
                            "Meme blank", "Meme", "Meme result", "Meme invalid",
                        ] + (syntheticAttempt ? ["Saving", "Unsaved"] : []), id: \.self
                    ) {
                        Text($0)
                    }
                }
                Toggle("Dark", isOn: $dark)
                Button("Show Quick Lookup") { controller.show() }
                Button("Minimum panel") {
                    controller.show()
                    if let panel = NSApp.windows.first(where: { $0.title == "EZ Quick Lookup" }) {
                        panel.setContentSize(panel.contentMinSize)
                    }
                }
            }.padding(12)
            HStack(spacing: 20) {
                Button("Invoke Quick Lookup") { controller.toggle() }
                Toggle("Min Mode", isOn: $model.minimumMode)
                Toggle("Reduce motion (main preview)", isOn: $reduceMotion)
            }.toggleStyle(.checkbox).font(.caption).padding(.bottom, 6)
            Text(
                syntheticAttempt
                    ? "Disposable synthetic requests · No account or network access"
                    : "Offline fixture · synthetic Write/Draw · no API requests"
            )
            .font(.caption).foregroundStyle(.secondary).padding(.bottom, 8)
            Divider()
            ContentView(model: model, lookup: model.lookup)
                .environment(\.thinkingLightMotionDisabled, reduceMotion)
        }
        .preferredColorScheme(dark ? .dark : .light)
        .onAppear {
            controller.setOpenMain { openWindow(id: "main") }
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        }
        .task(id: scenario) {
            model.lookup.stop()
            await model.waitForPersistence()
            if !Task.isCancelled { await loadFixture(scenario) }
        }
        .onChange(of: dark) { _, value in
            NSApp.appearance = NSAppearance(named: value ? .darkAqua : .aqua)
        }
    }

    func captureSurfaces(_ arguments: [String]) async {
        let status: Int32
        do {
            guard arguments.count == 2,
                ["all", "notebook", "quick-lookup", "settings"].contains(arguments[1])
            else { throw EZError("Use --capture DIRECTORY all|notebook|quick-lookup|settings.") }
            let root = URL(fileURLWithPath: arguments[0], isDirectory: true)
            let surface = arguments[1]
            await model.history.waitForPreparation()
            if surface != "settings" {
                for fixture in ["Empty", "Article draft", "Answer", "Two inputs", "Meme blank"] {
                    await loadFixture(fixture)
                    await model.history.waitForSelection()
                    if fixture == "Answer", model.lookup.selectedEntry?.status != "completed" {
                        throw EZError("The saved answer fixture did not load.")
                    }
                    let name = fixture.lowercased().replacingOccurrences(of: " ", with: "-")
                    if surface == "all" || surface == "notebook" {
                        try await capture(
                            ContentView(model: model, lookup: model.lookup), surface: "notebook", name: name,
                            size: NSSize(width: 960, height: 700), root: root)
                    }
                    if surface == "all" || surface == "quick-lookup" {
                        try await capture(
                            QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                            surface: "quick-lookup", name: name, size: NSSize(width: 440, height: 600),
                            root: root)
                    }
                }
            }
            if surface == "all" || surface == "quick-lookup" {
                model.minimumMode = false
                await loadFixture("Retained draft")
                try await capture(
                    QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                    surface: "quick-lookup", name: "retained-draft-standard-narrow",
                    size: NSSize(width: 420, height: 650), root: root)
                model.minimumMode = true
                await loadFixture("Retained draft")
                try await capture(
                    QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                    surface: "quick-lookup", name: "retained-draft-minimum-narrow",
                    size: NSSize(width: 420, height: 500), root: root)
                model.lookup.editDraft()
                guard model.lookup.lookupView == .editDraft else { throw EZError("Draft editor missing") }
                try await capture(
                    QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                    surface: "quick-lookup", name: "edit-draft-minimum-narrow",
                    size: NSSize(width: 420, height: 500), root: root)
                model.lookup.backToAnswer()
                let retained = model.lookup.inputValues
                controller.newQuery()
                guard model.lookup.canUndoNewQuery, !retained.isEmpty, model.lookup.inputValues.isEmpty
                else { throw EZError("New did not offer recovery for the retained draft.") }
                try await capture(
                    QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                    surface: "quick-lookup", name: "undo-new-minimum-narrow",
                    size: NSSize(width: 420, height: 500), root: root)
                model.lookup.undoNewQuery()
                guard model.lookup.inputValues == retained, !model.lookup.canUndoNewQuery
                else { throw EZError("Undo New did not restore the retained draft once.") }
                if syntheticAttempt { try await captureCurrentResults(root: root) }
            }
            if surface == "all" || surface == "notebook" {
                await loadFixture("Long query")
                await model.history.waitForSelection()
                guard model.lookup.selectedEntry?.status == "completed" else {
                    throw EZError("The long query fixture did not load.")
                }
                try await capture(
                    ContentView(model: model, lookup: model.lookup), surface: "notebook",
                    name: "long-query-narrow", size: NSSize(width: 780, height: 640), root: root,
                    settles: true)
                await loadFixture("Long metadata")
                if let entry = model.lookup.selectedEntry {
                    for page in [AttemptReaderPage.details, .inspect] {
                        try await capture(
                            ScrollView {
                                AttemptReaderView(
                                    model: model, lookup: model.lookup, entry: entry,
                                    page: .constant(page)
                                ) {}
                                .padding(24)
                            },
                            surface: "notebook", name: "reader-\(page.rawValue.lowercased())",
                            size: NSSize(width: 540, height: 650), root: root)
                    }
                }
                try await captureSharedNativeHistory(root: root)
                if let library = model.library {
                    try await capture(
                        RecentlyDeletedView(model: model, library: library), surface: "notebook",
                        name: "recently-deleted", size: NSSize(width: 650, height: 530), root: root,
                        settles: true)
                }
            }
            if surface == "all" || surface == "settings" {
                await loadFixture("Empty")
                let socketHome = URL(fileURLWithPath: "/tmp/ez-preview-" + UUID().uuidString)
                let agent = AgentAccess(model: model, home: socketHome) { _ in }
                model.agents = agent
                defer {
                    agent.close()
                    model.agents = nil
                    try? FileManager.default.removeItem(at: socketHome)
                }
                for section in SettingsSection.allCases {
                    model.settingsSection = section
                    try await capture(
                        SettingsView(model: model), surface: "settings",
                        name: section.rawValue,
                        size: NSSize(width: 900, height: 750), root: root)
                }
                try AgentWire.ensureDirectory(socketHome)
                let invitation =
                    "ez1.codex."
                    + P256.Signing.PrivateKey().publicKey.x963Representation.base64EncodedString()
                try Data(invitation.utf8).write(to: AgentWire.pairingRequest(in: socketHome))
                try await capture(
                    AgentManager(access: agent), surface: "settings", name: "agent-pair",
                    size: NSSize(width: 480, height: 310), root: root, settles: true)
                agent.pair(invitation, allowDrafts: true, requested: true)
                try await capture(
                    AgentManager(access: agent, expanded: [invitation]), surface: "settings",
                    name: "agent-permissions", size: NSSize(width: 550, height: 620), root: root,
                    settles: true)
                model.settingsSection = .preferences
                try await capture(
                    SettingsView(model: model), surface: "settings", name: "agent-access",
                    size: NSSize(width: 900, height: 750), root: root)
                let directory = model.directory.appendingPathComponent("shared-preview")
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let preview = fixtureModel(
                    directory: directory,
                    sharedSettings: SharedPresetsStore(url: directory.appendingPathComponent("settings.json"))
                )
                var configuration = preview.configuration
                configuration.presets[0].name = "Shared model"
                configuration.presets[0].model = "fixture"
                var item = Action(
                    name: "Find claims", presetID: configuration.presets[0].id,
                    systemPrompt: "List the claims in English.", template: "{{text}}")
                item.sharedTarget = .model
                item.includeContext = false
                configuration.actions = [item]
                try preview.saveConfiguration(configuration)
                preview.settingsSection = .models
                var selected = ConfigurationEditor()
                selected.request(.preset(configuration.presets[0]), model: preview)
                try await capture(
                    SettingsView(model: preview, configurationEditor: selected), surface: "settings",
                    name: "preset-editor",
                    size: NSSize(width: 900, height: 750), root: root)
                preview.settingsSection = .actions
                selected.request(.action(item), model: preview)
                try await capture(
                    SettingsView(model: preview, configurationEditor: selected), surface: "settings",
                    name: "shared-action",
                    size: NSSize(width: 900, height: 750), root: root)
                var edits = ConfigurationEditor()
                var copy = configuration.actions[0]
                copy.id = UUID()
                copy.name = "Lookup (Shared)"
                copy.template = "Candidate term: {{fuzzy term}}\nContext: {{fuzzy context}}"
                edits.request(.action(copy), model: preview)
                try await capture(
                    ConfigurationView(model: preview, edits: .constant(edits)), surface: "settings",
                    name: "shared-action-repair", size: NSSize(width: 900, height: 750), root: root,
                    settles: true)
                preview.shutdown()
                model.settingsSection = .preferences
                try await capture(
                    SettingsView(model: model, showsShortcuts: true), surface: "settings", name: "shortcuts",
                    size: NSSize(width: 900, height: 750), root: root)
                model.minimumMode = false
                try model.saveShortcut(.init(key: "1", modifiers: 5), for: .recipe1)
                try await capture(
                    SettingsView(model: model, showsShortcuts: true), surface: "settings",
                    name: "shortcuts-standard-overridden",
                    size: NSSize(width: 900, height: 750), root: root)
            }
            if CommandLine.arguments.contains("--connection-recovery"), surface != "notebook",
                surface != "quick-lookup"
            {
                try await seedConnectionRecovery()
                model.settingsSection = .connections
                try await capture(
                    SettingsView(model: model), surface: "settings", name: "connection-recovery",
                    size: NSSize(width: 900, height: 750), root: root)
                let setup = try recoverySetup()
                try await model.repairConnectionSetup(setup.id, choice: .replaceKey, key: "fixture-repair")
                guard model.configuration.connections.contains(recoveryConnection),
                    !model.session.pendingSetups.contains(where: { $0.id == setup.id })
                else { throw EZError("The synthetic connection was not recovered.") }
            }
            status = 0
        } catch {
            FileHandle.standardError.write(Data("EZ capture failed: \(error.localizedDescription)\n".utf8))
            status = 1
        }
        controller.shutdown()
        model.shutdown()
        try? FileManager.default.removeItem(at: model.directory)
        exit(status)
    }

    private func captureCurrentResults(root: URL) async throws {
        model.minimumMode = false
        for scenario in ["Unsaved", "Streaming"] {
            await loadFixture(scenario)
            let expected = scenario == "Unsaved" ? "unsaved" : "pending"
            let clock = ContinuousClock()
            let deadline = clock.now + .seconds(3)
            while (model.lookup.selectedEntry?.status != expected
                || model.lookup.selectedEntry?.response.isEmpty != false) && clock.now < deadline
            {
                try await Task.sleep(for: .milliseconds(20))
            }
            guard let entry = model.lookup.selectedEntry, entry.status == expected, !entry.response.isEmpty
            else {
                throw EZError("The \(scenario.lowercased()) preview did not reach its expected result.")
            }
            guard model.lookup.lookupView == .read else {
                throw EZError("The \(scenario.lowercased()) preview did not open for reading.")
            }
            try await capture(
                QuickLookupView(model: model, lookup: model.lookup, controller: controller),
                surface: "quick-lookup", name: "current-\(scenario.lowercased())-standard-narrow",
                size: NSSize(width: 420, height: 650), root: root)
            if model.lookup.busy {
                model.lookup.stop()
                await model.lookup.waitForPersistence()
            }
        }
        model.minimumMode = true
    }

    /// The same recorded facts as Saul's native Library row fixture.
    private func captureSharedNativeHistory(root: URL) async throws {
        var entry = HistoryEntry(
            mode: .ask, query: "Frozen native prompt", model: "native-model",
            effort: "low", requestedServiceTier: nil)
        entry.id = UUID(uuidString: "11111111-2222-3333-4444-555555555555")!
        entry.createdAt = Date(timeIntervalSince1970: 1_793_750_400)
        entry.instructions = "Frozen native instructions"
        entry.response = "Shared native answer 你好"
        entry.status = "completed"
        entry.inputValues = ["text": "Shared native input"]
        if let preset = model.lookup.currentPreset {
            entry.actionSnapshot = Action(
                id: UUID(uuidString: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")!,
                name: "Native action", presetID: preset.id, template: "{{text}}")
        }
        model.history.show([entry])
        model.lookup.selection = entry.id
        for page in AttemptReaderPage.allCases {
            try await capture(
                ScrollView {
                    AttemptReaderView(
                        model: model, lookup: model.lookup, entry: entry, page: .constant(page)
                    ) {
                        CopyButton(text: entry.citedResponse, title: "Copy answer")
                    }.padding(24)
                },
                surface: "notebook", name: "shared-native-\(page.rawValue.lowercased())",
                size: NSSize(width: 540, height: 520), root: root)
        }
    }

    private func capture(
        _ view: some View, surface: String, name: String, size: NSSize, root: URL, settles: Bool = false
    ) async throws {
        let directory = root.appendingPathComponent(surface, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let bounds = NSRect(origin: .zero, size: size)
        let previousAppearance = NSApp.appearance
        defer { NSApp.appearance = previousAppearance }
        for (theme, scheme) in [("light", ColorScheme.light), ("dark", .dark)] {
            NSApp.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
            let host = NSHostingView(
                rootView:
                    view
                    .frame(width: size.width, height: size.height)
                    .background(Color(nsColor: .windowBackgroundColor))
                    .environment(\.iconFirst, model.minimumMode)
                    .environment(\.colorScheme, scheme))
            let window = BackgroundWindow(bounds: bounds)
            window.appearance = NSApp.appearance
            host.appearance = window.appearance
            window.contentView = host
            defer { window.close() }
            if settles {
                window.orderBack(nil)
                try await Task.sleep(for: .milliseconds(180))
            }
            host.layoutSubtreeIfNeeded()
            guard let bitmap = host.bitmapImageRepForCachingDisplay(in: bounds) else {
                throw EZError("Cannot allocate a bitmap for \(surface) / \(name).")
            }
            host.cacheDisplay(in: bounds, to: bitmap)
            guard let data = bitmap.representation(using: .png, properties: [:]) else {
                throw EZError("Cannot encode \(surface) / \(name).")
            }
            try data.write(to: directory.appendingPathComponent("\(name)-\(theme).png"), options: .atomic)
        }
    }

    private func recoverySetup() throws -> ConnectionSetup {
        guard let setup = model.session.pendingSetups.first(where: { $0.definition == recoveryConnection }),
            model.session.repairChoice(for: setup.id) == .replaceKey
        else { throw EZError("The synthetic connection does not have a repairable setup.") }
        return setup
    }

    private func seedConnectionRecovery() async throws {
        guard !model.session.pendingSetups.contains(where: { $0.definition == recoveryConnection })
        else {
            _ = try recoverySetup()
            return
        }
        do {
            try await model.saveConnection(recoveryConnection, previous: nil, key: "fixture-initial")
        } catch {
            if (try? recoverySetup()) != nil { return }
            throw error
        }
        throw EZError("The synthetic credential unexpectedly passed verification.")
    }

    private func loadFixture(_ scenario: String) async {
        model.lookup.newQuery()
        model.storageWarning = nil
        model.error = nil
        model.search = ""
        fixtures.models.removeAll { $0.id == "fixture-luna" }
        fixtures.models.append(
            ConnectionModel(
                id: "fixture-luna", name: "Luna (offline fixture)", capabilities: [.write],
                efforts: ["medium", "high"],
                fastTier: "priority"))
        fixtures.planConnected = scenario != "Signed out"
        var config = Configuration.starters(model: "fixture-luna", effort: "medium", fast: true)
        config.bindFixtureAccount()
        config.presets[0].name = "lit"
        // Keep preview choices focused on the capabilities used by this scene.
        if !scenario.hasPrefix("Meme") && !scenario.hasPrefix("Research") {
            config.actions.removeAll {
                $0.webSearch || $0.imageInput != nil
                    || ($0.capability == .draw && !scenario.hasPrefix("Draw"))
            }
            let used = Set(config.actions.map(\.presetID))
            config.presets.removeAll { !used.contains($0.id) }
        }
        config.presets.insert(
            ModelPreset(name: "steady", model: "fixture-luna", effort: "high", fast: false), at: 1)
        if scenario == "Article draft" {
            config.actions[0] = Action(
                name: "Article check", presetID: config.presets[0].id,
                systemPrompt: "List the claims in English.", template: "{{text}}")
        }
        if scenario == "Selector hitboxes" {
            config.actions[0].name = "A deliberately long action title for checking the full selector hitbox"
            config.actions[1].name = "S"
            config.presets[0].name =
                "A deliberately long retired preset name for checking unavailable choices"
            config.presets[0].model = "fixture-retired"
            config.presets[1].name = "S"
            config.presets.append(
                ModelPreset(
                    name: "Speech preview", model: "fixture-audio", effort: "", fast: false,
                    connectionKey: "openai-api", capability: .speak, speechOptions: SpeechOptions()))
        }
        if scenario == "Many inputs" {
            config.actions.append(
                Action(
                    name: "Long form", presetID: config.presets[0].id,
                    template: (1...8).map { "{{Input \($0)}}" }.joined(separator: "\n")))
        }
        // Production starters await model discovery. Supply offline IDs before making synthetic requests.
        for index in config.presets.indices where config.presets[index].model.isEmpty {
            config.presets[index].model =
                config.presets[index].capability == .draw ? "gpt-image-2.6-fixture" : "fixture-luna"
        }
        if scenario == "No actions" { config.actions = [] }
        do { try model.saveConfiguration(config) } catch { model.error = error.localizedDescription }
        for connection in config.connections {
            await model.session.checks.refresh(connection, intent: .check)
        }
        guard !Task.isCancelled else { return }
        let action: Action?
        if scenario.hasPrefix("Meme") {
            action = config.actions.first { $0.imageInput != nil }
        } else if scenario.hasPrefix("Research") {
            action = config.actions.first { $0.webSearch }
        } else if scenario.hasPrefix("Draw") {
            action = config.actions.first { $0.capability == .draw }
        } else if scenario == "Two inputs" {
            action = config.actions[3]
        } else if scenario == "Many inputs" {
            action = config.actions.last
        } else {
            action = config.actions.first
        }
        model.lookup.chooseAction(action?.id)
        model.history.show([])
        if scenario.hasPrefix("Meme") {
            model.lookup.query = "Make this a Monday meme. Caption: already?"
            if scenario == "Meme invalid" {
                model.lookup.attachImage(data: Data("invalid".utf8), name: "bad.png")
            } else if scenario != "Meme blank", let png = try? previewPNG() {
                model.lookup.attachImage(data: png, name: "sketch.png")
            }
            if scenario == "Meme result" { model.lookup.send() }
        }
        if scenario.hasPrefix("Research") {
            model.lookup.query = "How does sketch-to-meme work?"
            if scenario == "Research waiting" { model.lookup.query += " [slow]" }
            if scenario == "Research error" { model.lookup.query += " [fail]" }
            if scenario != "Research" { model.lookup.send() }
        }
        if scenario.hasPrefix("Draw") {
            if scenario == "Draw GIF" { model.lookup.chooseOutputFormat("gif") }
            model.lookup.query = "A tree shares nutrients through its roots and fungi."
            if scenario == "Draw waiting" { model.lookup.query += " [slow]" }
            if scenario == "Draw error" { model.lookup.query += " [fail]" }
            if scenario != "Draw" { model.lookup.send() }
        }
        if [
            "Answer", "Retained draft", "Waiting", "Thinking", "Streaming", "Blocked", "Long metadata",
            "Legacy answer",
        ]
        .contains(scenario) {
            model.lookup.query = "Serendipity"
        }
        if scenario == "Article draft" {
            model.lookup.query =
                "Technical Debt Quadrant\n14 October 2009\n"
                + String(repeating: "A team weighs the cost of changing its design.\n", count: 100)
                + "End of the article."
        }
        if scenario == "Long query" {
            model.lookup.query = """
                I found a book I loved while searching for something else. Can you explain how this is an example of serendipity, and how it differs from an ordinary coincidence?

                Use a second example from everyday life. In that example, describe what the person originally intended to do, what they unexpectedly found, and why the discovery mattered.

                End with a one-sentence definition I can share with a friend.
                """
        }
        if ["Waiting", "Thinking", "Streaming"].contains(scenario) {
            model.lookup.query = "Serendipity [\(scenario.lowercased())]"
            model.lookup.send()
        }
        if ["Answer", "Long query", "Retained draft", "Blocked", "Long metadata", "Legacy answer"]
            .contains(scenario),
            let action,
            let preset = model.lookup.currentPreset
        {
            if var entry = try? action.prepare(
                values: model.lookup.inputValues, preset: preset,
                models: model.session.modelsForPreset(preset),
                provider: .chatGPTPlan)
            {
                entry.response =
                    "**Serendipity** /ˌsɛrənˈdɪpəti/ means finding something valuable or pleasant by chance.\n\nExample: finding a book you love while searching for something else."
                entry.status = "completed"
                entry.actualServiceTier = "default"
                entry.metrics = ResponseMetrics(
                    inputTokens: 128, reasoningTokens: 256, outputTokens: 320,
                    timeToFirstTokenSeconds: 0.82, durationSeconds: 4.2)
                if scenario == "Long metadata" {
                    entry.model = "fixture-model-with-a-deliberately-long-identifier-for-wrapping"
                    entry.presetSnapshot?.name =
                        "A deliberately long saved preset name for detailed translation"
                }
                if scenario == "Legacy answer" {
                    entry.presetSnapshot = nil
                    entry.metrics = nil
                    entry.actualServiceTier = nil
                }
                model.lookup.query =
                    scenario == "Retained draft" ? "An unrelated question I have not run yet." : ""
                model.history.show([entry])
                model.lookup.selection = entry.id
            }
        }
        if scenario == "Prose corrections" {
            var entry = HistoryEntry(
                mode: .spelling,
                query: """
                    our comunity garden opens on saturday.
                    please brings a small shovel and some water, we has extra gloves for everyone.

                    first, meet by the wooden gate so the organiser can explain the planting plan.

                    - label each row befor planting the seeds
                    - the new watering schedule should posted imediately
                    """,
                model: "fixture-luna", effort: "medium", requestedServiceTier: nil)
            entry.response = """
                Our community garden opens on Saturday.
                Please bring a small shovel and some water. We have extra gloves for everyone.

                First, meet by the wooden gate so the organizer can explain the planting plan.

                - Label each row before planting the seeds.
                - The new watering schedule should be posted immediately.

                Changes: Fixed spelling, agreement, capitalization, and punctuation.
                """
            entry.status = "completed"
            model.history.show([entry])
            model.lookup.selection = entry.id
        }
        if scenario == "Blocked" {
            fixtures.models.removeAll { $0.id == "fixture-luna" }
            model.error =
                "The selected preset is unavailable. Open Configuration to choose a supported model."
            model.storageWarning = "Answer could not be saved. Copy it before quitting."
        }
        if scenario == "Connection recovery" {
            do { try await seedConnectionRecovery() } catch { model.error = error.localizedDescription }
            model.settingsSection = .connections
            model.showSettings = true
        }
        if scenario == "Saving" {
            model.lookup.query = "Serendipity [saving]"
            model.lookup.send()
        }
        if scenario == "Unsaved" {
            model.lookup.query = "Serendipity"
            model.lookup.send()
        }
    }
}

@MainActor private func previewPNG() throws -> Data {
    let image = NSImage(size: NSSize(width: 720, height: 460), flipped: false) { bounds in
        NSColor(calibratedRed: 0.95, green: 0.96, blue: 0.92, alpha: 1).setFill()
        bounds.fill()
        NSColor(calibratedRed: 0.16, green: 0.43, blue: 0.35, alpha: 1).setFill()
        NSBezierPath(ovalIn: NSRect(x: 210, y: 135, width: 300, height: 240)).fill()
        NSColor(calibratedRed: 0.55, green: 0.37, blue: 0.22, alpha: 1).setFill()
        NSRect(x: 345, y: 50, width: 30, height: 180).fill()
        return true
    }
    guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
        let png = bitmap.representation(using: .png, properties: [:])
    else { throw EZError("Cannot create fixture PNG.") }
    return png
}
