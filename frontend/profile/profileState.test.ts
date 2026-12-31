import assert from "node:assert/strict";
import type { StoredLocalProfile } from "./localStorage";
import {
  mergeOfflineWithServer,
  resolveProfileLoadState,
} from "./profileState";
import {
  EMPTY_PROFILE_EXTENDED,
  SAMPLE_FULL_PROFILE,
  SAMPLE_PROFILE_API,
} from "./sampleData";
import type { ProfileApiData } from "./types";

const SERVER_PROFILE: ProfileApiData = {
  id: "srv-1",
  skills: ["TypeScript"],
  services: ["Web apps"],
  rate_type: "hourly",
  hourly_rate: "2000.00",
  min_project_price: "10000.00",
  currency: "INR",
  weekly_available_hours: 30,
  booked_dates: [],
  past_work: ["SaaS Dashboard"],
  tools: ["VS Code"],
  reference_links: { upwork: "", fiverr: "" },
};

// Fix 1: GET fails + no local copy -> read-only Sample preview, canSendPut=false
const case1 = resolveProfileLoadState(null, null);
assert.equal(case1.mode, "sample_readonly");
assert.equal(case1.canSendPut, false);
assert.equal(case1.hasBrowserCopy, false);
assert.equal(case1.profile.headline, SAMPLE_FULL_PROFILE.headline);

// Fix 2: GET fails even with local copy -> canSendPut MUST remain false
const fullLocal: StoredLocalProfile = {
  version: 1,
  scope: "user",
  user_id: "u-1",
  saved_at: "2026-12-31T10:00:00Z",
  offline_full_copy: true,
  full: {
    ...SERVER_PROFILE,
    ...EMPTY_PROFILE_EXTENDED,
    headline: "Offline Edited Headline",
  },
  extended: {
    ...EMPTY_PROFILE_EXTENDED,
    headline: "Offline Edited Headline",
  },
};
const case2 = resolveProfileLoadState(null, fullLocal);
assert.equal(case2.mode, "local_only");
assert.equal(case2.canSendPut, false);
assert.equal(case2.profile.headline, "Offline Edited Headline");

// Fix 3: GET fails + extended-only local copy -> shows saved extended fields, NEVER sample core values
const extendedOnlyLocal: StoredLocalProfile = {
  version: 1,
  scope: "user",
  user_id: "u-1",
  saved_at: "2026-12-31T10:00:00Z",
  offline_full_copy: false,
  extended: {
    ...EMPTY_PROFILE_EXTENDED,
    headline: "My Saved Headline",
    time_zone: "Asia/Kolkata",
  },
};
const case3 = resolveProfileLoadState(null, extendedOnlyLocal);
assert.equal(case3.mode, "local_only");
assert.equal(case3.canSendPut, false);
assert.equal(case3.profile.headline, "My Saved Headline");
assert.equal(case3.profile.time_zone, "Asia/Kolkata");
assert.equal(case3.profile.hourly_rate, null);
assert.notEqual(case3.profile.hourly_rate, SAMPLE_PROFILE_API.hourly_rate);
assert.deepEqual(case3.profile.services, []);

// Fix 4: GET succeeds + unsynced offline_full_copy -> surfaces conflict instead of discarding silently
const case4 = resolveProfileLoadState(SERVER_PROFILE, fullLocal);
assert.equal(case4.mode, "live");
assert.equal(case4.canSendPut, true);
assert.equal(case4.hasUnsyncedConflict, true);
assert.equal(case4.profile.hourly_rate, "2000.00");
assert.equal(case4.offlineConflictProfile?.headline, "Offline Edited Headline");

// Clean server load without offline_full_copy -> no conflict
const case5 = resolveProfileLoadState(SERVER_PROFILE, extendedOnlyLocal);
assert.equal(case5.hasUnsyncedConflict, false);
assert.equal(case5.offlineConflictProfile, null);

// Fix 2 (mergeOfflineWithServer): keep filled server fields when browser fields are empty
const merged = mergeOfflineWithServer(
  {
    ...SERVER_PROFILE,
    ...EMPTY_PROFILE_EXTENDED,
    headline: "Server Headline",
    time_zone: "UTC",
  },
  {
    ...SERVER_PROFILE,
    ...EMPTY_PROFILE_EXTENDED,
    hourly_rate: null,
    services: [],
    weekly_available_hours: null,
    headline: "Browser Headline",
    time_zone: "",
  }
);
assert.equal(merged.headline, "Browser Headline");
assert.equal(merged.time_zone, "UTC");
assert.equal(merged.hourly_rate, "2000.00");
assert.deepEqual(merged.services, ["Web apps"]);
assert.equal(merged.weekly_available_hours, 30);

// Fix 1: blank form's default rate_type ("hourly") and currency ("INR") must NOT overwrite server's ("deliverable", "USD")
const mergedDefaults = mergeOfflineWithServer(
  {
    ...SERVER_PROFILE,
    ...EMPTY_PROFILE_EXTENDED,
    rate_type: "deliverable",
    currency: "USD",
  },
  {
    ...SERVER_PROFILE,
    ...EMPTY_PROFILE_EXTENDED,
    rate_type: "hourly",
    currency: "INR",
    headline: "Offline Note",
  }
);
assert.equal(mergedDefaults.rate_type, "deliverable");
assert.equal(mergedDefaults.currency, "USD");
assert.equal(mergedDefaults.headline, "Offline Note");

console.log("PASS: all profileState tests (fixes 1-4 + merge) passed.");
