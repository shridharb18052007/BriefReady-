import type {
  BreakRange,
  CertificateItem,
  EducationItem,
  ExperienceItem,
  LanguageFluency,
  LanguageItem,
  PackageItem,
  PortfolioItem,
  ProfileParseResult,
  ProposedProfileFields,
  SkillLevel,
  SkillTagItem,
  WeekDay,
} from "./types";

const SECTION_HEADER_NAMES = [
  "headline",
  "title",
  "about",
  "bio",
  "summary",
  "skills",
  "services",
  "tools",
  "software",
  "stack",
  "past work",
  "projects",
  "languages",
  "portfolio",
  "experience",
  "work history",
  "education",
  "certificates",
  "certifications",
  "packages",
  "pricing",
  "rate",
  "rates",
  "time zone",
  "timezone",
  "working days",
  "days",
  "hours",
  "working hours",
  "schedule",
  "breaks",
  "availability",
  "booked dates",
];

const HEADER_REGEX = new RegExp(
  `^\\s*(?:${SECTION_HEADER_NAMES.map(escapeRegExp).join("|")})\\s*:\\s*`,
  "i"
);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches a keyword as a whole token only — never inside another word.
 * Preserves characters like `.`, `+`, `#`, `/` so `Next.js`, `Node.js`, `C++`, `UI/UX` match safely,
 * while `"decade"` never matches `CAD` and `"someone"` never matches `SEO`.
 */
function hasWholeWord(text: string, keyword: string): boolean {
  const regex = new RegExp(
    `(?<![a-z0-9])${escapeRegExp(keyword)}(?![a-z0-9])`,
    "i"
  );
  return regex.test(text);
}

const INLINE_HEADER_REGEX = new RegExp(
  `\\s+(?:${SECTION_HEADER_NAMES.map(escapeRegExp).join("|")})\\s*:`,
  "i"
);

const DOTTED_TECH_SUFFIX_REGEX =
  /(?:next|node|vue|nuxt|express|three|react|angular|nest|ember|solid|d3|chart|socket|p5|asp|b|m|ph|dr|mr|mrs|ms|st|jr|sr|e\.g|i\.e|vs|etc|rs|no)\.$/i;

function findSentenceEndIndex(segment: string): number {
  const regex = /\.(?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(segment)) !== null) {
    const dotIdx = match.index;
    const before = segment.slice(0, dotIdx + 1);
    const wordMatch = before.match(/([A-Za-z0-9.]+)$/);
    const token = wordMatch?.[1] ?? "";
    if (DOTTED_TECH_SUFFIX_REGEX.test(token)) continue;
    if (/\.(?:js|ts|mjs|cjs|py|rb|go|rs|net|io|ai|css|html|tech|sc|des|eng)$/i.test(token)) {
      continue;
    }
    return dotIdx;
  }
  return -1;
}

/**
 * Truncates a line at the earliest inline `NextLabel:` header or (optionally)
 * sentence-ending full stop, without breaking dotted names like `Next.js`,
 * `Node.js`, `ASP.NET`, or `B.Tech`.
 */
function truncateLine(
  line: string,
  stopAtSentenceEnd: boolean
): { text: string; stopped: boolean } {
  let end = line.length;
  let stopped = false;

  const inlineHeaderMatch = line.match(INLINE_HEADER_REGEX);
  if (inlineHeaderMatch && inlineHeaderMatch.index !== undefined && inlineHeaderMatch.index < end) {
    end = inlineHeaderMatch.index;
    stopped = true;
  }

  if (stopAtSentenceEnd) {
    const candidate = line.slice(0, end);
    const sentenceIdx = findSentenceEndIndex(candidate);
    if (sentenceIdx !== -1 && sentenceIdx < end) {
      end = sentenceIdx;
      stopped = true;
    }
  }

  return { text: line.slice(0, end).trim(), stopped };
}

/**
 * Splits a list line on commas, semicolons, or pipes while NEVER splitting
 * thousands-separated numbers/currency amounts like `₹1,500` or `$6,000`.
 */
