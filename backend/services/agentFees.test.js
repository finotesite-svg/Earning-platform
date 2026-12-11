const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateAgentFeeMinor, resolveAgentFee } = require("./agentFees");

test("resolves configurable fixed and per-agent percentage fees", () => {
  assert.deepEqual(
    resolveAgentFee({}, { agentFeeType: "fixed", agentFeeValueMinor: 175 }),
    { type: "fixed", amountMinor: 175 },
  );
  const override = resolveAgentFee({
    agentFeeOverrideEnabled: true,
    agentFeeType: "percent",
    agentFeeRateBasisPoints: 250,
  }, { agentFeeType: "fixed", agentFeeValueMinor: 500 });
  assert.deepEqual(override, { type: "percent", basisPoints: 250 });
});

test("calculates agent fees using integer minor units and rejects unsafe values", () => {
  assert.equal(calculateAgentFeeMinor(10001, { type: "percent", basisPoints: 250 }), 250);
  assert.equal(calculateAgentFeeMinor(10001, { type: "fixed", amountMinor: 175 }), 175);
  assert.throws(
    () => calculateAgentFeeMinor(100, { type: "percent", basisPoints: 10001 }),
    /percentage is invalid/,
  );
});
