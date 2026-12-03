import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({
  getLastObservedServerVietnamDate: () => "2026-12-01",
}));

import { mapSignInErrorMessage } from "./trainee-api";

describe("mapSignInErrorMessage", () => {
  it("explains Android ConnectException / fetch failed as a local Supabase loopback issue", () => {
    const message = mapSignInErrorMessage({
      message: "fetch failed: java.net.ConnectException: Failed to connect to /127.0.0.1:54321",
    });
    expect(message).toContain("127.0.0.1:54321");
    expect(message).toContain("adb reverse tcp:54321 tcp:54321");
  });

  it("maps invalid credentials to clear Vietnamese guidance", () => {
    expect(mapSignInErrorMessage({ message: "Invalid login credentials" })).toContain(
      "Email hoặc mật khẩu chưa đúng",
    );
  });
});
