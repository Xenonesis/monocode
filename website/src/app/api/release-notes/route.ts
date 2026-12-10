import { NextResponse } from "next/server";

const LATEST_RELEASE_API_URL =
  "https://api.github.com/repos/Xenonesis/monocode/releases/latest";

const FALLBACK_RELEASES_URL =
  "https://github.com/Xenonesis/monocode/releases/latest";

interface LatestRelease {
  html_url?: string;
}

export async function GET() {
  try {
    const response = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
    });
    if (response.ok) {
      const data = (await response.json()) as LatestRelease;
      if (data.html_url) {
        return NextResponse.redirect(data.html_url, 302);
      }
    }
  } catch {
    // Fall through to the fallback redirect below.
  }

  return NextResponse.redirect(FALLBACK_RELEASES_URL, 302);
}
