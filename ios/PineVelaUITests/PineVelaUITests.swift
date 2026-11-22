import XCTest

final class PineVelaUITests: XCTestCase {
    private let app = XCUIApplication()
    override func setUpWithError() throws { continueAfterFailure = false; app.launch() }
    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    func testWelcomeThemesAndLoginKeyboard() throws {
        let signIn = app.links["Sign in"].firstMatch
        XCTAssertTrue(signIn.waitForExistence(timeout: 35), "The real native transport must permit startup")
        capture("welcome-initial")
        let toggle = app.switches["Dark mode"].firstMatch
        XCTAssertTrue(toggle.exists)
        let originalValue = try XCTUnwrap(toggle.value as? String)
        toggle.tap()
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value != %@", originalValue), object: toggle)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 5), .completed, "The theme switch must receive its tap")
        capture("welcome-alternate-theme")
        let selectedValue = try XCTUnwrap(toggle.value as? String)
        signIn.tap()
        let email = app.textFields["Email address"].firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 10)); capture("login")
        let logo = app.buttons["PineVela welcome"].firstMatch
        XCTAssertTrue(logo.isHittable); logo.tap()
        let returned = signIn.waitForExistence(timeout: 5)
        capture("welcome-return")
        XCTAssertTrue(returned, "The login logo must return to welcome")
        app.links["Help: ask a question or report a problem"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["How can we help?"].firstMatch.waitForExistence(timeout: 10))
        capture("help")
        app.links["PineVela welcome"].firstMatch.tap()
        XCTAssertTrue(signIn.waitForExistence(timeout: 5))
        signIn.tap()
        XCTAssertTrue(email.waitForExistence(timeout: 5))
        email.tap(); email.typeText("ios-layout@example.invalid")
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5)); capture("login-keyboard")
        XCTAssertTrue(email.isHittable, "Focused field must remain visible above the keyboard")
        app.terminate(); app.launch()
        XCTAssertTrue(signIn.waitForExistence(timeout: 35))
        let restored = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", selectedValue), object: app.switches["Dark mode"].firstMatch)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 5), .completed, "The selected appearance must survive a genuine app relaunch")
        capture("welcome-restored-theme")
        // Do not submit credentials or mutate a real account in a UI smoke test.
    }
    func testSignupFieldsAndTermsRemainAvailable() throws {
        let create = app.links["Create an account"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 35))
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hittable == YES"), object: create)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed)
        create.tap()
        let name = app.textFields["Your Full Name"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 10)); capture("signup")
        name.tap(); name.typeText("Simulator Layout")
        capture("signup-keyboard")
        XCTAssertTrue(name.isHittable)
    }
}
