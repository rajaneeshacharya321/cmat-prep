import { describe, expect, it, vi } from "vitest";

import { cleanCode, signInWithCode } from "./email-code";

const client = (error: { status?: number } | null = null) => ({
  auth: { verifyOtp: vi.fn().mockResolvedValue({ error }) },
});

describe("cleanCode", () => {
  it("accepts 6 to 10 digits, pasted with spaces or dashes", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("1234-5678")).toBe("12345678");
    expect(cleanCode("1234567890")).toBe("1234567890");
  });

  it("refuses anything else", () => {
    for (const bad of ["", "12345", "12345678901", "12345a", "123.456"]) {
      expect(cleanCode(bad)).toBeNull();
    }
  });
});

describe("signInWithCode", () => {
  it("sends the trimmed address and the digits", async () => {
    const supabase = client();
    expect(await signInWithCode(supabase, " a@b.np ", "123 456")).toBe("ok");
    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({
      email: "a@b.np",
      token: "123456",
      type: "email",
    });
  });

  it("does not call the server for a code of the wrong shape", async () => {
    const supabase = client();
    expect(await signInWithCode(supabase, "a@b.np", "12")).toBe("bad_code");
    expect(supabase.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("tells a refused code from a busy or broken server", async () => {
    const run = (status?: number) =>
      signInWithCode(client({ status }), "a@b.np", "123456");
    expect(await run(403)).toBe("bad_code");
    expect(await run(429)).toBe("rate_limited");
    expect(await run(500)).toBe("failed");
    expect(await run(undefined)).toBe("failed");
  });

  it("reports a thrown request as failed", async () => {
    const supabase = {
      auth: { verifyOtp: vi.fn().mockRejectedValue(new Error("offline")) },
    };
    expect(await signInWithCode(supabase, "a@b.np", "123456")).toBe("failed");
  });
});
