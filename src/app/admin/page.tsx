import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Blocks,
  Cable,
  DatabaseZap,
  ShieldCheck,
  TerminalSquare,
} from "lucide-react";
import { shortAddress } from "@/lib/claiming";
import { HBOT_TOKEN_ADDRESS } from "@/lib/contracts";
import { registryMetadata, registryRecords } from "@/lib/registry";

export const metadata: Metadata = {
  title: "HBOT Claim Console Admin",
  description:
    "Operator view for the HBOT claim dapp registry, wallet support, and refresh workflow.",
};

function asBigInt(value: string | null) {
  return value ? BigInt(value) : 0n;
}

const recentContracts = [...registryRecords]
  .filter((record) => record.firstFundingBlock)
  .sort((left, right) => {
    const leftBlock = asBigInt(left.firstFundingBlock);
    const rightBlock = asBigInt(right.firstFundingBlock);

    if (leftBlock === rightBlock) {
      return left.vestingAddress.localeCompare(right.vestingAddress);
    }

    return leftBlock > rightBlock ? -1 : 1;
  })
  .slice(0, 8);

const envRows = [
  {
    label: "Client RPC",
    status: process.env.NEXT_PUBLIC_MAINNET_RPC_URL ? "Configured" : "Using fallback",
    note: process.env.NEXT_PUBLIC_MAINNET_RPC_URL || registryMetadata.rpcUrl || "PublicNode",
  },
  {
    label: "WalletConnect",
    status: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ? "Configured" : "Disabled",
    note: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
      ? "QR and mobile wallet support are available."
      : "Set NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID to enable mobile wallets.",
  },
  {
    label: "Scan window",
    status:
      registryMetadata.scanFromBlock && registryMetadata.scanToBlock
        ? "Captured"
        : "Legacy metadata",
    note:
      registryMetadata.scanFromBlock && registryMetadata.scanToBlock
        ? `${registryMetadata.scanFromBlock} -> ${registryMetadata.scanToBlock}`
        : "Refresh the registry to persist the full-transfer-scan metadata fields.",
  },
];

const runbook = [
  "npm install",
  "npm run refresh:registry",
  "npm run test",
  "npm run build",
];

