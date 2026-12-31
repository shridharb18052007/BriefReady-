import type { PointItem } from "@/lib/types";

export interface WorkspaceSourceSample {
  id: string;
  project_id: string;
  source_type: "paste" | "chat" | "pdf" | "voice" | "extension";
  title: string;
  raw_text: string;
  received_label: string;
}

export interface FitSkillsResult {
  status: "match" | "partial" | "gap" | "cannot_assess";
  note: string;
}

export interface FitBudgetResult {
  status: "ok" | "underpriced" | "cannot_assess";
  client_budget?: number | null;
  expected_min?: number | null;
  difference?: number | null;
  currency?: string;
  note?: string;
}

export interface FitDeadlineResult {
  status: "achievable" | "tight" | "not_achievable" | "cannot_assess";
  due_date?: string | null;
  available_hours?: number | null;
  note?: string;
}

export interface FitReportSample {
  completeness_score: number;
  default_estimated_hours: number;
  skills: FitSkillsResult;
  budget: FitBudgetResult;
  deadline: FitDeadlineResult;
  risks: string[];
  suggestion: "accept" | "ask_first" | "consider_declining";
}

export interface ProjectSuggestionSample {
  suggested_project_id: string | null;
  suggested_project_name: string | null;
  confidence: number;
  reason: string;
  requires_confirmation: true;
}

export interface WorkspaceProjectOption {
  id: string;
  name: string;
  client_name: string;
}

export interface WorkspaceProjectBundle {
  project_id: string;
  project_name: string;
  client_name: string;
  source: WorkspaceSourceSample;
  points: PointItem[];
  fit: FitReportSample;
  cannot_assess_fit: FitReportSample;
  suggestion: ProjectSuggestionSample;
  sample_message: string;
}

export const WORKSPACE_PROJECT_OPTIONS: WorkspaceProjectOption[] = [
  { id: "proj-001", name: "Cake Shop Logo", client_name: "Meera's Bakery" },
  { id: "proj-002", name: "Bakery Website", client_name: "Sweet Crumb" },
];

export const DEFAULT_WORKSPACE_PROJECT_ID = "proj-001";

/**
 * Strictly isolated per-project sample data shaped like API.md.
 * Each project has its own request, points, fit report, cannot-assess sample,
 * sample hours, and suggestion. Never mix one project's data with another's.
 */
