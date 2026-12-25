import Foundation

package struct Credentials: Codable, Equatable, Sendable {
  package var accessToken: String
  package var refreshToken: String?
  package var idToken: String
  package var expiresAt: Date
  package var scopes: [String]
  package var canUsePlan: Bool { scopes.contains("chatgpt.tokens.use.direct") }
}
package struct AccountProfile: Codable, Equatable, Identifiable, Sendable {
  package var id: String { clientID }
  package var clientID: String
  package var subject: String?
  package var email: String?
  package var credentials: Credentials?
  package var suggestedAppName: String?
  package var appNameConfirmed: Bool?
  package var confirmedAppName: String? { appNameConfirmed == true ? suggestedAppName : nil }
  package var label: String {
    "\(email ?? "Pending sign-in") · \(confirmedAppName ?? String(clientID.suffix(6)))"
  }
}
package struct AuthState: Codable, Sendable {
  package var hostID = "urn:uuid:" + UUID().uuidString.lowercased()
  package var profiles: [AccountProfile] = []
  package var selectedID: String?
  package init() {}
  package var selected: AccountProfile? { profiles.first { $0.id == selectedID } }
}

package protocol CredentialStore {
  @MainActor func read() async throws -> AuthState
  func write(_ state: AuthState) throws
}
