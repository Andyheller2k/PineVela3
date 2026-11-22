import XCTest
@testable import PineVelaNativeCore

private final class PushMemoryVault: SessionVault {
    var data: Data?
    var fail = false
    func read() throws -> Data? { if fail { throw NativeTransportError.storage }; return data }
    func write(_ value: Data) throws { if fail { throw NativeTransportError.storage }; data = value }
}

final class PushInstallationTests: XCTestCase {
    func testInstallationIsCreatedOnlyOnOptInAndSurvivesStoreRecreation() throws {
        let vault = PushMemoryVault(), store = PushInstallationStore(vault: PushMemoryVault())
        XCTAssertNil(try store.state())
        let first = try XCTUnwrap(PushInstallationStore(vault: vault).state(create: true))
        XCTAssertNotNil(UUID(uuidString: first.id)); XCTAssertEqual(first.secret.count, 43)
        XCTAssertFalse(first.enabled)
        let reloaded = try PushInstallationStore(vault: vault).state()
        XCTAssertEqual(reloaded, first)
    }
    func testEnableAndLogoutPreserveTheSameInstallationCapability() throws {
        let store = PushInstallationStore(vault: PushMemoryVault())
        let first = try XCTUnwrap(store.state(create: true))
        let enabled = try store.setEnabled(true)
        XCTAssertTrue(enabled.enabled); XCTAssertEqual(enabled.id, first.id); XCTAssertEqual(enabled.secret, first.secret)
        let disabled = try store.setEnabled(false)
        XCTAssertFalse(disabled.enabled); XCTAssertEqual(disabled.id, first.id); XCTAssertEqual(disabled.secret, first.secret)
    }
    func testLockedOrCorruptStorageDoesNotGenerateANewCapability() throws {
        let vault = PushMemoryVault(), store = PushInstallationStore(vault: PushMemoryVault())
        XCTAssertThrowsError(try store.setEnabled(true))
        vault.fail = true; XCTAssertThrowsError(try PushInstallationStore(vault: vault).state(create: true))
        vault.fail = false; vault.data = Data("{}".utf8)
        XCTAssertThrowsError(try PushInstallationStore(vault: vault).state(create: true))
        XCTAssertEqual(vault.data, Data("{}".utf8))
    }
}
