import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suggestProjectLocal } from "./memoryMatch";

const fixturePath = path.resolve(
  __dirname,
  "../../backend/profiles/memory_cases.json"
);
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf-8"));

for (const testCase of fixture.cases) {
  const result = suggestProjectLocal(testCase.message, fixture.projects);
  assert.equal(
    result.suggested_project_id,
    testCase.expected_project_id,
    `Parity mismatch for case "${testCase.name}": got ${JSON.stringify(result)}`
  );
  assert.equal(result.requires_confirmation, true);
}

console.log(
  `PASS: all ${fixture.cases.length} memoryMatch parity tests matched backend/profiles/memory_cases.json.`
);
