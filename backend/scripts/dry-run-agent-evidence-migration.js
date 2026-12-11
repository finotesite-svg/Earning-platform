const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const DepositRequest = require("../models/DepositRequest");
const AgentSettlement = require("../models/AgentSettlement");

async function summarizeLegacyFields(model, fields) {
  const projection = {};
  const totalFields = [];
  for (const field of fields) {
    const bytesField = `${field}Bytes`;
    projection[bytesField] = {
      $cond: [
        {
          $and: [
            { $eq: [{ $type: `$${field}` }, "string"] },
            { $regexMatch: { input: { $ifNull: [`$${field}`, ""] }, regex: "^data:" } },
          ],
        },
        { $strLenBytes: `$${field}` },
        0,
      ],
    };
    totalFields.push(`$${bytesField}`);
  }
  const totals = await model.aggregate([
    { $project: projection },
    {
      $group: {
        _id: null,
        records: { $sum: 1 },
        evidenceCount: {
          $sum: {
            $add: totalFields.map((field) => ({ $cond: [{ $gt: [field, 0] }, 1, 0] })),
          },
        },
        estimatedBase64Bytes: { $sum: { $add: totalFields } },
      },
    },
  ]);
  return totals[0] || { records: 0, evidenceCount: 0, estimatedBase64Bytes: 0 };
}

async function main() {
  const unexpectedArguments = process.argv.slice(2).filter((argument) => argument !== "--dry-run");
  if (unexpectedArguments.length) {
    throw new Error("This script is dry-run only and does not accept migration options.");
  }
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI must be configured to inspect legacy evidence.");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const [deposits, settlements] = await Promise.all([
    summarizeLegacyFields(DepositRequest, ["paymentEvidence", "collectionEvidence"]),
    summarizeLegacyFields(AgentSettlement, ["transferEvidence"]),
  ]);
  console.log(JSON.stringify({
    dryRun: true,
    writesPerformed: 0,
    deposits,
    settlements,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error("Agent evidence migration dry run failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
