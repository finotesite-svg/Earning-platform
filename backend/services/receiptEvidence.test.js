const test = require("node:test");
const assert = require("node:assert/strict");
const { parseEvidence } = require("./receiptEvidence");

test("receipt hashes are stable and based on decoded file bytes", () => {
  const first = parseEvidence("data:image/png;base64,Y2hlY2tzdW0=");
  const second = parseEvidence("data:image/png;base64,Y2hlY2tzdW0=");

  assert.equal(first.contentType, "image/png");
  assert.equal(first.hash, second.hash);
  assert.equal(first.body.toString("utf8"), "checksum");
});

test("receipt parser rejects unsupported data and files over one megabyte", () => {
  assert.throws(
    () => parseEvidence("data:text/html;base64,PGgxPk5vPC9oMT4="),
    { statusCode: 400 },
  );
  const oversized = Buffer.alloc(1024 * 1024 + 1).toString("base64");
  assert.throws(
    () => parseEvidence(`data:application/pdf;base64,${oversized}`),
    { statusCode: 400 },
  );
});
