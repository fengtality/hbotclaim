import { afterEach, describe, expect, it, vi } from "vitest";
import {
  batchEthCall,
  decodeAbiUintReturn,
  decodeAddressFromTopic,
  decodeAddressReturn,
  decodeUintReturn,
  mergeTransferReceivers,
} from "./registry-generator.mjs";

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// decodeAddressFromTopic
// ---------------------------------------------------------------------------
describe("decodeAddressFromTopic", () => {
  it("decodes a standard padded topic to a lowercase address", () => {
    const topic =
      "0x000000000000000000000000BaB545da9730607f78310c9336dD44677b2d4Ac7";
    expect(decodeAddressFromTopic(topic)).toBe(
      "0xbab545da9730607f78310c9336dd44677b2d4ac7",
    );
  });

  it("returns null for null input", () => {
    expect(decodeAddressFromTopic(null)).toBeNull();
  });

  it("returns null for undefined input", () => {
    expect(decodeAddressFromTopic(undefined)).toBeNull();
  });

  it("returns null for '0x'", () => {
    expect(decodeAddressFromTopic("0x")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(decodeAddressFromTopic("")).toBeNull();
  });

  it("returns null for malformed topic lengths", () => {
    expect(decodeAddressFromTopic("0xabcdef")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// decodeAddressReturn
// ---------------------------------------------------------------------------
describe("decodeAddressReturn", () => {
  it("decodes a padded ABI return value to a lowercase address", () => {
    const encoded =
      "0x000000000000000000000000748A8A02EB19E9D8E736834C3D81F03B79BDD5A8";
    expect(decodeAddressReturn(encoded)).toBe(
      "0x748a8a02eb19e9d8e736834c3d81f03b79bdd5a8",
    );
  });

  it("returns null for null", () => {
    expect(decodeAddressReturn(null)).toBeNull();
  });

  it("returns null for '0x'", () => {
    expect(decodeAddressReturn("0x")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(decodeAddressReturn("")).toBeNull();
  });

  it("returns null for malformed ABI payloads", () => {
    expect(decodeAddressReturn("0xabcdef")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// decodeUintReturn
// ---------------------------------------------------------------------------
describe("decodeUintReturn", () => {
  it("decodes a hex uint to bigint", () => {
    expect(decodeUintReturn("0x2a")).toBe(42n);
  });

  it("decodes hex zero", () => {
    expect(decodeUintReturn("0x0")).toBe(0n);
  });

  it("decodes a large hex value", () => {
    expect(decodeUintReturn("0xffffffffffffffff")).toBe(
      18_446_744_073_709_551_615n,
    );
  });

  it("returns null for null", () => {
    expect(decodeUintReturn(null)).toBeNull();
  });

  it("returns null for '0x'", () => {
    expect(decodeUintReturn("0x")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(decodeUintReturn("")).toBeNull();
  });

  it("returns null for invalid hex", () => {
    expect(decodeUintReturn("not-hex")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// decodeAbiUintReturn
// ---------------------------------------------------------------------------
describe("decodeAbiUintReturn", () => {
  it("decodes a 32-byte ABI word to bigint", () => {
    expect(
      decodeAbiUintReturn(
        "0x000000000000000000000000000000000000000000000000000000000000002a",
      ),
    ).toBe(42n);
  });

  it("returns null for malformed ABI words", () => {
    expect(decodeAbiUintReturn("0x2a")).toBeNull();
    expect(decodeAbiUintReturn("not-hex")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// mergeTransferReceivers
// ---------------------------------------------------------------------------
describe("mergeTransferReceivers", () => {
  const TRANSFER_TOPIC =
    "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

  it("preserves the earliest funding block for duplicate receivers", () => {
    const merged = mergeTransferReceivers([
      {
        blockNumber: "0x20",
        transactionHash: "0xsecond",
        topics: [
          TRANSFER_TOPIC,
          "0x0000000000000000000000000000000000000000000000000000000000000000",
          "0x000000000000000000000000BaB545da9730607f78310c9336dD44677b2d4Ac7",
        ],
      },
      {
        blockNumber: "0x10",
        transactionHash: "0xfirst",
        topics: [
          TRANSFER_TOPIC,
          "0x0000000000000000000000000000000000000000000000000000000000000000",
          "0x000000000000000000000000BaB545da9730607f78310c9336dD44677b2d4Ac7",
        ],
      },
    ]);

    const receiver = merged.get("0xbab545da9730607f78310c9336dd44677b2d4ac7");
    expect(receiver).toEqual({
      address: "0xbab545da9730607f78310c9336dd44677b2d4ac7",
      firstFundingBlock: 16n,
      firstFundingTxHash: "0xfirst",
    });
  });

  it("returns an empty map for an empty log array", () => {
    const merged = mergeTransferReceivers([]);
    expect(merged.size).toBe(0);
  });

  it("skips logs where the receiver is the zero address", () => {
    const merged = mergeTransferReceivers([
      {
        blockNumber: "0x1",
        transactionHash: "0xtx",
        topics: [
          TRANSFER_TOPIC,
          "0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "0x0000000000000000000000000000000000000000000000000000000000000000",
        ],
      },
    ]);

    expect(merged.size).toBe(0);
  });

  it("handles logs with missing topics gracefully", () => {
    const merged = mergeTransferReceivers([
      {
        blockNumber: "0x1",
        transactionHash: "0xtx",
        topics: undefined,
      },
    ]);

    expect(merged.size).toBe(0);
  });

  it("correctly merges a single log", () => {
    const merged = mergeTransferReceivers([
      {
        blockNumber: "0xff",
        transactionHash: "0xonly",
        topics: [
          TRANSFER_TOPIC,
          "0x0000000000000000000000000000000000000000000000000000000000000000",
          "0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        ],
      },
    ]);

    expect(merged.size).toBe(1);
    const receiver = merged.get("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(receiver?.firstFundingBlock).toBe(255n);
    expect(receiver?.firstFundingTxHash).toBe("0xonly");
  });
});

// ---------------------------------------------------------------------------
// batchEthCall
// ---------------------------------------------------------------------------
describe("batchEthCall", () => {
  it("returns responses in request order even if the RPC payload is shuffled", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => [
        { id: 2, result: "0x2" },
        { id: 1, result: "0x1" },
      ],
    })));

    await expect(
      batchEthCall("https://rpc.example.com", [
        { to: "0x1", data: "0xaaa" },
        { to: "0x2", data: "0xbbb" },
      ]),
    ).resolves.toEqual([
      { id: 1, result: "0x1", error: null },
      { id: 2, result: "0x2", error: null },
    ]);
  });

  it("throws when the RPC response count does not match the call count", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => [{ id: 1, result: "0x1" }],
    })));

    await expect(
      batchEthCall("https://rpc.example.com", [
        { to: "0x1", data: "0xaaa" },
        { to: "0x2", data: "0xbbb" },
      ]),
    ).rejects.toThrow("Batch eth_call returned 1 results for 2 calls");
  });

  it("preserves per-call RPC errors in the ordered batch response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => [
        { id: 1, result: "0x1" },
        { id: 2, error: { message: "boom" } },
      ],
    })));

    await expect(
      batchEthCall("https://rpc.example.com", [
        { to: "0x1", data: "0xaaa" },
        { to: "0x2", data: "0xbbb" },
      ]),
    ).resolves.toEqual([
      { id: 1, result: "0x1", error: null },
      { id: 2, result: null, error: { message: "boom" } },
    ]);
  });
});
