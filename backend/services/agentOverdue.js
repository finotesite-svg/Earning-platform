const AuditLog = require("../models/AuditLog");
const DepositRequest = require("../models/DepositRequest");
const Notification = require("../models/Notification");
const SystemSetting = require("../models/SystemSetting");
const User = require("../models/User");
const withMongoTransaction = require("../utils/withMongoTransaction");
const {
  cancelUnpaidReservations,
  flagSubmittedDepositsForAdmin,
  reassignCustomers,
  sendTelegramAlert,
} = require("./agentLifecycle");

async function processOverdueCollections(batchSize = 100, now = new Date()) {
  const overdueItems = await DepositRequest.find({
    status: "Pending",
    collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
    dueAt: { $lte: now },
    overdueFlaggedAt: { $exists: false },
  })
    .select("_id orderId userId collectionAgentId dueAt")
    .sort({ dueAt: 1, _id: 1 })
    .limit(batchSize)
    .lean();
  let processed = 0;

  for (const item of overdueItems) {
    const result = await withMongoTransaction(async (session) => {
      const flagged = await DepositRequest.findOneAndUpdate(
        {
          _id: item._id,
          status: "Pending",
          collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
          dueAt: { $lte: now },
          overdueFlaggedAt: { $exists: false },
        },
        { $set: { overdueFlaggedAt: now } },
        { new: true, session },
      ).select("_id orderId collectionAgentId dueAt");
      if (!flagged) return null;

      const agent = await User.findOneAndUpdate(
        { _id: flagged.collectionAgentId, role: "support_agent" },
        { $inc: { "agentProfile.overdueWarningCount": 1 } },
        { new: true, session },
      ).select("name phone isActive agentProfile");
      if (!agent) {
        throw new Error(`Overdue collection ${flagged._id} has no valid support agent.`);
      }

      const settings = await SystemSetting.findOne({ key: "platform" })
        .select("agentSuspensionWarningThreshold")
        .session(session);
      const warningThreshold = settings?.agentSuspensionWarningThreshold;
      const shouldSuspend = Number.isSafeInteger(warningThreshold) &&
        warningThreshold > 0 &&
        agent.agentProfile.overdueWarningCount >= warningThreshold &&
        agent.agentProfile.status !== "suspended";
      const admins = await User.find({ role: "admin", isActive: true })
        .select("_id")
        .session(session)
        .lean();

      await AuditLog.create([{
        action: "agent_collection_overdue",
        targetType: "DepositRequest",
        targetId: flagged._id,
        details: {
          agentId: agent._id,
          dueAt: flagged.dueAt,
          warningCount: agent.agentProfile.overdueWarningCount,
          warningThreshold: warningThreshold || null,
        },
      }], { session });

      if (shouldSuspend) {
        const suspensionReason =
          `Automatically suspended after ${agent.agentProfile.overdueWarningCount} overdue collection warnings.`;
        agent.agentProfile.status = "suspended";
        agent.agentProfile.suspendedAt = now;
        agent.agentProfile.suspensionReason = suspensionReason;
        await agent.save({ session });
        await flagSubmittedDepositsForAdmin(
          agent._id,
          session,
          null,
          suspensionReason,
        );
        await cancelUnpaidReservations(
          agent._id,
          session,
          null,
          "Agent automatically suspended for overdue collections",
        );
        await reassignCustomers(
          agent._id,
          session,
          null,
          "Agent automatically suspended for overdue collections",
        );
        await AuditLog.create([{
          action: "agent_auto_suspension",
          targetType: "User",
          targetId: agent._id,
          details: {
            reason: suspensionReason,
            warningCount: agent.agentProfile.overdueWarningCount,
            warningThreshold,
          },
        }], { session });
      }

      const message =
        `Agent ${agent.name} has an overdue collection (${flagged.orderId}); ` +
        `warning ${agent.agentProfile.overdueWarningCount}` +
        (shouldSuspend ? " and was automatically suspended." : ".");
      const notifications = admins.map((admin) => ({
        userId: admin._id,
        title: shouldSuspend ? "Support agent automatically suspended" : "Overdue agent collection",
        message,
      }));
      notifications.push({
        userId: agent._id,
        title: shouldSuspend ? "Agent account suspended" : "Overdue collection warning",
        message: shouldSuspend
          ? "Your account was suspended after repeated overdue collections. Contact an administrator."
          : "A collection is overdue. Settle your pending collections before recording more.",
      });
      await Notification.create(notifications, { session });

      return {
        agentId: agent._id,
        adminIds: admins.map((admin) => admin._id),
        orderId: flagged.orderId,
        warningCount: agent.agentProfile.overdueWarningCount,
        shouldSuspend,
      };
    });

    if (result) {
      processed += 1;
      const recipients = [result.agentId, ...result.adminIds];
      await sendTelegramAlert(
        recipients,
        result.shouldSuspend
          ? `Support agent ${result.agentId} was suspended after repeated overdue collections.`
          : `Support agent ${result.agentId} has an overdue collection (${result.orderId}).`,
      );
    }
  }

  return processed;
}

module.exports = { processOverdueCollections };
