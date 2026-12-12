const AgentSettlement = require("../models/AgentSettlement");
const DepositRequest = require("../models/DepositRequest");
const PaymentReservation = require("../models/PaymentReservation");
const User = require("../models/User");

async function reconcileAgentCounters({ page = 1, limit = 50 } = {}) {
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const safeLimit = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;
  const agents = await User.find({ role: "support_agent" })
    .select("_id name phone agentProfile")
    .sort({ name: 1, _id: 1 })
    .lean();

  const mismatches = [];
  for (const agent of agents) {
    const [pendingReservations, pendingCollections, unsettledCollections, settlements, rejectedSettlements] =
      await Promise.all([
        PaymentReservation.aggregate([
          { $match: { agentId: agent._id, status: "Reserved" } },
          { $group: { _id: null, amountMinor: { $sum: "$amountMinor" } } },
        ]),
        DepositRequest.countDocuments({
          collectionAgentId: agent._id,
          status: "Pending",
          collectionStatus: "Awaiting Collection",
        }),
        DepositRequest.aggregate([
          {
            $match: {
              collectionAgentId: agent._id,
              status: "Pending",
              collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
            },
          },
          { $group: { _id: null, amountMinor: { $sum: "$amountMinor" } } },
        ]),
        AgentSettlement.countDocuments({ agentId: agent._id }),
        AgentSettlement.countDocuments({ agentId: agent._id, status: "Rejected" }),
      ]);

    const profile = agent.agentProfile || {};
    const storedPending = Number(profile.pendingAmountMinor || 0);
    const storedUnsettled = Number(profile.unsettledAmountMinor || 0);
    const expectedPending = Number(pendingReservations[0]?.amountMinor || 0);
    const expectedUnsettled = Number(unsettledCollections[0]?.amountMinor || 0);
    const overdueCount = await DepositRequest.countDocuments({
      collectionAgentId: agent._id,
      status: "Pending",
      collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
      dueAt: { $lte: new Date() },
    });
    const mismatchCount =
      (storedPending === expectedPending ? 0 : 1) +
      (storedUnsettled === expectedUnsettled ? 0 : 1);
    if (mismatchCount) {
      mismatches.push({
        agentId: agent._id,
        name: agent.name,
        phone: agent.phone,
        pendingAmountMinor: storedPending,
        expectedPendingAmountMinor: expectedPending,
        pendingMismatch: storedPending !== expectedPending,
        unsettledAmountMinor: storedUnsettled,
        expectedUnsettledAmountMinor: expectedUnsettled,
        unsettledMismatch: storedUnsettled !== expectedUnsettled,
        awaitingCollectionCount: pendingCollections,
        overdueCount,
        settlementCount: settlements,
        rejectedSettlementCount: rejectedSettlements,
      });
    }
  }

  const total = mismatches.length;
  const offset = (safePage - 1) * safeLimit;
  return {
    reconciledAt: new Date(),
    mismatchCount: total,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.max(Math.ceil(total / safeLimit), 1),
    },
    mismatches: mismatches.slice(offset, offset + safeLimit),
  };
}

module.exports = { reconcileAgentCounters };
