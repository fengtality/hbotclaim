import { describe, expect, it } from "vitest";
import {
  computeSnapshot,
  formatDuration,
  formatHbot,
  formatTimestamp,
  matchesWallet,
  shortAddress,
} from "./claiming";

// ---------------------------------------------------------------------------
// formatHbot
// ---------------------------------------------------------------------------
describe("formatHbot", () => {
  it("formats zero wei as 0", () => {
    expect(formatHbot(0n)).toBe("0");
  });

  it("formats 1 ether-scale value with default 4 digits", () => {
    const oneEther = 10n ** 18n;
    expect(formatHbot(oneEther)).toBe("1");
  });

  it("respects custom fractional digits", () => {
    const half = 5n * 10n ** 17n; // 0.5 ether
    expect(formatHbot(half, 2)).toBe("0.5");
  });

  it("handles extremely large balances (~2^128 wei)", () => {
    const huge = 2n ** 128n;
    const result = formatHbot(huge);
    // Should not throw; result is a formatted number string
    expect(result.length).toBeGreaterThan(0);
  });

  it("formats sub-wei dust as 0 when digits=0", () => {
    expect(formatHbot(1n, 0)).toBe("0");
  });
});

// ---------------------------------------------------------------------------
// formatTimestamp
// ---------------------------------------------------------------------------
describe("formatTimestamp", () => {
  it("formats a known unix timestamp to en-US medium date", () => {
    // 1671321600 = Dec 18, 2022 00:00:00 UTC
    const result = formatTimestamp(1671321600n);
    expect(result).toContain("2022");
    expect(result).toContain("Dec");
  });

  it("handles epoch zero without throwing", () => {
    const result = formatTimestamp(0n);
    // Epoch 0 is Jan 1, 1970 UTC but may render as Dec 31, 1969 in western timezones
    expect(result).toMatch(/1969|1970/);
  });
});

// ---------------------------------------------------------------------------
// formatDuration
// ---------------------------------------------------------------------------
describe("formatDuration", () => {
  it("formats exactly 1 year", () => {
    expect(formatDuration(86_400n * 365n)).toBe("1 year");
  });

  it("formats exactly 3 years", () => {
    expect(formatDuration(86_400n * 365n * 3n)).toBe("3 years");
  });

  it("formats fractional years", () => {
    const result = formatDuration(86_400n * 500n);
    expect(result).toContain("years");
    expect(result).toMatch(/^\d+(\.\d)? years$/);
  });
});

// ---------------------------------------------------------------------------
// shortAddress
// ---------------------------------------------------------------------------
describe("shortAddress", () => {
  it("produces the expected 0x1234...abcd format", () => {
    const addr = "0x1234567890abcdef1234567890abcdef12345678" as `0x${string}`;
    expect(shortAddress(addr)).toBe("0x1234...5678");
  });
});

