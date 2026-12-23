import Foundation
import SaulNativeValues

public struct Action: Codable, Equatable, Identifiable, Sendable {
    public var id: UUID
    public var name: String
    public var presetID: UUID
    public var systemPrompt: String
    public var template: String
    public var legacyMode: QueryMode?
    public var capability: ActionCapability
    public var webSearch: Bool
    public var imageInput: String?
    public var sharedTarget: SharedAction.Target.Kind?
    public var includeContext: Bool?

    public init(
        id: UUID = UUID(), name: String, presetID: UUID, systemPrompt: String = "", template: String,
        legacyMode: QueryMode? = nil,
        capability: ActionCapability = .write, webSearch: Bool = false, imageInput: String? = nil
    ) {
        self.id = id
        self.name = name
        self.presetID = presetID
        self.systemPrompt = systemPrompt
        self.template = template
        self.legacyMode = legacyMode
        self.capability = capability
        self.webSearch = webSearch
        self.imageInput = imageInput
    }

    private enum CodingKeys: String, CodingKey {
        case id, name, presetID, systemPrompt, template, legacyMode, capability, webSearch, imageInput,
            sharedTarget, includeContext
    }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        presetID = try c.decode(UUID.self, forKey: .presetID)
        systemPrompt = try c.decodeIfPresent(String.self, forKey: .systemPrompt) ?? ""
        template = try c.decode(String.self, forKey: .template)
        legacyMode = try c.decodeIfPresent(QueryMode.self, forKey: .legacyMode)
        capability = try c.decodeIfPresent(ActionCapability.self, forKey: .capability) ?? .write
        webSearch = try c.decodeIfPresent(Bool.self, forKey: .webSearch) ?? false
        imageInput = try c.decodeIfPresent(String.self, forKey: .imageInput)
        sharedTarget = try c.decodeIfPresent(SharedAction.Target.Kind.self, forKey: .sharedTarget)
        includeContext = try c.decodeIfPresent(Bool.self, forKey: .includeContext)
    }

    public var symbol: String { Self.symbol(capability: capability, legacyMode: legacyMode) }

    public func inputLabel(_ field: String) -> String {
        guard field == "text", legacyMode == .dictionary, template == "{{text}}" else { return field }
        return "Word or phrase"
    }

    static func symbol(capability: ActionCapability, legacyMode: QueryMode?) -> String {
        capability == .draw ? "photo" : legacyMode?.symbol ?? "text.badge.plus"
    }

    public func validatedTemplate() throws -> PromptTemplate {
        let parsed = try PromptTemplate(template)
        if sharedTarget != nil && parsed.fields != ["text"] {
            throw EZError(
                "Shared Actions accept only {{text}}. Replace the other fields or keep this Action local.")
        }
        return parsed
    }

    @discardableResult public func validateInputs() throws -> PromptTemplate {
        guard systemPrompt.utf8.count <= 32_768 else {
            throw EZError("System prompt is too large (32 KB maximum).")
        }
        if sharedTarget != nil {
            guard capability == .write, !webSearch, imageInput == nil, legacyMode == nil,
                name.utf16.count <= 80
            else { throw EZError("Shared Actions use Write and {{text}} only. Keep other Actions local.") }
        }
        if webSearch && capability != .write { throw EZError("Web search requires Write.") }
        if let imageInput {
            guard capability == .draw, !imageInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                imageInput.count <= 80
            else { throw EZError("Name the image input on a Draw action (up to 80 characters).") }
        }
        return try validatedTemplate()
    }

    public func prepare(
        values: [String: String], preset: ModelPreset, models: [ConnectionModel],
        provider: GenerationProviderID,
        image: ImageAttachment? = nil
    ) throws
        -> HistoryEntry
    {
        try compile(values: values, preset: preset, models: models, provider: provider).freeze(image: image)
    }

    public struct Compiled {
        fileprivate let action: Action
        fileprivate let preset: ModelPreset
        fileprivate let values: [String: String]
        fileprivate let prompt: String
        fileprivate let tier: String?

        public func freeze(image: ImageAttachment?) throws -> HistoryEntry {
            var source: ImageAttachment?
            if action.imageInput != nil {
                guard let image else { throw EZError("Attach an image before running.") }
                _ = try image.validatedData()
                source = image
            }
            var entry = HistoryEntry(
                mode: action.legacyMode ?? .ask, query: prompt, model: preset.model,
                effort: preset.effort, requestedServiceTier: tier)
            entry.actionSnapshot = action
            entry.presetSnapshot = preset
            entry.inputValues = values
            entry.instructions = action.capability == .write ? action.systemPrompt : ""
            entry.inputImage = source
            return entry
        }
    }

    public func compile(
        values: [String: String], preset: ModelPreset, models: [ConnectionModel],
        provider: GenerationProviderID
    ) throws -> Compiled {
        if sharedTarget == .agent { throw EZError("Agent execution is unavailable.") }
        let parsed = try validateInputs()
        if webSearch && provider == .chatGPTPlan {
            throw EZError("Web search needs an OpenAI API Write preset.")
        }
        guard capability == preset.capability else {
            throw EZError("Choose a \(capability.name) preset for this action.")
        }
        if let message = preset.availabilityError(in: models, provider: provider) { throw EZError(message) }
        let prompt = try parsed.render(values, fieldLabel: inputLabel(_:))
        if capability == .draw {
            let options = preset.imageOptions ?? ImageOptions()
            if options.outputFormat == "gif" && imageInput != nil {
                throw EZError("GIF output is unavailable for image edits. Choose PNG.")
            }
            try ImageGenerationRequest(
                prompt: prompt, model: preset.model, size: options.size,
                quality: options.quality, outputFormat: options.outputFormat
            ).validate()
        }
        let tier =
            preset.capability == .write && preset.fast
            ? (provider == .chatGPTPlan ? models.first { $0.id == preset.model }?.fastTier : "priority")
            : nil
        return Compiled(action: self, preset: preset, values: values, prompt: prompt, tier: tier)
    }
}

