export const SITE_NAME = "HBOT Claim Console";
export const SITE_DESCRIPTION =
  "A claim-first dapp for discovering Hummingbot TokenVesting contracts and releasing unlocked HBOT.";

export function getSiteUrl() {
  const value = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  try {
    return new URL(value);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export function getRpcUrl() {
  return (
    process.env.HBOT_MAINNET_RPC_URL ||
    process.env.NEXT_PUBLIC_MAINNET_RPC_URL ||
    "https://ethereum-rpc.publicnode.com"
  );
}

export function getPublicRpcHost() {
  try {
    return new URL(getRpcUrl()).host;
  } catch {
    return "unknown";
  }
}
