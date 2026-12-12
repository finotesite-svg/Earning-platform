const PaymentReservation = require("../models/PaymentReservation");
const SystemSetting = require("../models/SystemSetting");
const User = require("../models/User");
const DepositRequest = require("../models/DepositRequest");
const AuditLog = require("../models/AuditLog");
const withMongoTransaction = require("../utils/withMongoTransaction");

function toMinorUnits(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  const minorUnits = Math.round((amount + Number.EPSILON) * 100);
  return Number.isSafeInteger(minorUnits) ? minorUnits : null;
}

async function findEligibleAgents(amountMinor, session, now, paymentMethod) {
  const filter = {
    role: "support_agent",
    isActive: true,
    "collectionAccount.status": "Approved",
    "collectionAccount.accountNumber": { $type: "string", $ne: "" },
    "collectionAccount.accountName": { $type: "string", $ne: "" },
    "agentProfile.status": "active",
    "agentProfile.maxUnsettledAmountMinor": { $gte: amountMinor },
    "agentProfile.settleWithinHours": { $gt: 0 },
  };
  if (paymentMethod) filter["collectionAccount.method"] = paymentMethod;
  const agents = await User.find(filter)
    .select("name collectionAccount agentProfile")
    .session(session)
    .lean();

  const eligible = [];
  for (const agent of agents) {
    const overdue = await DepositRequest.exists({
      collectionAgentId: agent._id,
      status: "Pending",
      collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
      dueAt: { $lte: now },
    }).session(session);
    if (overdue) continue;

    const profile = agent.agentProfile || {};
    const roomMinor = profile.maxUnsettledAmountMinor -
      profile.pendingAmountMinor -
      profile.unsettledAmountMinor;
    if (roomMinor < amountMinor) continue;
    eligible.push({
      agent,
      roomMinor,
      workloadMinor: profile.pendingAmountMinor + profile.unsettledAmountMinor,
    });
  }

  return eligible.sort((left, right) =>
    right.roomMinor - left.roomMinor ||
    left.workloadMinor - right.workloadMinor ||
    String(left.agent._id).localeCompare(String(right.agent._id)),
  );
}

function publicAgentOption({ agent, roomMinor }) {
  return {
    id: agent._id,
    name: agent.name,
    method: agent.collectionAccount.method,
    roomMinor,
  };
}

async function listAgentPaymentOptions(
  amountMinor,
  requestedPage = 1,
  requestedLimit = 20,
  paymentMethod,
) {
  const settings = await SystemSetting.findOne({ key: "platform" })
    .select("agentAssignmentMode")
    .lean();
  const mode = settings?.agentAssignmentMode || "user_picks";
  const limit = Math.max(1, Math.min(50, Math.trunc(requestedLimit) || 20));
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    !["telebirr", "bank"].includes(paymentMethod)
  ) {
    return { mode, agents: [], page: 1, limit, total: 0, totalPages: 0 };
  }

  const eligible = await findEligibleAgents(amountMinor, null, new Date(), paymentMethod);
  const totalPages = Math.ceil(eligible.length / limit);
  const page = totalPages
    ? Math.max(1, Math.min(totalPages, Math.trunc(requestedPage) || 1))
    : 1;
  return {
    mode,
    agents: mode === "user_picks"
      ? eligible.slice((page - 1) * limit, page * limit).map(publicAgentOption)
      : [],
    page,
    limit,
    total: eligible.length,
    totalPages,
  };
}

