import Foundation
import SaulCredentialClient

package enum ConnectionRoute: String, Sendable {
  case models, responses
  case chat = "chat/completions"
  case realtime = "realtime/client_secrets"
}

package struct CredentialHTTPError: LocalizedError, Sendable {
  package let status: Int
  package let code: String?
  package var errorDescription: String? {
    "OpenAI request failed (HTTP \(status)). Check the selected Saul connection and try again."
  }
  package init(status: Int, code: String? = nil) {
    self.status = status
    self.code = code
  }
}

package struct CredentialResponseError: LocalizedError, Sendable {
  package let reason: String
  let code: String?
  let incomplete: Bool

  init(code: String?, incomplete: Bool) {
    self.code = code
    self.incomplete = incomplete
    self.reason = incomplete ? "incomplete" : code ?? "provider-error"
  }

  package var errorDescription: String? {
    if incomplete {
      switch code {
      case "max_output_tokens":
        return "OpenAI reached its output limit before completing the response."
      case "content_filter":
        return "OpenAI stopped the response because of its content filter."
      default:
        return "OpenAI returned an incomplete response."
      }
    }
    switch code {
    case "subscription_sharing_usage_limit_exceeded":
      return
        "ChatGPT plan or app usage limit reached. Review ChatGPT Settings → Usage before retrying."
    case "subscription_sharing_usage_unavailable":
      return "ChatGPT plan usage is temporarily unavailable. Try again later."
    case "context_length_exceeded":
      return "The saved conversation is too long for this model. Start a new explanation."
    default:
      let detail = code.map { " [\($0)]" } ?? ""
      return "OpenAI could not complete the response\(detail). Retry when ready."
    }
  }
}

/// The credential owner supplies an endpoint bound to the saved key, never an arbitrary caller URL.
/// Provider error bodies never leave this owner, because they can echo credentials.
package struct ConnectionHTTP: Sendable {
  private let session: URLSession
  package init(session: URLSession? = nil) {
    if let session {
      self.session = session
    } else {
      let configuration = URLSessionConfiguration.ephemeral
      configuration.httpShouldSetCookies = false
      configuration.urlCache = nil
      configuration.timeoutIntervalForRequest = 60
      configuration.timeoutIntervalForResource = 180
      self.session = URLSession(configuration: configuration)
    }
  }
  package static func request(
    route: ConnectionRoute, body: Data?, credential: String,
    endpoint: String = "https://api.openai.com/v1"
  ) throws
    -> URLRequest
  {
    guard let base = URL(string: endpoint), let host = base.host, !host.isEmpty, base.user == nil,
      base.password == nil,
      base.query == nil, base.fragment == nil,
      base.scheme == "https"
        || (base.scheme == "http"
          && ["localhost", "127.0.0.1", "::1", "[::1]"].contains(base.host ?? "")),
      !credential.isEmpty || ["localhost", "127.0.0.1", "::1", "[::1]"].contains(base.host ?? ""),
      credential.utf8.count <= 32_000,
      credential.utf8.allSatisfy({ $0 > 32 && $0 < 127 })
    else { throw CredentialStorageError("The selected Saul credential is invalid. Connect again.") }
    var request = URLRequest(url: base.appendingPathComponent(route.rawValue))
    request.httpMethod = route == .models ? "GET" : "POST"
    request.httpBody = body
    if !credential.isEmpty {
      request.setValue("Bearer \(credential)", forHTTPHeaderField: "Authorization")
    }
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
    return request
  }
  package func json(
    route: ConnectionRoute, body: Data? = nil, credential: String,
    endpoint: String = "https://api.openai.com/v1"
  ) async throws
    -> [String: Any]
  {
    let request = try Self.request(
      route: route, body: body, credential: credential, endpoint: endpoint)
    let (bytes, response) = try await session.bytes(for: request, delegate: NoCredentialRedirect())
    guard let response = response as? HTTPURLResponse else {
      throw CredentialStorageError("OpenAI returned an invalid HTTP reply.")
    }
    var data = Data()
    for try await byte in bytes {
      try Task.checkCancellation()
      guard data.count < 2_000_000 else {
        throw CredentialStorageError("OpenAI returned an oversized reply.")
      }
      data.append(byte)
    }
    guard (200..<300).contains(response.statusCode) else {
      throw Self.failure(data, status: response.statusCode)
    }
    guard let result = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      throw CredentialStorageError("OpenAI returned an invalid reply.")
    }
    return result
  }
  package func stream(
    route: ConnectionRoute, body: Data, credential: String,
    endpoint: String = "https://api.openai.com/v1",
    onEvent: @MainActor @Sendable (Data, Double) async throws -> Bool
  ) async throws {
    let request = try Self.request(
      route: route, body: body, credential: credential, endpoint: endpoint)
    let start = ContinuousClock.now
    let (bytes, response) = try await session.bytes(for: request, delegate: NoCredentialRedirect())
    guard let response = response as? HTTPURLResponse else {
      throw CredentialStorageError("OpenAI returned an invalid HTTP reply.")
    }
    guard (200..<300).contains(response.statusCode) else {
      var error = Data()
      for try await byte in bytes {
        error.append(byte)
        if error.count >= 32_768 { break }
      }
      throw Self.failure(error, status: response.statusCode)
    }
    var parser = CredentialSSE()
    for try await byte in bytes {
      try Task.checkCancellation()
      guard let event = try parser.append(byte) else { continue }
      let duration = start.duration(to: .now).components
      if try await onEvent(event, Double(duration.seconds) + Double(duration.attoseconds) / 1e18) {
        return
      }
    }
    try parser.requireComplete()
  }
  private static func failure(_ data: Data, status: Int) -> CredentialHTTPError {
    let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    let error = root?["error"] as? [String: Any]
    let code = (error?["code"] as? String).flatMap {
      $0.range(of: "^[a-z][a-z0-9_]{0,127}$", options: .regularExpression) == nil ? nil : $0
    }
    return CredentialHTTPError(status: status, code: code)
  }
}

package struct CredentialSSE {
  private var line = Data()
  private var event: [String] = []
  private var eventBytes = 0
  private var afterCR = false
  package init() {}
  package mutating func append(_ byte: UInt8) throws -> Data? {
    if afterCR {
      afterCR = false
      if byte == 10 { return nil }
    }
    if byte != 10 && byte != 13 {
      guard line.count < 2_000_000 else {
        throw CredentialStorageError("OpenAI event is too large.")
      }
      line.append(byte)
      return nil
    }
    afterCR = byte == 13
    guard let value = String(data: line, encoding: .utf8) else {
      throw CredentialStorageError("OpenAI returned invalid UTF-8.")
    }
    line.removeAll(keepingCapacity: true)
    if value.isEmpty {
      guard !event.isEmpty else { return nil }
      defer {
        event.removeAll(keepingCapacity: true)
        eventBytes = 0
      }
      return Data(event.joined(separator: "\n").utf8)
    }
    if value == "data" || value.hasPrefix("data:") {
      var data = String(value.dropFirst(5))
      if data.hasPrefix(" ") { data.removeFirst() }
      eventBytes += data.utf8.count
      guard eventBytes <= 2_000_000 else {
        throw CredentialStorageError("OpenAI event is too large.")
      }
      event.append(data)
    }
    return nil
  }
  package func requireComplete() throws {
    guard line.isEmpty, event.isEmpty else {
      throw CredentialStorageError("OpenAI returned a truncated event.")
    }
  }
}

private final class NoCredentialRedirect: NSObject, URLSessionTaskDelegate, Sendable {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
  ) { completionHandler(nil) }
}