export const WORKSPACE_SAMPLE_BY_PROJECT: Record<string, WorkspaceProjectBundle> = {
  "proj-001": {
    project_id: "proj-001",
    project_name: "Cake Shop Logo",
    client_name: "Meera's Bakery",
    source: {
      id: "src-001",
      project_id: "proj-001",
      source_type: "paste",
      title: "First WhatsApp message",
      raw_text: "Design a simple, modern logo for my cake shop soon.",
      received_label: "31 Dec 2026",
    },
    points: [
      {
        id: "pt-001",
        category: "Deliverable",
        label: "confirmed",
        text: "Logo for a cake shop",
        quote: "logo for my cake shop",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-002",
        category: "Deadline",
        label: "unclear",
        text: "Deadline is vague ('soon')",
        quote: "soon",
        flagged: true,
        edited_by: "ai",
      },
      {
        id: "pt-003",
        category: "Style",
        label: "unclear",
        text: "Style terms need examples ('simple, modern')",
        quote: "simple, modern",
        flagged: true,
        edited_by: "ai",
      },
      {
        id: "pt-004",
        category: "Budget",
        label: "missing",
        text: "Budget",
        quote: "",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-005",
        category: "File formats",
        label: "missing",
        text: "Required formats (SVG, PNG, print PDF)",
        quote: "",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-006",
        category: "Colours",
        label: "missing",
        text: "Preferred colour palette and symbols",
        quote: "",
        flagged: false,
        edited_by: "ai",
      },
    ],
    fit: {
      completeness_score: 40,
      default_estimated_hours: 6,
      skills: {
        status: "match",
        note: "Matches Graphic design and Logo design in your sample profile.",
      },
      budget: {
        status: "cannot_assess",
        client_budget: null,
        expected_min: 7200,
        difference: null,
        currency: "INR",
        note: "Cannot assess yet — Meera's Bakery did not mention a budget.",
      },
      deadline: {
        status: "cannot_assess",
        due_date: null,
        available_hours: 20,
        note: "Cannot assess yet — \"soon\" is not a specific date.",
      },
      risks: [
        "Budget is missing for Cake Shop Logo — risk of underpricing.",
        "\"Soon\" could mean urgent turnaround with little review buffer.",
      ],
      suggestion: "ask_first",
    },
    cannot_assess_fit: {
      completeness_score: 25,
      default_estimated_hours: 6,
      skills: {
        status: "cannot_assess",
        note: "Cannot assess yet — logo usage (print vs digital) and formats are missing for Cake Shop Logo.",
      },
      budget: {
        status: "cannot_assess",
        client_budget: null,
        expected_min: null,
        difference: null,
        currency: "INR",
        note: "Cannot assess yet — Meera's Bakery has not shared a logo budget.",
      },
      deadline: {
        status: "cannot_assess",
        due_date: null,
        available_hours: 20,
        note: "Cannot assess yet — \"soon\" gives no delivery date.",
      },
      risks: [
        "Cake Shop Logo is missing budget, delivery date, and required file formats.",
      ],
      suggestion: "ask_first",
    },
    suggestion: {
      suggested_project_id: "proj-001",
      suggested_project_name: "Cake Shop Logo",
      confidence: 0.65,
      reason: "Mentions project name 'Cake Shop Logo'.",
      requires_confirmation: true,
    },
    sample_message: "Can we make the cake shop logo pink?",
  },
  "proj-002": {
    project_id: "proj-002",
    project_name: "Bakery Website",
    client_name: "Sweet Crumb",
    source: {
      id: "src-101",
      project_id: "proj-002",
      source_type: "paste",
      title: "Client email brief",
      raw_text:
        "Build a 5-page website for Sweet Crumb bakery with an online cake order form, mobile-friendly design, ready before 25 January, budget ₹18,000.",
      received_label: "31 Dec 2026",
    },
    points: [
      {
        id: "pt-101",
        category: "Deliverable",
        label: "confirmed",
        text: "5-page website for Sweet Crumb bakery",
        quote: "5-page website for Sweet Crumb bakery",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-102",
        category: "Feature",
        label: "confirmed",
        text: "Online cake order form",
        quote: "online cake order form",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-103",
        category: "Budget",
        label: "confirmed",
        text: "Client budget stated as ₹18,000",
        quote: "budget ₹18,000",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-104",
        category: "Quality",
        label: "unclear",
        text: "Mobile-friendly design needs target devices and breakpoints",
        quote: "mobile-friendly design",
        flagged: true,
        edited_by: "ai",
      },
      {
        id: "pt-105",
        category: "Deadline",
        label: "unclear",
        text: "Exact handover date and review window unclear ('before 25 January')",
        quote: "before 25 January",
        flagged: true,
        edited_by: "ai",
      },
      {
        id: "pt-106",
        category: "Responsibility",
        label: "missing",
        text: "Who provides cake photos, menu text, and copy",
        quote: "",
        flagged: false,
        edited_by: "ai",
      },
      {
        id: "pt-107",
        category: "Hosting",
        label: "missing",
        text: "Domain, hosting, and payment gateway setup",
        quote: "",
        flagged: false,
        edited_by: "ai",
      },
    ],
    fit: {
      completeness_score: 65,
      default_estimated_hours: 20,
      skills: {
        status: "partial",
        note: "Design & UI fit your sample profile; confirm who handles the order form backend.",
      },
      budget: {
        status: "underpriced",
        client_budget: 18000,
        expected_min: 24000,
        difference: -6000,
        currency: "INR",
        note: "Client budget is ₹6,000 below sample minimum estimate (20 hrs × ₹1,200/hr).",
      },
      deadline: {
        status: "achievable",
        due_date: "2027-01-25",
        available_hours: 20,
        note: "Achievable: 20 estimated hrs fits across ~3.5 weeks before 25 Jan (20 hrs/week available, even allowing for your 10–14 Jan booked range). Confirm when Sweet Crumb sends photos and copy.",
      },
      risks: [
        "Client budget (₹18,000) is ₹6,000 below the sample estimate (₹24,000 for 20 hrs).",
        "Content owner and hosting are missing — late photos could delay review.",
      ],
      suggestion: "ask_first",
    },
    cannot_assess_fit: {
      completeness_score: 30,
      default_estimated_hours: 20,
      skills: {
        status: "cannot_assess",
        note: "Cannot assess yet — Bakery Website stack, payment gateway, and backend expectations are unclear.",
      },
      budget: {
        status: "cannot_assess",
        client_budget: null,
        expected_min: null,
        difference: null,
        currency: "INR",
        note: "Cannot assess yet — Sweet Crumb budget excludes hosting/domain costs until clarified.",
      },
      deadline: {
        status: "cannot_assess",
        due_date: null,
        available_hours: 20,
        note: "Cannot assess yet — exact launch date and photo handover date for Bakery Website are missing.",
      },
      risks: [
        "Bakery Website needs hosting, content owner, and order-form requirements before estimating.",
      ],
      suggestion: "ask_first",
    },
    suggestion: {
      suggested_project_id: "proj-002",
      suggested_project_name: "Bakery Website",
      confidence: 0.55,
      reason: "Mentions client 'Sweet Crumb'.",
      requires_confirmation: true,
    },
    sample_message: "Sweet Crumb sent a new request about the order form.",
  },
};

/**
 * Resolve sample data for a project without mixing projects.
 * - `undefined` projectId defaults to `proj-001` so existing callers keep working.
 * - An explicit unknown projectId returns `null` (never another project's data).
 */
export function getWorkspaceSample(
  projectId?: string
): WorkspaceProjectBundle | null {
  if (projectId === undefined) {
    return WORKSPACE_SAMPLE_BY_PROJECT[DEFAULT_WORKSPACE_PROJECT_ID];
  }
  return WORKSPACE_SAMPLE_BY_PROJECT[projectId] ?? null;
}
