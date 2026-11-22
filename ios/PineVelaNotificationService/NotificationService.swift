import UserNotifications
import PineVelaNotificationCore

final class NotificationService: UNNotificationServiceExtension {
    private var delivery: NotificationImageDelivery?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        delivery?.expire()
        let delivery = NotificationImageDelivery(content: request.content, handler: contentHandler)
        self.delivery = delivery
        delivery.start()
    }

    override func serviceExtensionTimeWillExpire() { delivery?.expire() }
}