function splitListPreservingNumbers(line: string): string[] {
  return line.split(/(?<!\d),(?!\d)|[;|]+/);
}

/**
 * Strips leading list bullets (`-`, `*`, `•`, `1.`) and trailing punctuation
 * WITHOUT destroying dotted names such as `Next.js`, `Node.js`, `Vue.js`, or `ASP.NET`.
 */
function cleanListItem(raw: string): string {
  let item = raw.trim();
  item = item.replace(/^(?:[-*•–—]\s+|\d+[.)]\s+)/, "").trim();
  // Remove trailing semicolon or comma always.
  item = item.replace(/[,;]+$/, "").trim();
  // Remove a trailing sentence period only if it does not look like a dotted tech extension.
  if (
    item.endsWith(".") &&
    !DOTTED_TECH_SUFFIX_REGEX.test(item) &&
    !/\.(?:js|ts|mjs|cjs|py|rb|go|rs|net|io|ai|css|html|tech|sc|des|eng)$/i.test(item)
  ) {
    item = item.slice(0, -1).trim();
  }
  return item;
}

/**
 * Extracts raw lines belonging to a labeled section.
 * Supports BOTH:
 * - Start-of-line & multi-line bullet lists
 * - Inline labels on the same line (e.g. `Skills: Next.js, Node.js. Tools: Figma.`)
 * Stops at a blank line, the next label, or (when requested) a sentence-ending full stop.
 */
function extractSectionLines(
  text: string,
  labelPattern: string,
  options: { stopAtSentenceEnd?: boolean } = {}
): string[] {
  const stopAtSentenceEnd = options.stopAtSentenceEnd ?? true;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const startRegex = new RegExp(`(?:^|[.;]\\s+|\\s+)(?:${labelPattern})\\s*:\\s*`, "i");
  const collected: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = startRegex.exec(line);
    if (!match) continue;

    // Ensure start-of-line or preceded by boundary (never inside a word like "MySkills:").
    const afterLabel = line.slice(match.index + match[0].length);
    let stopped = false;

    if (afterLabel.trim()) {
      const sliced = truncateLine(afterLabel, stopAtSentenceEnd);
      if (sliced.text) collected.push(sliced.text);
      stopped = sliced.stopped;
    }

    if (!stopped) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const nextTrimmed = lines[j].trim();
        if (!nextTrimmed) break;
        if (HEADER_REGEX.test(nextTrimmed)) break;
        const sliced = truncateLine(nextTrimmed, stopAtSentenceEnd);
        if (sliced.text) collected.push(sliced.text);
        if (sliced.stopped) break;
      }
    }
    break;
  }

  return collected;
}

/**
 * Extracts list items from a section across both inline comma/semicolon/pipe lists
 * and separate lines, preserving dots (`Next.js`, `Node.js`, `ASP.NET`) and currency commas (`₹1,500`).
 */
function extractSectionList(text: string, labelPattern: string): string[] {
  const lines = extractSectionLines(text, labelPattern, { stopAtSentenceEnd: true });
  const items: string[] = [];

  for (const line of lines) {
    const parts = splitListPreservingNumbers(line);
    for (const part of parts) {
      const cleaned = cleanListItem(part);
      if (cleaned && !items.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) {
        items.push(cleaned);
      }
    }
  }

  return items;
}

/**
 * Reads a section value safely (stops at next label, and optionally sentence-ending period).
 */
function extractSingleValue(
  text: string,
  labelPattern: string,
  options: { stopAtSentenceEnd?: boolean } = {}
): string {
  const lines = extractSectionLines(text, labelPattern, options);
  if (lines.length === 0) return "";
  return lines.join(" ").trim();
}

function normalizeSkillLevel(raw: string): SkillLevel {
  const lowered = raw.trim().toLowerCase();
  if (lowered.includes("expert") || lowered.includes("advanced") || lowered.includes("senior")) {
    return "expert";
  }
  if (lowered.includes("intermediate") || lowered.includes("mid")) {
    return "intermediate";
  }
  if (lowered.includes("beginner") || lowered.includes("basic") || lowered.includes("entry")) {
    return "beginner";
  }
  return "";
}

