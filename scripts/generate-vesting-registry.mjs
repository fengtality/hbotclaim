import {
  buildVestingRegistry,
  DEFAULT_RPC_URL,
  DEFAULT_SCAN_CHUNK_SIZE,
  DEFAULT_SCAN_FROM_BLOCK,
  writeRegistryFile,
} from "../src/lib/registry-generator.mjs";

const rpcUrl =
  process.env.HBOT_MAINNET_RPC_URL ||
  process.env.NEXT_PUBLIC_MAINNET_RPC_URL ||
  DEFAULT_RPC_URL;
const scanFromBlock = BigInt(
  process.env.HBOT_SCAN_FROM_BLOCK || DEFAULT_SCAN_FROM_BLOCK,
);
const scanChunkSize = BigInt(
  process.env.HBOT_SCAN_CHUNK_SIZE || DEFAULT_SCAN_CHUNK_SIZE,
);

async function main() {
  const registry = await buildVestingRegistry({
    rpcUrl,
    scanFromBlock,
    scanChunkSize,
  });

  console.log(
    `Built ${registry.summary.vestingContracts} vesting contracts across ${registry.summary.distinctBeneficiaries} beneficiaries`,
  );
  const outputPath = await writeRegistryFile(registry);
  console.log(`Wrote registry to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
