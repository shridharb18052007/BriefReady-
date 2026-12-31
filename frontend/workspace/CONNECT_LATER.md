# Connect Later (Shourya's Handoffs)

All work stays strictly inside:
- `frontend/workspace/`
- `frontend/profile/`
- `backend/profiles/`

No database tables, `API.md`, package files, or teammate folders were edited. Until the connections below are wired, sample data is labelled **"Sample"** / **"Sample data"**, and profile fields not yet stored in the database are labelled **"Saved in this browser only"**.

## Teammate Connections

| Connection | Where to wire it | Needed from |
| --- | --- | --- |
| **`AppShell` must pass `projectId`** to `RequestPane`, `PointsPane`, and `FitPane` so switching projects updates each screen (and hides the temporary internal Sample project switcher). | `frontend/components/AppShell.tsx` | **Shridhar** |
| **Supabase sign-in** — Supabase sign-in code already exists in the base project (`frontend/lib/supabase/`, `frontend/app/login/`, `backend/core/authentication.py`) and needs real Supabase keys configured in `.env` / `.env.local`. | `frontend/app/`, `frontend/lib/` | **Shridhar** |
| **Optional: keep Points tab open on click** — `PointsPane` highlights quotes inline without switching tabs. `AppShell.handleSelectQuote` currently switches to the `request` tab (used by the secondary *"Open in Request tab"* link). | `frontend/components/AppShell.tsx` | **Shridhar** |
| **Pass `onOpenQuestions` and `viewState` to `FitPane`** — test buttons have been removed from the normal `FitPane` screen; drive `"loading"`, `"error"`, and `"cannot_assess"` via props when connected to real API state. | `frontend/components/AppShell.tsx` | **Shridhar** |
| **Project, chat, and suggestion endpoints are still stubs** in this copy (`501 Not Implemented`). Wire `POST /api/v1/chats/{chat_id}/suggest-project/` to `suggest_project(message, user_projects)` in `backend/profiles/memory.py`, passing **only** the signed-in user's projects. Never move a chat automatically. | `backend/projects/views.py` | **Shridhar** |
| **Place `ProjectSuggestionBox` inside the chat UI** (`@/workspace/ProjectSuggestionBox`) and wire `onConfirm`, `onChooseAnother`, and `onNewProject` to real backend actions. (For standalone testing right now, a collapsible *"Project suggestion (test box · sample)"* panel is inside `PointsPane`.) | `frontend/chat/ChatPanel.tsx` | **Shravani** |
| **Real fit results** — replace static sample replies in `FitPane` with live calls to `POST /api/v1/projects/{project_id}/fit/` (no fit calculation lives in the frontend). Also replace the fixed *"Amounts are for X sample hours and do not update yet."* notice once live recalculation works. | `backend/ai/` + `frontend/workspace/FitPane.tsx` | **Om** |
| **Real AI profile text parsing** — replace `parseProfileTextSample` inside `frontend/profile/parseProfileText.ts` with a live call to `POST /api/v1/profiles/parse/`. PDF upload can be added later with Shridhar. | `backend/profiles/views.py` (`ProfileParseView`) + `frontend/profile/parseProfileText.ts` | **Om** (AI) / **Shridhar** (PDF) |
| **Live sources and points** — replace `getWorkspaceSample(projectId)` inside `RequestPane` and `PointsPane` with `GET /api/v1/projects/{project_id}/sources/` and `GET /api/v1/projects/{project_id}/points/`. | `frontend/workspace/RequestPane.tsx`, `PointsPane.tsx` | **Shridhar** / **Om** |

## Database Fields Shridhar Must Add to `Profile`

The expanded profile form in `frontend/profile/ProfilePanel.tsx` already edits and saves these fields in `localStorage` (labelled **"Saved in this browser only"**). To persist them across devices in Supabase/SQLite, Shridhar should add these fields to `Profile` in `backend/core/models.py`, create a Django migration, and coordinate updating `API.md` + `backend/profiles/serializers.py`:

| Field name | Suggested Django field | JSON shape / notes |
| --- | --- | --- |
| `headline` | `CharField(max_length=160, blank=True, default="")` | Short profile headline |
| `about` | `TextField(blank=True, default="")` | Multi-line freelancer bio |
| `skill_items` | `JSONField(default=list, blank=True)` | `[{"name": "Next.js", "level": "expert"}]` (`""`, `"beginner"`, `"intermediate"`, `"expert"`). Keep existing `skills` string list synced for backwards compatibility. |
| `languages` | `JSONField(default=list, blank=True)` | `[{"name": "English", "fluency": "fluent"}]` (`""`, `"native"`, `"fluent"`, `"conversational"`, `"basic"`) |
| `portfolio` | `JSONField(default=list, blank=True)` | `[{"title": "...", "role": "...", "description": "...", "skills": ["Next.js"]}]` |
| `experience` | `JSONField(default=list, blank=True)` | `[{"role": "...", "company": "...", "duration": "...", "description": "..."}]` |
| `education` | `JSONField(default=list, blank=True)` | `[{"degree": "...", "institution": "...", "year": "2025"}]` |
| `certificates` | `JSONField(default=list, blank=True)` | `[{"name": "...", "issuer": "...", "year": "2024"}]` |
| `packages` | `JSONField(default=list, blank=True)` | `[{"name": "...", "price": "5000", "delivery_days": "5", "revisions": "2"}]` |
| `time_zone` | `CharField(max_length=64, blank=True, default="")` | e.g. `"Asia/Kolkata"`, `"UTC"` |
| `working_days` | `JSONField(default=list, blank=True)` | `["mon", "tue", "wed", "thu", "fri"]` |
| `start_time` | `CharField(max_length=5, blank=True, default="")` (or `TimeField(null=True, blank=True)`) | `"10:00"` (`HH:MM`) |
| `end_time` | `CharField(max_length=5, blank=True, default="")` (or `TimeField(null=True, blank=True)`) | `"18:00"` (`HH:MM`) |
| `breaks` | `JSONField(default=list, blank=True)` | `[{"start": "13:00", "end": "14:00", "label": "Lunch"}]` |

## Shared Memory Parity

- `backend/profiles/memory.py` and `frontend/workspace/memoryMatch.ts` implement the **same** stopwords, weights, thresholds, and ambiguity rules.
- Shared test cases live in `backend/profiles/memory_cases.json`.
- Both `backend/profiles/tests.py` and `frontend/workspace/memoryMatch.test.ts` validate against that fixture.

## Project Isolation Contract

Every workspace component accepts an optional `projectId?: string`:
- `proj-001` loads **Cake Shop Logo** (request, points, fit report, its own `cannot_assess_fit`, 6 sample hrs, suggestion).
- `proj-002` loads **Bakery Website** (request, points, fit report with `Achievable` deadline, its own `cannot_assess_fit`, 20 sample hrs, suggestion).
- When `projectId` is omitted by `AppShell`, screens display an internal **Sample project** switcher.
- Any unknown explicit `projectId` renders an empty isolated notice instead of leaking another project's data.
- Switching projects resets highlights, filters, hours, and test suggestion messages.
