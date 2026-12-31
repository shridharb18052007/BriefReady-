import type { FullProfileData, ProfileExtendedData } from "./types";

export const PROFILE_SIGNED_OUT_STORAGE_KEY =
  "briefready_profile_local_v1:signed_out";
export const PROFILE_USER_STORAGE_PREFIX =
  "briefready_profile_local_v1:user:";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoredLocalProfile {
  version: 1;
  scope: "signed_out" | "user";
  user_id: string | null;
  saved_at: string;
  /** True when the whole profile was saved offline in this browser only. */
  offline_full_copy: boolean;
  full?: FullProfileData;
  extended: ProfileExtendedData;
}

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Computes a strictly isolated browser storage key.
 * - Signed-in user: `briefready_profile_local_v1:user:<user_id>`
 * - Signed-out visitor: `briefready_profile_local_v1:signed_out`
 * Never reads or migrates the old un-scoped legacy key.
 * Never copies signed-out data into a signed-in user's account.
 */
export function getProfileStorageKey(userId?: string | null): string {
  const cleaned = typeof userId === "string" ? userId.trim() : "";
  if (cleaned) {
    return `${PROFILE_USER_STORAGE_PREFIX}${cleaned}`;
  }
  return PROFILE_SIGNED_OUT_STORAGE_KEY;
}

export function loadLocalProfile(
  userId?: string | null,
  storage: StorageLike | null = defaultStorage()
): StoredLocalProfile | null {
  if (!storage) return null;
  const cleanedUserId = typeof userId === "string" && userId.trim() ? userId.trim() : null;
  const key = getProfileStorageKey(cleanedUserId);

  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLocalProfile;
    if (!parsed || parsed.version !== 1 || !parsed.extended) return null;

    // Extra defense-in-depth: never return a record belonging to another scope/user.
    const expectedScope = cleanedUserId ? "user" : "signed_out";
    if (parsed.scope !== expectedScope) return null;
    if ((parsed.user_id ?? null) !== cleanedUserId) return null;

    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalProfile(
  full: FullProfileData,
  extended: ProfileExtendedData,
  offlineFullCopy: boolean,
  userId?: string | null,
  storage: StorageLike | null = defaultStorage()
): boolean {
  if (!storage) return false;
  const cleanedUserId = typeof userId === "string" && userId.trim() ? userId.trim() : null;
  const key = getProfileStorageKey(cleanedUserId);

  try {
    const payload: StoredLocalProfile = {
      version: 1,
      scope: cleanedUserId ? "user" : "signed_out",
      user_id: cleanedUserId,
      saved_at: new Date().toISOString(),
      offline_full_copy: offlineFullCopy,
      full: offlineFullCopy ? full : undefined,
      extended,
    };
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalProfile(
  userId?: string | null,
  storage: StorageLike | null = defaultStorage()
): void {
  if (!storage) return;
  const key = getProfileStorageKey(userId);
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}
