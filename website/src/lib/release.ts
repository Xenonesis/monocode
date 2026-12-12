import { SITE_VERSION } from "./site";

/** What the download buttons offer, read from the release that is actually live. */
export type Platform = "windows" | "android" | "macos" | "linux";

export type LatestRelease = {
  version: string;
  /** Asset names and their browser download URLs, as GitHub lists them. */
  assets: { name: string; url: string }[];
};

const LATEST_RELEASE_API_URL = "https://api.github.com/repos/Xenonesis/monocode/releases/latest";
export const RELEASES_PAGE = "https://github.com/Xenonesis/monocode/releases/latest";

/**
 * The published release, or null when GitHub cannot be reached. Labels come
 * from here rather than the site's own version so a button never names a build
 * the link does not serve.
 */
export async function latestRelease(): Promise<LatestRelease | null> {
  try {
    const response = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      tag_name?: string;
      assets?: { name: string; browser_download_url: string }[];
    };
    const version = (data.tag_name ?? "").replace(/^v/, "");
    if (!version) return null;
    return {
      version,
      assets: (data.assets ?? []).map(({ name, browser_download_url }) => ({
        name,
        url: browser_download_url,
      })),
    };
  } catch {
    return null;
  }
}

/** The asset a platform downloads, or undefined when the release lacks it. */
export function assetFor(release: LatestRelease | null, platform: Platform) {
  if (!release) return undefined;
  const binaries = release.assets.filter((asset) => !asset.name.endsWith(".sig"));
  const endsWith = (...suffixes: string[]) => (asset: { name: string }) =>
    suffixes.some((suffix) => asset.name.endsWith(suffix));
  const match =
    platform === "android"
      ? binaries.find(endsWith(".apk"))
      : platform === "macos"
        ? binaries.find(endsWith(".dmg"))
        : platform === "linux"
          ? binaries.find(endsWith(".AppImage", ".deb"))
          : binaries.find(endsWith(".exe"));
  return match;
}

/**
 * What the buttons say. Once a release is known they name its exact artifact;
 * before that they promise no version at all, as the site version and the
 * published one need not agree.
 */
export function downloadLabels(release: LatestRelease | null) {
  const named = (platform: Platform, fallback: string) => {
    const asset = assetFor(release, platform);
    return asset ? `Download ${asset.name}` : fallback;
  };
  return {
    windows: named("windows", "Download for Windows"),
    android: named("android", "Download Android APK"),
    macos: "Download for macOS",
    linux: "Download for Linux",
    version: release?.version ?? null,
    /** The version the site itself is built for, which may be newer than the release. */
    siteVersion: SITE_VERSION,
  };
}