async function reserveAgentPayment({
  userId,
  amountMinor,
  requestedAgentId,
  paymentMethod,
}) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    const error = new Error("Enter a valid payment amount.");
    error.statusCode = 400;
    throw error;
  }
  if (!["telebirr", "bank"].includes(paymentMethod)) {
    const error = new Error("Choose a valid payment method.");
    error.statusCode = 400;
    throw error;
  }

  return withMongoTransaction(async (session) => {
    const now = new Date();
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("agentAssignmentMode reservationDurationMinutes")
      .session(session)
      .lean();
    const mode = settings?.agentAssignmentMode || "user_picks";
    const durationMinutes = settings?.reservationDurationMinutes || 30;

    const expiredReservations = await PaymentReservation.find({
      userId,
      status: "Reserved",
      expiresAt: { $lte: now },
    }).session(session);
    for (const expiredReservation of expiredReservations) {
      const expired = await PaymentReservation.findOneAndUpdate(
        {
          _id: expiredReservation._id,
          status: "Reserved",
          expiresAt: { $lte: now },
        },
        {
          $set: {
            status: "Expired",
            releasedAt: now,
            releaseReason: "expired",
          },
        },
        { new: true, session },
      );
      if (!expired) continue;

      const released = await User.updateOne(
        {
          _id: expired.agentId,
          "agentProfile.pendingAmountMinor": { $gte: expired.amountMinor },
        },
        { $inc: { "agentProfile.pendingAmountMinor": -expired.amountMinor } },
        { session },
      );
      if (released.modifiedCount !== 1) {
        throw new Error("Agent reservation counter mismatch; reconciliation is required.");
      }
      await AuditLog.create([{
        actorId: userId,
        action: "agent_payment_reservation_expired",
        targetType: "PaymentReservation",
        targetId: expired._id,
        details: { agentId: expired.agentId, amountMinor: expired.amountMinor },
      }], { session });
    }

    const eligible = await findEligibleAgents(amountMinor, session, now, paymentMethod);
    if (mode === "user_picks" && !requestedAgentId) {
      const error = new Error("Choose an available collection agent.");
      error.statusCode = 400;
      throw error;
    }
    if (mode === "user_picks" && !eligible.some(
      ({ agent }) => String(agent._id) === String(requestedAgentId),
    )) {
      const error = new Error("That agent no longer has room for this payment. Choose another agent or try later.");
      error.statusCode = 409;
      throw error;
    }

    const candidates = mode === "user_picks"
      ? eligible.filter(({ agent }) => String(agent._id) === String(requestedAgentId))
      : eligible;
    for (const candidate of candidates) {
      const agent = await User.findOneAndUpdate(
        {
          _id: candidate.agent._id,
          role: "support_agent",
          isActive: true,
          "collectionAccount.status": "Approved",
          "collectionAccount.method": paymentMethod,
          "agentProfile.status": "active",
          $expr: {
            $lte: [
              {
                $add: [
                  "$agentProfile.pendingAmountMinor",
                  "$agentProfile.unsettledAmountMinor",
                  amountMinor,
                ],
              },
              "$agentProfile.maxUnsettledAmountMinor",
            ],
          },
        },
        { $inc: { "agentProfile.pendingAmountMinor": amountMinor } },
        { new: true, session },
      ).select("_id name collectionAccount");
      if (!agent) continue;

      const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
      const [reservation] = await PaymentReservation.create([{
        userId,
        agentId: agent._id,
        amountMinor,
        expiresAt,
        collectionAccount: {
          method: agent.collectionAccount.method,
          accountNumber: agent.collectionAccount.accountNumber,
          accountName: agent.collectionAccount.accountName,
        },
      }], { session });
      await AuditLog.create([{
        actorId: userId,
        action: "agent_payment_reserved",
        targetType: "PaymentReservation",
        targetId: reservation._id,
        details: { agentId: agent._id, amountMinor, expiresAt },
      }], { session });
      return {
        reservation,
        agent: { id: agent._id, name: agent.name },
      };
    }

    const error = new Error("No collection agent currently has enough room. Try again later.");
    error.statusCode = 409;
    throw error;
  });
}

async function releaseReservation({ userId, reservationId, reason = "cancelled" }) {
  return withMongoTransaction(async (session) => {
    const now = new Date();
    const reservation = await PaymentReservation.findOne({
      _id: reservationId,
      userId,
      status: "Reserved",
    }).session(session);
    if (!reservation) {
      const error = new Error("Active payment reservation not found.");
      error.statusCode = 404;
      throw error;
    }
    const released = await PaymentReservation.updateOne(
      {
        _id: reservation._id,
        status: "Reserved",
      },
      {
        $set: {
          status: reservation.expiresAt <= now ? "Expired" : "Cancelled",
          releasedAt: now,
          releaseReason: reason,
        },
      },
      { session },
    );
    if (released.modifiedCount !== 1) {
      const error = new Error("Active payment reservation not found.");
      error.statusCode = 404;
      throw error;
    }

    const updatedAgent = await User.updateOne(
      {
        _id: reservation.agentId,
        "agentProfile.pendingAmountMinor": { $gte: reservation.amountMinor },
      },
      { $inc: { "agentProfile.pendingAmountMinor": -reservation.amountMinor } },
      { session },
    );
    if (updatedAgent.modifiedCount !== 1) {
      throw new Error("Agent reservation counter mismatch; reconciliation is required.");
    }
    await AuditLog.create([{
      actorId: userId,
      action: "agent_payment_reservation_cancelled",
      targetType: "PaymentReservation",
      targetId: reservation._id,
      details: { agentId: reservation.agentId, amountMinor: reservation.amountMinor, reason },
    }], { session });
    return reservation;
  });
}

async function expireAgentReservations(limit = 100, now = new Date()) {
  const expired = await PaymentReservation.find({
    status: "Reserved",
    expiresAt: { $lte: now },
  })
    .select("_id userId")
    .sort({ expiresAt: 1 })
    .limit(limit)
    .lean();

  let releasedCount = 0;
  for (const item of expired) {
    const released = await withMongoTransaction(async (session) => {
      const reservation = await PaymentReservation.findOneAndUpdate(
        {
          _id: item._id,
          status: "Reserved",
          expiresAt: { $lte: now },
        },
        {
          $set: {
            status: "Expired",
            releasedAt: now,
            releaseReason: "expired",
          },
        },
        { new: true, session },
      );
      if (!reservation) return false;

      const updatedAgent = await User.updateOne(
        {
          _id: reservation.agentId,
          "agentProfile.pendingAmountMinor": { $gte: reservation.amountMinor },
        },
        { $inc: { "agentProfile.pendingAmountMinor": -reservation.amountMinor } },
        { session },
      );
      if (updatedAgent.modifiedCount !== 1) {
        throw new Error("Agent reservation counter mismatch; reconciliation is required.");
      }
      await AuditLog.create([{
        actorId: reservation.userId,
        action: "agent_payment_reservation_expired",
        targetType: "PaymentReservation",
        targetId: reservation._id,
        details: { agentId: reservation.agentId, amountMinor: reservation.amountMinor },
      }], { session });
      return true;
    });
    if (released) releasedCount += 1;
  }
  return releasedCount;
}

module.exports = {
  expireAgentReservations,
  findEligibleAgents,
  listAgentPaymentOptions,
  releaseReservation,
  reserveAgentPayment,
  toMinorUnits,
};
