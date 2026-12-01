import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FORWARD_PORTS = ["tcp:54321", "tcp:8081"];

function resolveAdbBinary() {
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (androidHome) {
    const ext = process.platform === "win32" ? "adb.exe" : "adb";
    const candidate = path.join(androidHome, "platform-tools", ext);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "adb";
}

function main() {
  const adb = resolveAdbBinary();
  let devicesOutput = "";
  try {
    devicesOutput = execFileSync(adb, ["devices"], { encoding: "utf8" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[mobile] Skipped adb reverse (adb unavailable: ${message}).`);
    return;
  }

  const serials = devicesOutput
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === "device")
    .map((parts) => parts[0]);

  if (serials.length === 0) {
    console.log("[mobile] No online Android device detected yet; remember to run `npm run reverse` once attached.");
    return;
  }

  for (const serial of serials) {
    for (const port of FORWARD_PORTS) {
      try {
        execFileSync(adb, ["-s", serial, "reverse", port, port], { stdio: "ignore" });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[mobile] Failed adb -s ${serial} reverse ${port}: ${message}`);
      }
    }
    console.log(`[mobile] adb reverse ready for ${serial}: ${FORWARD_PORTS.join(", ")}`);
  }
}

main();
