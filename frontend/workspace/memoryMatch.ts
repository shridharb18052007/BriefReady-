import type { ProjectSuggestionSample } from "./sampleData";

export interface MatchableProject {
  id: string;
  name: string;
  client_name?: string;
  keywords?: string[] | string;
  description?: string;
}

/**
 * Exact TypeScript mirror of `backend/profiles/memory.py`.
 * Keeps the interactive sample suggestion box identical to the Django matching logic.
 * Tested against the same cases in `backend/profiles/memory_cases.json`.
 */
const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "can",
  "could",
  "do",
  "does",
  "for",
  "from",
  "get",
  "have",
  "hello",
  "help",
  "hi",
  "i",
  "in",
  "is",
  "it",
  "just",
  "like",
  "make",
  "me",
  "my",
  "need",
  "new",
  "of",
  "on",
  "or",
  "our",
  "please",
  "project",
  "should",
  "so",
  "some",
  "that",
  "the",
  "this",
  "to",
  "up",
  "update",
  "us",
  "want",
  "we",
  "what",
  "when",
  "where",
  "which",
  "with",
  "would",
  "you",
  "your",
]);

const MIN_CONFIDENCE = 0.45;
const MIN_MARGIN = 0.18;
const AMBIGUOUS_FLOOR = 0.35;
const STRONG_MATCH_FLOOR = 0.55;
const STRONG_MATCH_MARGIN = 0.25;

function noMatch(reason: string): ProjectSuggestionSample {
  return {
    suggested_project_id: null,
    suggested_project_name: null,
    confidence: 0.0,
    reason,
    requires_confirmation: true,
  };
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): Set<string> {
  const normalized = normalizeText(text);
  if (!normalized) return new Set();
  const tokens = new Set<string>();
  for (const tok of normalized.split(" ")) {
    if (tok.length >= 2 && !STOPWORDS.has(tok)) {
      tokens.add(tok);
    }
  }
  return tokens;
}

function intersect(a: Set<string>, b: Set<string>): string[] {
  const out: string[] = [];
  for (const item of a) {
    if (b.has(item)) out.push(item);
  }
  return out.sort();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function scoreProject(
  normalizedMessage: string,
  messageTokens: Set<string>,
  project: MatchableProject
): { score: number; reasons: string[] } {
  const name = (project.name ?? "").trim();
  const clientName = (project.client_name ?? "").trim();
  const normalizedName = normalizeText(name);
  const normalizedClient = normalizeText(clientName);
  const nameTokens = tokenize(name);
  const clientTokens = tokenize(clientName);

  const extraTokens = new Set<string>();
  if (typeof project.keywords === "string") {
    for (const t of tokenize(project.keywords)) extraTokens.add(t);
  } else if (Array.isArray(project.keywords)) {
    for (const kw of project.keywords) {
      for (const t of tokenize(String(kw))) extraTokens.add(t);
    }
  }
  if (project.description) {
    for (const t of tokenize(project.description)) extraTokens.add(t);
  }

  let score = 0;
  const reasons: string[] = [];

  // 1. Exact phrase match or token overlap on project name
  if (
    normalizedName &&
    normalizedName.length >= 3 &&
    ` ${normalizedMessage} `.includes(` ${normalizedName} `)
  ) {
    score += 0.65;
    reasons.push(`Mentions project name '${name}'`);
  } else if (nameTokens.size > 0) {
    const overlap = intersect(messageTokens, nameTokens);
    if (overlap.length > 0) {
      const ratio = overlap.length / nameTokens.size;
      let tokenScore = 0.55 * ratio;
      if (overlap.length >= 2) tokenScore += 0.15;
      score += tokenScore;
      reasons.push(`Matches project keywords (${overlap.join(", ")})`);
    }
  }

  // 2. Exact phrase or token overlap on client name
  if (
    normalizedClient &&
    normalizedClient.length >= 3 &&
    ` ${normalizedMessage} `.includes(` ${normalizedClient} `)
  ) {
    score += 0.55;
    reasons.push(`Mentions client '${clientName}'`);
  } else if (clientTokens.size > 0) {
    const clientOverlap = intersect(messageTokens, clientTokens);
    if (clientOverlap.length > 0) {
      const ratio = clientOverlap.length / clientTokens.size;
      score += 0.45 * ratio;
      reasons.push(`Matches client name (${clientOverlap.join(", ")})`);
    }
  }

  // 3. Optional caller-supplied context keywords/description
  if (extraTokens.size > 0) {
    const extraFiltered = new Set<string>();
    for (const tok of extraTokens) {
      if (!nameTokens.has(tok) && !clientTokens.has(tok)) {
        extraFiltered.add(tok);
      }
    }
    const extraOverlap = intersect(messageTokens, extraFiltered);
    if (extraOverlap.length > 0) {
      score += Math.min(0.2, 0.08 * extraOverlap.length);
      reasons.push(`Matches context (${extraOverlap.join(", ")})`);
    }
  }

  return {
    score: Math.min(0.98, round2(score)),
    reasons,
  };
}

export function suggestProjectLocal(
  message: string,
  projects: MatchableProject[]
): ProjectSuggestionSample {
  if (typeof message !== "string" || !message.trim()) {
    return noMatch("Message is empty, so no project was suggested.");
  }
  if (!projects || projects.length === 0) {
    return noMatch("You have no existing projects yet.");
  }

  const normalizedMessage = normalizeText(message);
  const messageTokens = tokenize(message);
  if (messageTokens.size === 0) {
    return noMatch("Not enough specific words to match a project.");
  }

  const scored: { score: number; project: MatchableProject; reasons: string[] }[] = [];
  for (const project of projects) {
    const name = (project.name ?? "").trim();
    if (!project.id || !name) continue;
    const { score, reasons } = scoreProject(normalizedMessage, messageTokens, project);
    scored.push({ score, project, reasons });
  }

  if (scored.length === 0) {
    return noMatch("No valid projects were available to match against.");
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  if (best.score < MIN_CONFIDENCE) {
    return noMatch(
      "No confident project match found. Please choose a project or start a new one."
    );
  }

  if (scored.length > 1) {
    const second = scored[1];
    const margin = best.score - second.score;
    if (second.score >= AMBIGUOUS_FLOOR && margin < MIN_MARGIN) {
      return noMatch(
        "Multiple projects look similar for this message. Please choose one manually."
      );
    }
    if (
      best.score >= STRONG_MATCH_FLOOR &&
      second.score >= STRONG_MATCH_FLOOR &&
      margin < STRONG_MATCH_MARGIN
    ) {
      return noMatch(
        "Multiple projects match strongly for this message. Please choose one manually."
      );
    }
  }

  return {
    suggested_project_id: String(best.project.id),
    suggested_project_name: best.project.name.trim(),
    confidence: best.score,
    reason:
      best.reasons.length > 0
        ? `${best.reasons.join("; ")}.`
        : `Matches client job '${best.project.name.trim()}'.`,
    requires_confirmation: true,
  };
}
