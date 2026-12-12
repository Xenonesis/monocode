import { NextResponse, type NextRequest } from "next/server";
import { assetFor, latestRelease, RELEASES_PAGE, type Platform } from "@/lib/release";

const PLATFORMS: Platform[] = ["windows", "android", "macos", "linux"];

export async function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.get("platform") ?? "windows";
  const platform: Platform = PLATFORMS.includes(requested as Platform)
    ? (requested as Platform)
    : "windows";

  const asset = assetFor(await latestRelease(), platform);
  if (asset) return NextResponse.redirect(asset.url, 302);

  // Nothing to point at: send people to the release list rather than to a file
  // named for a version this site cannot know is published.
  return NextResponse.redirect(RELEASES_PAGE, 302);
}
