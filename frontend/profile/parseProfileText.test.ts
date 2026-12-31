import assert from "node:assert/strict";
import { parseProfileTextSample } from "./parseProfileText";

// Required inline test from review prompt:
// Lists stop at sentence-ending full stop or next label; Next.js/Node.js stay whole;
// ₹1,500 and ₹6,000 are never split at their commas.
const inlinePromptTest =
  "Skills: Next.js, Node.js, Typography. Tools: Figma. Rate: ₹1,500/hr, min project ₹6,000. Available 25 hrs/week.";
const resInline = parseProfileTextSample(inlinePromptTest);
assert.deepEqual(resInline.proposed_profile.skills, [
  "Next.js",
  "Node.js",
  "Typography",
]);
assert.deepEqual(resInline.proposed_profile.tools, ["Figma"]);
assert.equal(resInline.proposed_profile.hourly_rate, "1500.00");
assert.equal(resInline.proposed_profile.min_project_price, "6000.00");
assert.equal(resInline.proposed_profile.weekly_available_hours, 25);

// Inline Languages test
const inlineLangs =
  "Languages: English (Fluent), Hindi (Native). Skills: ASP.NET, Node.js.";
const resLangs = parseProfileTextSample(inlineLangs);
assert.deepEqual(resLangs.proposed_profile.languages, [
  { name: "English", fluency: "fluent" },
  { name: "Hindi", fluency: "native" },
]);
assert.deepEqual(resLangs.proposed_profile.skills, ["ASP.NET", "Node.js"]);

// Inline Education test (preserves B.Tech dot and stops before next label)
const inlineEdu =
  "Education: B.Tech Computer Engineering | VIT Pune | 2025. Tools: Figma.";
const resEdu = parseProfileTextSample(inlineEdu);
assert.deepEqual(resEdu.proposed_profile.education, [
  {
    degree: "B.Tech Computer Engineering",
    institution: "VIT Pune",
    year: "2025",
  },
]);
assert.deepEqual(resEdu.proposed_profile.tools, ["Figma"]);

// List ending with a sentence-ending full stop followed by plain text
const stopsAtPeriod =
  "Skills: Next.js, Node.js, Typography. I love building fast web apps.";
const resPeriod = parseProfileTextSample(stopsAtPeriod);
assert.deepEqual(resPeriod.proposed_profile.skills, [
  "Next.js",
  "Node.js",
  "Typography",
]);

// Currency comma must never split ₹1,500 inside a list
const currencyCommaList = "Services: Landing page, ₹1,500/hr audit. Tools: Figma.";
const resCurr = parseProfileTextSample(currencyCommaList);
assert.deepEqual(resCurr.proposed_profile.services, [
  "Landing page",
  "₹1,500/hr audit",
]);
assert.deepEqual(resCurr.proposed_profile.tools, ["Figma"]);

// Multi-line lists with dots
const multilineText = `Skills:
- Next.js (Expert)
- Node.js (Intermediate)
- Vue.js
- ASP.NET
Tools:
- Next.js
- Node.js
Services:
- Web app development
- API integration
`;
const res1 = parseProfileTextSample(multilineText);
assert.deepEqual(res1.proposed_profile.skills, [
  "Next.js",
  "Node.js",
  "Vue.js",
  "ASP.NET",
]);
assert.equal(res1.proposed_profile.skill_items?.[0]?.level, "expert");
assert.equal(res1.proposed_profile.skill_items?.[1]?.level, "intermediate");
assert.deepEqual(res1.proposed_profile.tools, ["Next.js", "Node.js"]);
assert.deepEqual(res1.proposed_profile.services, [
  "Web app development",
  "API integration",
]);

// Money-only minimum price (never revisions or hours)
const nonMoneyText =
  "Freelance designer. Minimum 2 revisions included. Min project 2 revisions. Min 4 hours turnaround. Minimum 3 days delivery. Minimum price 500 hours.";
const res2a = parseProfileTextSample(nonMoneyText);
assert.equal(res2a.proposed_profile.min_project_price, undefined);

const moneyWordOnly = "Minimum budget 5000 INR. Min 3 revisions.";
const res2c = parseProfileTextSample(moneyWordOnly);
assert.equal(res2c.proposed_profile.min_project_price, "5000.00");

// Whole-word matching only ("decade" must NOT give CAD; "someone" must NOT give SEO)
const proseText =
  "Over a decade of helping someone launch clean digital products in the arcade industry.";
const res3 = parseProfileTextSample(proseText);
assert.equal(res3.proposed_profile.skills, undefined);
assert.equal(res3.proposed_profile.skill_items, undefined);

const positiveWordText = "I work with CAD and Next.js every day.";
const res4 = parseProfileTextSample(positiveWordText);
assert.ok(res4.proposed_profile.skills?.includes("CAD"));
assert.ok(res4.proposed_profile.skills?.includes("Next.js"));

// Missing details stay empty
const minimalText = "Headline: Independent UI Designer";
const res5 = parseProfileTextSample(minimalText);
assert.equal(res5.proposed_profile.headline, "Independent UI Designer");
assert.equal(res5.proposed_profile.about, undefined);
assert.equal(res5.proposed_profile.hourly_rate, undefined);
assert.equal(res5.proposed_profile.packages, undefined);

console.log("PASS: all parseProfileTextSample tests passed.");
