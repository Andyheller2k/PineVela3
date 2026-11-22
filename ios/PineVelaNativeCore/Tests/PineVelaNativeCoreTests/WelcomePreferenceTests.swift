import XCTest
@testable import PineVelaNativeCore

final class WelcomePreferenceTests: XCTestCase {
    func testWelcomePreferenceSurvivesStoreRecreationAndSeparatesAccountsWithoutSavingTheirIDs() throws {
        let suite = "app.pinevela.welcome.tests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let first = UUID().uuidString.lowercased(), second = UUID().uuidString.lowercased()
        let store = WelcomePreferenceStore(defaults: defaults)
        XCTAssertFalse(try store.seen(accountID: first))
        try store.markSeen(accountID: first)
        let reloaded = WelcomePreferenceStore(defaults: try XCTUnwrap(UserDefaults(suiteName: suite)))
        XCTAssertTrue(try reloaded.seen(accountID: first.uppercased()))
        XCTAssertFalse(try reloaded.seen(accountID: second))
        try reloaded.markSeen(accountID: second)
        XCTAssertTrue(try store.seen(accountID: first))
        let saved = try XCTUnwrap(defaults.stringArray(forKey: WelcomePreferenceStore.storageKey))
        XCTAssertEqual(saved.count, 2)
        XCTAssertTrue(saved.allSatisfy { $0.count == 64 })
        XCTAssertFalse(saved.contains(first)); XCTAssertFalse(saved.contains(second))
        XCTAssertEqual(defaults.persistentDomain(forName: suite)?.count, 1)
    }

    func testWelcomePreferenceRejectsInvalidSelectorsAndKeepsABoundedHistory() throws {
        let suite = "app.pinevela.welcome.tests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = WelcomePreferenceStore(defaults: defaults)
        for value in ["", "guest", "account@example.invalid", String(repeating: "a", count: 10000), "../account"] {
            XCTAssertThrowsError(try store.seen(accountID: value))
            XCTAssertThrowsError(try store.markSeen(accountID: value))
        }
        XCTAssertNil(defaults.object(forKey: WelcomePreferenceStore.storageKey))
        let oldest = UUID().uuidString
        try store.markSeen(accountID: oldest)
        for _ in 0..<WelcomePreferenceStore.capacity { try store.markSeen(accountID: UUID().uuidString) }
        XCTAssertFalse(try store.seen(accountID: oldest))
        XCTAssertEqual(defaults.stringArray(forKey: WelcomePreferenceStore.storageKey)?.count, WelcomePreferenceStore.capacity)
        let current = UUID().uuidString
        try store.markSeen(accountID: current); try store.markSeen(accountID: current)
        XCTAssertTrue(try store.seen(accountID: current))
        XCTAssertEqual(defaults.stringArray(forKey: WelcomePreferenceStore.storageKey)?.count, WelcomePreferenceStore.capacity)
    }
}
