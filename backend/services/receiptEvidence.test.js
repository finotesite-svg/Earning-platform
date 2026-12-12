const test = require("node:test");
const assert = require("node:assert/strict");
const {
  deleteEvidence,
  parseEvidence,
  readEvidence,
  storeEvidence,
} = require("./receiptEvidence");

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

test("local development storage keeps evidence private, readable, and removable", async () => {
  const previousProvider = process.env.AGENT_STORAGE_PROVIDER;
  const previousNodeEnv = process.env.NODE_ENV;
  let stored;
  process.env.AGENT_STORAGE_PROVIDER = "local";
  process.env.NODE_ENV = "test";

  try {
    stored = await storeEvidence("data:image/png;base64,Y2hlY2tzdW0=", "test-category");
    assert.match(stored.key, /^local\/agent-management\/test-category\//);

    const evidence = await readEvidence({
      key: stored.key,
      contentType: stored.contentType,
    });
    const chunks = [];
    for await (const chunk of evidence.body) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString("utf8"), "checksum");

    await assert.rejects(
      readEvidence({ key: "local/../outside.png" }),
      { statusCode: 404 },
    );
    await deleteEvidence(stored.key);
    stored = null;
  } finally {
    if (stored) await deleteEvidence(stored.key);
    if (previousProvider === undefined) delete process.env.AGENT_STORAGE_PROVIDER;
    else process.env.AGENT_STORAGE_PROVIDER = previousProvider;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("local evidence storage is unavailable in production", async () => {
  const previousProvider = process.env.AGENT_STORAGE_PROVIDER;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.AGENT_STORAGE_PROVIDER = "local";
  process.env.NODE_ENV = "production";

  try {
    await assert.rejects(
      storeEvidence("data:image/png;base64,Y2hlY2tzdW0=", "test-category"),
      { statusCode: 503 },
    );
  } finally {
    if (previousProvider === undefined) delete process.env.AGENT_STORAGE_PROVIDER;
    else process.env.AGENT_STORAGE_PROVIDER = previousProvider;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
