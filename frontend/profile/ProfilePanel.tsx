"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  HardDrive,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  clearLocalProfile,
  loadLocalProfile,
  saveLocalProfile,
} from "./localStorage";
import { parseProfileTextSample } from "./parseProfileText";
import {
  mergeOfflineWithServer,
  resolveProfileLoadState,
  type ProfileViewMode,
} from "./profileState";
import {
  CURRENCY_OPTIONS,
  EMPTY_FULL_PROFILE,
  LANGUAGE_FLUENCY_OPTIONS,
  SAMPLE_FULL_PROFILE,
  SAMPLE_PASTED_PROFILE_TEXT,
  SKILL_LEVEL_OPTIONS,
  TIME_ZONE_OPTIONS,
  WEEK_DAYS,
} from "./sampleData";
import type {
  BookedDateRange,
  BreakRange,
  CertificateItem,
  EducationItem,
  ExperienceItem,
  FullProfileData,
  LanguageFluency,
  LanguageItem,
  PackageItem,
  PortfolioItem,
  ProfileApiData,
  ProfileExtendedData,
  ProfileParseResult,
  ProposedProfileFields,
  SkillLevel,
  SkillTagItem,
  WeekDay,
} from "./types";

interface ProfilePanelProps {
  onClose?: () => void;
  /** Optional signed-in user ID; defaults to the active Supabase session user ID. */
  userId?: string;
}

type ReviewFieldKey = keyof ProposedProfileFields;

const REVIEW_FIELD_LABELS: Record<ReviewFieldKey, string> = {
  headline: "Headline",
  about: "About",
  skills: "Skills (names)",
  skill_items: "Skills with levels",
  services: "Services",
  rate_type: "Rate type",
  hourly_rate: "Hourly rate",
  min_project_price: "Minimum project price",
  currency: "Currency",
  weekly_available_hours: "Weekly available hours",
  languages: "Languages",
  portfolio: "Portfolio",
  experience: "Experience",
  education: "Education",
  certificates: "Certificates",
  packages: "Packages",
  time_zone: "Time zone",
  working_days: "Working days",
  start_time: "Start time",
  end_time: "End time",
  breaks: "Breaks",
  past_work: "Past work",
  tools: "Tools",
};

function parseCsvInput(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

interface ProfileFormState {
  // Existing API.md fields
  servicesText: string;
  rate_type: "hourly" | "deliverable";
  hourly_rate: string;
  min_project_price: string;
  currency: string;
  weekly_available_hours: string;
  booked_dates: BookedDateRange[];
  pastWorkText: string;
  toolsText: string;
  upwork: string;
  fiverr: string;
  // New extended fields (Saved in this browser only until DB migration)
  headline: string;
  about: string;
  skill_items: SkillTagItem[];
  languages: LanguageItem[];
  portfolio: PortfolioItem[];
  experience: ExperienceItem[];
  education: EducationItem[];
  certificates: CertificateItem[];
  packages: PackageItem[];
  time_zone: string;
  working_days: WeekDay[];
  start_time: string;
  end_time: string;
  breaks: BreakRange[];
}

function mergeSkillItemsFromStrings(
  apiSkills: string[],
  localSkillItems: SkillTagItem[]
): SkillTagItem[] {
  if (localSkillItems.length > 0) {
    // Keep local levels for matching names, and append any server-only skills.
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

function toFormState(data: FullProfileData): ProfileFormState {
  const skillItems =
    data.skill_items && data.skill_items.length > 0
      ? data.skill_items.map((item) => ({ ...item }))
      : (data.skills ?? []).map((name) => ({ name, level: "" as SkillLevel }));

  return {
    servicesText: (data.services ?? []).join(", "),
    rate_type: data.rate_type === "deliverable" ? "deliverable" : "hourly",
    hourly_rate: data.hourly_rate ?? "",
    min_project_price: data.min_project_price ?? "",
    currency: data.currency || "INR",
    weekly_available_hours:
      data.weekly_available_hours != null ? String(data.weekly_available_hours) : "",
    booked_dates: (data.booked_dates ?? []).map((d) => ({
      start: d.start ?? "",
      end: d.end ?? "",
      note: d.note ?? "",
    })),
    pastWorkText: (data.past_work ?? []).join(", "),
    toolsText: (data.tools ?? []).join(", "),
    upwork: data.reference_links?.upwork ?? "",
    fiverr: data.reference_links?.fiverr ?? "",
    headline: data.headline ?? "",
    about: data.about ?? "",
    skill_items: skillItems,
    languages: (data.languages ?? []).map((l) => ({ ...l })),
    portfolio: (data.portfolio ?? []).map((p) => ({
      ...p,
      skills: [...(p.skills ?? [])],
    })),
    experience: (data.experience ?? []).map((e) => ({ ...e })),
    education: (data.education ?? []).map((e) => ({ ...e })),
    certificates: (data.certificates ?? []).map((c) => ({ ...c })),
    packages: (data.packages ?? []).map((p) => ({ ...p })),
    time_zone: data.time_zone ?? "",
    working_days: [...(data.working_days ?? [])],
    start_time: data.start_time ?? "",
    end_time: data.end_time ?? "",
    breaks: (data.breaks ?? []).map((b) => ({ ...b })),
  };
}

function toApiPayload(form: ProfileFormState): Omit<ProfileApiData, "id"> {
  return {
    skills: form.skill_items.map((s) => s.name.trim()).filter(Boolean),
    services: parseCsvInput(form.servicesText),
    rate_type: form.rate_type,
    hourly_rate:
      form.hourly_rate.trim() === "" ? null : Number(form.hourly_rate).toFixed(2),
    min_project_price:
      form.min_project_price.trim() === ""
        ? null
        : Number(form.min_project_price).toFixed(2),
    currency: form.currency.trim().toUpperCase(),
    weekly_available_hours:
      form.weekly_available_hours.trim() === ""
        ? null
        : Number.parseInt(form.weekly_available_hours, 10),
    booked_dates: form.booked_dates.map((d) => ({
      start: d.start.trim(),
      end: d.end.trim(),
      note: d.note.trim(),
    })),
    past_work: parseCsvInput(form.pastWorkText),
    tools: parseCsvInput(form.toolsText),
    reference_links: {
      upwork: form.upwork.trim(),
      fiverr: form.fiverr.trim(),
    },
  };
}

function toExtendedPayload(form: ProfileFormState): ProfileExtendedData {
  return {
    headline: form.headline.trim(),
    about: form.about.trim(),
    skill_items: form.skill_items
      .map((s) => ({ name: s.name.trim(), level: s.level }))
      .filter((s) => Boolean(s.name)),
    languages: form.languages
      .map((l) => ({ name: l.name.trim(), fluency: l.fluency }))
      .filter((l) => Boolean(l.name)),
    portfolio: form.portfolio
      .map((p) => ({
        title: p.title.trim(),
        role: p.role.trim(),
        description: p.description.trim(),
        skills: p.skills.map((s) => s.trim()).filter(Boolean),
      }))
      .filter((p) => Boolean(p.title)),
    experience: form.experience
      .map((e) => ({
        role: e.role.trim(),
        company: e.company.trim(),
        duration: e.duration.trim(),
        description: e.description.trim(),
      }))
      .filter((e) => Boolean(e.role || e.company)),
    education: form.education
      .map((e) => ({
        degree: e.degree.trim(),
        institution: e.institution.trim(),
        year: e.year.trim(),
      }))
      .filter((e) => Boolean(e.degree || e.institution)),
    certificates: form.certificates
      .map((c) => ({
        name: c.name.trim(),
        issuer: c.issuer.trim(),
        year: c.year.trim(),
      }))
      .filter((c) => Boolean(c.name)),
    packages: form.packages
      .map((p) => ({
        name: p.name.trim(),
        price: p.price.trim(),
        delivery_days: p.delivery_days.trim(),
        revisions: p.revisions.trim(),
      }))
      .filter((p) => Boolean(p.name)),
    time_zone: form.time_zone.trim(),
    working_days: [...form.working_days],
    start_time: form.start_time.trim(),
    end_time: form.end_time.trim(),
    breaks: form.breaks
      .map((b) => ({
        start: b.start.trim(),
        end: b.end.trim(),
        label: b.label.trim(),
      }))
      .filter((b) => Boolean(b.start || b.end || b.label)),
  };
}

function formatReviewValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          if ("name" in obj && "level" in obj) {
            return obj.level ? `${obj.name} (${obj.level})` : String(obj.name);
          }
          if ("name" in obj && "fluency" in obj) {
            return obj.fluency ? `${obj.name} (${obj.fluency})` : String(obj.name);
          }
          if ("title" in obj && "role" in obj) {
            const skills = Array.isArray(obj.skills) ? obj.skills.join(", ") : "";
            return [obj.title, obj.role, obj.description, skills]
              .filter(Boolean)
              .join(" | ");
          }
          if ("role" in obj && "company" in obj) {
            return [obj.role, obj.company, obj.duration, obj.description]
              .filter(Boolean)
              .join(" | ");
          }
          if ("degree" in obj && "institution" in obj) {
            return [obj.degree, obj.institution, obj.year]
              .filter(Boolean)
              .join(" | ");
          }
          if ("name" in obj && "issuer" in obj) {
            return [obj.name, obj.issuer, obj.year].filter(Boolean).join(" | ");
          }
          if ("name" in obj && "price" in obj) {
            return [
              obj.name,
              obj.price,
              obj.delivery_days ? `${obj.delivery_days} days` : "",
              obj.revisions ? `${obj.revisions} revisions` : "",
            ]
              .filter(Boolean)
              .join(" | ");
          }
          if ("start" in obj && "end" in obj) {
            return `${obj.start} - ${obj.end}${obj.label ? ` ${obj.label}` : ""}`;
          }
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function formatCurrentValueForKey(
  key: ReviewFieldKey,
  form: ProfileFormState
): string {
  switch (key) {
    case "headline":
      return form.headline || "Empty";
    case "about":
      return form.about || "Empty";
    case "skills":
    case "skill_items":
      return formatReviewValue(form.skill_items) || "Empty";
    case "services":
      return form.servicesText || "Empty";
    case "rate_type":
      return form.rate_type;
    case "hourly_rate":
      return form.hourly_rate || "Empty";
    case "min_project_price":
      return form.min_project_price || "Empty";
    case "currency":
      return form.currency || "Empty";
    case "weekly_available_hours":
      return form.weekly_available_hours || "Empty";
    case "languages":
      return formatReviewValue(form.languages) || "Empty";
    case "portfolio":
      return formatReviewValue(form.portfolio) || "Empty";
    case "experience":
      return formatReviewValue(form.experience) || "Empty";
    case "education":
      return formatReviewValue(form.education) || "Empty";
    case "certificates":
      return formatReviewValue(form.certificates) || "Empty";
    case "packages":
      return formatReviewValue(form.packages) || "Empty";
    case "time_zone":
      return form.time_zone || "Empty";
    case "working_days":
      return form.working_days.join(", ") || "Empty";
    case "start_time":
      return form.start_time || "Empty";
    case "end_time":
      return form.end_time || "Empty";
    case "breaks":
      return formatReviewValue(form.breaks) || "Empty";
    case "past_work":
      return form.pastWorkText || "Empty";
    case "tools":
      return form.toolsText || "Empty";
  }
}

function parseEditedSkillItems(raw: string): SkillTagItem[] {
  return raw
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(/^(.+?)\s*\((beginner|intermediate|expert)\)\s*$/i);
      if (m) {
        return { name: m[1].trim(), level: m[2].toLowerCase() as SkillLevel };
      }
      return { name: entry, level: "" };
    });
}

function parseEditedLanguages(raw: string): LanguageItem[] {
  return raw
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(
        /^(.+?)\s*\((native|fluent|conversational|basic)\)\s*$/i
      );
      if (m) {
        return {
          name: m[1].trim(),
          fluency: m[2].toLowerCase() as LanguageFluency,
        };
      }
      return { name: entry, fluency: "" };
    });
}

