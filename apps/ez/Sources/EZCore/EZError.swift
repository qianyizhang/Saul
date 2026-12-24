import Foundation

public struct EZError: LocalizedError {
    public let message: String
    public let missingInput: String?
    public init(_ message: String) {
        self.message = message
        missingInput = nil
    }
    init(missingInput field: String, label: String) {
        missingInput = field
        message = "Enter a value for ‘\(label)’ before running."
    }
    public var errorDescription: String? { message }
}