function parseSkillItems(rawItems: string[]): SkillTagItem[] {
  const result: SkillTagItem[] = [];
  for (const raw of rawItems) {
    // Supports "Next.js (Expert)" or "Node.js - Intermediate"
    const parenMatch = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      const name = cleanListItem(parenMatch[1]);
      const level = normalizeSkillLevel(parenMatch[2]);
      if (name) result.push({ name, level });
      continue;
    }
    const dashMatch = raw.match(
      /^(.+?)\s*[-–—]\s*(beginner|intermediate|expert|advanced|senior|basic|entry)\s*$/i
    );
    if (dashMatch) {
      const name = cleanListItem(dashMatch[1]);
      const level = normalizeSkillLevel(dashMatch[2]);
      if (name) result.push({ name, level });
      continue;
    }
    const name = cleanListItem(raw);
    if (name) result.push({ name, level: "" });
  }
  return result;
}

function normalizeFluency(raw: string): LanguageFluency {
  const lowered = raw.trim().toLowerCase();
  if (lowered.includes("native") || lowered.includes("bilingual")) return "native";
  if (lowered.includes("fluent") || lowered.includes("proficient")) return "fluent";
  if (lowered.includes("conversational") || lowered.includes("intermediate")) {
    return "conversational";
  }
  if (lowered.includes("basic") || lowered.includes("beginner") || lowered.includes("elementary")) {
    return "basic";
  }
  return "";
}

function parseLanguageItems(rawItems: string[]): LanguageItem[] {
  const result: LanguageItem[] = [];
  for (const raw of rawItems) {
    const parenMatch = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      const name = cleanListItem(parenMatch[1]);
      if (name) result.push({ name, fluency: normalizeFluency(parenMatch[2]) });
      continue;
    }
    const dashMatch = raw.match(/^(.+?)\s*[-–—]\s*(.+)$/);
    if (dashMatch) {
      const name = cleanListItem(dashMatch[1]);
      if (name) result.push({ name, fluency: normalizeFluency(dashMatch[2]) });
      continue;
    }
    const name = cleanListItem(raw);
    if (name) result.push({ name, fluency: "" });
  }
  return result;
}

function parsePipeEntries(lines: string[]): string[][] {
  return lines
    .map((line) => cleanListItem(line))
    .filter(Boolean)
    .map((line) => line.split("|").map((part) => part.trim()));
}

function parsePortfolio(lines: string[]): PortfolioItem[] {
  return parsePipeEntries(lines)
    .map((parts) => ({
      title: parts[0] ?? "",
      role: parts[1] ?? "",
      description: parts[2] ?? "",
      skills: (parts[3] ?? "")
        .split(",")
        .map((s) => cleanListItem(s))
        .filter(Boolean),
    }))
    .filter((item) => Boolean(item.title));
}

function parseExperience(lines: string[]): ExperienceItem[] {
  return parsePipeEntries(lines)
    .map((parts) => ({
      role: parts[0] ?? "",
      company: parts[1] ?? "",
      duration: parts[2] ?? "",
      description: parts[3] ?? "",
    }))
    .filter((item) => Boolean(item.role));
}

function parseEducation(lines: string[]): EducationItem[] {
  return parsePipeEntries(lines)
    .map((parts) => ({
      degree: parts[0] ?? "",
      institution: parts[1] ?? "",
      year: parts[2] ?? "",
    }))
    .filter((item) => Boolean(item.degree));
}

function parseCertificates(lines: string[]): CertificateItem[] {
  return parsePipeEntries(lines)
    .map((parts) => ({
      name: parts[0] ?? "",
      issuer: parts[1] ?? "",
      year: parts[2] ?? "",
    }))
    .filter((item) => Boolean(item.name));
}

