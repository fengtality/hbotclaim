"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  BadgeHelp,
  Cable,
  ChevronRight,
  CircleAlert,
  DatabaseZap,
  Landmark,
  RefreshCcw,
  SearchCheck,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import {
  BaseError,
  isAddress,
  isAddressEqual,
  type Address,
  type Hash,
} from "viem";
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { mainnet } from "wagmi/chains";
import { VestingCard } from "@/components/vesting-card";
import {
  computeSnapshot,
  matchesWallet,
  shortAddress,
  type RegistryEntry,
} from "@/lib/claiming";
import { erc20Abi, HBOT_TOKEN_ADDRESS, tokenVestingAbi } from "@/lib/contracts";
import { registryEntries, registryMetadata } from "@/lib/registry";

type ResolvedEntry = {
  entry: RegistryEntry;
  beneficiary: Address | null;
  snapshot: ReturnType<typeof computeSnapshot> | null;
};
type PreflightState = {
  ok: boolean;
  gasEstimate?: string;
  error?: string;
};
type CardNotice = {
  tone: "info" | "success" | "error";
  message: string;
  txHash?: Hash | null;
};

function dedupeEntries(entries: RegistryEntry[]) {
  const seen = new Set<string>();
  const output: RegistryEntry[] = [];

  for (const entry of entries) {
    const normalized = entry.vestingAddress.toLowerCase();

    if (seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    output.push(entry);
  }

  return output;
}

function toBigInt(value: string | null) {
  return value ? BigInt(value) : null;
}

function getReadableError(error: unknown) {
  if (error instanceof BaseError) {
    return error.shortMessage;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong while preparing the claim transaction.";
}

function formatGasEstimate(value: string) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(Number(value));
}

export function ClaimApp() {
  const { address, chainId, isConnected } = useAccount();
  const { connectors, connect, isPending: isConnecting, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: mainnet.id });
  const { writeContractAsync, isPending: isWalletPrompting } = useWriteContract();

  const [lookupInput, setLookupInput] = useState("");
  const [lookupAddress, setLookupAddress] = useState<Address | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState("");
  const [manualContracts, setManualContracts] = useState<Address[]>([]);
  const [manualError, setManualError] = useState<string | null>(null);
  const [pendingContract, setPendingContract] = useState<Address | null>(null);
  const [cardNotices, setCardNotices] = useState<Record<string, CardNotice>>({});
  const [recentTransaction, setRecentTransaction] = useState<{
    hash: Hash;
    vestingAddress: Address;
  } | null>(null);
  const lookupInputId = useId();
  const lookupHintId = useId();
  const lookupErrorId = useId();
  const manualInputId = useId();
  const manualHintId = useId();
  const manualErrorId = useId();

  const isMainnet = chainId === mainnet.id;
  const registryMeta = registryMetadata;

  const discoveredContracts = useMemo(
    () => (address ? registryEntries.filter((entry) => matchesWallet(entry, address)) : []),
    [address],
  );

  const searchedContracts = useMemo(() => {
    if (!lookupAddress) {
      return [];
    }

    const exactVestingMatches = registryEntries.filter((entry) =>
      isAddressEqual(entry.vestingAddress, lookupAddress),
    );
    const beneficiaryMatches = registryEntries.filter((entry) =>
      isAddressEqual(entry.beneficiary as Address, lookupAddress),
    );

    return dedupeEntries([...exactVestingMatches, ...beneficiaryMatches]);
  }, [lookupAddress]);

  const manualEntries = manualContracts.map((vestingAddress) => ({
    rank: null,
    vestingAddress,
    beneficiary: null,
    start: null,
    cliff: null,
    duration: null,
    currentBalance: null,
    label: "Manual lookup",
    source: "manual" as const,
  })) satisfies RegistryEntry[];

  const visibleEntries = useMemo(
    () => dedupeEntries([...discoveredContracts, ...searchedContracts, ...manualEntries]),
    [discoveredContracts, manualEntries, searchedContracts],
  );

  const lookupResultsEmpty = Boolean(lookupAddress && searchedContracts.length === 0);

  const vestingQuery = useQuery({
    queryKey: ["vesting-reads", visibleEntries.map((entry) => entry.vestingAddress).join(",")],
    enabled: Boolean(publicClient) && visibleEntries.length > 0,
    queryFn: async (): Promise<ResolvedEntry[]> => {
      if (!publicClient) {
        return [];
      }

      const calls = visibleEntries.flatMap((entry) => [
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "beneficiary",
        },
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "start",
        },
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "cliff",
        },
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "duration",
        },
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "released",
          args: [HBOT_TOKEN_ADDRESS],
        },
        {
          address: entry.vestingAddress,
          abi: tokenVestingAbi,
          functionName: "revoked",
          args: [HBOT_TOKEN_ADDRESS],
        },
        {
          address: HBOT_TOKEN_ADDRESS,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [entry.vestingAddress],
        },
      ]);

      const results = await publicClient.multicall({
        allowFailure: true,
        contracts: calls,
      });

      return visibleEntries.map((entry, index) => {
        const baseIndex = index * 7;
        const beneficiaryResult = results[baseIndex];
        const startResult = results[baseIndex + 1];
        const cliffResult = results[baseIndex + 2];
        const durationResult = results[baseIndex + 3];
        const releasedResult = results[baseIndex + 4];
        const revokedResult = results[baseIndex + 5];
        const balanceResult = results[baseIndex + 6];

        const beneficiary =
          beneficiaryResult.status === "success"
            ? (beneficiaryResult.result as Address)
            : entry.beneficiary;
        const start =
          startResult.status === "success" ? (startResult.result as bigint) : toBigInt(entry.start);
        const cliff =
          cliffResult.status === "success" ? (cliffResult.result as bigint) : toBigInt(entry.cliff);
        const duration =
          durationResult.status === "success"
            ? (durationResult.result as bigint)
            : toBigInt(entry.duration);
        const released =
          releasedResult.status === "success" ? (releasedResult.result as bigint) : null;
        const revoked =
          revokedResult.status === "success"
            ? Boolean(revokedResult.result as unknown)
            : false;
        const contractBalance =
          balanceResult.status === "success" ? (balanceResult.result as bigint) : null;

        const snapshot =
          start !== null &&
          cliff !== null &&
          duration !== null &&
          released !== null &&
          contractBalance !== null
            ? computeSnapshot({
                now: BigInt(Math.floor(Date.now() / 1000)),
                start,
                cliff,
                duration,
                released,
                revoked,
                contractBalance,
              })
            : null;

        return {
          entry,
          beneficiary: beneficiary ?? null,
          snapshot,
        };
      });
    },
    refetchInterval: 30_000,
  });

  const resolvedEntries = vestingQuery.data ?? [];

  const preflightQuery = useQuery({
    queryKey: [
      "preflight",
      address,
      resolvedEntries
        .map(({ entry, snapshot, beneficiary }) =>
          `${entry.vestingAddress}:${beneficiary ?? "none"}:${snapshot?.claimable.toString() ?? "0"}`,
        )
        .join(","),
    ],
    enabled: Boolean(publicClient && address && resolvedEntries.length > 0),
    queryFn: async (): Promise<Record<string, PreflightState>> => {
      if (!publicClient || !address) {
        return {};
      }

      const nextState: Record<string, PreflightState> = {};

      await Promise.all(
        resolvedEntries.map(async ({ entry, beneficiary, snapshot }) => {
          if (
            !snapshot ||
            snapshot.claimable <= 0n ||
            !beneficiary ||
            !isAddressEqual(beneficiary, address)
          ) {
            return;
          }

          try {
            const simulation = await publicClient.simulateContract({
              abi: tokenVestingAbi,
              address: entry.vestingAddress,
              functionName: "release",
              args: [HBOT_TOKEN_ADDRESS],
              account: address,
            });
            const gasEstimate = await publicClient.estimateContractGas(simulation.request);

            nextState[entry.vestingAddress] = {
              ok: true,
              gasEstimate: gasEstimate.toString(),
            };
          } catch (error) {
            nextState[entry.vestingAddress] = {
              ok: false,
              error: getReadableError(error),
            };
          }
        }),
      );

      return nextState;
    },
    staleTime: 30_000,
  });

  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: recentTransaction?.hash,
  });

  useEffect(() => {
    if (!isConfirmed || !recentTransaction) {
      return;
    }

    setPendingContract(null);
    setCardNotices((current) => ({
      ...current,
      [recentTransaction.vestingAddress]: {
        tone: "success",
        message: "Claim confirmed onchain. Balances will refresh automatically.",
        txHash: recentTransaction.hash,
      },
    }));
    void vestingQuery.refetch();
    void preflightQuery.refetch();
  }, [isConfirmed, preflightQuery, recentTransaction, vestingQuery]);

  async function handleClaim(vestingAddress: Address) {
    if (!publicClient || !address) {
      setCardNotices((current) => ({
        ...current,
        [vestingAddress]: {
          tone: "error",
          message: "Connect the beneficiary wallet before attempting to claim.",
        },
      }));
      return;
    }

    try {
      setPendingContract(vestingAddress);
      setCardNotices((current) => ({
        ...current,
        [vestingAddress]: {
          tone: "info",
          message: "Simulating claim against the live contract...",
        },
      }));

      const simulation = await publicClient.simulateContract({
        abi: tokenVestingAbi,
        address: vestingAddress,
        functionName: "release",
        args: [HBOT_TOKEN_ADDRESS],
        account: address,
      });
      const gasEstimate = await publicClient.estimateContractGas(simulation.request);

      setCardNotices((current) => ({
        ...current,
        [vestingAddress]: {
          tone: "info",
          message: `Preflight passed. Estimated gas: ${formatGasEstimate(gasEstimate.toString())}. Confirm in your wallet to continue.`,
        },
      }));

      const hash = await writeContractAsync({
        ...simulation.request,
        gas: gasEstimate,
      });

      setRecentTransaction({
        hash,
        vestingAddress,
      });
      setCardNotices((current) => ({
        ...current,
        [vestingAddress]: {
          tone: "info",
          message: "Transaction submitted. Waiting for Ethereum confirmation.",
          txHash: hash,
        },
      }));
    } catch (error) {
      setPendingContract(null);
      setCardNotices((current) => ({
        ...current,
        [vestingAddress]: {
          tone: "error",
          message: getReadableError(error),
        },
      }));
    }
  }

  function runLookup() {
    const normalized = lookupInput.trim().toLowerCase();

    if (!isAddress(normalized)) {
      setLookupError("Enter a valid beneficiary or vesting contract address.");
      return;
    }

    setLookupAddress(normalized as Address);
    setLookupInput(normalized);
    setLookupError(null);
  }

  function addManualContract() {
    const normalizedInput = manualInput.trim().toLowerCase();

    if (!isAddress(normalizedInput)) {
      setManualError("Enter a valid Ethereum contract address.");
      return;
    }

    const normalized = normalizedInput as Address;

    if (visibleEntries.some((entry) => isAddressEqual(entry.vestingAddress, normalized))) {
      setManualError("That contract is already in the current results.");
      return;
    }

    setManualContracts((current) => [...current, normalized]);
    setManualInput("");
    setManualError(null);
  }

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
            <span className="eyebrow">HBOT claim console</span>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-[var(--ink-strong)] sm:text-5xl">
              One screen for finding, verifying, and claiming vested HBOT.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
              The app now derives its registry from a full onchain HBOT transfer scan, then checks
              each candidate contract against the live TokenVesting interface. Beneficiaries can
              search read-only first, then connect a wallet only when they are ready to claim.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="stat-card">
                <p className="stat-label">Registry coverage</p>
                <p className="stat-value">{registryMeta.vestingContracts.toLocaleString()}</p>
                <p className="stat-note">live vesting contracts</p>
              </div>
              <div className="stat-card">
                <p className="stat-label">Beneficiaries</p>
                <p className="stat-value">
                  {registryMeta.distinctBeneficiaries.toLocaleString()}
                </p>
                <p className="stat-note">distinct wallets discovered</p>
              </div>
              <div className="stat-card">
                <p className="stat-label">Last refresh</p>
                <p className="stat-value text-xl">
                  {registryMeta.generatedAt
                    ? new Intl.DateTimeFormat("en-US", {
                        dateStyle: "medium",
                      }).format(new Date(registryMeta.generatedAt))
                    : "Unavailable"}
                </p>
                <p className="stat-note">
                  {registryMeta.scanToBlock
                    ? `scan to block ${registryMeta.scanToBlock}`
                    : registryMeta.method === "top-holder-scan"
                      ? "legacy holder-scan registry"
                      : "scan metadata unavailable"}
                </p>
              </div>
            </div>
          </div>

          <aside className="panel wallet-panel">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">Wallet status</p>
                <h2 className="mt-2 text-2xl font-semibold text-[var(--ink-strong)]">
                  {isConnected ? shortAddress(address as Address) : "Not connected"}
                </h2>
              </div>
              {isConnected ? (
                <button className="ghost-button" onClick={() => disconnect()} type="button">
                  Disconnect
                </button>
              ) : null}
            </div>

            <div className="mt-5 space-y-3">
              <div className="status-row">
                <Cable className="h-4 w-4" />
                <span>{isConnected ? "Wallet detected" : "Connect a beneficiary wallet"}</span>
              </div>
              <div className="status-row">
                <Landmark className="h-4 w-4" />
                <span>{isMainnet ? "Ethereum mainnet" : "Wrong network selected"}</span>
              </div>
              <div className="status-row">
                <SearchCheck className="h-4 w-4" />
                <span>
                  {isConnected
                    ? `${discoveredContracts.length} automatic match${
                        discoveredContracts.length === 1 ? "" : "es"
                      }`
                    : "Search the registry without connecting"}
                </span>
              </div>
            </div>

            {isConnected ? (
              <div className="mt-6 space-y-3">
                {!isMainnet ? (
                  <button
                    className="action-button w-full"
                    disabled={isSwitching}
                    onClick={() => switchChain({ chainId: mainnet.id })}
                    type="button"
                  >
                    {isSwitching ? "Switching..." : "Switch to Ethereum mainnet"}
                  </button>
                ) : null}
                {connectError ? (
                  <p className="text-sm text-[var(--accent-strong)]" role="alert">
                    {connectError.message}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="mt-6 grid gap-3">
                {connectors.length > 0 ? (
                  connectors.map((connector) => (
                    <button
                      className="action-button w-full justify-between"
                      disabled={isConnecting}
                      key={connector.uid}
                      onClick={() => connect({ connector })}
                      type="button"
                    >
                      <span>Connect with {connector.name}</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  ))
                ) : (
                  <p className="text-sm leading-6 text-[var(--muted)]" role="status">
                    No wallet connectors are available in this environment. Install an injected
                    wallet or configure WalletConnect to continue.
                  </p>
                )}
                {connectError ? (
                  <p className="text-sm text-[var(--accent-strong)]" role="alert">
                    {connectError.message}
                  </p>
                ) : null}
              </div>
            )}
          </aside>
        </section>

        <section className="content-grid">
          <div className="space-y-6">
            <div className="panel">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="eyebrow">Discovery</p>
                  <h2 className="mt-2 text-2xl font-semibold text-[var(--ink-strong)]">
                    Full onchain registry plus live preflight checks
                  </h2>
                </div>
                <button
                  className="ghost-button"
                  disabled={vestingQuery.isFetching || preflightQuery.isFetching}
                  onClick={() => {
                    void vestingQuery.refetch();
                    void preflightQuery.refetch();
                  }}
                  type="button"
                >
                  <RefreshCcw className="h-4 w-4" />
                  Refresh reads
                </button>
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-3">
                <div className="mini-info">
                  <DatabaseZap className="h-4 w-4" />
                  <span>
                    Discovery now scans HBOT transfer history onchain instead of relying on the
                    current top-holder set.
                  </span>
                </div>
                <div className="mini-info">
                  <ArrowRightLeft className="h-4 w-4" />
                  <span>
                    Before opening the wallet, the app simulates the exact release call and
                    estimates gas for beneficiary-connected contracts.
                  </span>
                </div>
                <div className="mini-info">
                  <BadgeHelp className="h-4 w-4" />
                  <span>
                    Claims still use the original contract path only:
                    <code className="inline-code">release(HBOT_ADDRESS)</code>.
                  </span>
                </div>
              </div>
            </div>

            {isConnected && visibleEntries.length === 0 ? (
              <div className="panel">
                <div className="flex items-start gap-3 text-[var(--muted)]">
                  <CircleAlert className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-strong)]" />
                  <div className="space-y-2">
                    <h3 className="text-lg font-semibold text-[var(--ink-strong)]">
                      No vesting contracts found for this wallet
                    </h3>
                    <p>
                      Try a beneficiary search in the sidebar, or add a vesting contract manually if
                      you already know the address.
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            {lookupResultsEmpty ? (
              <div className="panel">
                <div className="flex items-start gap-3 text-[var(--muted)]">
                  <CircleAlert className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-strong)]" />
                  <div className="space-y-2">
                    <h3 className="text-lg font-semibold text-[var(--ink-strong)]">
                      No registry matches for {shortAddress(lookupAddress as Address)}
                    </h3>
                    <p>
                      That address did not match a discovered beneficiary or vesting contract in the
                      current registry. You can still add a contract manually below.
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            {vestingQuery.isLoading && visibleEntries.length > 0 ? (
              <div aria-live="polite" className="panel text-sm text-[var(--muted)]" role="status">
                Loading vesting state from Ethereum mainnet...
              </div>
            ) : null}

            {resolvedEntries.map(({ entry, beneficiary, snapshot }) => {
              const beneficiaryMatchesWallet =
                Boolean(address) && Boolean(beneficiary)
                  ? isAddressEqual(address as Address, beneficiary as Address)
                  : false;
              const canClaim =
                snapshot !== null &&
                isConnected &&
                isMainnet &&
                beneficiaryMatchesWallet &&
                snapshot.claimable > 0n &&
                !isWalletPrompting &&
                !isConfirming &&
                preflightQuery.data?.[entry.vestingAddress]?.ok !== false;

              const preflightState = preflightQuery.data?.[entry.vestingAddress];
              const cardNotice = cardNotices[entry.vestingAddress];

              let statusMessage = cardNotice?.message ?? null;
              let statusTone: "info" | "success" | "error" = cardNotice?.tone ?? "info";
              let txHash = cardNotice?.txHash ?? null;

              if (!cardNotice && preflightState?.error) {
                statusMessage = `Preflight failed: ${preflightState.error}`;
                statusTone = "error";
              } else if (
                !cardNotice &&
                preflightState?.gasEstimate &&
                snapshot &&
                snapshot.claimable > 0n &&
                beneficiaryMatchesWallet
              ) {
                statusMessage = `Preflight passed. Estimated gas: ${formatGasEstimate(
                  preflightState.gasEstimate,
                )}.`;
                statusTone = "info";
              }

              if (
                recentTransaction &&
                isAddressEqual(recentTransaction.vestingAddress, entry.vestingAddress)
              ) {
                txHash = recentTransaction.hash;
              }

              return (
                <VestingCard
                  beneficiary={beneficiary}
                  beneficiaryMatchesWallet={beneficiaryMatchesWallet}
                  canClaim={canClaim}
                  entry={entry}
                  isBusy={
                    pendingContract !== null &&
                    isAddressEqual(pendingContract, entry.vestingAddress)
                  }
                  isMainnet={isMainnet}
                  key={entry.vestingAddress}
                  onClaim={handleClaim}
                  snapshot={snapshot}
                  statusMessage={statusMessage}
                  statusTone={statusTone}
                  txHash={txHash}
                  walletConnected={isConnected}
                />
              );
            })}
          </div>

          <aside className="space-y-6">
            <div className="panel">
              <p className="eyebrow">Lookup first</p>
              <h3 className="mt-2 text-xl font-semibold text-[var(--ink-strong)]">
                Search by beneficiary or contract address
              </h3>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                This works without connecting a wallet, so support staff can inspect a vesting setup
                before asking the beneficiary to sign anything.
              </p>
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  runLookup();
                }}
              >
                <label className="eyebrow block" htmlFor={lookupInputId}>
                  Beneficiary or vesting address
                </label>
                <p className="text-sm leading-6 text-[var(--muted)]" id={lookupHintId}>
                  Paste a beneficiary wallet or TokenVesting contract address to search the current
                  registry.
                </p>
                <input
                  autoCapitalize="off"
                  autoComplete="off"
                  aria-describedby={lookupError ? `${lookupHintId} ${lookupErrorId}` : lookupHintId}
                  aria-invalid={lookupError ? "true" : "false"}
                  className="manual-input"
                  enterKeyHint="search"
                  id={lookupInputId}
                  inputMode="text"
                  onChange={(event) => setLookupInput(event.target.value)}
                  placeholder="Beneficiary or vesting address"
                  spellCheck={false}
                  type="text"
                  value={lookupInput}
                />
                <button className="ghost-button w-full justify-center" type="submit">
                  Search registry
                </button>
                {lookupError ? (
                  <p className="text-sm text-[var(--accent-strong)]" id={lookupErrorId} role="alert">
                    {lookupError}
                  </p>
                ) : null}
              </form>
            </div>

            <div className="panel">
              <p className="eyebrow">Fallback</p>
              <h3 className="mt-2 text-xl font-semibold text-[var(--ink-strong)]">
                Add a vesting contract manually
              </h3>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                Use this only when you already know the TokenVesting contract address and it is not
                in the current registry.
              </p>
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  addManualContract();
                }}
              >
                <label className="eyebrow block" htmlFor={manualInputId}>
                  TokenVesting contract address
                </label>
                <p className="text-sm leading-6 text-[var(--muted)]" id={manualHintId}>
                  Add a known TokenVesting contract when it has not been discovered in the shipped
                  registry yet.
                </p>
                <input
                  autoCapitalize="off"
                  autoComplete="off"
                  aria-describedby={manualError ? `${manualHintId} ${manualErrorId}` : manualHintId}
                  aria-invalid={manualError ? "true" : "false"}
                  className="manual-input"
                  enterKeyHint="done"
                  id={manualInputId}
                  inputMode="text"
                  onChange={(event) => setManualInput(event.target.value)}
                  placeholder="0x..."
                  spellCheck={false}
                  type="text"
                  value={manualInput}
                />
                <button className="ghost-button w-full justify-center" type="submit">
                  Add vesting contract
                </button>
                {manualError ? (
                  <p className="text-sm text-[var(--accent-strong)]" id={manualErrorId} role="alert">
                    {manualError}
                  </p>
                ) : null}
              </form>
            </div>

            <div className="panel">
              <p className="eyebrow">Operational notes</p>
              <div className="mt-4 space-y-4 text-sm leading-6 text-[var(--muted)]">
                <div className="mini-info">
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    WalletConnect support is enabled when
                    <code className="inline-code">NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID</code> is
                    configured.
                  </span>
                </div>
                <p>
                  {registryMeta.scanFromBlock && registryMeta.scanToBlock
                    ? `The registry was generated via a full HBOT transfer scan from block ${registryMeta.scanFromBlock} to ${registryMeta.scanToBlock}.`
                    : "This registry was generated before the full-transfer-scan metadata fields were introduced."}
                </p>
                <p>
                  Some beneficiaries own multiple vesting contracts. The UI intentionally keeps them
                  separate so each release call is explicit and auditable.
                </p>
                <p>
                  The original delegation flow is still omitted because the source guide marked it as
                  deprecated after March 1, 2023.
                </p>
                <p>
                  Need admin tooling? Visit
                  <a
                    className="ml-1 underline decoration-[var(--border-strong)] underline-offset-4"
                    href="/admin"
                  >
                    /admin
                  </a>
                  .
                </p>
              </div>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}
