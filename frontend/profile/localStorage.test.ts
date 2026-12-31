import assert from "node:assert/strict";
import {
  clearLocalProfile,
  getProfileStorageKey,
  loadLocalProfile,
  PROFILE_SIGNED_OUT_STORAGE_KEY,
  saveLocalProfile,
  type StorageLike,
} from "./localStorage";
import { EMPTY_PROFILE_EXTENDED, SAMPLE_FULL_PROFILE } from "./sampleData";
import type { FullProfileData, ProfileExtendedData } from "./types";

function makeMemoryStorage(): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const storage = makeMemoryStorage();

const signedOutExt: ProfileExtendedData = {
  ...EMPTY_PROFILE_EXTENDED,
  headline: "Signed-out Draft Headline",
};
const signedOutFull: FullProfileData = {
  ...SAMPLE_FULL_PROFILE,
  ...signedOutExt,
};

const userAExt: ProfileExtendedData = {
  ...EMPTY_PROFILE_EXTENDED,
  headline: "Priya's Private Headline",
};
const userAFull: FullProfileData = {
  ...SAMPLE_FULL_PROFILE,
  ...userAExt,
};

const userBExt: ProfileExtendedData = {
  ...EMPTY_PROFILE_EXTENDED,
  headline: "Rahul's Separate Headline",
};
const userBFull: FullProfileData = {
  ...SAMPLE_FULL_PROFILE,
  ...userBExt,
};

// Keys must be completely distinct
assert.equal(getProfileStorageKey(null), PROFILE_SIGNED_OUT_STORAGE_KEY);
assert.equal(getProfileStorageKey(""), PROFILE_SIGNED_OUT_STORAGE_KEY);
assert.notEqual(getProfileStorageKey("user-a"), PROFILE_SIGNED_OUT_STORAGE_KEY);
assert.notEqual(getProfileStorageKey("user-a"), getProfileStorageKey("user-b"));

// Save signed-out copy
assert.equal(saveLocalProfile(signedOutFull, signedOutExt, true, null, storage), true);

// Legacy un-scoped key is completely ignored
storage.setItem(
  "briefready_profile_local_v1",
  JSON.stringify({
    version: 1,
    saved_at: "2026-12-31T00:00:00Z",
    offline_full_copy: true,
    full: userAFull,
    extended: userAExt,
  })
);

// Signing in as User A must NOT see or automatically copy signed-out or legacy data
assert.equal(loadLocalProfile("user-a", storage), null);

// Save User A and User B separately
assert.equal(saveLocalProfile(userAFull, userAExt, false, "user-a", storage), true);
assert.equal(saveLocalProfile(userBFull, userBExt, false, "user-b", storage), true);

assert.equal(
  loadLocalProfile("user-a", storage)?.extended.headline,
  "Priya's Private Headline"
);
assert.equal(
  loadLocalProfile("user-b", storage)?.extended.headline,
  "Rahul's Separate Headline"
);
assert.equal(
  loadLocalProfile(null, storage)?.extended.headline,
  "Signed-out Draft Headline"
);

// Signed-out copy must never be overwritten by signing in
assert.equal(loadLocalProfile(undefined, storage)?.scope, "signed_out");

// Clearing User A must not touch User B or signed-out copy
clearLocalProfile("user-a", storage);
assert.equal(loadLocalProfile("user-a", storage), null);
assert.equal(
  loadLocalProfile("user-b", storage)?.extended.headline,
  "Rahul's Separate Headline"
);
assert.equal(
  loadLocalProfile(null, storage)?.extended.headline,
  "Signed-out Draft Headline"
);

// Tampered record with mismatched user_id is rejected
storage.setItem(
  getProfileStorageKey("user-c"),
  JSON.stringify({
    version: 1,
    scope: "user",
    user_id: "user-a",
    saved_at: "2026-12-31T00:00:00Z",
    offline_full_copy: false,
    extended: userAExt,
  })
);
assert.equal(loadLocalProfile("user-c", storage), null);

console.log("PASS: all per-user localStorage isolation tests passed.");