function parsePackages(lines: string[]): PackageItem[] {
  return parsePipeEntries(lines)
    .map((parts) => {
      const name = parts[0] ?? "";
      const priceRaw = (parts[1] ?? "").replace(/[^\d.]/g, "");
      const daysRaw = (parts[2] ?? "").replace(/[^\d]/g, "");
      const revRaw = (parts[3] ?? "").replace(/[^\d]/g, "");
      return {
        name,
        price: priceRaw,
        delivery_days: daysRaw,
        revisions: revRaw,
      };
    })
    .filter((item) => Boolean(item.name));
}

function parseWorkingDays(text: string): WeekDay[] {
  const dayMap: { key: WeekDay; patterns: string[] }[] = [
    { key: "mon", patterns: ["monday", "mon"] },
    { key: "tue", patterns: ["tuesday", "tues", "tue"] },
    { key: "wed", patterns: ["wednesday", "wed"] },
    { key: "thu", patterns: ["thursday", "thurs", "thu"] },
    { key: "fri", patterns: ["friday", "fri"] },
    { key: "sat", patterns: ["saturday", "sat"] },
    { key: "sun", patterns: ["sunday", "sun"] },
  ];

  const found: WeekDay[] = [];
  for (const day of dayMap) {
    if (day.patterns.some((pat) => hasWholeWord(text, pat))) {
      found.push(day.key);
    }
  }
  return found;
}

