import type { StoredLocalProfile } from "./localStorage";
import {
  EMPTY_PROFILE_API,
  EMPTY_PROFILE_EXTENDED,
  SAMPLE_FULL_PROFILE,
} from "./sampleData";
import type { FullProfileData, ProfileApiData, SkillTagItem } from "./types";

export type ProfileViewMode =
  | "live"
  | "sample_readonly"
  | "manual_blank"
  | "local_only";

export interface ResolvedProfileLoad {
  mode: ProfileViewMode;
  canSendPut: boolean;
  hasBrowserCopy: boolean;
  /** True when server loaded AND an unsynced offline_full_copy exists in browser storage. */
  hasUnsyncedConflict: boolean;
  profile: FullProfileData;
  offlineConflictProfile: FullProfileData | null;
}

export function mergeSkillItemsFromStrings(
  apiSkills: string[],
  localSkillItems: SkillTagItem[]
): SkillTagItem[] {
  if (localSkillItems.length > 0) {
    const merged = localSkillItems.map((item) => ({ ...item }));
    for (const skillName of apiSkills) {
      if (!merged.some((m) => m.name.toLowerCase() === skillName.toLowerCase())) {
        merged.push({ name: skillName, level: "" });
      }
    }
    return merged;
  }
  return apiSkills.map((name) => ({ name, level: "" }));
}

/**
 * Pure state resolver for ProfilePanel load outcomes (fixes 1–4):
 * 1. GET failed + no local copy -> read-only Sample preview (`canSendPut: false`).
 * 2. GET failed -> `canSendPut` is ALWAYS `false` until a reload succeeds.
 * 3. GET failed + extended-only local copy -> shows saved extended fields + empty core fields (never sample values).
 * 4. GET succeeded + `offline_full_copy: true` -> surfaces `hasUnsyncedConflict: true` so user chooses.
 */
export function resolveProfileLoadState(
  serverData: ProfileApiData | null,
  local: StoredLocalProfile | null
): ResolvedProfileLoad {
  if (serverData) {
    const extended = local?.extended ?? EMPTY_PROFILE_EXTENDED;
    const serverProfile: FullProfileData = {
      ...serverData,
      ...extended,
      skill_items: mergeSkillItemsFromStrings(
        serverData.skills ?? [],
        extended.skill_items ?? []
      ),
    };

    const hasUnsyncedConflict = Boolean(local?.offline_full_copy && local.full);
    return {
      mode: "live",
      canSendPut: true,
      hasBrowserCopy: Boolean(local),
      hasUnsyncedConflict,
      profile: serverProfile,
      offlineConflictProfile: hasUnsyncedConflict ? local!.full! : null,
    };
  }

  // GET failed: never allow PUT until a reload succeeds.
  if (local?.full) {
    return {
      mode: "local_only",
      canSendPut: false,
      hasBrowserCopy: true,
      hasUnsyncedConflict: false,
      profile: local.full,
      offlineConflictProfile: null,
    };
  }

  if (local?.extended) {
    // Extended-only browser record: merge onto EMPTY core fields, NEVER sample values.
    return {
      mode: "local_only",
      canSendPut: false,
      hasBrowserCopy: true,
      hasUnsyncedConflict: false,
      profile: {
        ...EMPTY_PROFILE_API,
        ...local.extended,
        skills: local.extended.skill_items.map((s) => s.name).filter(Boolean),
      },
      offlineConflictProfile: null,
    };
  }

  // No local copy at all: read-only Sample preview (never saved to server or localStorage).
  return {
    mode: "sample_readonly",
    canSendPut: false,
    hasBrowserCopy: false,
    hasUnsyncedConflict: false,
    profile: SAMPLE_FULL_PROFILE,
    offlineConflictProfile: null,
  };
}

function nonEmptyString(
  browserVal: string | null | undefined,
  serverVal: string | null | undefined
): string {
  if (typeof browserVal === "string" && browserVal.trim() !== "") {
    return browserVal;
  }
  return serverVal ?? "";
}

