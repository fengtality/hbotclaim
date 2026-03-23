import { describe, expect, it } from "vitest";
import { HBOT_TOKEN_ADDRESS, tokenVestingAbi, erc20Abi } from "./contracts";

describe("contracts constants", () => {
  it("HBOT_TOKEN_ADDRESS matches the expected checksum address", () => {
    expect(HBOT_TOKEN_ADDRESS).toBe(
      "0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB",
    );
  });

  it("tokenVestingAbi has exactly 7 entries", () => {
    expect(tokenVestingAbi).toHaveLength(7);
  });

  it("tokenVestingAbi contains all expected function names", () => {
    const names = tokenVestingAbi.map((entry) => entry.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "beneficiary",
        "cliff",
        "start",
        "duration",
        "released",
        "revoked",
        "release",
      ]),
    );
  });

  it("erc20Abi is a non-empty array", () => {
    expect(Array.isArray(erc20Abi)).toBe(true);
    expect(erc20Abi.length).toBeGreaterThan(0);
  });
});
