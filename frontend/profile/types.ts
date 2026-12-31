export interface BookedDateRange {
  start: string;
  end: string;
  note: string;
}

export interface ProfileReferenceLinks {
  upwork: string;
  fiverr: string;
}

export type SkillLevel = "" | "beginner" | "intermediate" | "expert";

export interface SkillTagItem {
  name: string;
  level: SkillLevel;
}

export type LanguageFluency =
  | ""
  | "native"
  | "fluent"
  | "conversational"
  | "basic";

export interface LanguageItem {
  name: string;
  fluency: LanguageFluency;
}

export interface PortfolioItem {
  title: string;
  role: string;
  description: string;
  skills: string[];
}

export interface ExperienceItem {
  role: string;
  company: string;
  duration: string;
  description: string;
}

export interface EducationItem {
  degree: string;
  institution: string;
  year: string;
}

export interface CertificateItem {
  name: string;
  issuer: string;
  year: string;
}

export interface PackageItem {
  name: string;
  price: string;
  delivery_days: string;
  revisions: string;
}

export type WeekDay = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface BreakRange {
  start: string;
  end: string;
  label: string;
}

/**
 * Exact shape of GET /profiles/me/ and PUT /profiles/me/ in API.md.
 * Only these fields are sent to the current Django backend.
 */
export interface ProfileApiData {
  id?: string;
  skills: string[];
  services: string[];
  rate_type: "hourly" | "deliverable";
  hourly_rate: string | null;
  min_project_price: string | null;
  currency: string;
  weekly_available_hours: number | null;
  booked_dates: BookedDateRange[];
  past_work: string[];
  tools: string[];
  reference_links: ProfileReferenceLinks;
}

/**
 * Extended profile fields not yet stored in the database.
 * Persisted in this browser via localStorage until Shridhar adds DB columns.
 */
export interface ProfileExtendedData {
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

export interface FullProfileData extends ProfileApiData, ProfileExtendedData {}

export type ProposedProfileFields = Partial<
  Pick<
    ProfileApiData,
    | "skills"
    | "services"
    | "rate_type"
    | "hourly_rate"
    | "min_project_price"
    | "currency"
    | "weekly_available_hours"
    | "past_work"
    | "tools"
  > &
    Pick<
      ProfileExtendedData,
      | "headline"
      | "about"
      | "skill_items"
      | "languages"
      | "portfolio"
      | "experience"
      | "education"
      | "certificates"
      | "packages"
      | "time_zone"
      | "working_days"
      | "start_time"
      | "end_time"
      | "breaks"
    >
>;

/**
 * Exact shape of POST /profiles/parse/ reply in API.md,
 * extended with optional new fields for browser review only.
 */
export interface ProfileParseResult {
  proposed_profile: ProposedProfileFields;
  warnings: string[];
  is_sample: true;
}
