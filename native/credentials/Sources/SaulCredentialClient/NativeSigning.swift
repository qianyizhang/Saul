import Darwin
import Foundation
import Security

package enum NativeSigning {
  package static func signingTeam() throws -> String {
    var code: SecCode?
    var staticCode: SecStaticCode?
    var info: CFDictionary?
    guard SecCodeCopySelf([], &code) == errSecSuccess, let code,
      SecCodeCopyStaticCode(code, [], &staticCode) == errSecSuccess, let staticCode,
      SecCodeCopySigningInformation(
        staticCode, SecCSFlags(rawValue: kSecCSSigningInformation), &info)
        == errSecSuccess,
      let dictionary = info as? [String: Any],
      let team = dictionary[kSecCodeInfoTeamIdentifier as String] as? String,
      team.range(of: "^[A-Z0-9]{10}$", options: .regularExpression) != nil,
      validity(code, "anchor apple generic") == errSecSuccess
    else { throw CredentialStorageError("Saul credentials require valid Apple-issued signing.") }
    return team
  }
  package static func validity(_ code: SecCode, _ expression: String) -> OSStatus {
    var requirement: SecRequirement?
    let status = SecRequirementCreateWithString(expression as CFString, [], &requirement)
    guard status == errSecSuccess else { return status }
    guard let requirement else { return errSecParam }
    return SecCodeCheckValidity(code, [], requirement)
  }
}
