import XCTest
import Foundation
import CoreGraphics
import ImageIO
import UserNotifications
@testable import PineVelaNotificationCore

private let preview = "https://pinevela.app/api/device-push/images/listing/12345678-1234-1234-1234-123456789abc.jpg"

private func jpeg(width: Int = 40, height: Int = 20, type: String = "public.jpeg") -> Data {
    let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    let data = NSMutableData()
    let destination = CGImageDestinationCreateWithData(data, type as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    precondition(CGImageDestinationFinalize(destination))
    return data as Data
}

private final class ImageProtocol: URLProtocol {
    static var respond: ((ImageProtocol) -> Void)?
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() { Self.respond?(self) }
    override func stopLoading() {}
    func send(status: Int = 200, headers: [String: String] = ["Content-Type": "image/jpeg"], chunks: [Data]) {
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!, cacheStoragePolicy: .notAllowed)
        for chunk in chunks { client?.urlProtocol(self, didLoad: chunk) }
        client?.urlProtocolDidFinishLoading(self)
    }
}

private final class Loader: NotificationImageLoading {
    var calls = 0, cancellations = 0
    var complete: ((Data?) -> Void)?
    func load(_ url: URL, completion: @escaping (Data?) -> Void) { calls += 1; complete = completion }
    func cancel() { cancellations += 1 }
}

final class NotificationImageTests: XCTestCase {
    override func tearDown() { ImageProtocol.respond = nil; super.tearDown() }

    func testOnlyExactPublicDiscoveryJPEGEndpointsAreAllowed() {
        XCTAssertEqual(NotificationImagePolicy.url(preview)?.absoluteString, preview)
        XCTAssertNotNil(NotificationImagePolicy.url(preview.replacingOccurrences(of: "/listing/", with: "/residence/")))
        for value in [preview + "?token=private", preview + "#fragment", preview + "\n", preview + "/anything",
                      preview.replacingOccurrences(of: "https:", with: "http:"),
                      preview.replacingOccurrences(of: "pinevela.app", with: "pinevela.app.evil.invalid"),
                      preview.replacingOccurrences(of: "pinevela.app", with: "user:password@pinevela.app"),
                      preview.replacingOccurrences(of: "pinevela.app", with: "pinevela.app:443"),
                      preview.replacingOccurrences(of: "/listing/", with: "/../listing/"),
                      "https://pinevela.app/api/media/12345678-1234-1234-1234-123456789abc",
                      "https://127.0.0.1/photo.jpg", "file:///private/photo.jpg", "data:image/jpeg;base64,YQ=="] {
            XCTAssertNil(NotificationImagePolicy.url(value), value)
        }
        XCTAssertNil(NotificationImagePolicy.url(["url": preview]))
        XCTAssertNil(NotificationImagePolicy.url(nil))
    }

