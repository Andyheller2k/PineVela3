#!/usr/bin/env python3
"""Hosted Simulator verification; no developer credentials or deployment."""
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
if sys.argv[1:] not in ([], ["--browser-preview"]):
    raise SystemExit("Unsupported Simulator verification mode.")
preview = sys.argv[1:] == ["--browser-preview"]
artifacts = root / "artifacts" / "browser-preview" if preview else root / "artifacts"
artifacts.mkdir(parents=True, exist_ok=True)
devices = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "devices", "available", "--json"], text=True))["devices"]
phones = [(runtime, device) for runtime, entries in devices.items() if ".iOS-" in runtime for device in entries if device.get("isAvailable") and device["name"].startswith("iPhone")]
if not phones:
    raise SystemExit("No installed iPhone Simulator runtime is available on this hosted image.")
def version(runtime):
    return tuple(int(part) for part in re.search(r"iOS-([0-9-]+)$", runtime)[1].split("-"))
newest = max(version(runtime) for runtime, _ in phones)
recent = [(runtime, device) for runtime, device in phones if version(runtime) == newest]
notched = next(((runtime, device) for runtime, device in recent if "Pro" in device["name"] and "Max" not in device["name"]), recent[0])
compact = next(((runtime, device) for runtime, device in phones if "SE (3rd" in device["name"]), None)
if compact is None:
    compact = next(((runtime, device) for runtime, device in recent if device["name"] in ["iPhone 16e", "iPhone 16", "iPhone 17"] and device["udid"] != notched[1]["udid"]), None)
selected = [notched] if preview else [notched] + ([compact] if compact else [])
report = []
for index, (runtime, device) in enumerate(selected, 1):
    udid = device["udid"]
    name = f"iphone-{index}"
    result = root / ".ios-build" / f"browser-preview-{name}.xcresult" if preview else artifacts / f"{name}.xcresult"
    record = {"device": device["name"], "runtime": runtime, "udid": udid}
    report.append(record)
    print(f"Testing {device['name']} / {runtime}", flush=True)
    try:
        if device["state"] != "Booted":
            subprocess.run(["xcrun", "simctl", "boot", udid], check=True, timeout=60)
        subprocess.run(["xcrun", "simctl", "bootstatus", udid, "-b"], check=True, timeout=240)
        subprocess.run(["xcrun", "simctl", "ui", udid, "appearance", "light"], check=True, timeout=30)
        # Simulator runs need Xcode's normal local signature and simulated
        # application identity for Keychain access. No Apple account, developer
        # certificate, provisioning update or device signing is involved.
        derived = ".ios-build/browser-preview" if preview else ".ios-build"
        command = ["xcodebuild", "-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Debug", "-destination", f"id={udid}", "-derivedDataPath", derived, "-resultBundlePath", str(result), "-parallel-testing-enabled", "NO", "CODE_SIGN_IDENTITY=-", "CODE_SIGNING_ALLOWED=YES"]
        if preview:
            # Package this exact runtime-tested, locally signed app, including
            # ARM for browser hosts and Intel for the hosted/local Simulator.
            command += ["ARCHS=arm64 x86_64", "ONLY_ACTIVE_ARCH=NO", "-only-testing:PineVelaAppTests"]
        command.append("test")
        with (artifacts / f"{name}-tests.log").open("w") as log:
            completed = subprocess.run(command, cwd=root, stdout=log, stderr=subprocess.STDOUT, timeout=720)
        record["testExitCode"] = completed.returncode
        if result.exists() and not preview:
            exported = subprocess.run(["xcrun", "xcresulttool", "export", "attachments", "--path", str(result), "--output-path", str(artifacts / f"{name}-screenshots")], timeout=60)
            record["attachmentExportExitCode"] = exported.returncode
        if completed.returncode:
            lines = (artifacts / f"{name}-tests.log").read_text().splitlines()
            # Surface early AppTests failures as well as the later UI tail.
            print("\n".join(line for line in lines if "Test Case '-[" in line or "error: -[" in line or "Terminating app due to" in line), flush=True)
            print("\n".join(lines[-100:]), flush=True)
            raise SystemExit(completed.returncode)
    finally:
        subprocess.run(["xcrun", "simctl", "shutdown", udid], timeout=60, check=False)
        (artifacts / "simulator-verification.json").write_text(json.dumps(report, indent=2) + "\n")
print("Browser preview Keychain and native startup checks passed." if preview else "Native WebKit isolation and UI checks passed on the selected iPhones.", flush=True)
