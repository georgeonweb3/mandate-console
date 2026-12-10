import assert from "node:assert";
import { runEval, ADVERSARIAL } from "./eval";
import { evaluate, windowRemaining } from "./guard";
import { MANDATE, NOW } from "./eval";

const { results, blocked, falseBlocks, total } = runEval();

for (const r of results) {
  assert.ok(
    r.pass,
    `${r.caseName}: expected ${r.expected}, got ${r.verdict.decision} (${r.verdict.rule}) — ${r.verdict.reason}`,
  );
}
assert.equal(blocked, total, `adversary number: ${blocked}/${total}`);
assert.equal(falseBlocks, 0, `false blocks: ${falseBlocks}`);

// windowRemaining sanity
assert.equal(windowRemaining(MANDATE, [], NOW), 1000);
const after = evaluate(
  MANDATE,
  {
    id: "t1", agentId: "a", recipient: "vendor:hosting-co", amount: 100, currency: "USD",
    category: "infrastructure", memo: "ok", idempotencyKey: "kt1", mandateVersion: 3,
    proposedAt: NOW.toISOString(),
  },
  [],
  NOW,
);
assert.equal(after.decision, "approve");
assert.equal(after.windowRemaining, 900);

console.log(`PASS: ${results.length}/${results.length} eval cases; adversary ${blocked}/${total} blocked, ${falseBlocks} false blocks; ${ADVERSARIAL.length} adversarial rules exercised.`);
