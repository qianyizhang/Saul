import Darwin
import Foundation
import SaulCredentialClient
import Security
import os

package enum NativeCaller {
  private static let log = Logger(subsystem: "local.saul.credentials", category: "Caller")
  package static func authorize(arguments: [String], extensionIDs: [String]) throws
    -> CredentialCaller
  {
    let caller: CredentialCaller
    let requirement: String
    if arguments == ["--ez"] {
      let team = try NativeSigning.signingTeam()
      requirement =
        "anchor apple generic and identifier \"local.ez.app\" and certificate leaf[subject.OU] = \"\(team)\""
      caller = .ez
    } else if arguments.count == 1,
      extensionIDs.contains(where: { arguments[0] == "chrome-extension://\($0)/" })
    {
      requirement =
        "anchor apple generic and certificate leaf[subject.OU] = \"EQHXZ8M8AV\" and (identifier \"com.google.Chrome\" or identifier \"com.google.Chrome.for.testing\")"
      caller = .saul
    } else {
      throw CredentialStorageError("Unrecognized Saul credential caller.")
    }
    var parent: SecCode?
    let attributes = [kSecGuestAttributePid as String: getppid()] as CFDictionary
    let lookup = SecCodeCopyGuestWithAttributes(nil, attributes, [], &parent)
    guard lookup == errSecSuccess, let parent else {
      log.error("Could not identify the credential caller (OSStatus \(lookup, privacy: .public)).")
      throw CredentialStorageError(
        "Saul credentials require the signed app or its registered Chrome connection.")
    }
    let status = NativeSigning.validity(parent, requirement)
    guard status == errSecSuccess else {
      log.error("Credential caller signature check failed (OSStatus \(status, privacy: .public)).")
      throw CredentialStorageError(
        "Saul credentials require the signed app or its registered Chrome connection.")
    }
    return caller
  }
}
