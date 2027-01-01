"use client";

import { useState } from "react";
import { X, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";

interface FeatureStep {
  badge: string;
  title: string;
  summary: string;
  tip: string;
  where: string;
}

const TUTORIAL_STEPS: FeatureStep[] = [
  {
    badge: "Step 1 of 6 · Input",
    title: "Input & Import (Paste, Upload, OCR, Voice)",
    summary:
      "Drop in any vague client message — paste text, attach a PDF, DOCX, image, or screenshot (with automatic Gemini OCR), or use voice input. Original messages stay locked in the Request tab.",
    tip: "Click any point later to highlight its exact quote in the original message.",
    where: "Center Chat Box → Attach / Mic / Send",
  },
  {
    badge: "Step 2 of 6 · Analysis",
    title: "Smart AI Analysis & Quote Gate",
    summary:
      "Gemini extracts deliverables, features, constraints, dates, budget, and responsibilities. Python's Quote Gate verifies every quote exists in the source text — nothing is marked Confirmed without the client's own words.",
    tip: "You can edit or relabel any point inline; edited points show 'Added by you'.",
    where: "Right Panel → Points tab",
  },
  {
    badge: "Step 3 of 6 · Gaps",
    title: "Gap Detection & Ranked Questions",
    summary:
      "Checklist gaps and vague words ('soon', 'modern', 'cheap') become prioritised questions: #1 Price & Deadline, #2 Scope, #3 Style. Edit, copy, or export as PDF, then paste the client's replies to update your score.",
    tip: "BriefReady never messages the client automatically — you stay in control.",
    where: "Right Panel → Questions tab",
  },
  {
    badge: "Step 4 of 6 · Fit",
    title: "Project Fit Report & Decision Support",
    summary:
      "Compares the client's request against your saved Profile (skills matched by meaning via AI, rates/minimum price, and weekly hours minus booked dates). Ends with Accept, Ask first, or Consider declining.",
    tip: "Completeness score (how clear the request is) and Fit result (whether to take the job) are kept separate.",
    where: "Right Panel → Fit tab (requires Profile)",
  },
  {
    badge: "Step 5 of 6 · Brief",
    title: "Editable Brief, Workflow & Promise Checker",
    summary:
      "Generates an editable brief using only confirmed details — missing items read 'To be confirmed'. Includes a Workflow Diagram, Version history, and a Promise Checker that flags risky commitments in your draft replies.",
    tip: "Hold the 'Hold to agree' button to lock an approved version with the AGREED stamp.",
    where: "Right Panel → Brief tab",
  },
  {
    badge: "Step 6 of 7 · Changes",
    title: "Change Tracker & Revision Counter",
    summary:
      "Paste any later client message to compare it against the agreed brief (Added / Changed / Removed / Conflict). Approve changes to create a new brief version without altering the locked one, and track total revisions from client chat.",
    tip: "Use the 'Affected brief item' picker when approving a change on a list or specific section.",
    where: "Right Panel → Changes tab",
  },
  {
    badge: "Step 7 of 7 · Voice & Extension",
    title: "Voice Talk-Back & Browser Extension",
    summary:
      "Use the Mic button to speak client notes and the Speaker toggle to hear BriefReady read replies aloud. Install the Manifest V3 Chrome/Edge extension from extension/ to capture messages straight from Gmail or WhatsApp Web.",
    tip: "Click '← Projects' anytime to return to your fanned-card desk start screen.",
    where: "Chat Composer (Mic / Speaker) & Chrome extension/",
  },
];

export default function FeatureTutorialModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const current = TUTORIAL_STEPS[step];
  const isFirst = step === 0;
  const isLast = step === TUTORIAL_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1E2F]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[20px] border border-[#E3DDD3] bg-[#FAF8F4] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E3DDD3] pb-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FDE8DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#C24926]">
              <Sparkles className="h-3 w-3" />
              {current.badge}
            </span>
            <h2
              id="tutorial-title"
              className="mt-2 font-display text-2xl font-normal text-[#1C1E26]"
            >
              {current.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="rounded-full border border-[#E3DDD3] bg-white p-1.5 text-[#525666] hover:bg-[#F5F1EA] hover:text-[#1C1E26]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <p className="text-sm leading-relaxed text-[#1C1E26]">
            {current.summary}
          </p>
          <div className="rounded-xl border border-[#E3DDD3] bg-[#FEF4D8] px-3.5 py-2.5 text-xs text-[#1C1E26]">
            <strong>Tip:</strong> {current.tip}
          </div>
          <p className="text-xs font-medium text-[#525666]">
            Where to find it: <span className="text-[#1C1E26]">{current.where}</span>
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#E3DDD3] pt-4">
          <div className="flex items-center gap-1.5">
            {TUTORIAL_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStep(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === step ? "w-6 bg-[#C24926]" : "w-2 bg-[#E3DDD3]"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1 rounded-full border border-[#E3DDD3] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1E26] hover:bg-[#F5F1EA] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  setStep(0);
                  onClose();
                } else {
                  setStep((s) => Math.min(TUTORIAL_STEPS.length - 1, s + 1));
                }
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#C24926] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#A93715]"
            >
              {isLast ? "Done" : "Next"}
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
