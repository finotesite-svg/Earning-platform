const LedgerEntry = require("../models/LedgerEntry");
const User = require("../models/User");

const negativeTypes = ["withdrawal", "fee"];
const tolerance = 0.01;

async function reconcileWallets({ page = 1, limit = 50, onlyMismatches = true } = {}) {
  const safeLimit = Number.isSafeInteger(limit) && limit > 0
    ? Math.min(limit, 200)
    : 50;
  const safePage = Number.isSafeInteger(page) && page > 0
    ? Math.min(page, Math.floor(Number.MAX_SAFE_INTEGER / safeLimit))
    : 1;
  const offset = (safePage - 1) * safeLimit;
  const accountFilter = onlyMismatches ? { reconciled: false } : {};
  const [result] = await User.aggregate([
    {
      $project: {
        name: 1,
        phone: 1,
        balance: 1,
        ledgerOpeningBalance: 1,
      },
    },
    {
      $lookup: {
        from: LedgerEntry.collection.name,
        let: { accountId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$userId", "$$accountId"] } } },
          {
            $group: {
              _id: null,
              amount: {
                $sum: {
                  $cond: [
                    { $in: ["$type", negativeTypes] },
                    { $multiply: [-1, { $abs: "$amount" }] },
                    "$amount",
                  ],
                },
              },
              entryCount: { $sum: 1 },
            },
          },
        ],
        as: "ledgerTotals",
      },
    },
    {
      $set: {
        walletBalance: { $round: [{ $ifNull: ["$balance", 0] }, 2] },
        openingBalance: {
          $round: [{ $ifNull: ["$ledgerOpeningBalance", 0] }, 2],
        },
        ledgerBalance: {
          $round: [
            {
              $add: [
                { $ifNull: ["$ledgerOpeningBalance", 0] },
                { $ifNull: [{ $arrayElemAt: ["$ledgerTotals.amount", 0] }, 0] },
              ],
            },
            2,
          ],
        },
      },
    },
    {
      $set: {
        difference: {
          $round: [{ $subtract: ["$walletBalance", "$ledgerBalance"] }, 2],
        },
      },
    },
    {
      $set: {
        reconciled: { $lt: [{ $abs: "$difference" }, tolerance] },
        discrepancyMagnitude: { $abs: "$difference" },
      },
    },
    { $sort: { discrepancyMagnitude: -1, _id: 1 } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              accountCount: { $sum: 1 },
              mismatchCount: {
                $sum: { $cond: ["$reconciled", 0, 1] },
              },
              netDifference: { $sum: "$difference" },
              grossDifference: { $sum: { $abs: "$difference" } },
            },
          },
        ],
        filteredCount: [
          { $match: accountFilter },
          { $count: "total" },
        ],
        accounts: [
          { $match: accountFilter },
          { $skip: offset },
          { $limit: safeLimit },
          {
            $project: {
              _id: 0,
              userId: "$_id",
              name: 1,
              phone: 1,
              openingBalance: 1,
              walletBalance: 1,
              ledgerBalance: 1,
              difference: 1,
              reconciled: 1,
              ledgerEntryCount: {
                $ifNull: [{ $arrayElemAt: ["$ledgerTotals.entryCount", 0] }, 0],
              },
            },
          },
        ],
      },
    },
  ]).allowDiskUse(true);
  const summary = result?.summary[0] || {
    accountCount: 0,
    mismatchCount: 0,
    netDifference: 0,
    grossDifference: 0,
  };
  const total = result?.filteredCount[0]?.total || 0;
  const pages = Math.ceil(total / safeLimit);
  const resolvedPage = Math.min(safePage, Math.max(pages, 1));
  if (resolvedPage !== safePage) {
    return reconcileWallets({
      page: resolvedPage,
      limit: safeLimit,
      onlyMismatches,
    });
  }

  return {
    summary: {
      accountCount: summary.accountCount,
      mismatchCount: summary.mismatchCount,
      netDifference: Number(summary.netDifference.toFixed(2)),
      grossDifference: Number(summary.grossDifference.toFixed(2)),
      tolerance,
      reconciledAt: new Date().toISOString(),
    },
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages,
    },
    accounts: result?.accounts || [],
  };
}

module.exports = { reconcileWallets };
