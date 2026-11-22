import XCTest
@testable import PineVelaNativeCore

final class ExternalLinkTests: XCTestCase {
    func testPhoneContactsNormalizePresentationCharacters() {
        XCTAssertEqual(TransportPolicy.externalURL("tel:+233 (24) 123-4567")?.absoluteString, "tel:+233241234567")
        XCTAssertEqual(TransportPolicy.externalURL("tel:024.123.4567")?.absoluteString, "tel:0241234567")
        XCTAssertEqual(TransportPolicy.externalURL("tel:%2B233%2024%201234567")?.absoluteString, "tel:+233241234567")
    }
    func testEmailContactsAndExistingHTTPSRemainAvailable() {
        for value in ["mailto:pinevela@pinevela.app", "mailto:fixture+staff@pinevela.invalid", "mailto:fixture%2Bstaff@pinevela.invalid", "https://pinevela.app/privacy.html", "https://example.invalid/path?q=value#section"] {
            XCTAssertNotNil(TransportPolicy.externalURL(value), value)
        }
    }
    func testUnsafeContactCommandsAndOtherSchemesCannotOpen() {
        for value in ["tel:", "tel:123", "tel:+1234567890123456", "tel:+23324*1234567", "tel:+233241234567%23", "tel:+233241234567;ext=1", "tel://+233241234567", "tel:+233241234567?command=1", "tel:+233241234567%0a", "tel:%ZZ", "mailto:", "mailto://user@pinevela.invalid", "mailto:a@pinevela.invalid,b@pinevela.invalid", "mailto:a@pinevela.invalid?bcc=b@pinevela.invalid", "mailto:a%0d%0aBcc:b@pinevela.invalid", "mailto:a%250a@pinevela.invalid", "mailto:a@-pinevela.invalid", "mailto:a@pinevela..invalid", "mailto:a@pinevela.invalid#fragment", "mailto:a@pinevela.invalid%00", "mailto:a%ZZ@pinevela.invalid", "https://user:password@pinevela.app/", "http://pinevela.app/", "file:///tmp/test", "javascript:alert(1)", "data:text/html,test", "capacitor://foreign.invalid/"] {
            XCTAssertNil(TransportPolicy.externalURL(value), value)
        }
    }
}
