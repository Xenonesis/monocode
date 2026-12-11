#!/usr/bin/env node
// Safe publish: verify locally -> draft release -> upload 4 assets -> verify remote -> publish.
//   node scripts/publish-release.mjs X.Y.Z
import { spawnSync } from "node:child_process";
import { artifactPaths, REPO, ROOT, verifyRelease } from "./push-gate.mjs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("usage: node scripts/publish-release.mjs X.Y.Z");
  process.exit(1);
}
const tag = `v${version}`;

function gh(args, { allowFail = false } = {}) {
  const r = spawnSync("gh", args, { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0 && !allowFail) {
    console.error(`gh ${args.join(" ")} failed:\n${r.stderr}`);
    process.exit(1);
  }
  return r;
}

const errors = verifyRelease(version, { requireClean: false });
if (errors.length) {
  console.error("publish-release: BLOCKED\n" + errors.map((e) => `  - ${e}`).join("\n"));
  process.exit(1);
}

const p = artifactPaths(version);
const files = [p.exe, p.sig, p.apk, p.latest];

if (gh(["release", "view", tag, "--repo", REPO], { allowFail: true }).status !== 0) {
  gh(["release", "create", tag, "--repo", REPO, "--draft", "--title", `PulseCode ${tag}`, "--generate-notes"]);
}
gh(["release", "upload", tag, ...files, "--repo", REPO, "--clobber"]);

const view = JSON.parse(gh(["release", "view", tag, "--repo", REPO, "--json", "assets"]).stdout);
const names = new Set(view.assets.map((a) => a.name));
const expected = [
  `PulseCode_${version}_x64-setup.exe`,
  `PulseCode_${version}_x64-setup.exe.sig`,
  `PulseCode-${version}-android.apk`,
  "latest.json",
];
const missing = expected.filter((n) => !names.has(n));
if (missing.length) {
  console.error(`publish-release: remote draft missing assets: ${missing.join(", ")}`);
  process.exit(1);
}

gh(["release", "edit", tag, "--repo", REPO, "--draft=false", "--latest"]);
console.error(`publish-release: ${tag} published`);
