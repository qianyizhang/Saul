import Foundation
import SaulCredentialClient
import SaulNativeValues

package final class SharedAuthStorage: CredentialStore, Sendable {
  let records: VerifiedCredentialRecords
  let directory: URL
  package init(records: any CredentialRecords, directory: URL) {
    self.records = VerifiedCredentialRecords(records)
    self.directory = directory
  }
  @MainActor package func read() async throws -> AuthState {
    try await Task.detached { try self.readState() }.value
  }
  private func readState() throws -> AuthState {
    if let data = try records.read(.chatGPT) {
      return try JSONDecoder().decode(AuthState.self, from: data)
    }
    return AuthState()
  }
  package func write(_ state: AuthState) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    try records.write(encoder.encode(state), to: .chatGPT)
  }
  package func apiKey() throws -> String {
    guard let data = try records.read(.openAI), let value = String(data: data, encoding: .utf8)
    else {
      throw CredentialStorageError("Save an OpenAI API key in Connections before running.")
    }
    return try validatedOpenAIKey(value)
  }
  package func saveKey(_ key: String?) throws {
    let data = try key.map { Data(try validatedOpenAIKey($0).utf8) }
    try records.write(data, to: .openAI)
  }

  // Keep the owner-local pause file and reject unknown versions.
  func isPaused(_ id: String) throws -> Bool { try policy().pausedAccounts.contains(id) }
  func pause(_ id: String, value: Bool) throws {
    var receipt = try policy()
    receipt.pausedAccounts.removeAll { $0 == id }
    if value { receipt.pausedAccounts.append(id) }
    try savePolicy(receipt)
  }
  private struct Policy: Codable {
    var version = 1
    var pausedAccounts: [String] = []
  }
  private var policyURL: URL { directory.appendingPathComponent("migration.json") }
  private func policy() throws -> Policy {
    let data: Data?
    do {
      data = try AtomicFile.readPrivatePrefix(at: policyURL, count: 2_000_001)
    } catch {
      throw CredentialStorageError(
        "Saul's saved credential policy must be an owner-only regular file.")
    }
    guard let data else { return Policy() }
    guard data.count <= 2_000_000 else {
      throw CredentialStorageError("Saul's saved credential policy is invalid. It was preserved.")
    }
    let receipt = try JSONDecoder().decode(Policy.self, from: data)
    guard receipt.version == 1 else {
      throw CredentialStorageError("Unsupported Saul credential policy. It was preserved.")
    }
    return receipt
  }
  private func savePolicy(_ receipt: Policy) throws {
    try AtomicFile.write(JSONEncoder().encode(receipt), to: policyURL)
  }
}