/**
 * Expanded Freelancer Profile form — Owner: Shourya (frontend/profile/).
 * - Keeps all existing API.md fields working via `apiFetch`.
 * - Adds headline, about, skill tags with level, languages with fluency, portfolio,
 *   experience, education, certificates, packages, time zone, working days,
 *   start/end times, and breaks.
 * - Saves in `localStorage` when not signed in and for new fields the database
 *   cannot store yet, clearly labelled "Saved in this browser only".
 * - Never fetches Upwork or Fiverr websites.
 */
export default function ProfilePanel({ onClose, userId }: ProfilePanelProps) {
  const [activeUserId, setActiveUserId] = useState<string | null>(
    userId?.trim() || null
  );
  const [form, setForm] = useState<ProfileFormState>(() =>
    toFormState(SAMPLE_FULL_PROFILE)
  );
  const [viewMode, setViewMode] = useState<ProfileViewMode>("sample_readonly");
  const [canSendPut, setCanSendPut] = useState(false);
  const [offlineConflictProfile, setOfflineConflictProfile] =
    useState<FullProfileData | null>(null);
  const [serverSnapshot, setServerSnapshot] = useState<FullProfileData | null>(
    null
  );
  const [isDirty, setIsDirty] = useState(false);
  const [showRetryWarning, setShowRetryWarning] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasBrowserCopy, setHasBrowserCopy] = useState(false);
  const [loadNotice, setLoadNotice] = useState<string>("");

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string>("");
  const [saveBrowserNote, setSaveBrowserNote] = useState<string>("");
  const [saveError, setSaveError] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Quick add-skill tag inputs
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillLevel, setNewSkillLevel] = useState<SkillLevel>("");

  // Paste profile text review state
  const [pastedText, setPastedText] = useState("");
  const [parseResult, setParseResult] = useState<ProfileParseResult | null>(null);
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>({});
  const [proposedEdits, setProposedEdits] = useState<Record<string, string>>({});
  const [appliedNotice, setAppliedNotice] = useState<string>("");

  // Track active signed-in user ID strictly so accounts never share browser-saved profiles.
  useEffect(() => {
    if (userId !== undefined) {
      setActiveUserId(userId.trim() || null);
      return;
    }
    if (!isSupabaseConfigured()) {
      setActiveUserId(null);
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setActiveUserId(null);
      return;
    }

    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) {
        setActiveUserId(data.session?.user?.id ?? null);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) {
        setActiveUserId(session?.user?.id ?? null);
      }
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [userId]);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      setSaveSuccess("");
      setSaveBrowserNote("");
      setSaveError("");
      setFieldErrors({});
      setParseResult(null);
      setAppliedNotice("");
      // Immediately clear previous user's in-memory data before loading the new scope.
      setForm(toFormState(EMPTY_FULL_PROFILE));
      setOfflineConflictProfile(null);
      setServerSnapshot(null);
      setIsDirty(false);
      setShowRetryWarning(false);

      // Strictly scoped lookup: signed-in user reads only `user:<id>`; signed-out reads only `signed_out`.
      const local = loadLocalProfile(activeUserId);

      try {
        const data = await apiFetch<ProfileApiData>("/profiles/me/");
        if (!cancelled) {
          const resolved = resolveProfileLoadState(data, local);
          setForm(toFormState(resolved.profile));
          setServerSnapshot(resolved.profile);
          setViewMode(resolved.mode);
          setCanSendPut(resolved.canSendPut);
          setHasBrowserCopy(resolved.hasBrowserCopy);
          setOfflineConflictProfile(resolved.offlineConflictProfile);
          setLoadNotice(
            activeUserId
              ? "Core profile fields loaded from your account. New fields (headline, packages, schedule, etc.) are saved in this browser for your account only until Shridhar adds database columns."
              : "Core profile fields loaded from the backend. New fields are saved in this browser under the signed-out copy."
          );
        }
      } catch (err) {
        if (!cancelled) {
          const resolved = resolveProfileLoadState(null, local);
          setForm(toFormState(resolved.profile));
          setServerSnapshot(resolved.profile);
          setViewMode(resolved.mode);
          setCanSendPut(false);
          setHasBrowserCopy(resolved.hasBrowserCopy);
          setOfflineConflictProfile(null);
          const reason =
            err instanceof Error ? err.message : "Backend is unavailable.";
          if (resolved.mode === "local_only") {
            setLoadNotice(
              `Loaded your saved browser copy (${reason}). Server saving is paused until a reload succeeds.`
            );
          } else {
            setLoadNotice(
              `Showing read-only Sample preview (${reason}). Sample values are never saved. Click "Start blank" to enter your own details, or Retry.`
            );
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [activeUserId, reloadTick]);

  function updateField<K extends keyof ProfileFormState>(
    key: K,
    value: ProfileFormState[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setSaveSuccess("");
    setSaveBrowserNote("");
    setSaveError("");
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleAddSkillTag() {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    if (
      form.skill_items.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setNewSkillName("");
      return;
    }
    updateField("skill_items", [
      ...form.skill_items,
      { name: trimmed, level: newSkillLevel },
    ]);
    setNewSkillName("");
    setNewSkillLevel("");
  }

  function toggleWorkingDay(day: WeekDay) {
    const exists = form.working_days.includes(day);
    updateField(
      "working_days",
      exists
        ? form.working_days.filter((d) => d !== day)
        : [...form.working_days, day]
    );
  }

  function validateForm(): { valid: boolean; errors: Record<string, string> } {
    const errors: Record<string, string> = {};

    if (form.hourly_rate.trim() !== "") {
      const rate = Number(form.hourly_rate);
      if (Number.isNaN(rate) || rate < 0) {
        errors.hourly_rate = "Hourly rate cannot be negative.";
      }
    }
    if (form.min_project_price.trim() !== "") {
      const minPrice = Number(form.min_project_price);
      if (Number.isNaN(minPrice) || minPrice < 0) {
        errors.min_project_price = "Minimum project price cannot be negative.";
      }
    }
    if (!form.currency.trim()) {
      errors.currency = "Currency is required.";
    }
    if (form.weekly_available_hours.trim() !== "") {
      const hours = Number(form.weekly_available_hours);
      if (
        Number.isNaN(hours) ||
        !Number.isInteger(hours) ||
        hours < 0 ||
        hours > 168
      ) {
        errors.weekly_available_hours =
          "Enter a whole number of hours between 0 and 168.";
      }
    }

    form.booked_dates.forEach((range, idx) => {
      if (!range.start || !range.end) {
        errors.booked_dates = `Booked date row ${idx + 1} needs both start and end dates.`;
      } else if (range.end < range.start) {
        errors.booked_dates = `Booked date row ${idx + 1}: end date cannot be before start date.`;
      }
    });

    form.packages.forEach((pkg, idx) => {
      if (pkg.price && (Number.isNaN(Number(pkg.price)) || Number(pkg.price) < 0)) {
        errors.packages = `Package ${idx + 1}: price cannot be negative.`;
      }
      if (
        pkg.delivery_days &&
        (Number.isNaN(Number(pkg.delivery_days)) || Number(pkg.delivery_days) < 0)
      ) {
        errors.packages = `Package ${idx + 1}: delivery days cannot be negative.`;
      }
      if (
        pkg.revisions &&
        (Number.isNaN(Number(pkg.revisions)) || Number(pkg.revisions) < 0)
      ) {
        errors.packages = `Package ${idx + 1}: revisions cannot be negative.`;
      }
    });

    if (form.start_time && form.end_time && form.end_time <= form.start_time) {
      errors.schedule = "End time must be after start time.";
    }
    form.breaks.forEach((b, idx) => {
      if (b.start && b.end && b.end <= b.start) {
        errors.breaks = `Break ${idx + 1}: end time must be after start time.`;
      }
    });

    if (form.upwork.trim() && !isValidHttpUrl(form.upwork.trim())) {
      errors.upwork = "Upwork link must start with http:// or https://.";
    }
    if (form.fiverr.trim() && !isValidHttpUrl(form.fiverr.trim())) {
      errors.fiverr = "Fiverr link must start with http:// or https://.";
    }

    return { valid: Object.keys(errors).length === 0, errors };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveSuccess("");
    setSaveBrowserNote("");
    setSaveError("");

    if (viewMode === "sample_readonly") {
      setSaveError(
        'Sample preview cannot be saved. Click "Start blank" to enter your own profile.'
      );
      return;
    }

    const { valid, errors } = validateForm();
    if (!valid) {
      setFieldErrors(errors);
      setSaveError("Fix the highlighted fields before saving. Nothing was saved.");
      return;
    }

    const apiPayload = toApiPayload(form);
    const extendedPayload = toExtendedPayload(form);
    const fullPayload: FullProfileData = {
      ...apiPayload,
      ...extendedPayload,
    };

    // Never send PUT if GET failed — only save in this browser until reload succeeds.
    if (!canSendPut) {
      const localOk = saveLocalProfile(
        fullPayload,
        extendedPayload,
        true,
        activeUserId
      );
      setHasBrowserCopy(localOk);
      setIsDirty(false);
      setViewMode("local_only");
      if (localOk) {
        setSaveBrowserNote(
          "Saved in this browser only. Server sync is paused until a reload succeeds."
        );
      } else {
        setSaveError("Could not save to browser storage.");
      }
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<ProfileApiData>("/profiles/me/", {
        method: "PUT",
        body: JSON.stringify(apiPayload),
      });
      const merged: FullProfileData = {
        ...updated,
        ...extendedPayload,
      };
      setForm(toFormState(merged));
      const localOk = saveLocalProfile(
        merged,
        extendedPayload,
        false,
        activeUserId
      );
      setHasBrowserCopy(localOk);
      setOfflineConflictProfile(null);
      setIsDirty(false);
      setSaveSuccess("Core profile fields saved to your account.");
      setSaveBrowserNote(
        localOk
          ? activeUserId
            ? "Saved in this browser only (for this signed-in account): headline, about, skill levels, languages, portfolio, experience, education, certificates, packages, time zone, working days, hours, and breaks."
            : "Saved in this browser only (signed-out copy): headline, about, skill levels, languages, portfolio, experience, education, certificates, packages, time zone, working days, hours, and breaks."
          : "Could not save extended fields to browser storage."
      );
    } catch (err) {
      const localOk = saveLocalProfile(
        fullPayload,
        extendedPayload,
        true,
        activeUserId
      );
      setHasBrowserCopy(localOk);
      const reason =
        err instanceof Error ? err.message : "Could not reach the backend.";
      if (localOk) {
        setSaveBrowserNote(
          `Saved in this browser only (${reason}). Not saved to the server.`
        );
      } else {
        setSaveError(`Not saved — ${reason} Browser storage is also unavailable.`);
      }
    } finally {
      setSaving(false);
    }
  }

  function handleClearBrowserCopy() {
    clearLocalProfile(activeUserId);
    setHasBrowserCopy(false);
    setOfflineConflictProfile(null);
    setSaveSuccess("");
    setSaveBrowserNote(
      activeUserId
        ? "Cleared the browser copy for this account only."
        : "Cleared the signed-out browser copy."
    );
    if (!canSendPut) {
      setViewMode("sample_readonly");
      setForm(toFormState(SAMPLE_FULL_PROFILE));
    }
  }

  function handleReadPastedText() {
    setAppliedNotice("");
    const result = parseProfileTextSample(pastedText);
    setParseResult(result);

    const nextSelected: Record<string, boolean> = {};
    const nextEdits: Record<string, string> = {};

    (Object.keys(result.proposed_profile) as ReviewFieldKey[]).forEach((key) => {
      // Skip duplicate plain `skills` string list when `skill_items` (with levels) is present.
      if (key === "skills" && result.proposed_profile.skill_items) return;
      const val = result.proposed_profile[key];
      if (val === undefined || val === null) return;
      nextSelected[key] = true;
      nextEdits[key] = formatReviewValue(val);
    });

    setSelectedFields(nextSelected);
    setProposedEdits(nextEdits);
  }

  function handleApplySelected() {
    if (!parseResult) return;
    const keys = Object.keys(selectedFields).filter(
      (k) => selectedFields[k]
    ) as ReviewFieldKey[];
    if (keys.length === 0) {
      setAppliedNotice("Select at least one field to apply.");
      return;
    }

    setForm((prev) => {
      const next = { ...prev };
      keys.forEach((key) => {
        const edited = (proposedEdits[key] ?? "").trim();
        switch (key) {
          case "headline":
            next.headline = edited;
            break;
          case "about":
            next.about = edited;
            break;
          case "skill_items":
            next.skill_items = parseEditedSkillItems(edited);
            break;
          case "skills":
            next.skill_items = parseEditedSkillItems(edited);
            break;
          case "services":
            next.servicesText = edited;
            break;
          case "rate_type":
            if (edited === "hourly" || edited === "deliverable") {
              next.rate_type = edited;
            }
            break;
          case "hourly_rate":
            next.hourly_rate = edited;
            break;
          case "min_project_price":
            next.min_project_price = edited;
            break;
          case "currency":
            next.currency = edited.toUpperCase();
            break;
          case "weekly_available_hours":
            next.weekly_available_hours = edited;
            break;
          case "languages":
            next.languages = parseEditedLanguages(edited);
            break;
          case "portfolio":
            next.portfolio = edited
              .split("\n")
              .map((line) => line.split("|").map((p) => p.trim()))
              .filter((p) => Boolean(p[0]))
              .map((p) => ({
                title: p[0] ?? "",
                role: p[1] ?? "",
                description: p[2] ?? "",
                skills: (p[3] ?? "")
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              }));
            break;
          case "experience":
            next.experience = edited
              .split("\n")
              .map((line) => line.split("|").map((p) => p.trim()))
              .filter((p) => Boolean(p[0]))
              .map((p) => ({
                role: p[0] ?? "",
                company: p[1] ?? "",
                duration: p[2] ?? "",
                description: p[3] ?? "",
              }));
            break;
          case "education":
            next.education = edited
              .split("\n")
              .map((line) => line.split("|").map((p) => p.trim()))
              .filter((p) => Boolean(p[0]))
              .map((p) => ({
                degree: p[0] ?? "",
                institution: p[1] ?? "",
                year: p[2] ?? "",
              }));
            break;
          case "certificates":
            next.certificates = edited
              .split("\n")
              .map((line) => line.split("|").map((p) => p.trim()))
              .filter((p) => Boolean(p[0]))
              .map((p) => ({
                name: p[0] ?? "",
                issuer: p[1] ?? "",
                year: p[2] ?? "",
              }));
            break;
          case "packages":
            next.packages = edited
              .split("\n")
              .map((line) => line.split("|").map((p) => p.trim()))
              .filter((p) => Boolean(p[0]))
              .map((p) => ({
                name: p[0] ?? "",
                price: (p[1] ?? "").replace(/[^\d.]/g, ""),
                delivery_days: (p[2] ?? "").replace(/[^\d]/g, ""),
                revisions: (p[3] ?? "").replace(/[^\d]/g, ""),
              }));
            break;
          case "time_zone":
            next.time_zone = edited;
            break;
          case "working_days": {
            const validDays = new Set<WeekDay>([
              "mon",
              "tue",
              "wed",
              "thu",
              "fri",
              "sat",
              "sun",
            ]);
            next.working_days = edited
              .toLowerCase()
              .split(/[\s,]+/)
              .map((d) => d.slice(0, 3) as WeekDay)
              .filter((d) => validDays.has(d));
            break;
          }
          case "start_time":
            next.start_time = edited;
            break;
          case "end_time":
            next.end_time = edited;
            break;
          case "breaks":
            next.breaks = edited
              .split("\n")
              .map((line) => line.trim())
              .map((line) => {
                const m = line.match(/^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})\s*(.*)$/);
                return m ? { start: m[1], end: m[2], label: m[3].trim() } : null;
              })
              .filter((b): b is BreakRange => Boolean(b));
            break;
          case "past_work":
            next.pastWorkText = edited;
            break;
          case "tools":
            next.toolsText = edited;
            break;
        }
      });
      return next;
    });

    setIsDirty(true);
    setSaveSuccess("");
    setAppliedNotice(
      `Applied ${keys.length} field${keys.length === 1 ? "" : "s"} to the form. Nothing is saved yet — click "Save profile" when ready.`
    );
    setParseResult(null);
  }

  const proposedKeys = parseResult
    ? (Object.keys(parseResult.proposed_profile) as ReviewFieldKey[]).filter(
        (key) => !(key === "skills" && parseResult.proposed_profile.skill_items)
      )
    : [];

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Freelancer Profile</h2>
          <p className="text-xs text-slate-500">
            Shared across all your projects for Fit checks. Fill by hand, or paste
            Upwork/Fiverr text to review first.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {viewMode === "sample_readonly" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
              Sample (read-only)
            </span>
          )}
          {viewMode === "local_only" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
              <HardDrive className="h-3 w-3" />
              Saved in this browser only
            </span>
          )}
          {!canSendPut && !loading && (
            <button
              type="button"
              onClick={() => {
                if (isDirty) {
                  setShowRetryWarning(true);
                } else {
                  setReloadTick((t) => t + 1);
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          )}
          {viewMode === "sample_readonly" && !loading && (
            <button
              type="button"
              onClick={() => {
                setForm(toFormState(EMPTY_FULL_PROFILE));
                setViewMode("manual_blank");
                setIsDirty(false);
                setLoadNotice(
                  "Blank form ready. Your edits here will be saved in this browser only until you sign in."
                );
              }}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
            >
              Start blank
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {/* Loading banner */}
      {loading && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading profile...
        </div>
      )}

      {/* Persistence notice */}
      {!loading && loadNotice && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{loadNotice}</span>
        </div>
      )}

      {/* Paste profile text (optional) */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ClipboardPaste className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Paste profile text (optional)
            </h3>
          </div>
          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
            Sample reader
          </span>
        </div>

        <p className="text-xs text-slate-600">
          Copy your own text from Upwork, Fiverr, or your CV and paste it below. Missing
          details stay empty. Nothing is fetched from external sites or saved
          automatically.
        </p>

        <textarea
          rows={4}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder="Paste your profile headline, about, skills (multi-line or comma-separated), rates, languages, packages, schedule..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReadPastedText}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Read text (sample)
          </button>
          <button
            type="button"
            onClick={() => {
              setPastedText(SAMPLE_PASTED_PROFILE_TEXT);
              setAppliedNotice("");
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Insert sample text
          </button>
        </div>

        {appliedNotice && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            {appliedNotice}
          </p>
        )}

        {/* Side-by-side review & edit */}
        {parseResult && (
          <div className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900">
                Review extracted details before applying
              </p>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                Sample
              </span>
            </div>

            {parseResult.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-800">
                {parseResult.warnings.map((w, idx) => (
                  <li key={`warn-${idx}`}>{w}</li>
                ))}
              </ul>
            )}

            {proposedKeys.length > 0 && (
              <div className="space-y-2">
                {proposedKeys.map((key) => {
                  const checked = Boolean(selectedFields[key]);
                  const isMultiline = (proposedEdits[key] ?? "").includes("\n") ||
                    ["about", "portfolio", "experience", "education", "certificates", "packages", "breaks"].includes(key);
                  return (
                    <div
                      key={key}
                      className={`grid grid-cols-1 gap-2 rounded-lg border p-2.5 sm:grid-cols-12 ${
                        checked
                          ? "border-slate-300 bg-slate-50"
                          : "border-slate-200 bg-white opacity-70"
                      }`}
                    >
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-800 sm:col-span-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedFields((prev) => ({
                              ...prev,
                              [key]: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 shrink-0 rounded border-slate-300"
                        />
                        <span>{REVIEW_FIELD_LABELS[key]}</span>
                      </label>

                      <div className="break-words text-[11px] whitespace-pre-wrap text-slate-500 sm:col-span-4">
                        <span className="font-medium text-slate-600 sm:hidden">
                          Current:{" "}
                        </span>
                        {formatCurrentValueForKey(key, form)}
                      </div>

                      <div className="sm:col-span-5">
                        {key === "rate_type" ? (
                          <select
                            value={proposedEdits[key] ?? "hourly"}
                            onChange={(e) =>
                              setProposedEdits((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                          >
                            <option value="hourly">hourly</option>
                            <option value="deliverable">deliverable</option>
                          </select>
                        ) : isMultiline ? (
                          <textarea
                            rows={2}
                            value={proposedEdits[key] ?? ""}
                            onChange={(e) =>
                              setProposedEdits((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                          />
                        ) : (
                          <input
                            type="text"
                            value={proposedEdits[key] ?? ""}
                            onChange={(e) =>
                              setProposedEdits((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => setParseResult(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Dismiss
              </button>
              {proposedKeys.length > 0 && (
                <button
                  type="button"
                  onClick={handleApplySelected}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Apply selected to form
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Unsaved edits warning before Retry */}
      {showRetryWarning && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <p className="font-semibold">
            You have unsaved edits in the form. Reloading will discard them.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setShowRetryWarning(false);
                setReloadTick((t) => t + 1);
              }}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Discard &amp; Retry
            </button>
            <button
              type="button"
              onClick={() => setShowRetryWarning(false)}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Unsynced offline copy conflict prompt (Fix 4) */}
      {!loading && offlineConflictProfile && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <p className="font-semibold">
            You have an unsynced browser copy from when the server was offline.
          </p>
          <p>
            Choose whether to keep the server profile currently shown, or load your
            offline browser copy into the form so you can review and save it.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const ext = toExtendedPayload(form);
                saveLocalProfile(
                  { ...toApiPayload(form), ...ext },
                  ext,
                  false,
                  activeUserId
                );
                setOfflineConflictProfile(null);
              }}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              Keep server copy
            </button>
            <button
              type="button"
              onClick={() => {
                const base = serverSnapshot ?? {
                  ...toApiPayload(form),
                  ...toExtendedPayload(form),
                };
                const merged = mergeOfflineWithServer(
                  base,
                  offlineConflictProfile
                );
                setForm(toFormState(merged));
                setOfflineConflictProfile(null);
                setIsDirty(true);
                setSaveBrowserNote(
                  "Merged your browser copy with the server profile (keeping server values where browser fields were empty). Click Save profile to push to the server."
                );
              }}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Use my browser copy
            </button>
          </div>
        </div>
      )}

      {/* Main Editable Form */}
      <form onSubmit={handleSave} className="space-y-5">
        <fieldset
          disabled={viewMode === "sample_readonly"}
          className="space-y-5 disabled:opacity-75"
        >
        {/* Intro: Headline & About (Saved in this browser only) */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Overview</h3>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
              Saved in this browser only
            </span>
          </div>

          <div>
            <label
              htmlFor="profile-headline"
              className="block text-xs font-medium text-slate-700"
            >
              Headline
            </label>
            <input
              id="profile-headline"
              type="text"
              value={form.headline}
              onChange={(e) => updateField("headline", e.target.value)}
              placeholder="e.g. Full-Stack Next.js & Brand Designer"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="profile-about"
              className="block text-xs font-medium text-slate-700"
            >
              About
            </label>
            <textarea
              id="profile-about"
              rows={3}
              value={form.about}
              onChange={(e) => updateField("about", e.target.value)}
              placeholder="Short summary of your experience and what you deliver."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </section>

        {/* Skills as separate tags with level */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Skills &amp; levels
            </h3>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
              Levels saved in this browser only
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {form.skill_items.length === 0 ? (
              <p className="text-xs text-slate-500">No skills added yet.</p>
            ) : (
              form.skill_items.map((skill, idx) => (
                <div
                  key={`${skill.name}-${idx}`}
                  className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 py-1 pl-2.5 pr-1.5 text-xs"
                >
                  <span className="font-medium text-slate-900">{skill.name}</span>
                  <select
                    aria-label={`Skill level for ${skill.name}`}
                    value={skill.level}
                    onChange={(e) => {
                      const next = form.skill_items.map((s, i) =>
                        i === idx ? { ...s, level: e.target.value as SkillLevel } : s
                      );
                      updateField("skill_items", next);
                    }}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 focus:outline-none"
                  >
                    {SKILL_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove skill ${skill.name}`}
                    onClick={() =>
                      updateField(
                        "skill_items",
                        form.skill_items.filter((_, i) => i !== idx)
                      )
                    }
                    className="rounded-full p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              aria-label="New skill name"
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSkillTag();
                }
              }}
              placeholder="Add skill (e.g. Next.js, Node.js)"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:col-span-6"
            />
            <select
              aria-label="New skill level"
              value={newSkillLevel}
              onChange={(e) => setNewSkillLevel(e.target.value as SkillLevel)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
            >
              {SKILL_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddSkillTag}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </section>

        {/* Core Rates, Services, Tools & Past Work (API.md fields) */}
        <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 p-3 sm:grid-cols-2 sm:p-4">
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Services, rates &amp; tools
            </h3>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="profile-services"
              className="block text-xs font-medium text-slate-700"
            >
              Services (comma-separated)
            </label>
            <input
              id="profile-services"
              type="text"
              value={form.servicesText}
              onChange={(e) => updateField("servicesText", e.target.value)}
              placeholder="Graphic design, Print collateral"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="profile-rate-type"
              className="block text-xs font-medium text-slate-700"
            >
              Rate type
            </label>
            <select
              id="profile-rate-type"
              value={form.rate_type}
              onChange={(e) =>
                updateField(
                  "rate_type",
                  e.target.value === "deliverable" ? "deliverable" : "hourly"
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              <option value="hourly">Hourly</option>
              <option value="deliverable">Per deliverable</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="profile-currency"
              className="block text-xs font-medium text-slate-700"
            >
              Currency
            </label>
            <select
              id="profile-currency"
              value={form.currency}
              onChange={(e) => updateField("currency", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              {CURRENCY_OPTIONS.map((curr) => (
                <option key={curr} value={curr}>
                  {curr}
                </option>
              ))}
              {!CURRENCY_OPTIONS.includes(
                form.currency as (typeof CURRENCY_OPTIONS)[number]
              ) && <option value={form.currency}>{form.currency}</option>}
            </select>
            {fieldErrors.currency && (
              <p className="mt-1 text-xs text-rose-700">{fieldErrors.currency}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-hourly-rate"
              className="block text-xs font-medium text-slate-700"
            >
              Hourly rate ({form.currency})
            </label>
            <input
              id="profile-hourly-rate"
              type="number"
              min="0"
              step="0.01"
              value={form.hourly_rate}
              onChange={(e) => updateField("hourly_rate", e.target.value)}
              placeholder="1200.00"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            {fieldErrors.hourly_rate && (
              <p className="mt-1 text-xs text-rose-700">{fieldErrors.hourly_rate}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-min-price"
              className="block text-xs font-medium text-slate-700"
            >
              Minimum project price ({form.currency})
            </label>
            <input
              id="profile-min-price"
              type="number"
              min="0"
              step="0.01"
              value={form.min_project_price}
              onChange={(e) => updateField("min_project_price", e.target.value)}
              placeholder="5000.00"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            {fieldErrors.min_project_price && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.min_project_price}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-weekly-hours"
              className="block text-xs font-medium text-slate-700"
            >
              Weekly available hours
            </label>
            <input
              id="profile-weekly-hours"
              type="number"
              min="0"
              max="168"
              step="1"
              value={form.weekly_available_hours}
              onChange={(e) => updateField("weekly_available_hours", e.target.value)}
              placeholder="20"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            {fieldErrors.weekly_available_hours && (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.weekly_available_hours}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-tools"
              className="block text-xs font-medium text-slate-700"
            >
              Tools (comma-separated)
            </label>
            <input
              id="profile-tools"
              type="text"
              value={form.toolsText}
              onChange={(e) => updateField("toolsText", e.target.value)}
              placeholder="Illustrator, Figma, Next.js"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="profile-past-work"
              className="block text-xs font-medium text-slate-700"
            >
              Past work summary (comma-separated)
            </label>
            <input
              id="profile-past-work"
              type="text"
              value={form.pastWorkText}
              onChange={(e) => updateField("pastWorkText", e.target.value)}
              placeholder="Artisan Coffee Rebrand, Sweet Crumb Packaging"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </section>

        {/* Languages with fluency */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Languages</h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                Saved in this browser only
              </span>
              <button
                type="button"
                onClick={() =>
                  updateField("languages", [
                    ...form.languages,
                    { name: "", fluency: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {form.languages.length === 0 ? (
            <p className="text-xs text-slate-500">No languages added.</p>
          ) : (
            <div className="space-y-2">
              {form.languages.map((lang, idx) => (
                <div
                  key={`lang-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    aria-label={`Language ${idx + 1}`}
                    value={lang.name}
                    onChange={(e) =>
                      updateField(
                        "languages",
                        form.languages.map((l, i) =>
                          i === idx ? { ...l, name: e.target.value } : l
                        )
                      )
                    }
                    placeholder="Language (e.g. English)"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-6"
                  />
                  <div className="flex items-center gap-1.5 sm:col-span-6">
                    <select
                      aria-label={`Fluency for language ${idx + 1}`}
                      value={lang.fluency}
                      onChange={(e) =>
                        updateField(
                          "languages",
                          form.languages.map((l, i) =>
                            i === idx
                              ? { ...l, fluency: e.target.value as LanguageFluency }
                              : l
                          )
                        )
                      }
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      {LANGUAGE_FLUENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove language ${idx + 1}`}
                      onClick={() =>
                        updateField(
                          "languages",
                          form.languages.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Packages */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Packages</h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                Saved in this browser only
              </span>
              <button
                type="button"
                onClick={() =>
                  updateField("packages", [
                    ...form.packages,
                    { name: "", price: "", delivery_days: "", revisions: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {form.packages.length === 0 ? (
            <p className="text-xs text-slate-500">No packages added.</p>
          ) : (
            <div className="space-y-2">
              {form.packages.map((pkg, idx) => (
                <div
                  key={`pkg-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    aria-label={`Package name ${idx + 1}`}
                    value={pkg.name}
                    onChange={(e) =>
                      updateField(
                        "packages",
                        form.packages.map((p, i) =>
                          i === idx ? { ...p, name: e.target.value } : p
                        )
                      )
                    }
                    placeholder="Package name"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                  />
                  <input
                    type="number"
                    min="0"
                    aria-label={`Package price ${idx + 1}`}
                    value={pkg.price}
                    onChange={(e) =>
                      updateField(
                        "packages",
                        form.packages.map((p, i) =>
                          i === idx ? { ...p, price: e.target.value } : p
                        )
                      )
                    }
                    placeholder={`Price (${form.currency})`}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                  />
                  <input
                    type="number"
                    min="0"
                    aria-label={`Package delivery days ${idx + 1}`}
                    value={pkg.delivery_days}
                    onChange={(e) =>
                      updateField(
                        "packages",
                        form.packages.map((p, i) =>
                          i === idx ? { ...p, delivery_days: e.target.value } : p
                        )
                      )
                    }
                    placeholder="Days"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <div className="flex items-center gap-1 sm:col-span-3">
                    <input
                      type="number"
                      min="0"
                      aria-label={`Package revisions ${idx + 1}`}
                      value={pkg.revisions}
                      onChange={(e) =>
                        updateField(
                          "packages",
                          form.packages.map((p, i) =>
                            i === idx ? { ...p, revisions: e.target.value } : p
                          )
                        )
                      }
                      placeholder="Revisions"
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      aria-label={`Remove package ${idx + 1}`}
                      onClick={() =>
                        updateField(
                          "packages",
                          form.packages.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {fieldErrors.packages && (
            <p className="text-xs text-rose-700">{fieldErrors.packages}</p>
          )}
        </section>

        {/* Portfolio */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Portfolio</h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                Saved in this browser only
              </span>
              <button
                type="button"
                onClick={() =>
                  updateField("portfolio", [
                    ...form.portfolio,
                    { title: "", role: "", description: "", skills: [] },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {form.portfolio.length === 0 ? (
            <p className="text-xs text-slate-500">No portfolio projects added.</p>
          ) : (
            <div className="space-y-2.5">
              {form.portfolio.map((item, idx) => (
                <div
                  key={`port-${idx}`}
                  className="space-y-2 rounded-lg bg-slate-50 p-2.5"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      aria-label={`Portfolio title ${idx + 1}`}
                      value={item.title}
                      onChange={(e) =>
                        updateField(
                          "portfolio",
                          form.portfolio.map((p, i) =>
                            i === idx ? { ...p, title: e.target.value } : p
                          )
                        )
                      }
                      placeholder="Project title"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Portfolio role ${idx + 1}`}
                        value={item.role}
                        onChange={(e) =>
                          updateField(
                            "portfolio",
                            form.portfolio.map((p, i) =>
                              i === idx ? { ...p, role: e.target.value } : p
                            )
                          )
                        }
                        placeholder="Your role"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={`Remove portfolio item ${idx + 1}`}
                        onClick={() =>
                          updateField(
                            "portfolio",
                            form.portfolio.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    aria-label={`Portfolio description ${idx + 1}`}
                    value={item.description}
                    onChange={(e) =>
                      updateField(
                        "portfolio",
                        form.portfolio.map((p, i) =>
                          i === idx ? { ...p, description: e.target.value } : p
                        )
                      )
                    }
                    placeholder="Brief description of what you delivered"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    aria-label={`Portfolio skills ${idx + 1}`}
                    value={item.skills.join(", ")}
                    onChange={(e) =>
                      updateField(
                        "portfolio",
                        form.portfolio.map((p, i) =>
                          i === idx
                            ? { ...p, skills: parseCsvInput(e.target.value) }
                            : p
                        )
                      )
                    }
                    placeholder="Skills used (comma-separated, e.g. Next.js, Node.js)"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Experience */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Experience</h3>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                Saved in this browser only
              </span>
              <button
                type="button"
                onClick={() =>
                  updateField("experience", [
                    ...form.experience,
                    { role: "", company: "", duration: "", description: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {form.experience.length === 0 ? (
            <p className="text-xs text-slate-500">No experience added.</p>
          ) : (
            <div className="space-y-2.5">
              {form.experience.map((exp, idx) => (
                <div
                  key={`exp-${idx}`}
                  className="space-y-2 rounded-lg bg-slate-50 p-2.5"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      aria-label={`Experience role ${idx + 1}`}
                      value={exp.role}
                      onChange={(e) =>
                        updateField(
                          "experience",
                          form.experience.map((x, i) =>
                            i === idx ? { ...x, role: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Role"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      aria-label={`Experience company ${idx + 1}`}
                      value={exp.company}
                      onChange={(e) =>
                        updateField(
                          "experience",
                          form.experience.map((x, i) =>
                            i === idx ? { ...x, company: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Company"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Experience duration ${idx + 1}`}
                        value={exp.duration}
                        onChange={(e) =>
                          updateField(
                            "experience",
                            form.experience.map((x, i) =>
                              i === idx ? { ...x, duration: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Duration (e.g. 2023-2026)"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={`Remove experience ${idx + 1}`}
                        onClick={() =>
                          updateField(
                            "experience",
                            form.experience.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    aria-label={`Experience description ${idx + 1}`}
                    value={exp.description}
                    onChange={(e) =>
                      updateField(
                        "experience",
                        form.experience.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x
                        )
                      )
                    }
                    placeholder="Key responsibilities or results"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Education & Certificates */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section className="space-y-3 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Education</h3>
              <button
                type="button"
                onClick={() =>
                  updateField("education", [
                    ...form.education,
                    { degree: "", institution: "", year: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            <p className="text-[10px] font-medium text-amber-800">
              Saved in this browser only
            </p>
            {form.education.length === 0 ? (
              <p className="text-xs text-slate-500">No education added.</p>
            ) : (
              <div className="space-y-2">
                {form.education.map((edu, idx) => (
                  <div
                    key={`edu-${idx}`}
                    className="space-y-1.5 rounded-lg bg-slate-50 p-2"
                  >
                    <input
                      type="text"
                      aria-label={`Degree ${idx + 1}`}
                      value={edu.degree}
                      onChange={(e) =>
                        updateField(
                          "education",
                          form.education.map((x, i) =>
                            i === idx ? { ...x, degree: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Degree"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Institution ${idx + 1}`}
                        value={edu.institution}
                        onChange={(e) =>
                          updateField(
                            "education",
                            form.education.map((x, i) =>
                              i === idx ? { ...x, institution: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Institution"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        aria-label={`Graduation year ${idx + 1}`}
                        value={edu.year}
                        onChange={(e) =>
                          updateField(
                            "education",
                            form.education.map((x, i) =>
                              i === idx ? { ...x, year: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Year"
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={`Remove education ${idx + 1}`}
                        onClick={() =>
                          updateField(
                            "education",
                            form.education.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Certificates</h3>
              <button
                type="button"
                onClick={() =>
                  updateField("certificates", [
                    ...form.certificates,
                    { name: "", issuer: "", year: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            <p className="text-[10px] font-medium text-amber-800">
              Saved in this browser only
            </p>
            {form.certificates.length === 0 ? (
              <p className="text-xs text-slate-500">No certificates added.</p>
            ) : (
              <div className="space-y-2">
                {form.certificates.map((cert, idx) => (
                  <div
                    key={`cert-${idx}`}
                    className="space-y-1.5 rounded-lg bg-slate-50 p-2"
                  >
                    <input
                      type="text"
                      aria-label={`Certificate name ${idx + 1}`}
                      value={cert.name}
                      onChange={(e) =>
                        updateField(
                          "certificates",
                          form.certificates.map((x, i) =>
                            i === idx ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Certificate name"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Issuer ${idx + 1}`}
                        value={cert.issuer}
                        onChange={(e) =>
                          updateField(
                            "certificates",
                            form.certificates.map((x, i) =>
                              i === idx ? { ...x, issuer: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Issuer"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        aria-label={`Certificate year ${idx + 1}`}
                        value={cert.year}
                        onChange={(e) =>
                          updateField(
                            "certificates",
                            form.certificates.map((x, i) =>
                              i === idx ? { ...x, year: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Year"
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={`Remove certificate ${idx + 1}`}
                        onClick={() =>
                          updateField(
                            "certificates",
                            form.certificates.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Time zone, Working days, Start/End times & Breaks */}
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Schedule &amp; working hours
            </h3>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
              Saved in this browser only
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="profile-timezone"
                className="block text-xs font-medium text-slate-700"
              >
                Time zone
              </label>
              <select
                id="profile-timezone"
                value={form.time_zone}
                onChange={(e) => updateField("time_zone", e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="">Not set</option>
                {TIME_ZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
                {form.time_zone &&
                  !TIME_ZONE_OPTIONS.includes(
                    form.time_zone as (typeof TIME_ZONE_OPTIONS)[number]
                  ) && <option value={form.time_zone}>{form.time_zone}</option>}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-start-time"
                className="block text-xs font-medium text-slate-700"
              >
                Start time
              </label>
              <input
                id="profile-start-time"
                type="time"
                value={form.start_time}
                onChange={(e) => updateField("start_time", e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-end-time"
                className="block text-xs font-medium text-slate-700"
              >
                End time
              </label>
              <input
                id="profile-end-time"
                type="time"
                value={form.end_time}
                onChange={(e) => updateField("end_time", e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>
          {fieldErrors.schedule && (
            <p className="text-xs text-rose-700">{fieldErrors.schedule}</p>
          )}

          <div>
            <p className="text-xs font-medium text-slate-700">Working days</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {WEEK_DAYS.map((day) => {
                const active = form.working_days.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleWorkingDay(day.value)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-lg bg-slate-50 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-800">Breaks</span>
              <button
                type="button"
                onClick={() =>
                  updateField("breaks", [
                    ...form.breaks,
                    { start: "", end: "", label: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />
                Add break
              </button>
            </div>
            {form.breaks.length === 0 ? (
              <p className="text-xs text-slate-500">No breaks added.</p>
            ) : (
              form.breaks.map((brk, idx) => (
                <div
                  key={`brk-${idx}`}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                >
                  <input
                    type="time"
                    aria-label={`Break start ${idx + 1}`}
                    value={brk.start}
                    onChange={(e) =>
                      updateField(
                        "breaks",
                        form.breaks.map((b, i) =>
                          i === idx ? { ...b, start: e.target.value } : b
                        )
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3"
                  />
                  <input
                    type="time"
                    aria-label={`Break end ${idx + 1}`}
                    value={brk.end}
                    onChange={(e) =>
                      updateField(
                        "breaks",
                        form.breaks.map((b, i) =>
                          i === idx ? { ...b, end: e.target.value } : b
                        )
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3"
                  />
                  <div className="flex items-center gap-1.5 sm:col-span-6">
                    <input
                      type="text"
                      aria-label={`Break label ${idx + 1}`}
                      value={brk.label}
                      onChange={(e) =>
                        updateField(
                          "breaks",
                          form.breaks.map((b, i) =>
                            i === idx ? { ...b, label: e.target.value } : b
                          )
                        )
                      }
                      placeholder="Label (e.g. Lunch)"
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      aria-label={`Remove break ${idx + 1}`}
                      onClick={() =>
                        updateField(
                          "breaks",
                          form.breaks.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
            {fieldErrors.breaks && (
              <p className="text-xs text-rose-700">{fieldErrors.breaks}</p>
            )}
          </div>
        </section>

        {/* Booked dates (API.md field) */}
        <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">Booked dates</span>
            <button
              type="button"
              onClick={() =>
                updateField("booked_dates", [
                  ...form.booked_dates,
                  { start: "", end: "", note: "" },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add range
            </button>
          </div>

          {form.booked_dates.length === 0 ? (
            <p className="text-xs text-slate-500">No booked dates added.</p>
          ) : (
            <div className="space-y-2">
              {form.booked_dates.map((range, idx) => (
                <div
                  key={`booked-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-lg bg-white p-2 ring-1 ring-slate-200 sm:grid-cols-12"
                >
                  <input
                    type="date"
                    aria-label={`Booked start date ${idx + 1}`}
                    value={range.start}
                    onChange={(e) =>
                      updateField(
                        "booked_dates",
                        form.booked_dates.map((item, i) =>
                          i === idx ? { ...item, start: e.target.value } : item
                        )
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-4"
                  />
                  <input
                    type="date"
                    aria-label={`Booked end date ${idx + 1}`}
                    value={range.end}
                    onChange={(e) =>
                      updateField(
                        "booked_dates",
                        form.booked_dates.map((item, i) =>
                          i === idx ? { ...item, end: e.target.value } : item
                        )
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-4"
                  />
                  <div className="flex items-center gap-1 sm:col-span-4">
                    <input
                      type="text"
                      aria-label={`Booked note ${idx + 1}`}
                      value={range.note}
                      onChange={(e) =>
                        updateField(
                          "booked_dates",
                          form.booked_dates.map((item, i) =>
                            i === idx ? { ...item, note: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Note"
                      className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          "booked_dates",
                          form.booked_dates.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label={`Remove booked date ${idx + 1}`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {fieldErrors.booked_dates && (
            <p className="text-xs text-rose-700">{fieldErrors.booked_dates}</p>
          )}
        </section>

        {/* Optional Upwork & Fiverr reference links */}
        <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">
              Upwork &amp; Fiverr links (optional reference only)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Saved as reference links only. BriefReady never fetches or scrapes Upwork
              or Fiverr pages — paste your profile text above instead, or fill fields by
              hand.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-upwork"
                className="flex items-center gap-1 text-xs font-medium text-slate-700"
              >
                Upwork link
                {form.upwork && isValidHttpUrl(form.upwork) && (
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                )}
              </label>
              <input
                id="profile-upwork"
                type="url"
                value={form.upwork}
                onChange={(e) => updateField("upwork", e.target.value)}
                placeholder="https://www.upwork.com/freelancers/..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              />
              {fieldErrors.upwork && (
                <p className="mt-1 text-xs text-rose-700">{fieldErrors.upwork}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-fiverr"
                className="flex items-center gap-1 text-xs font-medium text-slate-700"
              >
                Fiverr link
                {form.fiverr && isValidHttpUrl(form.fiverr) && (
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                )}
              </label>
              <input
                id="profile-fiverr"
                type="url"
                value={form.fiverr}
                onChange={(e) => updateField("fiverr", e.target.value)}
                placeholder="https://www.fiverr.com/..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              />
              {fieldErrors.fiverr && (
                <p className="mt-1 text-xs text-rose-700">{fieldErrors.fiverr}</p>
              )}
            </div>
          </div>
        </section>

        {/* Save feedback */}
        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}
        {saveSuccess && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}
        {saveBrowserNote && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
          >
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{saveBrowserNote}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasBrowserCopy ? (
            <button
              type="button"
              onClick={handleClearBrowserCopy}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear browser copy
            </button>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={
              saving ||
              viewMode === "sample_readonly" ||
              offlineConflictProfile !== null
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Saving..." : canSendPut ? "Save profile" : "Save in browser"}
          </button>
        </div>
        </fieldset>
      </form>
    </div>
  );
}
