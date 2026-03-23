import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  formatUnits,
  http,
  isAddress,
  isAddressEqual,
} from "viem";
import { mainnet } from "viem/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const registryPath = resolve(__dirname, "../src/lib/generated/vesting-registry.json");
const HBOT_TOKEN_ADDRESS = "0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB";
const rpcUrl =
  process.env.HBOT_MAINNET_RPC_URL ||
  process.env.NEXT_PUBLIC_MAINNET_RPC_URL ||
  "https://ethereum-rpc.publicnode.com";

const tokenVestingAbi = [
  {
    type: "function",
    name: "beneficiary",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "cliff",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "start",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "duration",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "released",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "revoked",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ type: "bool" }],
  },
] ;

const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
];

function computeSnapshot({
  now,
  start,
  cliff,
  duration,
  released,
  revoked,
  contractBalance,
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
  const remainingLocked = contractBalance > claimable ? contractBalance - claimable : 0n;
  const percentVested =
    totalAllocation === 0n ? 100 : Number((vested * 10_000n) / totalAllocation) / 100;

  return {
    claimable,
    contractBalance,
    duration,
    end,
    percentVested,
    released,
    remainingLocked,
    revoked,
    start,
    cliff,
    totalAllocation,
    vested,
  };
}

function shortAddress(address) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(Number(value) * 1000));
}

function formatHbot(value) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 4,
  }).format(Number(formatUnits(value, 18)));
}

function parseArgs(argv) {
  const json = argv.includes("--json");
  const positional = argv.filter((arg) => !arg.startsWith("--"));
  const address = positional[0];

  if (!address || !isAddress(address)) {
    console.error("Usage: npm run inspect:vesting -- <beneficiary-or-vesting-address> [--json]");
    process.exit(1);
  }

  return {
    address: address.toLowerCase(),
    json,
  };
}

async function loadRegistry() {
  const raw = await readFile(registryPath, "utf8");
  return JSON.parse(raw);
}

async function inspectContract(publicClient, vestingAddress) {
  const results = await publicClient.multicall({
    allowFailure: true,
    contracts: [
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "beneficiary",
      },
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "start",
      },
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "cliff",
      },
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "duration",
      },
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "released",
        args: [HBOT_TOKEN_ADDRESS],
      },
      {
        address: vestingAddress,
        abi: tokenVestingAbi,
        functionName: "revoked",
        args: [HBOT_TOKEN_ADDRESS],
      },
      {
        address: HBOT_TOKEN_ADDRESS,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [vestingAddress],
      },
    ],
  });

  if (results[0].status !== "success") {
    return {
      vestingAddress,
      valid: false,
      reason: "Address did not respond like a TokenVesting contract.",
    };
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const beneficiary = results[0].result.toLowerCase();
  const start = results[1].status === "success" ? results[1].result : null;
  const cliff = results[2].status === "success" ? results[2].result : null;
  const duration = results[3].status === "success" ? results[3].result : null;
  const released = results[4].status === "success" ? results[4].result : null;
  const revoked = results[5].status === "success" ? results[5].result : false;
  const contractBalance = results[6].status === "success" ? results[6].result : null;

  if (
    start === null ||
    cliff === null ||
    duration === null ||
    released === null ||
    contractBalance === null
  ) {
    return {
      vestingAddress,
      valid: false,
      reason: "The contract responded, but one or more required vesting reads failed.",
      beneficiary,
    };
  }

  return {
    vestingAddress,
    valid: true,
    beneficiary,
    snapshot: computeSnapshot({
      now,
      start,
      cliff,
      duration,
      released,
      revoked,
      contractBalance,
    }),
  };
}

async function main() {
  const { address, json } = parseArgs(process.argv.slice(2));
  const registry = await loadRegistry();
  const registryMatches = (registry.vestingContracts ?? []).filter(
    (entry) =>
      isAddressEqual(entry.vestingAddress, address) ||
      (entry.beneficiary && isAddressEqual(entry.beneficiary, address)),
  );
  const candidates =
    registryMatches.length > 0
      ? registryMatches.map((entry) => ({
          source: "registry",
          vestingAddress: entry.vestingAddress.toLowerCase(),
        }))
      : [{ source: "manual", vestingAddress: address }];

  const uniqueCandidates = [...new Map(candidates.map((entry) => [entry.vestingAddress, entry])).values()];
  const publicClient = createPublicClient({
    chain: mainnet,
    transport: http(rpcUrl),
  });

  const reports = await Promise.all(
    uniqueCandidates.map(async (candidate) => ({
      source: candidate.source,
      ...(await inspectContract(publicClient, candidate.vestingAddress)),
    })),
  );

  if (json) {
    console.log(
      JSON.stringify(
        {
          inputAddress: address,
          rpcUrl,
          reports,
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log(`Inspecting ${shortAddress(address)} on Ethereum mainnet`);
  console.log(`RPC: ${rpcUrl}`);
  console.log("");

  for (const report of reports) {
    console.log(`Contract: ${report.vestingAddress} (${report.source})`);

    if (!report.valid) {
      console.log(`  Status: invalid`);
      console.log(`  Reason: ${report.reason}`);
      console.log("");
      continue;
    }

    const { snapshot } = report;
    const matchesInput = isAddressEqual(report.beneficiary, address);
    const status =
      snapshot.claimable > 0n
        ? "claimable now"
        : snapshot.contractBalance === 0n
          ? "fully released"
          : snapshot.start > BigInt(Math.floor(Date.now() / 1000))
            ? "not started"
            : "locked or already claimed";

    console.log(`  Beneficiary: ${report.beneficiary}${matchesInput ? " (matches input)" : ""}`);
    console.log(`  Start: ${formatDate(snapshot.start)}`);
    console.log(`  Cliff: ${formatDate(snapshot.cliff)}`);
    console.log(`  End: ${formatDate(snapshot.end)}`);
    console.log(`  Status: ${status}${snapshot.revoked ? ", revoked" : ""}`);
    console.log(`  Claimable: ${formatHbot(snapshot.claimable)} HBOT`);
    console.log(`  Contract balance: ${formatHbot(snapshot.contractBalance)} HBOT`);
    console.log(`  Released: ${formatHbot(snapshot.released)} HBOT`);
    console.log(`  Remaining locked: ${formatHbot(snapshot.remainingLocked)} HBOT`);
    console.log(`  Vested: ${snapshot.percentVested.toFixed(2)}%`);
    console.log("");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