    func testResponseRequiresTheSameURLSuccessfulJPEGAndBoundedLength() {
        let url = URL(string: preview)!
        func response(_ status: Int = 200, _ mime: String = "image/jpeg", _ length: String? = nil, _ target: URL? = nil) -> HTTPURLResponse {
            var headers = ["Content-Type": mime]; headers["Content-Length"] = length
            return HTTPURLResponse(url: target ?? url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        }
        XCTAssertTrue(NotificationImagePolicy.accepts(response(), for: url))
        XCTAssertTrue(NotificationImagePolicy.accepts(response(200, "image/jpeg", "500000"), for: url))
        for status in [201, 204, 301, 302, 401, 404, 500] { XCTAssertFalse(NotificationImagePolicy.accepts(response(status), for: url)) }
        for mime in ["text/html", "image/png", "application/octet-stream"] { XCTAssertFalse(NotificationImagePolicy.accepts(response(200, mime), for: url)) }
        for length in ["0", "500001", "9000000000"] { XCTAssertFalse(NotificationImagePolicy.accepts(response(200, "image/jpeg", length), for: url)) }
        XCTAssertFalse(NotificationImagePolicy.accepts(response(200, "image/jpeg", nil, URL(string: "https://foreign.invalid/image.jpg")!), for: url))
    }

    func testActualImageDecodingRejectsOtherFormatsCorruptionAndOversizedDimensions() {
        XCTAssertTrue(NotificationImagePolicy.jpeg(jpeg()))
        XCTAssertTrue(NotificationImagePolicy.jpeg(jpeg(width: 640, height: 400)))
        for data in [Data(), Data("<html>login</html>".utf8), jpeg(type: "public.png"),
                     jpeg(width: 641), jpeg(height: 401), Data(repeating: 0, count: 500001), Data(jpeg().prefix(50))] {
            XCTAssertFalse(NotificationImagePolicy.jpeg(data))
        }
    }

    func testLoaderMakesOneAnonymousRequestAndValidatesActualImageBytes() {
        let expected = jpeg(), completed = expectation(description: "Downloaded public image")
        ImageProtocol.respond = { source in
            XCTAssertEqual(source.request.url?.absoluteString, preview)
            XCTAssertEqual(source.request.value(forHTTPHeaderField: "Accept"), "image/jpeg")
            XCTAssertNil(source.request.value(forHTTPHeaderField: "Cookie"))
            XCTAssertNil(source.request.value(forHTTPHeaderField: "Authorization"))
            XCTAssertFalse(source.request.httpShouldHandleCookies)
            XCTAssertLessThanOrEqual(source.request.timeoutInterval, 10)
            source.send(headers: ["Content-Type": "image/jpeg", "Content-Length": String(expected.count), "Set-Cookie": "ignored=fixture; Secure"], chunks: [expected])
        }
        let loader = NotificationImageLoader(protocols: [ImageProtocol.self])
        loader.load(URL(string: preview)!) { data in XCTAssertEqual(data, expected); completed.fulfill() }
        wait(for: [completed], timeout: 5)
        loader.cancel()
    }

    func testNetworkFailuresWrongMIMELengthAndStreamOverflowReturnNoImage() {
        let cases: [(ImageProtocol) -> Void] = [
            { $0.send(status: 404, chunks: [jpeg()]) },
            { $0.send(headers: ["Content-Type": "text/html"], chunks: [jpeg()]) },
            { $0.send(headers: ["Content-Type": "image/jpeg", "Content-Length": "500001"], chunks: [jpeg()]) },
            { $0.send(chunks: [Data(repeating: 0, count: 250000), Data(repeating: 0, count: 250001)]) },
            { $0.send(chunks: [Data("not a JPEG".utf8)]) },
            { $0.client?.urlProtocol($0, didFailWithError: URLError(.notConnectedToInternet)) }
        ]
        for respond in cases {
            let completed = expectation(description: "Original text fallback")
            ImageProtocol.respond = respond
            let loader = NotificationImageLoader(protocols: [ImageProtocol.self])
            loader.load(URL(string: preview)!) { data in XCTAssertNil(data); completed.fulfill() }
            wait(for: [completed], timeout: 5)
            loader.cancel()
        }
    }

    func testRedirectIsRefusedWithoutFollowingTheNewRequest() {
        let completed = expectation(description: "Redirect rejected")
        let loader = NotificationImageLoader(protocols: [ImageProtocol.self])
        ImageProtocol.respond = { _ in }
        loader.load(URL(string: preview)!) { data in XCTAssertNil(data); completed.fulfill() }
        let session = URLSession(configuration: .ephemeral), task = session.dataTask(with: URL(string: preview)!)
        loader.urlSession(session, task: task,
                          willPerformHTTPRedirection: HTTPURLResponse(url: URL(string: preview)!, statusCode: 302, httpVersion: nil, headerFields: nil)!,
                          newRequest: URLRequest(url: URL(string: "https://foreign.invalid/image.jpg")!)) { request in XCTAssertNil(request) }
        wait(for: [completed], timeout: 5)
        session.invalidateAndCancel()
    }

    private func content(image: Any? = preview) -> UNMutableNotificationContent {
        let content = UNMutableNotificationContent()
        content.title = "PineVela · User — New item on PineMarket"
        content.body = "Public fixture item · GHS 10.00"
        content.sound = .default; content.badge = 2; content.threadIdentifier = "original-thread"
        content.categoryIdentifier = "original-category"
        content.userInfo = ["path": "/device-notification?notice=original", "contextId": "original-account"]
        content.userInfo["image"] = image
        return content
    }

    func testSuccessfulAttachmentUsesTheRealNotificationAPIAndPreservesContent() throws {
        let original = content(), loader = Loader()
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        var delivered: [UNNotificationContent] = []
        let delivery = NotificationImageDelivery(content: original, loader: loader, directory: directory,
            makeAttachment: { try UNNotificationAttachment(identifier: "fixture", url: $0, options: [UNNotificationAttachmentOptionsTypeHintKey: "public.jpeg"]) },
            handler: { delivered.append($0) })
        delivery.start(); XCTAssertEqual(loader.calls, 1)
        loader.complete?(jpeg()); delivery.expire()
        let result = try XCTUnwrap(delivered.first)
        XCTAssertEqual(delivered.count, 1); XCTAssertEqual(result.attachments.count, 1)
        XCTAssertEqual(result.attachments.first?.type, "public.jpeg")
        XCTAssertEqual(result.title, original.title); XCTAssertEqual(result.body, original.body)
        XCTAssertEqual(result.threadIdentifier, original.threadIdentifier); XCTAssertEqual(result.categoryIdentifier, original.categoryIdentifier)
        XCTAssertEqual(result.badge, original.badge); XCTAssertEqual(result.userInfo as NSDictionary, original.userInfo as NSDictionary)
        XCTAssertEqual(original.attachments.count, 0)
    }

    func testMissingOrPrivateImageCannotStartANetworkRequest() {
        for image in [nil, "https://pinevela.app/api/media/private", preview + "?token=private"] as [String?] {
            let original = content(image: image), loader = Loader(); var delivered = 0
            let delivery = NotificationImageDelivery(content: original, loader: loader, directory: FileManager.default.temporaryDirectory,
                makeAttachment: { _ in XCTFail("No file should be created"); throw URLError(.badURL) },
                handler: { result in delivered += 1; XCTAssertTrue(result === original) })
            delivery.start(); delivery.expire(); delivery.start()
            XCTAssertEqual(loader.calls, 0); XCTAssertEqual(delivered, 1)
        }
    }

    func testExpiryCancellationAndLateRepliesDeliverTheOriginalExactlyOnce() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let original = content(), loader = Loader(); var delivered = 0
        let delivery = NotificationImageDelivery(content: original, loader: loader, directory: directory,
            makeAttachment: { _ in throw URLError(.cancelled) },
            handler: { result in delivered += 1; XCTAssertTrue(result === original) })
        delivery.start(); delivery.expire(); delivery.expire(); loader.complete?(jpeg()); loader.complete?(nil)
        XCTAssertEqual(delivered, 1); XCTAssertEqual(loader.cancellations, 1)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.path), [])
    }

    func testExpiryDuringAttachmentCreationRemovesTheUnusedAttachmentAndCompletesOnce() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let original = content(), loader = Loader()
        var delivered = 0, attachmentURL: URL?
        var delivery: NotificationImageDelivery!
        delivery = NotificationImageDelivery(content: original, loader: loader, directory: directory,
            makeAttachment: { file in
                delivery.expire()
                let attachment = try UNNotificationAttachment(identifier: "late-fixture", url: file,
                    options: [UNNotificationAttachmentOptionsTypeHintKey: "public.jpeg"])
                attachmentURL = attachment.url
                return attachment
            }, handler: { result in delivered += 1; XCTAssertTrue(result === original) })
        delivery.start(); loader.complete?(jpeg()); delivery.expire()
        XCTAssertEqual(delivered, 1)
        XCTAssertFalse(FileManager.default.fileExists(atPath: try XCTUnwrap(attachmentURL).path))
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.path), [])
        delivery = nil
    }

    func testAttachmentFailureAndOfflineResponsesRetainTheOriginalNotification() {
        for data in [jpeg(), nil] as [Data?] {
            let original = content(), loader = Loader(); var delivered = 0
            let delivery = NotificationImageDelivery(content: original, loader: loader, directory: FileManager.default.temporaryDirectory,
                makeAttachment: { _ in throw CocoaError(.fileWriteNoPermission) },
                handler: { result in delivered += 1; XCTAssertTrue(result === original) })
            delivery.start(); loader.complete?(data); delivery.expire()
            XCTAssertEqual(delivered, 1)
        }
    }
}
