import { describe, expect, it } from "vitest";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/passwords";
import {
  hasErrorCode,
  normalizeEmail,
  registrationSchema,
} from "@/lib/auth/accounts";
import { hashToken } from "@/lib/auth/sessions";

describe("password hashing", () => {
  it("round-trips a correct password and rejects a wrong one", async () => {
    const stored = await hashPassword("forge-a-strong-team");
    expect(await verifyPassword("forge-a-strong-team", stored)).toBe(true);
    expect(await verifyPassword("forge-a-strong-tean", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("salts every hash, so identical passwords never collide", async () => {
    const [first, second] = await Promise.all([
      hashPassword("identical-password"),
      hashPassword("identical-password"),
    ]);
    expect(first).not.toEqual(second);
    expect(await verifyPassword("identical-password", second)).toBe(true);
  });

  it("records cost parameters in the hash so they can be raised later", async () => {
    const [algorithm, N, r, p] = (await hashPassword("cost-params")).split("$");
    expect(algorithm).toBe("scrypt");
    expect(Number(N)).toBeGreaterThanOrEqual(16384);
    expect(Number(r)).toBeGreaterThan(0);
    expect(Number(p)).toBeGreaterThan(0);
  });

  it("returns false rather than throwing on malformed stored hashes", async () => {
    for (const stored of [
      "",
      "not-a-hash",
      "bcrypt$16384$8$1$c2FsdA==$aGFzaA==",
      "scrypt$0$8$1$c2FsdA==$aGFzaA==",
      // N must be a power of two; scrypt would otherwise throw.
      "scrypt$16385$8$1$c2FsdA==$aGFzaA==",
      "scrypt$16384$8$1$$",
    ])
      expect(await verifyPassword("anything", stored)).toBe(false);
  });

  it("never matches the dummy hash used for unknown accounts", async () => {
    expect(await verifyPassword("", DUMMY_PASSWORD_HASH)).toBe(false);
    expect(await verifyPassword("password12345", DUMMY_PASSWORD_HASH)).toBe(
      false,
    );
  });
});

describe("session tokens", () => {
  it("hashes tokens deterministically and does not store the plaintext", () => {
    const token = "a-session-token";
    expect(hashToken(token)).toEqual(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).toHaveLength(64);
    expect(hashToken("another-token")).not.toEqual(hashToken(token));
  });
});

describe("driver error codes", () => {
  it("finds the SQLSTATE on a wrapped DrizzleQueryError, not just the top error", () => {
    const wrapped = new Error("Failed query");
    wrapped.cause = Object.assign(new Error("duplicate key"), {
      code: "23505",
    });
    expect(hasErrorCode(wrapped, "23505")).toBe(true);
    expect(
      hasErrorCode(Object.assign(new Error("x"), { code: "23505" }), "23505"),
    ).toBe(true);
    expect(hasErrorCode(wrapped, "23503")).toBe(false);
    expect(hasErrorCode(new Error("plain"), "23505")).toBe(false);
    expect(hasErrorCode(undefined, "23505")).toBe(false);
    expect(hasErrorCode("a string", "23505")).toBe(false);
  });

  it("does not loop forever on a self-referential cause chain", () => {
    const looped = new Error("loop") as Error & { cause?: unknown };
    looped.cause = looped;
    expect(hasErrorCode(looped, "23505")).toBe(false);
  });
});

describe("registration input", () => {
  it("lowercases and trims emails so sign-in is case-insensitive", () => {
    expect(normalizeEmail("  Trainer@Example.COM ")).toBe(
      "trainer@example.com",
    );
  });

  it("requires a valid email, a 10-character password, and an invite code", () => {
    const valid = {
      email: "trainer@example.com",
      password: "long-enough-password",
      inviteCode: "code",
    };
    expect(registrationSchema.safeParse(valid).success).toBe(true);
    expect(
      registrationSchema.safeParse({ ...valid, email: "nope" }).success,
    ).toBe(false);
    expect(
      registrationSchema.safeParse({ ...valid, password: "short" }).success,
    ).toBe(false);
    expect(
      registrationSchema.safeParse({ ...valid, inviteCode: "" }).success,
    ).toBe(false);
  });
});
