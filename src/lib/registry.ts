import { formatUnits, isAddress, type Address } from "viem";
import type { RegistryEntry } from "@/lib/claiming";
import rawRegistry from "@/lib/generated/vesting-registry.json";

type RawRegistryContract = {
  rank?: number | null;
  vestingAddress?: string;
  beneficiary?: string | null;
  start?: string | null;
  cliff?: string | null;
  duration?: string | null;
  currentBalance?: string | null;
  currentBalanceRaw?: string | null;
  label?: string | null;
  firstFundingBlock?: string | null;
  firstFundingTxHash?: string | null;
};

type RawRegistryFile = {
  generatedAt?: string;
  source?: {
    method?: string;
    tokenAddress?: string;
    rpcUrl?: string;
    holdersScanned?: number;
    etherscanPages?: number;
    receiversScanned?: number;
    scanFromBlock?: string;
    scanToBlock?: string;
    scanChunkSize?: string;
  };
  summary?: {
    vestingContracts?: number;
    distinctBeneficiaries?: number;
  };
  vestingContracts?: RawRegistryContract[];
};

export type RegistryRecord = RegistryEntry & {
  currentBalanceRaw: string | null;
  firstFundingBlock: string | null;
  firstFundingTxHash: string | null;
};

export type RegistryMetadata = {
  generatedAt: string | null;
  method: string;
  tokenAddress: Address | null;
  rpcUrl: string | null;
  holdersScanned: number | null;
  etherscanPages: number | null;
  receiversScanned: number | null;
  scanFromBlock: string | null;
  scanToBlock: string | null;
  scanChunkSize: string | null;
  vestingContracts: number;
  distinctBeneficiaries: number;
};

function normalizeAddress(value: string | null | undefined): Address | null {
  if (!value || !isAddress(value)) {
    return null;
  }

  return value.toLowerCase() as Address;
}

function normalizeString(value: string | null | undefined) {
  return value && value.length > 0 ? value : null;
}

function normalizeCount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const sourceFile = rawRegistry as RawRegistryFile;

const normalizedRecords: RegistryRecord[] = (sourceFile.vestingContracts ?? []).reduce<
  RegistryRecord[]
>((records, entry) => {
    const vestingAddress = normalizeAddress(entry.vestingAddress);

    if (!vestingAddress) {
      return records;
    }

    const currentBalanceRaw = normalizeString(entry.currentBalanceRaw);
    const currentBalance =
      normalizeString(entry.currentBalance) ??
      (currentBalanceRaw ? formatUnits(BigInt(currentBalanceRaw), 18) : null);

    records.push({
      rank: typeof entry.rank === "number" ? entry.rank : null,
      vestingAddress,
      beneficiary: normalizeAddress(entry.beneficiary),
      start: normalizeString(entry.start),
      cliff: normalizeString(entry.cliff),
      duration: normalizeString(entry.duration),
      currentBalance,
      currentBalanceRaw,
      label: normalizeString(entry.label),
      firstFundingBlock: normalizeString(entry.firstFundingBlock),
      firstFundingTxHash: normalizeString(entry.firstFundingTxHash),
      source: "registry" as const,
    });

    return records;
  }, []);

const derivedDistinctBeneficiaries = new Set(
  normalizedRecords
    .map((entry) => entry.beneficiary)
    .filter((beneficiary): beneficiary is Address => beneficiary !== null),
).size;

const sourceMethod =
  normalizeString(sourceFile.source?.method) ??
  (normalizeCount(sourceFile.source?.holdersScanned) ? "top-holder-scan" : "unknown");

export const registryMetadata = {
  generatedAt: normalizeString(sourceFile.generatedAt),
  method: sourceMethod,
  tokenAddress: normalizeAddress(sourceFile.source?.tokenAddress),
  rpcUrl: normalizeString(sourceFile.source?.rpcUrl),
  holdersScanned: normalizeCount(sourceFile.source?.holdersScanned),
  etherscanPages: normalizeCount(sourceFile.source?.etherscanPages),
  receiversScanned: normalizeCount(sourceFile.source?.receiversScanned),
  scanFromBlock: normalizeString(sourceFile.source?.scanFromBlock),
  scanToBlock: normalizeString(sourceFile.source?.scanToBlock),
  scanChunkSize: normalizeString(sourceFile.source?.scanChunkSize),
  vestingContracts:
    normalizeCount(sourceFile.summary?.vestingContracts) ?? normalizedRecords.length,
  distinctBeneficiaries:
    normalizeCount(sourceFile.summary?.distinctBeneficiaries) ?? derivedDistinctBeneficiaries,
} satisfies RegistryMetadata;

export const registryRecords: RegistryRecord[] = normalizedRecords;
export const registryEntries: RegistryEntry[] = registryRecords;
