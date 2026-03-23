import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Clock3,
  Layers3,
  Wallet,
} from "lucide-react";
import type { Address, Hash } from "viem";
import {
  formatDuration,
  formatHbot,
  formatTimestamp,
  shortAddress,
  type RegistryEntry,
  type VestingSnapshot,
} from "@/lib/claiming";

type VestingCardProps = {
  entry: RegistryEntry;
  beneficiary: Address | null;
  snapshot: VestingSnapshot | null;
  canClaim: boolean;
  walletConnected: boolean;
  beneficiaryMatchesWallet: boolean;
  isMainnet: boolean;
  isBusy: boolean;
  statusMessage: string | null;
  statusTone?: "info" | "success" | "error";
  txHash: Hash | null;
  onClaim: (vestingAddress: Address) => void;
};

function metric(label: string, value: string, tone?: "accent" | "calm") {
  return (
    <div className="metric-card">
      <p className="metric-label">{label}</p>
      <p
        className={`metric-value ${
          tone === "accent"
            ? "text-[var(--accent-strong)]"
            : tone === "calm"
              ? "text-[var(--teal-strong)]"
              : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

export function VestingCard({
  entry,
  beneficiary,
  snapshot,
  canClaim,
  walletConnected,
  beneficiaryMatchesWallet,
  isMainnet,
  isBusy,
  statusMessage,
  statusTone = "info",
  txHash,
  onClaim,
}: VestingCardProps) {
  const explorerBase = "https://etherscan.io/address";
  const readable = Boolean(snapshot && beneficiary);
  const beneficiaryMismatch = walletConnected && beneficiary ? !beneficiaryMatchesWallet : false;

  return (
    <article aria-busy={isBusy || undefined} className="panel overflow-hidden">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill pill-accent">
                {entry.source === "manual"
                  ? "Manual lookup"
                  : entry.rank
                    ? `Rank #${entry.rank}`
                    : "Registry"}
              </span>
              {snapshot?.revoked ? <span className="pill">Revoked vesting</span> : null}
              {snapshot && snapshot.claimable > 0n ? (
                <span className="pill pill-calm">Claim ready</span>
              ) : null}
            </div>
            <div>
              <p className="eyebrow">TokenVesting contract</p>
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink-strong)]">
                {shortAddress(entry.vestingAddress)}
              </h2>
            </div>
            <div className="flex flex-wrap gap-3 text-sm text-[var(--muted)]">
              <span className="inline-flex items-center gap-2">
                <Wallet className="h-4 w-4" />
                Beneficiary {beneficiary ? shortAddress(beneficiary) : "Unknown"}
              </span>
              {snapshot ? (
                <span className="inline-flex items-center gap-2">
                  <Clock3 className="h-4 w-4" />
                  {formatDuration(snapshot.duration)}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-2">
                <Layers3 className="h-4 w-4" />
                {entry.source === "manual" ? "Manually added contract" : "Registry-backed discovery"}
              </span>
            </div>
          </div>

          <div className="hero-amount min-w-[14rem]">
            <p className="eyebrow">Claimable now</p>
            <p className="text-4xl font-semibold tracking-tight text-[var(--ink-strong)]">
              {snapshot ? formatHbot(snapshot.claimable, 3) : "--"}
            </p>
            <p className="text-sm text-[var(--muted)]">HBOT</p>
          </div>
        </div>

        {snapshot ? (
          <>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {metric("Contract balance", `${formatHbot(snapshot.contractBalance)} HBOT`)}
              {metric("Already released", `${formatHbot(snapshot.released)} HBOT`)}
              {metric("Still locked", `${formatHbot(snapshot.remainingLocked)} HBOT`)}
              {metric("Vested", `${snapshot.percentVested.toFixed(2)}%`, "calm")}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm text-[var(--muted)]">
                <span>Vesting progress</span>
                <span>{snapshot.percentVested.toFixed(2)}%</span>
              </div>
              <div
                aria-label="Vesting progress"
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={Math.min(snapshot.percentVested, 100)}
                className="progress-shell"
                role="progressbar"
              >
                <div
                  className="progress-fill"
                  style={{ width: `${Math.min(snapshot.percentVested, 100)}%` }}
                />
              </div>
              <div className="grid gap-3 text-sm text-[var(--muted)] md:grid-cols-3">
                <p>Start {formatTimestamp(snapshot.start)}</p>
                <p>Cliff {formatTimestamp(snapshot.cliff)}</p>
                <p>Complete {formatTimestamp(snapshot.end)}</p>
              </div>
            </div>
          </>
        ) : (
          <div className="inline-flex items-start gap-3 rounded-3xl border border-dashed border-[var(--border-strong)] bg-white/50 px-4 py-4 text-sm text-[var(--muted)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              This address did not return the expected TokenVesting reads. If this is your
              contract, double-check the address or refresh the registry.
            </p>
          </div>
        )}

        {beneficiaryMismatch ? (
          <div
            className="inline-flex items-start gap-3 rounded-3xl border border-[var(--border-strong)] bg-[var(--warning-surface)] px-4 py-4 text-sm text-[var(--ink)]"
            role="alert"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              The connected wallet does not match the contract beneficiary onchain, so claiming
              is disabled.
            </p>
          </div>
        ) : null}

        {statusMessage ? (
          <div
            aria-atomic="true"
            aria-live={statusTone === "error" ? "assertive" : "polite"}
            className={`inline-flex items-start gap-3 rounded-3xl border px-4 py-4 text-sm ${
              statusTone === "error"
                ? "border-[var(--border-strong)] bg-[var(--warning-surface)] text-[var(--ink)]"
                : statusTone === "success"
                  ? "border-[rgba(47,125,109,0.2)] bg-[rgba(229,247,242,0.92)] text-[var(--ink)]"
                : "border-[var(--border)] bg-white/70 text-[var(--muted)]"
            }`}
            role={statusTone === "error" ? "alert" : "status"}
          >
            {statusTone === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-strong)]" />
            ) : (
              <BadgeCheck
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  statusTone === "success" ? "text-[var(--teal-strong)]" : "text-[var(--muted)]"
                }`}
              />
            )}
            <p>{statusMessage}</p>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-3">
            <a
              className="subtle-link"
              href={`${explorerBase}/${entry.vestingAddress}#code`}
              target="_blank"
              rel="noreferrer"
            >
              View contract
              <ArrowUpRight className="h-4 w-4" />
            </a>
            {beneficiary ? (
              <a
                className="subtle-link"
                href={`${explorerBase}/${beneficiary}`}
                target="_blank"
                rel="noreferrer"
              >
                View beneficiary
                <ArrowUpRight className="h-4 w-4" />
              </a>
            ) : null}
            {txHash ? (
              <a
                className="subtle-link"
                href={`https://etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noreferrer"
              >
                View transaction
                <ArrowUpRight className="h-4 w-4" />
              </a>
            ) : null}
          </div>

          <button
            className="action-button"
            disabled={!canClaim || !readable || isBusy}
            onClick={() => onClaim(entry.vestingAddress)}
            type="button"
          >
            {isBusy
              ? "Waiting for confirmation..."
              : !walletConnected
                ? "Connect beneficiary wallet"
                : !beneficiaryMatchesWallet
                  ? "Beneficiary wallet required"
                : !isMainnet
                  ? "Switch to Ethereum mainnet"
                  : snapshot && snapshot.claimable === 0n
                    ? "Nothing claimable"
                    : "Claim HBOT"}
          </button>
        </div>
      </div>
    </article>
  );
}
