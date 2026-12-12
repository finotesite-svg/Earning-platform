const crypto = require("node:crypto");
const { createReadStream } = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { Readable } = require("node:stream");
const {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} = require("@aws-sdk/client-s3");
const ReceiptFingerprint = require("../models/ReceiptFingerprint");

const evidencePattern =
  /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([a-z0-9+/]+=*)$/i;
const extensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

let client;

function parseEvidence(dataUri) {
  const match = typeof dataUri === "string" ? evidencePattern.exec(dataUri) : null;
  if (!match) {
    const error = new Error("Upload a valid image or PDF receipt.");
    error.statusCode = 400;
    throw error;
  }
  const contentType = match[1].toLowerCase();
  const body = Buffer.from(match[2], "base64");
  if (!body.length || body.length > 1024 * 1024) {
    const error = new Error("Receipt files must be no larger than 1 MB.");
    error.statusCode = 400;
    throw error;
  }
  return {
    body,
    contentType,
    hash: crypto.createHash("sha256").update(body).digest("hex"),
  };
}

function storageConfig(providerOverride) {
  const provider = providerOverride || process.env.AGENT_STORAGE_PROVIDER || "s3";
  if (provider === "local") {
    if (process.env.NODE_ENV === "production") {
      const error = new Error("Local evidence storage is disabled in production.");
      error.statusCode = 503;
      throw error;
    }
    return {
      provider,
      directory: path.resolve(__dirname, "..", "private-evidence"),
    };
  }

  const bucket = process.env.AGENT_STORAGE_BUCKET;
  const region = process.env.AGENT_STORAGE_REGION || "us-east-1";
  const accessKeyId = process.env.AGENT_STORAGE_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AGENT_STORAGE_SECRET_ACCESS_KEY;
  if (provider !== "s3" || !bucket || !accessKeyId || !secretAccessKey) {
    const error = new Error("S3-compatible evidence storage is not configured.");
    error.statusCode = 503;
    throw error;
  }
  return {
    provider,
    bucket,
    region,
    endpoint: process.env.AGENT_STORAGE_ENDPOINT || undefined,
    accessKeyId,
    secretAccessKey,
  };
}

function localEvidencePath(config, key) {
  if (typeof key !== "string" || !key.startsWith("local/")) {
    const error = new Error("Evidence is unavailable.");
    error.statusCode = 404;
    throw error;
  }
  const segments = key.slice("local/".length).split("/");
  if (
    !segments.length ||
    segments.some((segment) => !/^[a-z0-9][a-z0-9._-]*$/i.test(segment))
  ) {
    const error = new Error("Evidence is unavailable.");
    error.statusCode = 404;
    throw error;
  }
  const root = path.resolve(config.directory);
  const filePath = path.resolve(root, ...segments);
  if (!filePath.startsWith(`${root}${path.sep}`)) {
    const error = new Error("Evidence is unavailable.");
    error.statusCode = 404;
    throw error;
  }
  return filePath;
}

function getClient(config) {
  if (!client) {
    client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: Boolean(config.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return client;
}

function buildObjectUrl(config, key) {
  const objectPath = key.split("/").map(encodeURIComponent).join("/");
  const publicBaseUrl = process.env.AGENT_STORAGE_PUBLIC_BASE_URL?.replace(/\/+$/, "");
  if (publicBaseUrl) return `${publicBaseUrl}/${objectPath}`;
  if (config.endpoint) return `${config.endpoint.replace(/\/+$/, "")}/${config.bucket}/${objectPath}`;
  return `https://${config.bucket}.s3.${config.region}.amazonaws.com/${objectPath}`;
}

async function storeEvidence(dataUri, category) {
  const parsed = parseEvidence(dataUri);
  const config = storageConfig();
  const objectKey =
    `agent-management/${category}/${crypto.randomBytes(16).toString("hex")}.` +
    extensions[parsed.contentType];
  if (config.provider === "local") {
    const key = `local/${objectKey}`;
    const filePath = localEvidencePath(config, key);
    await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    await fs.writeFile(filePath, parsed.body, { flag: "wx", mode: 0o600 });
    return {
      key,
      url: "",
      contentType: parsed.contentType,
      hash: parsed.hash,
    };
  }
  const key = objectKey;
  await getClient(config).send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: parsed.body,
    ContentLength: parsed.body.length,
    ContentType: parsed.contentType,
    Metadata: { sha256: parsed.hash },
  }));
  return {
    key,
    url: buildObjectUrl(config, key),
    contentType: parsed.contentType,
    hash: parsed.hash,
  };
}

async function readEvidence({ key, legacyDataUri, contentType }) {
  if (key) {
    const config = storageConfig(key.startsWith("local/") ? "local" : "s3");
    if (config.provider === "local") {
      const filePath = localEvidencePath(config, key);
      let stat;
      try {
        stat = await fs.stat(filePath);
      } catch (error) {
        if (error.code === "ENOENT") {
          const missing = new Error("Evidence is unavailable.");
          missing.statusCode = 404;
          throw missing;
        }
        throw error;
      }
      if (!stat.isFile()) {
        const missing = new Error("Evidence is unavailable.");
        missing.statusCode = 404;
        throw missing;
      }
      return {
        body: createReadStream(filePath),
        contentType: contentType || "application/octet-stream",
        contentLength: stat.size,
      };
    }
    let result;
    try {
      result = await getClient(config).send(new GetObjectCommand({
        Bucket: config.bucket,
        Key: key,
      }));
    } catch (error) {
      if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) {
        const missing = new Error("Evidence is unavailable.");
        missing.statusCode = 404;
        throw missing;
      }
      throw error;
    }
    return {
      body: result.Body,
      contentType: result.ContentType || contentType || "application/octet-stream",
      contentLength: result.ContentLength,
    };
  }
  if (legacyDataUri) {
    const parsed = parseEvidence(legacyDataUri);
    return {
      body: Readable.from(parsed.body),
      contentType: parsed.contentType,
      contentLength: parsed.body.length,
    };
  }
  const error = new Error("Evidence is unavailable.");
  error.statusCode = 404;
  throw error;
}

function streamEvidence(res, evidence) {
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Disposition": "inline",
    "Content-Type": evidence.contentType,
    "X-Content-Type-Options": "nosniff",
  });
  if (Number.isSafeInteger(evidence.contentLength)) {
    res.set("Content-Length", String(evidence.contentLength));
  }
  evidence.body.on("error", (error) => {
    console.error("Evidence storage stream failed:", error.name);
    if (!res.headersSent) {
      res.status(502).json({ message: "Unable to stream receipt evidence." });
    } else {
      res.destroy(error);
    }
  });
  return evidence.body.pipe(res);
}

async function deleteEvidence(key) {
  if (!key) return;
  const config = storageConfig(key.startsWith("local/") ? "local" : "s3");
  if (config.provider === "local") {
    const filePath = localEvidencePath(config, key);
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return;
  }
  await getClient(config).send(new DeleteObjectCommand({
    Bucket: config.bucket,
    Key: key,
  }));
}

async function registerReceiptFingerprint({ hash, recordType, recordId, agentId, session }) {
  try {
    await ReceiptFingerprint.create([{
      hash,
      recordType,
      recordId,
      agentId,
    }], { session });
  } catch (error) {
    if (error.code === 11000) {
      const duplicate = new Error("This receipt image has already been submitted.");
      duplicate.statusCode = 409;
      throw duplicate;
    }
    throw error;
  }
}

module.exports = {
  deleteEvidence,
  parseEvidence,
  readEvidence,
  registerReceiptFingerprint,
  streamEvidence,
  storeEvidence,
};
