"""Cross-chat project suggestion matching logic (Owner: Shourya).

Pure Python module with zero Django imports so it can be unit tested standalone
or called from Shridhar's `POST /api/v1/chats/{chat_id}/suggest-project/` view.

Rule: NEVER move a chat automatically. Always return `requires_confirmation: True`.
When the match is weak or ambiguous between two projects, return no suggestion
(`suggested_project_id: None`).
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

# Common conversational stopwords ignored during keyword overlap scoring.
_STOPWORDS = frozenset(
    {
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
    }
)

# Minimum confidence needed to suggest a project.
_MIN_CONFIDENCE = 0.45
# Minimum gap between top two scores so close/ambiguous matches return None.
_MIN_MARGIN = 0.18
_AMBIGUOUS_FLOOR = 0.35
# When two projects both match strongly, demand an even clearer winner.
_STRONG_MATCH_FLOOR = 0.55
_STRONG_MATCH_MARGIN = 0.25


def _no_match(reason: str) -> dict[str, Any]:
    return {
        "suggested_project_id": None,
        "suggested_project_name": None,
        "confidence": 0.0,
        "reason": reason,
        "requires_confirmation": True,
    }


def _get_field(project: Any, key: str, default: Any = "") -> Any:
    if isinstance(project, Mapping):
        return project.get(key, default)
    return getattr(project, key, default)


def _normalize_text(text: str) -> str:
    lowered = text.lower()
    lowered = re.sub(r"[^a-z0-9\s]", " ", lowered)
    return re.sub(r"\s+", " ", lowered).strip()


def _tokenize(text: str) -> set[str]:
    normalized = _normalize_text(text)
    if not normalized:
        return set()
    return {
        tok
        for tok in normalized.split()
        if len(tok) >= 2 and tok not in _STOPWORDS
    }


def _score_project(
    normalized_message: str,
    message_tokens: set[str],
    project: Any,
) -> tuple[float, list[str]]:
    name = str(_get_field(project, "name", "") or "").strip()
    client_name = str(_get_field(project, "client_name", "") or "").strip()
    raw_keywords = _get_field(project, "keywords", ()) or ()
    description = str(_get_field(project, "description", "") or "").strip()

    normalized_name = _normalize_text(name)
    normalized_client = _normalize_text(client_name)
    name_tokens = _tokenize(name)
    client_tokens = _tokenize(client_name)

    extra_tokens: set[str] = set()
    if isinstance(raw_keywords, str):
        extra_tokens |= _tokenize(raw_keywords)
    elif isinstance(raw_keywords, Sequence):
        for kw in raw_keywords:
            extra_tokens |= _tokenize(str(kw))
    if description:
        extra_tokens |= _tokenize(description)

    score = 0.0
    reasons: list[str] = []

    # 1. Exact phrase match on project name
    if normalized_name and len(normalized_name) >= 3 and f" {normalized_name} " in f" {normalized_message} ":
        score += 0.65
        reasons.append(f"Mentions project name '{name}'")
    elif name_tokens:
        overlap = message_tokens & name_tokens
        if overlap:
            ratio = len(overlap) / len(name_tokens)
            # Partial token overlap scales up smoothly; single generic token alone stays cautious.
            token_score = 0.55 * ratio
            if len(overlap) >= 2:
                token_score += 0.15
            score += token_score
            matched_words = ", ".join(sorted(overlap))
            reasons.append(f"Matches project keywords ({matched_words})")

    # 2. Exact phrase or token match on client name
    if (
        normalized_client
        and len(normalized_client) >= 3
        and f" {normalized_client} " in f" {normalized_message} "
    ):
        score += 0.55
        reasons.append(f"Mentions client '{client_name}'")
    elif client_tokens:
        client_overlap = message_tokens & client_tokens
        if client_overlap:
            ratio = len(client_overlap) / len(client_tokens)
            score += 0.45 * ratio
            matched_client = ", ".join(sorted(client_overlap))
            reasons.append(f"Matches client name ({matched_client})")

    # 3. Optional caller-supplied context keywords/description (light bonus)
    if extra_tokens:
        extra_overlap = (message_tokens & extra_tokens) - name_tokens - client_tokens
        if extra_overlap:
            score += min(0.2, 0.08 * len(extra_overlap))
            matched_extra = ", ".join(sorted(extra_overlap))
            reasons.append(f"Matches context ({matched_extra})")

    capped_score = min(0.98, round(score, 2))
    return capped_score, reasons


def suggest_project(
    message: str,
    projects: Sequence[Any],
) -> dict[str, Any]:
    """Suggest the best-matching project for a new chat message.

    Args:
        message: The user's incoming chat message.
        projects: The authenticated user's own projects ONLY (dicts or objects
            with `id`, `name`, optional `client_name`, `keywords`, `description`).

    Returns:
        Dict matching `POST /chats/{chat_id}/suggest-project/` in API.md.
        Always sets `requires_confirmation` to True.
    """
    if not isinstance(message, str) or not message.strip():
        return _no_match("Message is empty, so no project was suggested.")

    if not projects:
        return _no_match("You have no existing projects yet.")

    normalized_message = _normalize_text(message)
    message_tokens = _tokenize(message)
    if not message_tokens:
        return _no_match("Not enough specific words to match a project.")

    scored: list[tuple[float, Any, list[str]]] = []
    for project in projects:
        project_id = _get_field(project, "id", None)
        project_name = str(_get_field(project, "name", "") or "").strip()
        if project_id is None or not project_name:
            continue
        score, reasons = _score_project(normalized_message, message_tokens, project)
        scored.append((score, project, reasons))

    if not scored:
        return _no_match("No valid projects were available to match against.")

    scored.sort(key=lambda item: item[0], reverse=True)
    best_score, best_project, best_reasons = scored[0]

    if best_score < _MIN_CONFIDENCE:
        return _no_match(
            "No confident project match found. Please choose a project or start a new one."
        )

    if len(scored) > 1:
        second_score = scored[1][0]
        margin = best_score - second_score
        if second_score >= _AMBIGUOUS_FLOOR and margin < _MIN_MARGIN:
            return _no_match(
                "Multiple projects look similar for this message. Please choose one manually."
            )
        if (
            best_score >= _STRONG_MATCH_FLOOR
            and second_score >= _STRONG_MATCH_FLOOR
            and margin < _STRONG_MATCH_MARGIN
        ):
            return _no_match(
                "Multiple projects match strongly for this message. Please choose one manually."
            )

    best_id = str(_get_field(best_project, "id"))
    best_name = str(_get_field(best_project, "name")).strip()
    reason_text = (
        "; ".join(best_reasons) + "."
        if best_reasons
        else f"Matches client job '{best_name}'."
    )

    return {
        "suggested_project_id": best_id,
        "suggested_project_name": best_name,
        "confidence": best_score,
        "reason": reason_text,
        "requires_confirmation": True,
    }
