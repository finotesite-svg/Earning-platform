const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateAgentRiskScore } = require("./agentRisk");

test("calculates bounded agent risk scores from overdue and mismatch signals", () => {
  assert.equal(calculateAgentRiskScore({
    overdueCount: 2,
    rejectedSettlements: 1,
    totalSettlements: 2,
    mismatchedCollections: 1,
    unusualAmountCount: 1,
  }), 75);
  assert.equal(calculateAgentRiskScore({}), 0);
  assert.equal(calculateAgentRiskScore({
    overdueCount: 100,
    rejectedSettlements: 100,
    totalSettlements: 100,
    mismatchedCollections: 100,
    unusualAmountCount: 100,
  }), 100);
});
