const args = process.argv.slice(2);
const baseUrlArgIndex = args.findIndex((arg) => arg === "--base-url");
const baseUrl =
  (baseUrlArgIndex >= 0 ? args[baseUrlArgIndex + 1] : process.env.BASE_URL) ||
  "http://127.0.0.1:3000";

async function assertPage(path, expectedText) {
  const response = await fetch(`${baseUrl}${path}`);

  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }

  const html = await response.text();

  if (!html.includes(expectedText)) {
    throw new Error(`${path} did not include expected text: ${expectedText}`);
  }
}

async function assertHealth() {
  const response = await fetch(`${baseUrl}/api/health`);

  if (!response.ok) {
    throw new Error(`/api/health returned ${response.status}`);
  }

  const payload = await response.json();

  if (!payload.ok) {
    throw new Error("health payload reported ok=false");
  }

  if (!payload.registry || payload.registry.vestingContracts < 1) {
    throw new Error("health payload did not include registry coverage");
  }
}

async function main() {
  await assertPage("/", "One screen for finding, verifying, and claiming vested HBOT.");
  await assertPage("/admin", "Registry, wallet, and release-flow health in one place.");
  await assertHealth();

  console.log(`Smoke checks passed against ${baseUrl}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
