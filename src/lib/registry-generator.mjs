import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { formatUnits } from "viem";

export const HBOT_TOKEN_ADDRESS = "0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB";
export const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const BENEFICIARY_SELECTOR = "0x38af3eed";
export const CLIFF_SELECTOR = "0x13d033c0";
export const START_SELECTOR = "0xbe9a6555";
export const DURATION_SELECTOR = "0x0fb5a6b4";
export const BALANCE_OF_SELECTOR = "0x70a08231";
export const DEFAULT_RPC_URL = "https://ethereum-rpc.publicnode.com";
export const DEFAULT_SCAN_FROM_BLOCK = 13_862_482n;
export const DEFAULT_SCAN_CHUNK_SIZE = 200_000n;
export const DEFAULT_BATCH_SIZE = 100;
export const REGISTRY_OUTPUT_PATH = resolve(
  process.cwd(),
  "src/lib/generated/vesting-registry.json",
);
const ABI_WORD_REGEX = /^0x[0-9a-fA-F]{64}$/;
const HEX_QUANTITY_REGEX = /^0x[0-9a-fA-F]+$/;

function toHex(value) {
  return `0x${value.toString(16)}`;
}

function padAddress(address) {
  return `0x${address.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

export function decodeAddressFromTopic(topic) {
  if (!topic || !ABI_WORD_REGEX.test(topic)) {
    return null;
  }

  return `0x${topic.slice(-40).toLowerCase()}`;
}

export function decodeAddressReturn(hex) {
  if (!hex || !ABI_WORD_REGEX.test(hex)) {
    return null;
  }

  return `0x${hex.slice(-40).toLowerCase()}`;
}

export function decodeUintReturn(hex) {
  if (!hex || !HEX_QUANTITY_REGEX.test(hex)) {
    return null;
  }

  return BigInt(hex);
}

export function decodeAbiUintReturn(hex) {
  if (!hex || !ABI_WORD_REGEX.test(hex)) {
    return null;
  }

  return BigInt(hex);
}

export function mergeTransferReceivers(logs, receiverMap = new Map()) {
  for (const log of logs) {
    const to = decodeAddressFromTopic(log.topics?.[2]);

    if (!to || to === "0x0000000000000000000000000000000000000000") {
      continue;
    }

    const blockNumber = decodeUintReturn(log.blockNumber);
    const txHash = log.transactionHash ?? null;
    const existing = receiverMap.get(to);

    if (!existing || (blockNumber !== null && blockNumber < existing.firstFundingBlock)) {
      receiverMap.set(to, {
        address: to,
        firstFundingBlock: blockNumber ?? 0n,
        firstFundingTxHash: txHash,
      });
    }
  }

  return receiverMap;
}

async function rpcRequest(rpcUrl, payload) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`RPC request failed with ${response.status}`);
  }

  return response.json();
}

export async function getLatestBlockNumber(rpcUrl) {
  const json = await rpcRequest(rpcUrl, {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_blockNumber",
    params: [],
  });

  if (json.error) {
    throw new Error(json.error.message || "Failed to fetch latest block");
  }

  return BigInt(json.result);
}

async function getLogsRange({ rpcUrl, tokenAddress, fromBlock, toBlock }) {
  const json = await rpcRequest(rpcUrl, {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_getLogs",
    params: [
      {
        address: tokenAddress,
        fromBlock: toHex(fromBlock),
        toBlock: toHex(toBlock),
        topics: [TRANSFER_TOPIC],
      },
    ],
  });

  if (json.error) {
    throw new Error(json.error.message || "Failed to fetch logs");
  }

  return json.result ?? [];
}

async function getLogsAdaptive({ rpcUrl, tokenAddress, fromBlock, toBlock }) {
  try {
    return await getLogsRange({ rpcUrl, tokenAddress, fromBlock, toBlock });
  } catch (error) {
    if (fromBlock === toBlock) {
      throw error;
    }

    const midpoint = fromBlock + (toBlock - fromBlock) / 2n;
    const [left, right] = await Promise.all([
      getLogsAdaptive({
        rpcUrl,
        tokenAddress,
        fromBlock,
        toBlock: midpoint,
      }),
      getLogsAdaptive({
        rpcUrl,
        tokenAddress,
        fromBlock: midpoint + 1n,
        toBlock,
      }),
    ]);

    return [...left, ...right];
  }
}

export async function collectTransferReceivers({
  rpcUrl = DEFAULT_RPC_URL,
  tokenAddress = HBOT_TOKEN_ADDRESS,
  fromBlock = DEFAULT_SCAN_FROM_BLOCK,
  toBlock,
  chunkSize = DEFAULT_SCAN_CHUNK_SIZE,
  logger = console,
}) {
  const latestBlock = toBlock ?? (await getLatestBlockNumber(rpcUrl));
  const receiverMap = new Map();

  for (let start = fromBlock; start <= latestBlock; start += chunkSize) {
    const end = start + chunkSize - 1n > latestBlock ? latestBlock : start + chunkSize - 1n;
    const logs = await getLogsAdaptive({
      rpcUrl,
      tokenAddress,
      fromBlock: start,
      toBlock: end,
    });

    mergeTransferReceivers(logs, receiverMap);

    if (logger?.log) {
      logger.log(
        `Scanned HBOT transfers ${start.toString()}-${end.toString()} (${logs.length} logs, ${receiverMap.size} unique receivers)`,
      );
    }
  }

  return {
    latestBlock,
    receivers: Array.from(receiverMap.values()).sort((left, right) =>
      left.firstFundingBlock > right.firstFundingBlock ? 1 : -1,
    ),
  };
}

export async function batchEthCall(rpcUrl, calls) {
  const payload = calls.map((call, index) => ({
    jsonrpc: "2.0",
    id: index + 1,
    method: "eth_call",
    params: [{ to: call.to, data: call.data }, "latest"],
  }));

  const json = await rpcRequest(rpcUrl, payload);

  if (!Array.isArray(json)) {
    throw new Error("Batch eth_call did not return an array");
  }

  if (json.length !== calls.length) {
    throw new Error(
      `Batch eth_call returned ${json.length} results for ${calls.length} calls`,
    );
  }

  const responseMap = new Map();

  for (const item of json) {
    if (typeof item?.id !== "number" || item.id < 1 || item.id > calls.length) {
      throw new Error("Batch eth_call returned an invalid response id");
    }

    if (responseMap.has(item.id)) {
      throw new Error(`Batch eth_call returned a duplicate response id: ${item.id}`);
    }

    responseMap.set(item.id, item);
  }

  return payload.map(({ id }) => {
    const item = responseMap.get(id);

    if (!item) {
      throw new Error(`Batch eth_call omitted response id ${id}`);
    }

    return {
      id,
      result: item.result ?? null,
      error: item.error ?? null,
    };
  });
}

async function readSelectorForAddresses({
  rpcUrl,
  addresses,
  selector,
  batchSize = DEFAULT_BATCH_SIZE,
}) {
  const results = [];

  for (let index = 0; index < addresses.length; index += batchSize) {
    const chunk = addresses.slice(index, index + batchSize);
    const response = await batchEthCall(
      rpcUrl,
      chunk.map((address) => ({
        to: address,
        data: selector,
      })),
    );

    results.push(
      ...response.map((item) => (item.error ? null : item.result ?? null)),
    );
  }

  return results;
}

export async function buildVestingRegistry({
  rpcUrl = DEFAULT_RPC_URL,
  tokenAddress = HBOT_TOKEN_ADDRESS,
  scanFromBlock = DEFAULT_SCAN_FROM_BLOCK,
  scanChunkSize = DEFAULT_SCAN_CHUNK_SIZE,
  logger = console,
} = {}) {
  const { latestBlock, receivers } = await collectTransferReceivers({
    rpcUrl,
    tokenAddress,
    fromBlock: scanFromBlock,
    chunkSize: scanChunkSize,
    logger,
  });

  const receiverAddresses = receivers.map((receiver) => receiver.address);
  const beneficiaryResults = await readSelectorForAddresses({
    rpcUrl,
    addresses: receiverAddresses,
    selector: BENEFICIARY_SELECTOR,
  });

  const candidates = receivers
    .map((receiver, index) => ({
      ...receiver,
      beneficiary: decodeAddressReturn(beneficiaryResults[index]),
    }))
    .filter((receiver) => receiver.beneficiary);

  const candidateAddresses = candidates.map((candidate) => candidate.address);

  const [startResults, cliffResults, durationResults, balanceResults] = await Promise.all([
    readSelectorForAddresses({
      rpcUrl,
      addresses: candidateAddresses,
      selector: START_SELECTOR,
    }),
    readSelectorForAddresses({
      rpcUrl,
      addresses: candidateAddresses,
      selector: CLIFF_SELECTOR,
    }),
    readSelectorForAddresses({
      rpcUrl,
      addresses: candidateAddresses,
      selector: DURATION_SELECTOR,
    }),
    readSelectorForAddresses({
      rpcUrl,
      addresses: candidateAddresses,
      selector: `${BALANCE_OF_SELECTOR}${padAddress(tokenAddress).slice(2)}`,
    }),
  ]);

  const vestingContracts = candidates
    .map((candidate, index) => {
      const start = decodeAbiUintReturn(startResults[index]);
      const cliff = decodeAbiUintReturn(cliffResults[index]);
      const duration = decodeAbiUintReturn(durationResults[index]);
      const currentBalanceRaw = decodeAbiUintReturn(balanceResults[index]) ?? 0n;

      if (start === null || cliff === null || duration === null) {
        return null;
      }

      return {
        rank: null,
        vestingAddress: candidate.address,
        beneficiary: candidate.beneficiary,
        start: start.toString(),
        cliff: cliff.toString(),
        duration: duration.toString(),
        currentBalance: formatUnits(currentBalanceRaw, 18),
        currentBalanceRaw: currentBalanceRaw.toString(),
        label: null,
        firstFundingBlock: candidate.firstFundingBlock.toString(),
        firstFundingTxHash: candidate.firstFundingTxHash,
      };
    })
    .filter(Boolean)
    .sort((left, right) => {
      const leftBlock = BigInt(left.firstFundingBlock);
      const rightBlock = BigInt(right.firstFundingBlock);

      if (leftBlock === rightBlock) {
        return left.vestingAddress.localeCompare(right.vestingAddress);
      }

      return leftBlock > rightBlock ? 1 : -1;
    });

  return {
    generatedAt: new Date().toISOString(),
    source: {
      method: "full-transfer-scan",
      tokenAddress,
      receiversScanned: receivers.length,
      scanFromBlock: scanFromBlock.toString(),
      scanToBlock: latestBlock.toString(),
      scanChunkSize: scanChunkSize.toString(),
      rpcUrl,
    },
    summary: {
      vestingContracts: vestingContracts.length,
      distinctBeneficiaries: new Set(
        vestingContracts.map((contract) => contract.beneficiary),
      ).size,
    },
    vestingContracts,
  };
}

export async function writeRegistryFile(
  registry,
  outputPath = REGISTRY_OUTPUT_PATH,
) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(registry, null, 2)}\n`);
  return outputPath;
}
