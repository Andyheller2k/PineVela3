import Foundation
import UserNotifications

/// Adds only a public JPEG attachment. Text, sound, routing and account gates
/// remain the original notification's. This package has no session/Keychain bridge.
public final class NotificationImageDelivery {
    private let lock = NSLock()
    private let original: UNNotificationContent
    private let loader: NotificationImageLoading
    private let directory: URL
    private let makeAttachment: (URL) throws -> UNNotificationAttachment
    private var handler: ((UNNotificationContent) -> Void)?
    private var deadline: DispatchWorkItem?
    private var started = false

    public convenience init(content: UNNotificationContent, handler: @escaping (UNNotificationContent) -> Void) {
        self.init(content: content, loader: NotificationImageLoader(), directory: FileManager.default.temporaryDirectory,
                  makeAttachment: { try UNNotificationAttachment(identifier: "pinevela-discovery", url: $0,
                    options: [UNNotificationAttachmentOptionsTypeHintKey: "public.jpeg"]) }, handler: handler)
    }

    init(content: UNNotificationContent, loader: NotificationImageLoading, directory: URL,
         makeAttachment: @escaping (URL) throws -> UNNotificationAttachment,
         handler: @escaping (UNNotificationContent) -> Void) {
        original = content; self.loader = loader; self.directory = directory
        self.makeAttachment = makeAttachment; self.handler = handler
    }

    public func start() {
        lock.lock()
        guard handler != nil, !started else { lock.unlock(); return }
        started = true
        guard let url = NotificationImagePolicy.url(original.userInfo["image"]) else {
            lock.unlock(); finish(nil); return
        }
        let deadline = DispatchWorkItem { [weak self] in self?.expire() }
        self.deadline = deadline
        lock.unlock()
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 12, execute: deadline)
        loader.load(url) { [weak self] data in
            guard let self = self, let data = data, NotificationImagePolicy.jpeg(data) else { self?.finish(nil); return }
            self.attach(data)
        }
    }

    public func expire() { finish(nil) }

    private func attach(_ data: Data) {
        lock.lock()
        let active = handler != nil
        lock.unlock()
        guard active else { return }
        let file = directory.appendingPathComponent("pinevela-notification-" + UUID().uuidString + ".jpg")
        do {
            // Generated filename only; never use the remote name as a local path.
            try data.write(to: file, options: .atomic)
            let attachment = try makeAttachment(file)
            guard let content = original.mutableCopy() as? UNMutableNotificationContent else {
                try? FileManager.default.removeItem(at: file); finish(nil); return
            }
            content.attachments = [attachment]
            if !finish(content) {
                try? FileManager.default.removeItem(at: file)
                // Attachment creation may already have moved the file. A late
                // result is not delivered, so remove its final local URL too.
                try? FileManager.default.removeItem(at: attachment.url)
            }
            // A successful attachment belongs to UserNotifications. The system
            // moves it into its attachment store after the extension returns.
        } catch {
            try? FileManager.default.removeItem(at: file)
            finish(nil)
        }
    }

    @discardableResult private func finish(_ content: UNNotificationContent?) -> Bool {
        lock.lock()
        guard let callback = handler else { lock.unlock(); return false }
        handler = nil
        deadline?.cancel(); deadline = nil
        lock.unlock()
        loader.cancel()
        callback(content ?? original)
        return true
    }
}
