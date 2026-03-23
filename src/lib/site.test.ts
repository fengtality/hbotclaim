import { describe, expect, it } from "vitest";
import { getPublicRpcHost, getRpcUrl, getSiteUrl } from "./site";

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const originals: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    originals[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key];
    }
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(originals)) {
      if (originals[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originals[key];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// getSiteUrl
// ---------------------------------------------------------------------------
describe("getSiteUrl", () => {
  it("returns the env value when NEXT_PUBLIC_SITE_URL is set", () => {
    withEnv({ NEXT_PUBLIC_SITE_URL: "https://example.com" }, () => {
      const url = getSiteUrl();
      expect(url.toString()).toBe("https://example.com/");
    });
  });

  it("falls back to localhost when env is not set", () => {
    withEnv({ NEXT_PUBLIC_SITE_URL: undefined }, () => {
      const url = getSiteUrl();
      expect(url.toString()).toBe("http://localhost:3000/");
    });
  });

  it("falls back to localhost for a garbage URL", () => {
    withEnv({ NEXT_PUBLIC_SITE_URL: "not a valid url" }, () => {
      const url = getSiteUrl();
      expect(url.toString()).toBe("http://localhost:3000/");
    });
  });
});

// ---------------------------------------------------------------------------
// getRpcUrl
// ---------------------------------------------------------------------------
describe("getRpcUrl", () => {
  it("prefers HBOT_MAINNET_RPC_URL when set", () => {
    withEnv(
      {
        HBOT_MAINNET_RPC_URL: "https://hbot.example.com",
        NEXT_PUBLIC_MAINNET_RPC_URL: "https://public.example.com",
      },
      () => {
        expect(getRpcUrl()).toBe("https://hbot.example.com");
      },
    );
  });

  it("falls back to NEXT_PUBLIC_MAINNET_RPC_URL", () => {
    withEnv(
      {
        HBOT_MAINNET_RPC_URL: undefined,
        NEXT_PUBLIC_MAINNET_RPC_URL: "https://public.example.com",
      },
      () => {
        expect(getRpcUrl()).toBe("https://public.example.com");
      },
    );
  });

  it("falls back to the public default when neither is set", () => {
    withEnv(
      {
        HBOT_MAINNET_RPC_URL: undefined,
        NEXT_PUBLIC_MAINNET_RPC_URL: undefined,
      },
      () => {
        expect(getRpcUrl()).toBe("https://ethereum-rpc.publicnode.com");
      },
    );
  });
});

// ---------------------------------------------------------------------------
// getPublicRpcHost
// ---------------------------------------------------------------------------
describe("getPublicRpcHost", () => {
  it("extracts the host from a valid RPC URL", () => {
    withEnv(
      {
        HBOT_MAINNET_RPC_URL: "https://my-rpc.example.com/v1",
        NEXT_PUBLIC_MAINNET_RPC_URL: undefined,
      },
      () => {
        expect(getPublicRpcHost()).toBe("my-rpc.example.com");
      },
    );
  });

  it("returns 'unknown' when the RPC URL is garbage", () => {
    withEnv(
      {
        HBOT_MAINNET_RPC_URL: "not-a-url",
        NEXT_PUBLIC_MAINNET_RPC_URL: undefined,
      },
      () => {
        expect(getPublicRpcHost()).toBe("unknown");
      },
    );
  });
});
