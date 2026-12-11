const AuditLog = require("../models/AuditLog");
const DepositRequest = require("../models/DepositRequest");
const Notification = require("../models/Notification");
const PaymentReservation = require("../models/PaymentReservation");
const SupportTicket = require("../models/SupportTicket");
const SystemSetting = require("../models/SystemSetting");
const User = require("../models/User");

async function cancelUnpaidReservations(agentId, session, actorId, reason) {
  const reservations = await PaymentReservation.find({
    agentId,
    status: "Reserved",
  }).select("_id userId amountMinor").session(session);
  let releasedMinor = 0;
  for (const reservation of reservations) {
    const cancelled = await PaymentReservation.updateOne(
      { _id: reservation._id, status: "Reserved" },
      {
        $set: {
          status: "Cancelled",
          releasedAt: new Date(),
          releaseReason: reason,
        },
      },
      { session },
    );
    if (cancelled.modifiedCount !== 1) continue;
    releasedMinor += reservation.amountMinor;
    await AuditLog.create([{
      adminId: actorId,
      actorId,
      action: "agent_payment_reservation_cancelled",
      targetType: "PaymentReservation",
      targetId: reservation._id,
      details: { agentId, amountMinor: reservation.amountMinor, reason },
    }], { session });
  }
  if (releasedMinor > 0) {
    const result = await User.updateOne(
      {
        _id: agentId,
        "agentProfile.pendingAmountMinor": { $gte: releasedMinor },
      },
      { $inc: { "agentProfile.pendingAmountMinor": -releasedMinor } },
      { session },
    );
    if (result.modifiedCount !== 1) {
      throw new Error("Agent reservation counter mismatch; reconciliation is required.");
    }
  }
  return releasedMinor;
}

async function reassignCustomers(agentId, session, actorId, reason) {
  const customers = await User.find({ role: "user", supportAgentId: agentId })
    .select("_id name")
    .session(session);
  const settings = await SystemSetting.findOne({ key: "platform" })
    .select("agentMaxCustomersPerAgent")
    .session(session);
  if (!customers.length) return 0;

  const autoAssign = true;
  const maxCustomers = Number(settings?.agentMaxCustomersPerAgent || 0);
  const candidates = autoAssign && maxCustomers > 0
    ? await User.find({
        _id: { $ne: agentId },
        role: "support_agent",
        isActive: true,
        "agentProfile.status": "active",
      }).select("_id").session(session).lean()
    : [];
  const workloadRows = candidates.length
    ? await User.aggregate([
        { $match: { role: "user", supportAgentId: { $in: candidates.map((item) => item._id) } } },
        { $group: { _id: "$supportAgentId", count: { $sum: 1 } } },
      ]).session(session)
    : [];
  const workloads = new Map(
    workloadRows.map((row) => [String(row._id), row.count]),
  );
  const customerAssignments = [];

  for (const customer of customers) {
    let targetAgentId = null;
    if (autoAssign) {
      const available = candidates
        .filter((candidate) => (workloads.get(String(candidate._id)) || 0) < maxCustomers)
        .sort((left, right) =>
          (workloads.get(String(left._id)) || 0) -
            (workloads.get(String(right._id)) || 0) ||
          String(left._id).localeCompare(String(right._id)),
        );
      targetAgentId = available[0]?._id || null;
      if (targetAgentId) {
        const key = String(targetAgentId);
        workloads.set(key, (workloads.get(key) || 0) + 1);
      }
    }

    const update = targetAgentId
      ? { $set: { supportAgentId: targetAgentId } }
      : { $unset: { supportAgentId: 1 } };
    const changed = await User.updateOne(
      { _id: customer._id, supportAgentId: agentId },
      update,
      { session },
    );
    if (changed.modifiedCount !== 1) continue;
    await SupportTicket.updateMany(
      { userId: customer._id, assignedAgentId: agentId, status: { $ne: "Resolved" } },
      targetAgentId
        ? { $set: { assignedAgentId: targetAgentId } }
        : { $unset: { assignedAgentId: 1 } },
      { session },
    );
    await AuditLog.create([{
      adminId: actorId,
      actorId,
      action: "agent_customer_reassignment",
      targetType: "User",
      targetId: customer._id,
      details: { oldAgentId: agentId, newAgentId: targetAgentId, reason },
    }], { session });
    await Notification.create([{
      userId: customer._id,
      title: "Support agent assignment updated",
      message: targetAgentId
        ? "Your support agent changed because the previous agent is unavailable."
        : "Your previous support agent is unavailable. You can choose a collection agent when you pay.",
    }], { session });
    customerAssignments.push({ customerId: customer._id, targetAgentId });
  }
  return customerAssignments.length;
}

async function flagSubmittedDepositsForAdmin(agentId, session, actorId, reason) {
  const deposits = await DepositRequest.find({
    collectionAgentId: agentId,
    status: "Pending",
    collectionStatus: "Awaiting Collection",
    paymentReservationId: { $exists: true },
    adminCollectionReviewRequired: { $ne: true },
  }).select("_id orderId userId").session(session);
  if (!deposits.length) return 0;

  const admins = await User.find({ role: "admin", isActive: true })
    .select("_id")
    .session(session)
    .lean();
  for (const deposit of deposits) {
    const updated = await DepositRequest.updateOne(
      { _id: deposit._id, adminCollectionReviewRequired: { $ne: true } },
      {
        $set: {
          adminCollectionReviewRequired: true,
          adminCollectionReviewAt: new Date(),
          adminCollectionReviewReason: reason,
        },
      },
      { session },
    );
    if (updated.modifiedCount !== 1) continue;

    await AuditLog.create([{
      adminId: actorId,
      actorId,
      action: "agent_deposit_flagged_for_admin_review",
      targetType: "DepositRequest",
      targetId: deposit._id,
      details: { agentId, reason },
    }], { session });
    await Notification.create([
      ...admins.map((admin) => ({
        userId: admin._id,
        title: "Agent deposit requires reconciliation",
        message: `Deposit ${deposit.orderId} has a customer-submitted payment that was not recorded before the agent became unavailable. Review the transfer before crediting the wallet.`,
      })),
      {
        userId: deposit.userId,
        title: "Deposit requires admin review",
        message: "Your payment is under admin review because the assigned collection agent became unavailable. It will not be credited until the transfer is verified.",
      },
    ], { session });
  }
  return deposits.length;
}

async function sendTelegramAlert(userIds, message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !userIds.length) return;
  const recipients = await User.find({
    _id: { $in: userIds },
    telegramConnectedAt: { $exists: true },
  }).select("+telegramId").lean();
  for (const recipient of recipients) {
    if (!recipient.telegramId) continue;
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: recipient.telegramId, text: message }),
        },
      );
      if (!response.ok) {
        console.error("Agent Telegram alert failed:", response.status);
      }
    } catch (error) {
      console.error("Agent Telegram alert request failed:", error.name);
    }
  }
}

module.exports = {
  cancelUnpaidReservations,
  flagSubmittedDepositsForAdmin,
  reassignCustomers,
  sendTelegramAlert,
};
