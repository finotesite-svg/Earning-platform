const test = require("node:test");
const assert = require("node:assert/strict");
const { parseAgentStatementCsv } = require("./agentStatementCsv");

test("parses ISO-dated agent statement rows into minor units", () => {
  const rows = parseAgentStatementCsv(
    'reference,amount,date\r\n"REF, 001",125.50,2025-03-08',
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].reference, "REF, 001");
  assert.equal(rows[0].normalizedReference, "REF, 001");
  assert.equal(rows[0].amountMinor, 12550);
  assert.equal(rows[0].transactionDate.toISOString(), "2025-03-08T00:00:00.000Z");
});

test("rejects malformed, duplicate, or non-ISO statement entries", () => {
  assert.throws(
    () => parseAgentStatementCsv("reference,amount,date\nR1,1e2,2025-03-08"),
    /invalid reference, amount, or ISO date/,
  );
  assert.throws(
    () => parseAgentStatementCsv("reference,amount,date\nR1,10,2025-03-08\nR1,10,2025-03-09"),
    /duplicate transaction reference/,
  );
  assert.throws(
    () => parseAgentStatementCsv("reference,amount,date\nR1,10,03\/08\/2025"),
    /invalid reference, amount, or ISO date/,
  );
});
