const AuditLog = require("../models/AuditLog");
const Notification = require("../models/Notification");
const SupportTicket = require("../models/SupportTicket");
const User = require("../models/User");
const withMongoTransaction = require("../utils/withMongoTransaction");
const { sendTelegramAlert } = require("./agentLifecycle");

async function processSupportTicketSla(batchSize = 100, now = new Date()) {
  const tickets = await SupportTicket.find({
    status: { $ne: "Resolved" },
    $or: [
      { firstReplyAt: { $exists: false }, firstReplyDueAt: { $lte: now } },
      { resolveDueAt: { $lte: now } },
    ],
  })
    .select("_id userId assignedAgentId subject status firstReplyAt firstReplyDueAt resolveDueAt overdueFlag escalatedAt")
    .sort({ resolveDueAt: 1, createdAt: 1 })
    .limit(batchSize);

  let escalated = 0;
  for (const ticket of tickets) {
    const result = await withMongoTransaction(async (session) => {
      const overdue = await SupportTicket.findOne({
        _id: ticket._id,
        status: { $ne: "Resolved" },
        overdueFlag: { $ne: true },
      }).session(session);
      if (!overdue) return null;
      const admin = await User.findOne({ role: "admin", isActive: true })
        .select("_id")
        .sort({ createdAt: 1 })
        .session(session);
      if (!admin) return null;
      overdue.overdueFlag = true;
      overdue.overdueAt = now;
      overdue.escalatedAt = now;
      overdue.escalatedToUserId = admin._id;
      await overdue.save({ session });
      await AuditLog.create([{
        actorId: null,
        action: "support_ticket_sla_escalation",
        targetType: "SupportTicket",
        targetId: overdue._id,
        details: {
          assignedAgentId: overdue.assignedAgentId,
          escalatedToUserId: admin._id,
          firstReplyDueAt: overdue.firstReplyDueAt,
          resolveDueAt: overdue.resolveDueAt,
        },
      }], { session });
      await Notification.create([
        {
          userId: admin._id,
          title: "Support ticket SLA overdue",
          message: `Ticket "${overdue.subject}" exceeded its configured support SLA and was escalated.`,
        },
        ...(overdue.assignedAgentId ? [{
          userId: overdue.assignedAgentId,
          title: "Support ticket SLA overdue",
          message: `Ticket "${overdue.subject}" is overdue. An administrator has been notified.`,
        }] : []),
      ], { session });
      return { adminId: admin._id, agentId: overdue.assignedAgentId };
    });
    if (result) {
      escalated += 1;
      await sendTelegramAlert(
        [result.adminId, result.agentId].filter(Boolean),
        `Support ticket SLA overdue: ${ticket.subject}`,
      );
    }
  }
  return escalated;
}

module.exports = { processSupportTicketSla };
