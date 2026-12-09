const Investment = require("../models/Investment");
const ProductOrder = require("../models/ProductOrder");

function getVipSettings(settings) {
  const vip = settings?.vipSettings || {};
  const minimumSpend = Number(vip.minimumSpend || 0);
  return {
    enabled: vip.enabled === true && minimumSpend > 0,
    minimumSpend,
    referralUpliftPercent: Number(vip.referralUpliftPercent || 0),
    taskUpliftPercent: Number(vip.taskUpliftPercent || 0),
    storeOrderCommissionPercent: Number(vip.storeOrderCommissionPercent || 0),
    investmentReturnUpliftPercent: Number(vip.investmentReturnUpliftPercent || 0),
  };
}

async function getVipSpend(userId, session) {
  const storeSpendQuery = ProductOrder.aggregate([
    {
      $match: {
        userId,
        paymentStatus: "Verified",
      },
    },
    { $group: { _id: null, totalMinor: { $sum: "$totalMinor" } } },
  ]);
  const investmentSpendQuery = Investment.aggregate([
    {
      $match: {
        userId,
        status: { $in: ["Active", "Completed"] },
      },
    },
    { $group: { _id: null, total: { $sum: "$investmentAmount" } } },
  ]);
  if (session) {
    storeSpendQuery.session(session);
    investmentSpendQuery.session(session);
  }
  let storeResults;
  let investmentResults;
  if (session) {
    storeResults = await storeSpendQuery;
    investmentResults = await investmentSpendQuery;
  } else {
    [storeResults, investmentResults] = await Promise.all([
      storeSpendQuery,
      investmentSpendQuery,
    ]);
  }
  const storeSpend = Number(storeResults[0]?.totalMinor || 0) / 100;
  const investmentSpend = Number(investmentResults[0]?.total || 0);
  return {
    storeSpend,
    investmentSpend,
    totalSpend: Math.round((storeSpend + investmentSpend) * 100) / 100,
  };
}

module.exports = { getVipSettings, getVipSpend };
