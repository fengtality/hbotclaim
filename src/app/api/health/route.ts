import { NextRequest, NextResponse } from "next/server";
import packageJson from "../../../../package.json";
import { HBOT_TOKEN_ADDRESS } from "@/lib/contracts";
import { registryMetadata } from "@/lib/registry";
import { getPublicRpcHost, getRpcUrl, getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

async function checkRpc() {
  const startedAt = Date.now();
  const response = await fetch(getRpcUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_blockNumber",
      params: [],
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`RPC returned ${response.status}`);
  }

  const payload = (await response.json()) as {
    error?: { message?: string };
    result?: string;
  };

  if (payload.error) {
    throw new Error(payload.error.message || "RPC health check failed");
  }

  return {
    latestBlock: payload.result ?? null,
    latencyMs: Date.now() - startedAt,
  };
}

export async function GET(request: NextRequest) {
  const shouldCheckRpc = request.nextUrl.searchParams.get("checkRpc") === "1";

  let rpcCheck:
    | {
        ok: boolean;
        latestBlock: string | null;
        latencyMs: number;
        error?: string;
      }
    | null = null;

  if (shouldCheckRpc) {
    try {
      const result = await checkRpc();
      rpcCheck = {
        ok: true,
        latestBlock: result.latestBlock,
        latencyMs: result.latencyMs,
      };
    } catch (error) {
      rpcCheck = {
        ok: false,
        latestBlock: null,
        latencyMs: 0,
        error: error instanceof Error ? error.message : "RPC health check failed",
      };
    }
  }

  return NextResponse.json({
    ok: true,
    service: "hbotclaim",
    version: packageJson.version,
    now: new Date().toISOString(),
    siteUrl: getSiteUrl().toString(),
    rpc: {
      host: getPublicRpcHost(),
      walletConnectEnabled: Boolean(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID),
      checked: shouldCheckRpc,
      result: rpcCheck,
    },
    registry: {
      generatedAt: registryMetadata.generatedAt,
      method: registryMetadata.method,
      vestingContracts: registryMetadata.vestingContracts,
      distinctBeneficiaries: registryMetadata.distinctBeneficiaries,
      scanFromBlock: registryMetadata.scanFromBlock,
      scanToBlock: registryMetadata.scanToBlock,
      tokenAddress: HBOT_TOKEN_ADDRESS,
    },
  });
}
