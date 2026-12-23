import EZAgent
import SwiftUI

extension Grant {
    fileprivate var title: String {
        switch self {
        case .settings: "Read settings and prompts"
        case .editSettings: "Edit EZ Actions"
        case .editSharedActions: "Edit shared Actions (EZ and Saul)"
        case .draft: "Read the current draft"
        case .prepareDraft: "Prepare drafts"
        case .runActions: "Send drafts to a model and save results (charges may apply)"
        case .showWindow: "Show EZ windows"
        case .library: "Read Library on this Mac (EZ and Saul)"
        case .organizeLibrary: "Bookmark, delete and restore Library entries"
        }
    }
}

struct AgentAccessView: View {
    @ObservedObject var access: AgentAccess
    @State private var managing = false
    var body: some View {
        HStack {
            Text("Agent access")
            Spacer()
            Text(
                access.error != nil
                    ? "Check access"
                    : access.listening
                        ? access.entries.filter(\.enabled).map(\.name).joined(separator: ", ")
                            + " · Listening" : "Off"
            ).lineLimit(1).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            Button(access.entries.isEmpty ? "Connect…" : "Manage…") { managing = true }
        }.sheet(isPresented: $managing) { AgentManager(access: access) }
    }
}

struct AgentManager: View {
    @ObservedObject var access: AgentAccess
    @Environment(\.dismiss) private var dismiss
    @State private var invite: String?
    @State private var manual = ""
    @State private var adding = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Agent access").font(AppStyle.heading)
                Spacer()
                Button("Done") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            if let message = access.error { Text(message).foregroundStyle(DesignTokens.warning) }
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(access.entries) { entry in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Toggle(
                                    entry.name,
                                    isOn: Binding(get: { entry.enabled }, set: { _ in access.toggle(entry) })
                                ).toggleStyle(.switch)
                                Spacer()
                                Text(
                                    !entry.enabled
                                        ? "Paused"
                                        : entry.grants.isEmpty
                                            ? "Paired only"
                                            : entry.grants == AgentAccess.draftGrants ? "Drafts" : "Custom"
                                ).font(AppStyle.caption)
                            }
                            if let activity = access.activity[entry.code] {
                                Text(activity).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                            }
                            DisclosureGroup("Customize") {
                                VStack(alignment: .leading, spacing: 8) {
                                    ForEach(Grant.allCases, id: \.self) { grant in
                                        if grant.parent.map({ entry.grants.contains($0) }) ?? true {
                                            Toggle(
                                                grant.title,
                                                isOn: Binding(
                                                    get: { entry.grants.contains(grant) },
                                                    set: { _ in access.toggle(entry, grant) })
                                            ).toggleStyle(.checkbox).padding(
                                                .leading, grant.parent == nil ? 0 : 16
                                            ).disabled(!entry.enabled)
                                        }
                                    }
                                    Button("Revoke", role: .destructive) { access.revoke(entry) }
                                }.padding(.top, 8)
                            }
                        }
                        Divider()
                    }
                    if access.entries.isEmpty || adding || invite != nil {
                        if let invite {
                            confirmation(invite, requested: true)
                        } else {
                            Text("Ask your agent to connect to EZ, then check for its request.")
                            Button("Check again") { invite = access.invitation() }
                            DisclosureGroup("Pair manually") {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text(
                                        "Run ez pair codex in Terminal. Paste only the public code you generated."
                                    ).font(AppStyle.caption)
                                    TextField("Public pairing code", text: $manual)
                                    if (try? AgentWire.pairing(manual)) != nil {
                                        confirmation(
                                            manual.trimmingCharacters(in: .whitespacesAndNewlines),
                                            requested: false)
                                    }
                                }.padding(.top, 8)
                            }
                        }
                    } else {
                        Button("Add agent") {
                            adding = true
                            invite = access.invitation()
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }.padding(22).frame(width: 480, height: access.entries.isEmpty ? 310 : 430)
            .onAppear { invite = access.invitation() }
    }
    @ViewBuilder private func confirmation(_ code: String, requested: Bool) -> some View {
        if let (name, _) = try? AgentWire.pairing(code) {
            Text("Connect \(name)?").font(AppStyle.heading)
            if requested {
                Text("Match this code with your agent  \(AgentWire.confirmation(code))").font(
                    AppStyle.control)
            }
            Text(
                "Allow \(name) to read settings and prompts, read and prepare drafts, and show EZ windows. It can’t run models or change saved data."
            ).fixedSize(horizontal: false, vertical: true)
            Text("Programs using the same key share access.").font(AppStyle.caption).foregroundStyle(
                AppStyle.secondaryText)
            HStack {
                Button("Allow drafts") { approve(code, requested, true) }.buttonStyle(.borderedProminent)
                Button("Pair only") { approve(code, requested, false) }.help(
                    "Start without permissions and customize access yourself.")
            }
        }
    }
    private func approve(_ code: String, _ requested: Bool, _ drafts: Bool) {
        access.pair(code, allowDrafts: drafts, requested: requested)
        if access.error == nil {
            manual = ""
            invite = nil
            adding = false
            if drafts { dismiss() }
        } else {
            invite = access.invitation()
        }
    }
}