export default function AdminPage() {
  return (
    <div className="min-h-screen overflow-x-hidden">
      <div className="orb orb-one" />
      <div className="orb orb-two" />
      <main
        className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        id="main-content"
      >
        <section className="hero-grid">
          <div className="panel hero-copy">
            <Link className="subtle-link" href="/">
              <ArrowLeft className="h-4 w-4" />
              Back to claim console
            </Link>

            <span className="eyebrow mt-6 inline-block">Admin console</span>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-[var(--ink-strong)] sm:text-5xl">
              Registry, wallet, and release-flow health in one place.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
              This view is for operators. It shows which discovery path generated the current
              registry, whether WalletConnect is live, and the safe refresh path for shipping a new
              registry artifact.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="stat-card">
                <p className="stat-label">Discovery method</p>
                <p className="stat-value text-xl capitalize">
                  {registryMetadata.method.replaceAll("-", " ")}
                </p>
                <p className="stat-note">HBOT token {shortAddress(HBOT_TOKEN_ADDRESS)}</p>
              </div>
              <div className="stat-card">
                <p className="stat-label">Registry size</p>
                <p className="stat-value">{registryMetadata.vestingContracts.toLocaleString()}</p>
                <p className="stat-note">
                  {registryMetadata.distinctBeneficiaries.toLocaleString()} beneficiaries
                </p>
              </div>
              <div className="stat-card">
                <p className="stat-label">Last artifact</p>
                <p className="stat-value text-xl">
                  {registryMetadata.generatedAt
                    ? new Intl.DateTimeFormat("en-US", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(registryMetadata.generatedAt))
                    : "Unavailable"}
                </p>
                <p className="stat-note">
                  {registryMetadata.receiversScanned
                    ? `${registryMetadata.receiversScanned.toLocaleString()} HBOT receivers checked`
                    : "Receiver scan count unavailable"}
                </p>
              </div>
            </div>
          </div>

          <aside className="panel wallet-panel">
            <p className="eyebrow">Environment</p>
            <div className="mt-5 space-y-3">
              {envRows.map((row) => (
                <div className="status-row" key={row.label}>
                  {row.label === "WalletConnect" ? (
                    <Cable className="h-4 w-4" />
                  ) : row.label === "Client RPC" ? (
                    <DatabaseZap className="h-4 w-4" />
                  ) : (
                    <Blocks className="h-4 w-4" />
                  )}
                  <span className="font-medium text-[var(--ink)]">{row.label}</span>
                  <span className="ml-auto text-right text-sm text-[var(--muted)]">
                    {row.status}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-5 space-y-3 text-sm leading-6 text-[var(--muted)]">
              {envRows.map((row) => (
                <p key={`${row.label}-note`}>
                  <span className="font-medium text-[var(--ink)]">{row.label}:</span> {row.note}
                </p>
              ))}
            </div>
          </aside>
        </section>

        <section className="content-grid">
          <div className="space-y-6">
            <div className="panel">
              <div className="flex items-start gap-3">
                <TerminalSquare className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-strong)]" />
                <div>
                  <p className="eyebrow">Runbook</p>
                  <h2 className="mt-2 text-2xl font-semibold text-[var(--ink-strong)]">
                    Refresh the registry as a build artifact, not a runtime side effect
                  </h2>
                </div>
              </div>

              <p className="mt-4 max-w-3xl text-sm leading-6 text-[var(--muted)]">
                The safe path is still a trusted Node process that scans mainnet, writes
                [vesting-registry.json](/Users/xxx/Desktop/Caelator/hbotclaim/src/lib/generated/vesting-registry.json),
                and then ships that artifact with the build. That avoids pretending a serverless
                filesystem write is durable when it is not.
              </p>

              <pre className="mt-5 overflow-x-auto rounded-[1.5rem] border border-[var(--border)] bg-[rgba(255,255,255,0.7)] px-5 py-4 font-mono text-sm leading-7 text-[var(--ink-strong)]">
{runbook.join("\n")}
              </pre>
            </div>

            <div className="panel">
              <p className="eyebrow">Registry source</p>
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="metric-card">
                  <p className="metric-label">RPC endpoint</p>
                  <p className="mt-2 text-sm leading-6 text-[var(--ink)]">
                    {registryMetadata.rpcUrl || "Unavailable"}
                  </p>
                </div>
                <div className="metric-card">
                  <p className="metric-label">Scan from block</p>
                  <p className="metric-value text-xl">{registryMetadata.scanFromBlock || "--"}</p>
                </div>
                <div className="metric-card">
                  <p className="metric-label">Scan to block</p>
                  <p className="metric-value text-xl">{registryMetadata.scanToBlock || "--"}</p>
                </div>
                <div className="metric-card">
                  <p className="metric-label">Chunk size</p>
                  <p className="metric-value text-xl">{registryMetadata.scanChunkSize || "--"}</p>
                </div>
              </div>
            </div>

            <div className="panel">
              <p className="eyebrow">Recently discovered contracts</p>
              <div className="mt-4 space-y-3">
                {recentContracts.length > 0 ? (
                  recentContracts.map((record) => (
                    <div
                      className="mini-info justify-between rounded-[1.5rem] border border-[var(--border)] bg-[rgba(255,255,255,0.65)]"
                      key={record.vestingAddress}
                    >
                      <div className="space-y-1">
                        <p className="font-medium text-[var(--ink)]">
                          {shortAddress(record.vestingAddress)}
                        </p>
                        <p className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
                          beneficiary {record.beneficiary ? shortAddress(record.beneficiary) : "--"}
                        </p>
                      </div>
                      <div className="text-right text-sm text-[var(--muted)]">
                        <p>funded at block {record.firstFundingBlock || "--"}</p>
                        {record.firstFundingTxHash ? (
                          <a
                            className="subtle-link justify-end"
                            href={`https://etherscan.io/tx/${record.firstFundingTxHash}`}
                            rel="noreferrer"
                            target="_blank"
                          >
                            View funding tx
                          </a>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[var(--muted)]">
                    Refresh the registry to capture first-funding metadata for this view.
                  </p>
                )}
              </div>
            </div>
          </div>

          <aside className="space-y-6">
            <div className="panel">
              <p className="eyebrow">Deployment notes</p>
              <div className="mt-4 space-y-4 text-sm leading-6 text-[var(--muted)]">
                <div className="mini-info">
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    The claim path stays intentionally narrow:
                    <code className="inline-code">release(HBOT_ADDRESS)</code>.
                  </span>
                </div>
                <p>
                  Keep the generated registry in source control or another durable artifact store so
                  production clients receive the same discovery set you verified.
                </p>
                <p>
                  WalletConnect is optional. If the project ID is missing, injected wallets still
                  work and the UI explains why QR-based mobile pairing is unavailable.
                </p>
                <p>
                  Use <code className="inline-code">/api/health</code> for load balancer and smoke
                  checks, or append <code className="inline-code">?checkRpc=1</code> to include a
                  live RPC ping.
                </p>
                <p>
                  GitHub Actions now cover continuous verification and weekly registry refresh PRs,
                  so operators are not relying on ad hoc local runs.
                </p>
                <p>
                  The legacy delegation flow remains excluded because the source material marked it
                  deprecated after March 1, 2023.
                </p>
              </div>
            </div>

            <div className="panel">
              <p className="eyebrow">Config checklist</p>
              <pre className="mt-4 overflow-x-auto rounded-[1.5rem] border border-[var(--border)] bg-[rgba(255,255,255,0.7)] px-5 py-4 font-mono text-xs leading-7 text-[var(--ink-strong)]">
NEXT_PUBLIC_SITE_URL=
NEXT_PUBLIC_MAINNET_RPC_URL=
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=
HBOT_MAINNET_RPC_URL=
HBOT_SCAN_FROM_BLOCK=13862482
HBOT_SCAN_CHUNK_SIZE=200000
              </pre>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}