function nonEmptyNullableString(
  browserVal: string | null | undefined,
  serverVal: string | null | undefined
): string | null {
  if (typeof browserVal === "string" && browserVal.trim() !== "") {
    return browserVal;
  }
  return serverVal ?? null;
}

function nonEmptyArray<T>(browserArr: T[] | undefined, serverArr: T[] | undefined): T[] {
  if (Array.isArray(browserArr) && browserArr.length > 0) {
    return browserArr;
  }
  return serverArr ?? [];
}

/**
 * Merges an unsynced offline browser copy onto the live server profile without
 * replacing filled server fields with empty browser values.
 */
export function mergeOfflineWithServer(
  serverProfile: FullProfileData,
  offlineProfile: FullProfileData
): FullProfileData {
  return {
    id: serverProfile.id,
    skills: nonEmptyArray(offlineProfile.skills, serverProfile.skills),
    services: nonEmptyArray(offlineProfile.services, serverProfile.services),
    rate_type:
      offlineProfile.rate_type && offlineProfile.rate_type !== "hourly"
        ? offlineProfile.rate_type
        : serverProfile.rate_type || offlineProfile.rate_type,
    hourly_rate: nonEmptyNullableString(
      offlineProfile.hourly_rate,
      serverProfile.hourly_rate
    ),
    min_project_price: nonEmptyNullableString(
      offlineProfile.min_project_price,
      serverProfile.min_project_price
    ),
    currency:
      offlineProfile.currency &&
      offlineProfile.currency.trim() !== "" &&
      offlineProfile.currency.trim().toUpperCase() !== "INR"
        ? offlineProfile.currency
        : serverProfile.currency || offlineProfile.currency || "INR",
    weekly_available_hours:
      offlineProfile.weekly_available_hours !== null &&
      offlineProfile.weekly_available_hours !== undefined
        ? offlineProfile.weekly_available_hours
        : serverProfile.weekly_available_hours,
    booked_dates: nonEmptyArray(
      offlineProfile.booked_dates,
      serverProfile.booked_dates
    ),
    past_work: nonEmptyArray(offlineProfile.past_work, serverProfile.past_work),
    tools: nonEmptyArray(offlineProfile.tools, serverProfile.tools),
    reference_links: {
      upwork: nonEmptyString(
        offlineProfile.reference_links?.upwork,
        serverProfile.reference_links?.upwork
      ),
      fiverr: nonEmptyString(
        offlineProfile.reference_links?.fiverr,
        serverProfile.reference_links?.fiverr
      ),
    },
    headline: nonEmptyString(offlineProfile.headline, serverProfile.headline),
    about: nonEmptyString(offlineProfile.about, serverProfile.about),
    skill_items: nonEmptyArray(
      offlineProfile.skill_items,
      serverProfile.skill_items
    ),
    languages: nonEmptyArray(offlineProfile.languages, serverProfile.languages),
    portfolio: nonEmptyArray(offlineProfile.portfolio, serverProfile.portfolio),
    experience: nonEmptyArray(
      offlineProfile.experience,
      serverProfile.experience
    ),
    education: nonEmptyArray(offlineProfile.education, serverProfile.education),
    certificates: nonEmptyArray(
      offlineProfile.certificates,
      serverProfile.certificates
    ),
    packages: nonEmptyArray(offlineProfile.packages, serverProfile.packages),
    time_zone: nonEmptyString(offlineProfile.time_zone, serverProfile.time_zone),
    working_days: nonEmptyArray(
      offlineProfile.working_days,
      serverProfile.working_days
    ),
    start_time: nonEmptyString(
      offlineProfile.start_time,
      serverProfile.start_time
    ),
    end_time: nonEmptyString(offlineProfile.end_time, serverProfile.end_time),
    breaks: nonEmptyArray(offlineProfile.breaks, serverProfile.breaks),
  };
}