/// A small literal template language. Input values are inserted once, never parsed again.
public struct PromptTemplate {
    private enum Part {
        case text(String)
        case field(String)
    }
    private var parts: [Part] = []
    public private(set) var fields: [String] = []

    public init(_ source: String) throws {
        guard source.utf8.count <= 32_768 else {
            throw EZError("Prompt template is too large (32 KB maximum).")
        }
        guard !source.contains("{%"), !source.contains("%}") else {
            throw EZError(
                "Use {{field name}} only; template expressions and control blocks are not supported.")
        }
        var rest = source[...]
        while let open = rest.range(of: "{{") {
            let literal = String(rest[..<open.lowerBound])
            guard !literal.contains("}}") else { throw EZError("Unmatched }} in prompt template.") }
            parts.append(.text(literal))
            guard let close = rest[open.upperBound...].range(of: "}}") else {
                throw EZError("Close each input field with }}.")
            }
            let name = String(rest[open.upperBound..<close.lowerBound]).trimmingCharacters(
                in: .whitespacesAndNewlines)
            let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: " _-"))
            guard !name.isEmpty, name.count <= 80, name.unicodeScalars.allSatisfy({ allowed.contains($0) })
            else {
                throw EZError(
                    "Field names use letters, numbers, spaces, underscores, or hyphens; expressions are not supported."
                )
            }
            parts.append(.field(name))
            if !fields.contains(name) { fields.append(name) }
            rest = rest[close.upperBound...]
        }
        guard !rest.contains("}}") else { throw EZError("Unmatched }} in prompt template.") }
        parts.append(.text(String(rest)))
        guard !fields.isEmpty else { throw EZError("Include at least one input, such as {{text}}.") }
        guard fields.count <= 16 else { throw EZError("Use at most 16 input fields in an action.") }
    }

    public func render(_ values: [String: String], fieldLabel: (String) -> String = { $0 }) throws -> String {
        for field in fields {
            guard let value = values[field], !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            else {
                throw EZError("Enter a value for ‘\(fieldLabel(field))’ before running.")
            }
        }
        return parts.map { part in
            switch part {
            case .text(let text): return text
            case .field(let name): return values[name]!
            }
        }.joined()
    }
}

public struct Configuration: Codable, Equatable {
    private static let originalLookupInstructions =
        "Identify the intended term from the candidate and context. Correct any confusion with a related term."
    private static let lookupInstructions =
        originalLookupInstructions
        + " Include pronunciation for the intended English term when useful."
        + QueryMode.pronunciationFormat
    private static let lookupInput = "Candidate term: {{fuzzy term}}\nContext: {{fuzzy context}}"
    public var schemaVersion = 1
    public var sharedPresetRevision: Int?
    public var presets: [ModelPreset]
    public var actions: [Action]
    public var unassignedStarterID: UUID?
    public var connections: [ConnectionDefinition] = ConnectionDefinition.defaults
    public var actionTypesVersion: Int?