function normalizeTime(raw: string): string {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "";
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseBreaks(lines: string[]): BreakRange[] {
  const breaks: BreakRange[] = [];
  for (const line of lines) {
    const cleaned = cleanListItem(line);
    const match = cleaned.match(/^(\d{1,2}:\d{2})\s*[-–—to]+\s*(\d{1,2}:\d{2})\s*(.*)$/i);
    if (!match) continue;
    const start = normalizeTime(match[1]);
    const end = normalizeTime(match[2]);
    if (start && end) {
      breaks.push({ start, end, label: match[3].trim() });
    }
  }
  return breaks;
}

/**
 * Finds minimum project price ONLY when the value clearly refers to money or a
 * project price/budget — never revisions, hours, days, weeks, years, or pages.
 */
function extractMinProjectPrice(text: string): string | undefined {
  const CURRENCY_PREFIX = "(?:₹|\\$|€|£|\\bINR\\b|\\bUSD\\b|\\bEUR\\b|\\bGBP\\b|\\bRs\\.?)";
  const NUMBER = "(\\d[\\d,]*(?:\\.\\d{1,2})?)\\b";
  const NON_MONEY_SUFFIX =
    "(?!\\s*(?:revisions?|revs?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|pages?|screens?|%|x\\b))";

  // Case A: Explicit currency symbol/code right before number after "min/minimum/starting"
  const currencyRegex = new RegExp(
    `\\b(?:min(?:imum)?(?:\\s+project(?:\\s+(?:price|budget|fee|rate))?|\\s+price|\\s+budget|\\s+order|\\s+fee)?|starting\\s+(?:at|from))\\s*(?:is|of|:)?\\s*${CURRENCY_PREFIX}\\s*${NUMBER}${NON_MONEY_SUFFIX}`,
    "i"
  );
  const currencyMatch = text.match(currencyRegex);
  if (currencyMatch?.[1]) {
    const value = Number(currencyMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(value) && value >= 0) return value.toFixed(2);
  }

  // Case B: Explicit money wording (`min project price`, `minimum budget`, `min price`) even without symbol
  const moneyWordRegex = new RegExp(
    `\\bmin(?:imum)?\\s+(?:project\\s+price|project\\s+budget|price|budget|fee|rate)\\s*(?:is|of|:)?\\s*${NUMBER}${NON_MONEY_SUFFIX}`,
    "i"
  );
  const moneyWordMatch = text.match(moneyWordRegex);
  if (moneyWordMatch?.[1]) {
    const value = Number(moneyWordMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(value) && value >= 0) return value.toFixed(2);
  }

  // Case C: `min project` followed by number + trailing currency word (`min project 5000 INR`)
  const trailingCurrencyRegex = new RegExp(
    `\\bmin(?:imum)?\\s+(?:project|budget|price)\\s*(?:is|of|:)?\\s*${NUMBER}\\s*(?:INR|USD|EUR|GBP|Rs\\.?)\\b`,
    "i"
  );
  const trailingMatch = text.match(trailingCurrencyRegex);
  if (trailingMatch?.[1]) {
    const value = Number(trailingMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(value) && value >= 0) return value.toFixed(2);
  }

  return undefined;
}

/**
 * SAMPLE profile text reader (NOT AI).
 * Kept in one small module so Om can replace it with POST /api/v1/profiles/parse/ later.
 *
 * Rules:
 * - Preserves dotted names (`Next.js`, `Node.js`, `Vue.js`, `ASP.NET`) and multi-line lists.
 * - Reads minimum price ONLY when it clearly refers to money or a project price/budget.
 * - Matches fallback keywords strictly as whole words (`"decade"` never gives `CAD`).
 * - Leaves missing details empty; never fetches Upwork/Fiverr; never saves automatically.
 */
export function parseProfileTextSample(text: string): ProfileParseResult {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  const proposed: ProposedProfileFields = {};
  const warnings: string[] = [];

  if (!normalized) {
    return {
      proposed_profile: {},
      warnings: ["Paste your profile text first to preview extracted fields."],
      is_sample: true,
    };
  }

  // Currency detection (whole-word safe for codes)
  if (normalized.includes("₹") || hasWholeWord(normalized, "INR") || /\bRs\.?\b/i.test(normalized)) {
    proposed.currency = "INR";
  } else if (normalized.includes("$") || hasWholeWord(normalized, "USD")) {
    proposed.currency = "USD";
  } else if (normalized.includes("€") || hasWholeWord(normalized, "EUR")) {
    proposed.currency = "EUR";
  } else if (normalized.includes("£") || hasWholeWord(normalized, "GBP")) {
    proposed.currency = "GBP";
  }

  // Headline & About
  const headline = extractSingleValue(normalized, "headline|title");
  if (headline) proposed.headline = headline;

  const about = extractSingleValue(normalized, "about|bio|summary", {
    stopAtSentenceEnd: false,
  });
  if (about) proposed.about = about;

  // Hourly rate (e.g. "₹1,200/hr", "$45 per hour", "1500/hour")
  const hourlyMatch = normalized.match(
    /(?:[₹$€£]\s*|\b(?:INR|USD|EUR|GBP|Rs\.?)\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/\s*(?:hr|hour)|per\s+hour)\b/i
  );
  if (hourlyMatch?.[1]) {
    const cleaned = Number(hourlyMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(cleaned) && cleaned >= 0) {
      proposed.hourly_rate = cleaned.toFixed(2);
      proposed.rate_type = "hourly";
    }
  } else if (/\bper\s+deliverable\b|\bfixed\s+price\b/i.test(normalized)) {
    proposed.rate_type = "deliverable";
  }

  // Minimum project price (strictly money/project only — never revisions or hours!)
  const minPrice = extractMinProjectPrice(normalized);
  if (minPrice !== undefined) {
    proposed.min_project_price = minPrice;
  }

  // Weekly available hours (e.g. "20 hrs/week", "available 25 hours a week")
  const hoursMatch = normalized.match(
    /\b(\d{1,3})\s*(?:hrs?|hours?)\s*(?:\/\s*(?:wk|week)|\s+per\s+week|\s+a\s+week)\b/i
  );
  if (hoursMatch?.[1]) {
    const parsedHours = Number.parseInt(hoursMatch[1], 10);
    if (!Number.isNaN(parsedHours) && parsedHours >= 0 && parsedHours <= 168) {
      proposed.weekly_available_hours = parsedHours;
    }
  }

  // Labeled multi-line lists (dots preserved inside names like Next.js & Node.js)
  const rawSkills = extractSectionList(normalized, "skills");
  if (rawSkills.length > 0) {
    const skillItems = parseSkillItems(rawSkills);
    if (skillItems.length > 0) {
      proposed.skill_items = skillItems;
      proposed.skills = skillItems.map((s) => s.name);
    }
  }

  const services = extractSectionList(normalized, "services");
  if (services.length > 0) proposed.services = services;

  const tools = extractSectionList(normalized, "tools|software|stack");
  if (tools.length > 0) proposed.tools = tools;

  const pastWork = extractSectionList(normalized, "past work|projects");
  if (pastWork.length > 0) proposed.past_work = pastWork;

  // Whole-word fallback skill hints ONLY when no explicit `Skills:` section exists
  if (!proposed.skill_items) {
    const knownKeywords = [
      "Next.js",
      "Node.js",
      "Vue.js",
      "React",
      "TypeScript",
      "JavaScript",
      "Python",
      "Django",
      "ASP.NET",
      ".NET",
      "Logo design",
      "Brand identity",
      "Graphic design",
      "Web design",
      "UI/UX",
      "Figma",
      "Illustrator",
      "Photoshop",
      "Copywriting",
      "SEO",
      "PCB design",
      "CAD",
    ];
    const detected = knownKeywords.filter((kw) => hasWholeWord(normalized, kw));
    if (detected.length > 0) {
      proposed.skill_items = detected.map((name) => ({ name, level: "" }));
      proposed.skills = detected;
    }
  }

  // Languages with fluency
  const rawLanguages = extractSectionList(normalized, "languages");
  if (rawLanguages.length > 0) {
    const parsedLangs = parseLanguageItems(rawLanguages);
    if (parsedLangs.length > 0) proposed.languages = parsedLangs;
  }

  // Pipe-structured multi-line or inline sections
  const portfolio = parsePortfolio(
    extractSectionLines(normalized, "portfolio", { stopAtSentenceEnd: true })
  );
  if (portfolio.length > 0) proposed.portfolio = portfolio;

  const experience = parseExperience(
    extractSectionLines(normalized, "experience|work history", { stopAtSentenceEnd: true })
  );
  if (experience.length > 0) proposed.experience = experience;

  const education = parseEducation(
    extractSectionLines(normalized, "education", { stopAtSentenceEnd: true })
  );
  if (education.length > 0) proposed.education = education;

  const certificates = parseCertificates(
    extractSectionLines(normalized, "certificates|certifications", { stopAtSentenceEnd: true })
  );
  if (certificates.length > 0) proposed.certificates = certificates;

  const packages = parsePackages(
    extractSectionLines(normalized, "packages", { stopAtSentenceEnd: true })
  );
  if (packages.length > 0) proposed.packages = packages;

  // Time zone & schedule
  const tz = extractSingleValue(normalized, "time zone|timezone");
  if (tz) proposed.time_zone = tz;

  const workingDaysText = extractSingleValue(normalized, "working days|days");
  if (workingDaysText) {
    const days = parseWorkingDays(workingDaysText);
    if (days.length > 0) proposed.working_days = days;
  }

  const workingHoursText = extractSingleValue(normalized, "working hours|hours|schedule");
  if (workingHoursText) {
    const rangeMatch = workingHoursText.match(
      /(\d{1,2}:\d{2})\s*[-–—to]+\s*(\d{1,2}:\d{2})/i
    );
    if (rangeMatch) {
      const start = normalizeTime(rangeMatch[1]);
      const end = normalizeTime(rangeMatch[2]);
      if (start) proposed.start_time = start;
      if (end) proposed.end_time = end;
    }
  }

  const breaks = parseBreaks(extractSectionLines(normalized, "breaks"));
  if (breaks.length > 0) proposed.breaks = breaks;

  if (Object.keys(proposed).length === 0) {
    warnings.push(
      "No structured details were recognised by the sample reader. You can fill everything in by hand below."
    );
  } else {
    warnings.push(
      "Sample reader result — review and edit every field before applying. Missing fields stay empty."
    );
    warnings.push("No booked dates found in the pasted text.");
  }

  return {
    proposed_profile: proposed,
    warnings,
    is_sample: true,
  };
}
