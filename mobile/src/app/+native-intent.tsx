import { isPairingPath } from "@/features/connection/invitation";

/**
 * Intercept pairing deep links (pulsecode://pair?..., pulsecode:///pair?...,
 * pulsecode://relay?...) before Expo Router matches routes, so they never hit
 * "Unmatched Route" or expose the pairing token on screen. ConnectionProvider
 * still reads the original URL directly from expo-linking.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  try {
    if (isPairingPath(path)) {
      return initial ? "/" : null;
    }
  } catch {
    return path;
  }
  return path;
}
