import ExpoModulesCore
import CryptoKit

struct UntrustedInfo {
  let sha256: String
  let subject: String
  let issuer: String
  let notBefore: String
  let notAfter: String
}

public class TlsTrustModule: Module {
  private var pins: [String: Set<String>] = [:]
  private let pinsQueue = DispatchQueue(label: "tls-trust.pins")

  public func definition() -> ModuleDefinition {
    Name("TlsTrust")

    Function("setPins") { (map: [String: [String]]) in
      self.pinsQueue.sync {
        self.pins = map.mapValues { Set($0.map { $0.uppercased() }) }
      }
    }

    AsyncFunction("request") { (params: [String: Any], promise: Promise) in
      guard let urlStr = params["url"] as? String, let url = URL(string: urlStr) else {
        promise.reject("REQUEST_FAILED", "invalid url")
        return
      }
      let method = (params["method"] as? String) ?? "GET"
      let headers = (params["headers"] as? [String: String]) ?? [:]
      let bodyB64 = params["bodyBase64"] as? String
      let timeoutMs = (params["timeoutMs"] as? Double) ?? 20000

      var req = URLRequest(url: url)
      req.httpMethod = method
      req.timeoutInterval = timeoutMs / 1000.0
      for (key, value) in headers { req.setValue(value, forHTTPHeaderField: key) }
      if let b = bodyB64, let data = Data(base64Encoded: b) { req.httpBody = data }

      self.send(req, url: url, uploadFile: nil, promise: promise)
    }

    AsyncFunction("download") { (params: [String: Any], promise: Promise) in
      guard let urlStr = params["url"] as? String, let url = URL(string: urlStr),
            let fileUri = params["fileUri"] as? String, let target = URL(string: fileUri), target.isFileURL else {
        promise.reject("REQUEST_FAILED", "invalid url")
        return
      }
      var req = URLRequest(url: url)
      req.timeoutInterval = ((params["timeoutMs"] as? Double) ?? 300000) / 1000.0
      for (key, value) in (params["headers"] as? [String: String]) ?? [:] { req.setValue(value, forHTTPHeaderField: key) }
      self.send(req, url: url, saveTo: target, promise: promise)
    }

    AsyncFunction("upload") { (params: [String: Any], promise: Promise) in
      guard let urlStr = params["url"] as? String, let url = URL(string: urlStr),
            let fileUri = params["fileUri"] as? String, let source = URL(string: fileUri), source.isFileURL else {
        promise.reject("REQUEST_FAILED", "invalid url")
        return
      }
      let boundary = "deck-\(UUID().uuidString)"
      let body = FileManager.default.temporaryDirectory.appendingPathComponent(boundary)
      do {
        try MultipartBody.write(
          to: body,
          boundary: boundary,
          fields: (params["fields"] as? [String: String]) ?? [:],
          file: source,
          fileName: (params["fileName"] as? String) ?? source.lastPathComponent,
          mimeType: (params["mimeType"] as? String) ?? "application/octet-stream"
        )
      } catch {
        try? FileManager.default.removeItem(at: body)
        promise.reject("FILE_UNREADABLE", error.localizedDescription)
        return
      }

      var req = URLRequest(url: url)
      req.httpMethod = "POST"
      req.timeoutInterval = ((params["timeoutMs"] as? Double) ?? 300000) / 1000.0
      for (key, value) in (params["headers"] as? [String: String]) ?? [:] { req.setValue(value, forHTTPHeaderField: key) }
      req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
      self.send(req, url: url, uploadFile: body, promise: promise)
    }
  }

