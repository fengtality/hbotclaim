import { formatUnits, isAddressEqual, type Address } from "viem";

export type RegistryEntry = {
  rank: number | null;
  vestingAddress: Address;
  beneficiary: Address | null;
  start: string | null;
  cliff: string | null;
  duration: string | null;
  currentBalance: string | null;
  label: string | null;
  source: "registry" | "manual";
};

export type VestingSnapshot = {
  claimable: bigint;
  released: bigint;
  contractBalance: bigint;
  totalAllocation: bigint;
  vested: bigint;
  remainingLocked: bigint;
  percentVested: number;
  start: bigint;
  cliff: bigint;
  duration: bigint;
  end: bigint;
  revoked: boolean;
};

function formatNumber(value: number, digits: number) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatHbot(value: bigint, digits = 4) {
  return formatNumber(Number(formatUnits(value, 18)), digits);
}

export function formatTimestamp(value: bigint) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(new Date(Number(value) * 1000));
}

export function formatDuration(value: bigint) {
  const days = Number(value / 86_400n);
  const years = Math.round((days / 365) * 10) / 10;

  if (days % 365 === 0) {
    return `${days / 365} year${days === 365 ? "" : "s"}`;
  }

  return `${years} years`;
}

export function shortAddress(address: Address) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function computeSnapshot({
  now,
  start,
  cliff,
  duration,
  released,
  revoked,
  contractBalance,
}: {
  now: bigint;
  start: bigint;
  cliff: bigint;
  duration: bigint;
  released: bigint;
  revoked: boolean;
  contractBalance: bigint;
}) {
  const totalAllocation = contractBalance + released;
  const end = start + duration;

  let vested = 0n;

  if (totalAllocation === 0n) {
    vested = released;
  } else if (now < cliff) {
    vested = 0n;
  } else if (now >= end || revoked) {
    vested = totalAllocation;
  } else {
    vested = (totalAllocation * (now - start)) / duration;
  }

  const claimable = vested > released ? vested - released : 0n;
  const remainingLocked =
    contractBalance > claimable ? contractBalance - claimable : 0n;
  const percentVested =
    totalAllocation === 0n
      ? 100
      : Number((vested * 10_000n) / totalAllocation) / 100;

  return {
    claimable,
    released,
    contractBalance,
    totalAllocation,
    vested,
    remainingLocked,
    percentVested,
    start,
    cliff,
    duration,
    end,
    revoked,
  } satisfies VestingSnapshot;
}

export function matchesWallet(entry: RegistryEntry, address: Address | undefined) {
  if (!address || !entry.beneficiary) {
    return false;
  }

  return isAddressEqual(entry.beneficiary, address);
}
