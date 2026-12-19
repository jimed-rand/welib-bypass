import { execSync } from "node:child_process";

function runGit(cmd, fallback = "") {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return fallback;
  }
}

export function getVersionInfo(now = new Date()) {
  const yyyy = String(now.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");

  const monthNum = String(now.getUTCMonth() + 1);
  const dayNum = String(now.getUTCDate());

  const sha6 = (process.env.GITHUB_SHA || runGit("git rev-parse HEAD", "000000")).slice(0, 6).toLowerCase();
  const dailyCountRaw = runGit(`git rev-list --count --since="${yyyy}-${mm}-${dd}T00:00:00Z" HEAD`, "0");
  const dailyCount = Math.min(65535, Math.max(0, Number.parseInt(dailyCountRaw, 10) || 0));

  const numericVersion = `${yyyy}.${monthNum}.${dayNum}.${dailyCount}`;
  const rollingTag = `${yy}${mm}${dd}-${sha6}`;

  return {
    numericVersion,
    rollingTag,
    sha6,
    dateStamp: `${yyyy}-${mm}-${dd}`
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(getVersionInfo(), null, 2));
}