  private func send(_ req: URLRequest, url: URL, uploadFile: URL? = nil, saveTo: URL? = nil, promise: Promise) {
    let hostKey = self.hostKey(url)
    let pinned = self.pinsQueue.sync { self.pins[hostKey] ?? [] }
    let delegate = TrustDelegate(pinned: pinned)
    let session = URLSession(configuration: .ephemeral, delegate: delegate, delegateQueue: nil)

    let completion: @Sendable (Data?, URLResponse?, Error?) -> Void = { data, response, error in
      defer {
        session.finishTasksAndInvalidate()
        if let uploadFile { try? FileManager.default.removeItem(at: uploadFile) }
      }

      if let untrusted = delegate.untrusted {
        promise.resolve([
          "type": "untrusted_cert",
          "host": hostKey,
          "sha256": untrusted.sha256,
          "subject": untrusted.subject,
          "issuer": untrusted.issuer,
          "notBefore": untrusted.notBefore,
          "notAfter": untrusted.notAfter,
        ])
        return
      }
      if let error = error {
        promise.reject("REQUEST_FAILED", error.localizedDescription)
        return
      }
      guard let http = response as? HTTPURLResponse else {
        promise.reject("REQUEST_FAILED", "no response")
        return
      }
      var responseHeaders: [String: String] = [:]
      for (k, v) in http.allHeaderFields {
        if let ks = k as? String, let vs = v as? String { responseHeaders[ks] = vs }
      }
      promise.resolve([
        "type": "response",
        "status": http.statusCode,
        "headers": responseHeaders,
        "bodyBase64": (data ?? Data()).base64EncodedString(),
      ])
    }
    if let saveTo {
      session.downloadTask(with: req) { file, response, error in
        guard let file, let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
          completion(nil, response, error)
          return
        }
        do {
          try? FileManager.default.removeItem(at: saveTo)
          try FileManager.default.moveItem(at: file, to: saveTo)
          completion(nil, response, nil)
        } catch {
          completion(nil, response, error)
        }
      }.resume()
    } else if let uploadFile {
      session.uploadTask(with: req, fromFile: uploadFile, completionHandler: completion).resume()
    } else {
      session.dataTask(with: req, completionHandler: completion).resume()
    }
  }

  private func hostKey(_ url: URL) -> String {
    let host = url.host ?? ""
    let port = url.port ?? (url.scheme == "https" ? 443 : 80)
    return "\(host):\(port)"
  }
}

enum MultipartBody {
  static func write(
    to destination: URL,
    boundary: String,
    fields: [String: String],
    file: URL,
    fileName: String,
    mimeType: String
  ) throws {
    let input = try FileHandle(forReadingFrom: file)
    defer { try? input.close() }
    FileManager.default.createFile(atPath: destination.path, contents: nil)
    let output = try FileHandle(forWritingTo: destination)
    defer { try? output.close() }

    for (name, value) in fields {
      try output.write(contentsOf: Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(quoted(name))\"\r\n\r\n\(value)\r\n".utf8))
    }
    try output.write(contentsOf: Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(quoted(fileName))\"\r\nContent-Type: \(headerSafe(mimeType))\r\n\r\n".utf8))
    while let chunk = try input.read(upToCount: 65536), !chunk.isEmpty {
      try output.write(contentsOf: chunk)
    }
    try output.write(contentsOf: Data("\r\n--\(boundary)--\r\n".utf8))
  }

  private static func headerSafe(_ value: String) -> String {
    value.replacingOccurrences(of: "\r", with: " ").replacingOccurrences(of: "\n", with: " ")
  }

  private static func quoted(_ value: String) -> String {
    headerSafe(value).replacingOccurrences(of: "\"", with: "%22")
  }
}

final class TrustDelegate: NSObject, URLSessionDelegate {
  private let pinned: Set<String>
  var untrusted: UntrustedInfo?

  init(pinned: Set<String>) { self.pinned = pinned }

  func urlSession(
    _ session: URLSession,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
          let trust = challenge.protectionSpace.serverTrust else {
      completionHandler(.performDefaultHandling, nil)
      return
    }

    let leaf: SecCertificate?
    if #available(iOS 15.0, *) {
      leaf = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first
    } else {
      leaf = SecTrustGetCertificateAtIndex(trust, 0)
    }
    guard let cert = leaf else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }

    let der = SecCertificateCopyData(cert) as Data
    let digest = SHA256.hash(data: der).map { String(format: "%02X", $0) }.joined(separator: ":")

    if pinned.contains(digest) {
      completionHandler(.useCredential, URLCredential(trust: trust))
      return
    }

    var evalError: CFError?
    if SecTrustEvaluateWithError(trust, &evalError) {
      completionHandler(.performDefaultHandling, nil)
      return
    }

    let summary = (SecCertificateCopySubjectSummary(cert) as String?) ?? ""
    self.untrusted = UntrustedInfo(
      sha256: digest,
      subject: summary,
      issuer: "",
      notBefore: "",
      notAfter: ""
    )
    completionHandler(.cancelAuthenticationChallenge, nil)
  }
}
