import { NextResponse, type NextRequest } from "next/server";
import { SITE_VERSION } from "@/lib/site";

const LATEST_RELEASE_API_URL =
  "https://api.github.com/repos/Xenonesis/monocode/releases/latest";

const FALLBACK_WINDOWS_URL = `https://github.com/Xenonesis/monocode/releases/latest/download/PulseCode_${SITE_VERSION}_x64-setup.exe`;
const FALLBACK_ANDROID_URL = `https://github.com/Xenonesis/monocode/releases/latest/download/PulseCode-${SITE_VERSION}-android.apk`;

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

interface LatestRelease {
  assets?: ReleaseAsset[];
}

function pickAsset(assets: ReleaseAsset[], platform: string): ReleaseAsset | undefined {
  if (platform === "android") {
    return assets.find(
      (asset) => asset.name.endsWith(".apk") && !asset.name.endsWith(".sig"),
    );
  }
  if (platform === "macos") {
    return assets.find(
      (asset) => asset.name.endsWith(".dmg") && !asset.name.endsWith(".sig"),
    );
  }
  if (platform === "linux") {
    return assets.find(
      (asset) =>
        (asset.name.endsWith(".AppImage") || asset.name.endsWith(".deb")) &&
        !asset.name.endsWith(".sig"),
    );
  }
  return assets.find(
    (asset) => asset.name.endsWith(".exe") && !asset.name.endsWith(".sig"),
  );
}

export async function GET(request: NextRequest) {
  const platformParam = request.nextUrl.searchParams.get("platform") ?? "windows";
  const platform =
    platformParam === "macos" ||
    platformParam === "linux" ||
    platformParam === "android"
      ? platformParam
      : "windows";

  try {
    const response = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
    });
    if (response.ok) {
      const data = (await response.json()) as LatestRelease;
      const asset = pickAsset(data.assets ?? [], platform);
      if (asset?.browser_download_url) {
        return NextResponse.redirect(asset.browser_download_url, 302);
      }
    }
  } catch {
    // Fall through to the fallback redirect below.
  }

  if (platform === "android") {
    return NextResponse.redirect(FALLBACK_ANDROID_URL, 302);
  }
  if (platform === "windows") {
    return NextResponse.redirect(FALLBACK_WINDOWS_URL, 302);
  }
  return NextResponse.redirect(new URL("/docs", request.url), 302);
}