// ---------------------------------------------------------------------------
// computeSnapshot — happy paths (existing + new)
// ---------------------------------------------------------------------------
describe("computeSnapshot", () => {
  it("keeps tokens locked before the cliff", () => {
    const snapshot = computeSnapshot({
      now: 9n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 0n,
      revoked: false,
      contractBalance: 1_000n,
    });

    expect(snapshot.claimable).toBe(0n);
    expect(snapshot.remainingLocked).toBe(1_000n);
    expect(snapshot.percentVested).toBe(0);
  });

  it("recreates the linear vesting curve after the cliff", () => {
    const snapshot = computeSnapshot({
      now: 50n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 100n,
      revoked: false,
      contractBalance: 900n,
    });

    expect(snapshot.totalAllocation).toBe(1_000n);
    expect(snapshot.vested).toBe(500n);
    expect(snapshot.claimable).toBe(400n);
    expect(snapshot.remainingLocked).toBe(500n);
    expect(snapshot.percentVested).toBe(50);
  });

  it("fully vests once the duration has elapsed", () => {
    const snapshot = computeSnapshot({
      now: 120n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 200n,
      revoked: false,
      contractBalance: 800n,
    });

    expect(snapshot.claimable).toBe(800n);
    expect(snapshot.remainingLocked).toBe(0n);
    expect(snapshot.percentVested).toBe(100);
  });

  it("treats fully released contracts as complete", () => {
    const snapshot = computeSnapshot({
      now: 120n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 500n,
      revoked: false,
      contractBalance: 0n,
    });

    expect(snapshot.claimable).toBe(0n);
    expect(snapshot.totalAllocation).toBe(500n);
    expect(snapshot.percentVested).toBe(100);
  });

  it("fully vests a revoked contract", () => {
    const snapshot = computeSnapshot({
      now: 50n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 0n,
      revoked: true,
      contractBalance: 1_000n,
    });

    expect(snapshot.vested).toBe(1_000n);
    expect(snapshot.claimable).toBe(1_000n);
    expect(snapshot.revoked).toBe(true);
  });

  it("vests correctly at the exact cliff boundary (now === cliff)", () => {
    const snapshot = computeSnapshot({
      now: 10n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 0n,
      revoked: false,
      contractBalance: 1_000n,
    });

    // now === cliff means we passed the cliff; 10% should be vested
    expect(snapshot.vested).toBe(100n);
    expect(snapshot.claimable).toBe(100n);
    expect(snapshot.percentVested).toBe(10);
  });

  // --- adversarial ---

  it("treats zero balance + zero released as 100% vested", () => {
    const snapshot = computeSnapshot({
      now: 50n,
      start: 0n,
      cliff: 10n,
      duration: 100n,
      released: 0n,
      revoked: false,
      contractBalance: 0n,
    });

    // totalAllocation === 0 → vested = released (0), percentVested = 100
    expect(snapshot.totalAllocation).toBe(0n);
    expect(snapshot.percentVested).toBe(100);
  });

  it("handles now < start (future vesting) without error", () => {
    const snapshot = computeSnapshot({
      now: 0n,
      start: 100n,
      cliff: 200n,
      duration: 1_000n,
      released: 0n,
      revoked: false,
      contractBalance: 5_000n,
    });

    expect(snapshot.claimable).toBe(0n);
    expect(snapshot.vested).toBe(0n);
  });

  it("handles extremely large bigints (~2^128) without overflow", () => {
    const big = 2n ** 128n;
    const snapshot = computeSnapshot({
      now: big / 2n,
      start: 0n,
      cliff: 1n,
      duration: big,
      released: 0n,
      revoked: false,
      contractBalance: big,
    });

    // ~50% vested
    expect(snapshot.vested).toBe(big / 2n);
    expect(snapshot.percentVested).toBeCloseTo(50, 0);
  });

  it("computes end timestamp correctly", () => {
    const snapshot = computeSnapshot({
      now: 0n,
      start: 1000n,
      cliff: 2000n,
      duration: 5000n,
      released: 0n,
      revoked: false,
      contractBalance: 100n,
    });

    expect(snapshot.end).toBe(6000n);
    expect(snapshot.start).toBe(1000n);
    expect(snapshot.duration).toBe(5000n);
  });
});

// ---------------------------------------------------------------------------
// matchesWallet — happy + adversarial
// ---------------------------------------------------------------------------
describe("matchesWallet", () => {
  const entry = (beneficiary: string | null) => ({
    rank: null,
    vestingAddress: "0x1234567890123456789012345678901234567890" as `0x${string}`,
    beneficiary: beneficiary as `0x${string}` | null,
    start: null,
    cliff: null,
    duration: null,
    currentBalance: null,
    label: null,
    source: "registry" as const,
  });

  it("matches beneficiary addresses case-insensitively", () => {
    expect(
      matchesWallet(
        entry("0xABcDEFabcdefABCdefabCDefAbcdeFAbCDefABCD"),
        "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
      ),
    ).toBe(true);
  });

  it("returns false when beneficiary is null", () => {
    expect(
      matchesWallet(entry(null), "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd"),
    ).toBe(false);
  });

  it("returns false when wallet address is undefined", () => {
    expect(
      matchesWallet(
        entry("0xABcDEFabcdefABCdefabCDefAbcdeFAbCDefABCD"),
        undefined,
      ),
    ).toBe(false);
  });

  it("returns false for mismatched addresses", () => {
    expect(
      matchesWallet(
        entry("0x1111111111111111111111111111111111111111"),
        "0x2222222222222222222222222222222222222222",
      ),
    ).toBe(false);
  });
});