    // Existing persisted keys are migration contracts, not UI vocabulary.
    private enum CodingKeys: String, CodingKey {
        case schemaVersion, sharedPresetRevision, presets, unassignedStarterID, connections,
            actionTypesVersion
        case actions = "recipes"
    }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        schemaVersion = try c.decode(Int.self, forKey: .schemaVersion)
        sharedPresetRevision = try c.decodeIfPresent(Int.self, forKey: .sharedPresetRevision)
        presets = try c.decodeIfPresent([ModelPreset].self, forKey: .presets) ?? []
        actions = try c.decode([Action].self, forKey: .actions)
        unassignedStarterID = try c.decodeIfPresent(UUID.self, forKey: .unassignedStarterID)
        connections =
            try c.decodeIfPresent([ConnectionDefinition].self, forKey: .connections)
            ?? ConnectionDefinition.defaults
        actionTypesVersion = try c.decodeIfPresent(Int.self, forKey: .actionTypesVersion)
    }

    public init(presets: [ModelPreset] = [], actions: [Action] = []) {
        self.presets = presets
        self.actions = actions
    }

    public static func starters(model: String, effort: String, fast: Bool) -> Configuration {
        let preset = ModelPreset(name: "Current", model: model, effort: effort, fast: fast)
        var actions = QueryMode.allCases.map { mode in
            Action(
                name: mode.rawValue, presetID: preset.id, systemPrompt: mode.starterInstruction,
                template: "{{text}}", legacyMode: mode)
        }
        actions.append(
            Action(
                name: "Lookup", presetID: preset.id,
                systemPrompt: Self.lookupInstructions, template: Self.lookupInput
            ))
        var result = Configuration(presets: [preset], actions: actions)
        if model.isEmpty { result.unassignedStarterID = preset.id }
        return result
    }

    /// Match both the original combined templates and unchanged split prompts.
    public mutating func updateStarterPrompts() {
        for index in actions.indices
        where actions[index].capability == .write && actions[index].sharedTarget == nil {
            let action = actions[index]
            if !action.systemPrompt.isEmpty {
                guard !action.webSearch else { continue }
                if let mode = action.legacyMode, action.template == "{{text}}",
                    action.systemPrompt == mode.instruction
                {
                    actions[index].systemPrompt = mode.starterInstruction
                } else if action.template == Self.lookupInput,
                    action.systemPrompt == Self.originalLookupInstructions
                {
                    actions[index].systemPrompt = Self.lookupInstructions
                }
            } else if let mode = action.legacyMode,
                [mode.instruction, mode.starterInstruction].contains(where: {
                    action.template == $0 + "\n\n{{text}}"
                })
            {
                actions[index].systemPrompt = mode.starterInstruction
                actions[index].template = "{{text}}"
            } else if action.template
                == "I am looking for {{fuzzy term}} for describing {{fuzzy context}}. Please help me find the term, or I might be mistaking it for another adjacent term; then correct me."
            {
                actions[index].systemPrompt = Self.lookupInstructions
                actions[index].template = Self.lookupInput
            } else if action.webSearch, action.template == Self.researchInstructions + "\n\n{{Question}}" {
                actions[index].systemPrompt = Self.researchInstructions
                actions[index].template = "{{Question}}"
            }
        }
    }

    public func validate() throws {
        try ConnectionDefinition.validate(connections)
        guard schemaVersion == 1 else {
            throw EZError("Unsupported configuration version. Original file is preserved.")
        }
        func checkNames(_ names: [String]) throws {
            let normalized = names.map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
            guard normalized.allSatisfy({ !$0.isEmpty }), Set(normalized).count == normalized.count else {
                throw EZError("Names must be nonempty and unique within each section.")
            }
        }
        try checkNames(presets.map(\.name))
        try checkNames(actions.filter { $0.sharedTarget == nil }.map(\.name))
        try checkNames(actions.filter { $0.sharedTarget != nil }.map(\.name))
        guard Set(presets.map(\.id)).count == presets.count, Set(actions.map(\.id)).count == actions.count
        else {
            throw EZError("Duplicate configuration IDs. Original file is preserved.")
        }
        for action in actions {
            if action.sharedTarget != nil && sharedPresetRevision == nil {
                throw EZError("Reload shared settings before editing shared Actions.")
            }
            guard sharedPresetRevision != nil || presets.contains(where: { $0.id == action.presetID }) else {
                throw EZError("Action ‘\(action.name)’ needs an existing default preset.")
            }
            try action.validateInputs()
        }
        for preset in presets {
            guard preset.connectionKey.range(of: "^[a-z][a-z0-9-]{0,63}$", options: .regularExpression) != nil
            else { throw EZError("Invalid preset connection key.") }
            if let image = preset.imageOptions { try image.validate() }
            if let speech = preset.speechOptions { try speech.validate() }
        }
    }

    @discardableResult public mutating func addIllustration() -> Bool {
        let actionID = UUID(uuidString: "8BE72259-67B7-4DCF-8F8D-88E5B68F23CB")!
        guard !actions.contains(where: { $0.id == actionID }) else { return false }
        let preset = ModelPreset(
            id: UUID(uuidString: "C14B29F3-3EC2-4EFC-8BED-E05531AEF2CB")!,
            name: uniqueName("Illustration", in: presets.map(\.name)), model: "",
            effort: "", fast: false,
            connectionKey: "openai-api", capability: .draw, imageOptions: ImageOptions())
        if !presets.contains(where: { $0.id == preset.id }) { presets.append(preset) }
        actions.append(
            Action(
                id: actionID, name: uniqueName("Illustration", in: actions.map(\.name)),
                presetID: preset.id,
                template: "Create a clear illustration of the following context:\n\n{{context}}",
                capability: .draw))
        return true
    }
    public static let makeMemeActionID = UUID(uuidString: "8ED3A908-D0BF-4FB8-8A61-86549BE9ED49")!
    private static let researchInstructions =
        "Search the web to answer the following question. Answer directly in the user's language, cite sources inline, and state material uncertainty."

    /// Versioned seeding belongs to configuration; removed starters stay removed.
    @discardableResult public mutating func addSearchAndMeme() -> Bool {
        guard (actionTypesVersion ?? 0) < 2 else { return false }
        if actionTypesVersion == nil { addIllustration() }
        let researchID = UUID(uuidString: "2C033F95-23BE-487B-A133-CC97898568C1")!
        let researchPreset = ModelPreset(
            id: UUID(uuidString: "D036EAF4-2134-4AF6-A755-0742AE678352")!,
            name: uniqueName("Research", in: presets.map(\.name)), model: "",
            effort: "", fast: false, connectionKey: "openai-api")
        if !presets.contains(where: { $0.id == researchPreset.id }) { presets.append(researchPreset) }
        if !actions.contains(where: { $0.id == researchID }) {
            actions.append(
                Action(
                    id: researchID, name: uniqueName("Research", in: actions.map(\.name)),
                    presetID: researchPreset.id,
                    systemPrompt: Self.researchInstructions, template: "{{Question}}",
                    webSearch: true))
        }
        let memeID = Self.makeMemeActionID
        let memePreset = ModelPreset(
            id: UUID(uuidString: "8F092456-F150-4B43-B9FB-D58345429826")!,
            name: uniqueName("Make meme", in: presets.map(\.name)), model: "",
            effort: "", fast: false, connectionKey: "openai-api", capability: .draw,
            imageOptions: ImageOptions())
        if !presets.contains(where: { $0.id == memePreset.id }) { presets.append(memePreset) }
        if !actions.contains(where: { $0.id == memeID }) {
            actions.append(
                Action(
                    id: memeID, name: uniqueName("Make meme", in: actions.map(\.name)),
                    presetID: memePreset.id,
                    template:
                        "Turn the supplied sketch into a meme. Preserve its recognizable subjects and composition. Follow these instructions, using any quoted caption exactly:\n\n{{Instructions}}",
                    capability: .draw, imageInput: "Sketch"))
        }
        actionTypesVersion = 2
        return true
    }

    private func uniqueName(_ proposed: String, in names: [String]) -> String {
        var name = proposed
        var suffix = 2
        while names.contains(where: { $0.lowercased() == name.lowercased() }) {
            name = "\(proposed) (\(suffix))"
            suffix += 1
        }
        return name
    }
}
