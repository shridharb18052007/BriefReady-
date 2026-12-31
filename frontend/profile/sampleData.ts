import type {
  FullProfileData,
  LanguageFluency,
  ProfileApiData,
  ProfileExtendedData,
  SkillLevel,
  WeekDay,
} from "./types";

export const EMPTY_PROFILE_API: ProfileApiData = {
  skills: [],
  services: [],
  rate_type: "hourly",
  hourly_rate: null,
  min_project_price: null,
  currency: "INR",
  weekly_available_hours: null,
  booked_dates: [],
  past_work: [],
  tools: [],
  reference_links: {
    upwork: "",
    fiverr: "",
  },
};

export const SAMPLE_PROFILE_API: ProfileApiData = {
  id: "p-001",
  skills: ["Logo design", "Brand identity", "Adobe Illustrator"],
  services: ["Graphic design", "Print collateral"],
  rate_type: "hourly",
  hourly_rate: "1200.00",
  min_project_price: "5000.00",
  currency: "INR",
  weekly_available_hours: 20,
  booked_dates: [
    { start: "2027-01-10", end: "2027-01-14", note: "Bakery brochure" },
  ],
  past_work: ["Artisan Coffee Rebrand", "Sweet Crumb Packaging"],
  tools: ["Illustrator", "Figma"],
  reference_links: {
    upwork: "",
    fiverr: "",
  },
};

export const EMPTY_PROFILE_EXTENDED: ProfileExtendedData = {
  headline: "",
  about: "",
  skill_items: [],
  languages: [],
  portfolio: [],
  experience: [],
  education: [],
  certificates: [],
  packages: [],
  time_zone: "",
  working_days: [],
  start_time: "",
  end_time: "",
  breaks: [],
};

export const SAMPLE_PROFILE_EXTENDED: ProfileExtendedData = {
  headline: "Brand & Graphic Designer for Food and Retail",
  about:
    "Freelance designer with 4 years of experience helping bakeries, cafes, and local brands create clear visual identities.",
  skill_items: [
    { name: "Logo design", level: "expert" },
    { name: "Brand identity", level: "expert" },
    { name: "Adobe Illustrator", level: "intermediate" },
  ],
  languages: [
    { name: "English", fluency: "fluent" },
    { name: "Hindi", fluency: "native" },
  ],
  portfolio: [
    {
      title: "Artisan Coffee Rebrand",
      role: "Lead Designer",
      description: "Created logo, cup packaging, and colour guide for a local cafe.",
      skills: ["Logo design", "Brand identity"],
    },
  ],
  experience: [
    {
      role: "Freelance Brand Designer",
      company: "Self-employed",
      duration: "2023 – Present",
      description: "Identity, packaging, and social templates for small businesses.",
    },
  ],
  education: [
    {
      degree: "B.Des Graphic Design",
      institution: "Pune Design Institute",
      year: "2023",
    },
  ],
  certificates: [
    {
      name: "Adobe Certified Professional",
      issuer: "Adobe",
      year: "2024",
    },
  ],
  packages: [
    {
      name: "Starter Logo",
      price: "5000",
      delivery_days: "5",
      revisions: "2",
    },
  ],
  time_zone: "Asia/Kolkata",
  working_days: ["mon", "tue", "wed", "thu", "fri"],
  start_time: "10:00",
  end_time: "18:00",
  breaks: [{ start: "13:00", end: "14:00", label: "Lunch" }],
};

export const EMPTY_FULL_PROFILE: FullProfileData = {
  ...EMPTY_PROFILE_API,
  ...EMPTY_PROFILE_EXTENDED,
};

export const SAMPLE_FULL_PROFILE: FullProfileData = {
  ...SAMPLE_PROFILE_API,
  ...SAMPLE_PROFILE_EXTENDED,
};

export const SAMPLE_PASTED_PROFILE_TEXT = `Headline: Full-Stack Next.js & Brand Developer
About: Freelance developer and designer with over a decade of building clean web apps and storefronts.
Rate: ₹1,500/hr, min project price ₹6,000. Available 25 hrs/week.
Skills:
- Next.js (Expert)
- Node.js (Expert)
- Figma (Intermediate)
Services:
- Web apps
- UI design
Tools:
- VS Code
- Next.js
- Node.js
Languages:
- English (Fluent)
- Marathi (Native)
Portfolio:
- Sweet Crumb Store | Full-Stack Developer | Built online ordering flow | Next.js, Node.js
Experience:
- Freelance Developer | Self-employed | 2022-2026 | Client web apps and design systems
Education:
- B.Tech Computer Engineering | VIT Pune | 2025
Certificates:
- Google UX Design | Coursera | 2024
Packages:
- Starter Website | ₹15000 | 7 days | 2 revisions
Time zone: Asia/Kolkata
Working days: Mon, Tue, Wed, Thu, Fri
Hours: 10:00 - 18:30
Breaks: 13:00 - 14:00 Lunch`;

export const CURRENCY_OPTIONS = ["INR", "USD", "EUR", "GBP"] as const;

export const SKILL_LEVEL_OPTIONS: { value: SkillLevel; label: string }[] = [
  { value: "", label: "Level not set" },
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "expert", label: "Expert" },
];

export const LANGUAGE_FLUENCY_OPTIONS: {
  value: LanguageFluency;
  label: string;
}[] = [
  { value: "", label: "Fluency not set" },
  { value: "native", label: "Native" },
  { value: "fluent", label: "Fluent" },
  { value: "conversational", label: "Conversational" },
  { value: "basic", label: "Basic" },
];

export const WEEK_DAYS: { value: WeekDay; label: string }[] = [
  { value: "mon", label: "Mon" },
  { value: "tue", label: "Tue" },
  { value: "wed", label: "Wed" },
  { value: "thu", label: "Thu" },
  { value: "fri", label: "Fri" },
  { value: "sat", label: "Sat" },
  { value: "sun", label: "Sun" },
];

export const TIME_ZONE_OPTIONS = [
  "Asia/Kolkata",
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Singapore",
  "Asia/Dubai",
  "Australia/Sydney",
] as const;

export const PROFILE_LOCAL_STORAGE_KEY = "briefready_profile_local_v1";
