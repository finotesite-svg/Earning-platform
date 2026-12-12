const express = require("express");
const mongoose = require("mongoose");
const AgentSettlement = require("../models/AgentSettlement");
const PaymentReservation = require("../models/PaymentReservation");
const AuditLog = require("../models/AuditLog");
const DepositRequest = require("../models/DepositRequest");
const Notification = require("../models/Notification");
const PaymentEvent = require("../models/PaymentEvent");
const SupportTicket = require("../models/SupportTicket");
const User = require("../models/User");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const LedgerEntry = require("../models/LedgerEntry");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");
const validateBody = require("../middleware/validateBody");
const { financialSchemas } = require("../validation/requestSchemas");
const { toMinorUnits } = require("../services/agentCapacity");
const {
  deleteEvidence,
  readEvidence,
  registerReceiptFingerprint,
  streamEvidence,
  storeEvidence,
} = require("../services/receiptEvidence");

const router = express.Router();
const receiptPattern = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,[a-z0-9+/]+=*$/i;

function validReceipt(value) {
  return typeof value === "string" &&
    value.length <= 1400000 &&
    receiptPattern.test(value);
}

router.use(authMiddleware);

router.get("/support/tickets", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const tickets = await SupportTicket.find({ assignedAgentId: req.user.userId })
      .populate("userId", "name phone telegramUsername")
      .populate("orderId", "orderId items.name")
      .sort({ status: 1, createdAt: -1 });
    res.json(tickets);
  } catch (error) {
    console.error("Agent ticket list error:", error);
    res.status(500).json({ message: "Unable to load assigned support tickets." });
  }
});

router.patch("/support/tickets/:id/reply", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const reply = typeof req.body.reply === "string" ? req.body.reply.trim() : "";
    if (!reply || reply.length > 4000) {
      return res.status(400).json({ message: "Enter a reply of up to 4,000 characters." });
    }
    const ticket = await SupportTicket.findOne({
      _id: req.params.id,
      assignedAgentId: req.user.userId,
    });
    if (!ticket) return res.status(404).json({ message: "Assigned support ticket not found." });
    ticket.adminReply = reply;
    ticket.repliedBy = req.user.userId;
    ticket.firstReplyAt = ticket.firstReplyAt || new Date();
    ticket.messages.push({
      senderId: req.user.userId,
      senderRole: "support_agent",
      message: reply,
    });
    await ticket.save();
    await Notification.create({
      userId: ticket.userId,
      title: "Support ticket update",
      message: `Your support agent replied: ${reply.slice(0, 100)}${reply.length > 100 ? "..." : ""}`,
    });
    await AuditLog.create({
      actorId: req.user.userId,
      action: "support_agent_ticket_reply",
      targetType: "SupportTicket",
      targetId: ticket._id,
      details: { assignedAgentId: req.user.userId },
    });
    await ticket.populate([
      { path: "userId", select: "name phone telegramUsername" },
      { path: "orderId", select: "orderId items.name" },
    ]);
    res.json({ message: "Reply sent.", ticket });
  } catch (error) {
    console.error("Agent ticket reply error:", error);
    res.status(500).json({ message: "Unable to send the support reply." });
  }
});

router.patch("/support/tickets/:id/status", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const statusMap = {
      open: "Pending",
      "in-progress": "In Progress",
      resolved: "Resolved",
    };
    const status = statusMap[req.body.status];
    if (!status) {
      return res.status(400).json({ message: "Choose open, in-progress, or resolved." });
    }
    const ticket = await SupportTicket.findOneAndUpdate(
      { _id: req.params.id, assignedAgentId: req.user.userId },
      {
        $set: {
          status,
          ...(status === "Resolved"
            ? { resolvedAt: new Date(), overdueFlag: false }
            : {}),
        },
      },
      { new: true, runValidators: true },
    ).populate("userId", "name phone telegramUsername");
    if (!ticket) return res.status(404).json({ message: "Assigned support ticket not found." });
    await AuditLog.create({
      actorId: req.user.userId,
      action: "support_agent_ticket_status",
      targetType: "SupportTicket",
      targetId: ticket._id,
      details: { status },
    });
    res.json({ message: "Ticket status updated.", ticket });
  } catch (error) {
    console.error("Agent ticket status error:", error);
    res.status(500).json({ message: "Unable to update the ticket status." });
  }
});

router.get("/collection-account", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("collectionAccount");
    if (!user) return res.status(404).json({ message: "Agent not found." });
    res.json(user.collectionAccount || null);
  } catch (error) {
    console.error("Agent collection account read error:", error);
    res.status(500).json({ message: "Unable to load the collection account." });
  }
});

router.get("/capacity", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const user = await User.findOne({
      _id: req.user.userId,
      role: "support_agent",
    }).select("isActive agentProfile");
    if (!user) return res.status(404).json({ message: "Support agent not found." });
    const oldestCollection = await DepositRequest.findOne({
      collectionAgentId: req.user.userId,
      status: "Pending",
      collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
      dueAt: { $exists: true },
    }).select("dueAt").sort({ dueAt: 1 }).lean();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const [todayCollections, pendingVerifications, feeTotals] = await Promise.all([
      DepositRequest.countDocuments({
        collectionAgentId: req.user.userId,
        collectionStatus: { $in: ["Collected", "Submitted for Settlement", "Settled"] },
        collectionReceivedAt: { $gte: startOfToday },
      }),
      AgentSettlement.countDocuments({
        agentId: req.user.userId,
        status: "Submitted",
      }),
      LedgerEntry.aggregate([
        { $match: { userId: user._id, type: { $in: ["agent_fee", "agent_fee_reversal"] } } },
        {
          $group: {
            _id: null,
            feesMinor: {
              $sum: { $multiply: ["$amount", 100] },
            },
          },
        },
      ]),
    ]);
    res.json({
      isActive: user.isActive,
      profile: user.agentProfile,
      oldestDueAt: oldestCollection?.dueAt || null,
      todayCollections,
      pendingVerifications,
      feesEarnedMinor: Number.isSafeInteger(feeTotals[0]?.feesMinor)
        ? feeTotals[0].feesMinor
        : 0,
    });
  } catch (error) {
    console.error("Agent capacity read error:", error);
    res.status(500).json({ message: "Unable to load agent capacity." });
  }
});

router.put("/collection-account", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const { method, accountNumber, accountName } = req.body;
    const cleanNumber = typeof accountNumber === "string" ? accountNumber.trim() : "";
    const cleanName = typeof accountName === "string" ? accountName.trim() : "";
    if (!["telebirr", "bank"].includes(method) || !cleanNumber || cleanNumber.length > 64 || !cleanName || cleanName.length > 120) {
      return res.status(400).json({ message: "Provide a valid Telebirr or bank account number and account owner name." });
    }
    const [pendingDeposits, pendingReservations] = await Promise.all([
      DepositRequest.countDocuments({
        collectionAgentId: req.user.userId,
        status: "Pending",
      }),
      PaymentReservation.countDocuments({
        agentId: req.user.userId,
        status: { $in: ["Reserved", "PaymentSubmitted"] },
      }),
    ]);
    if (pendingDeposits || pendingReservations) {
      return res.status(409).json({
        message: "Finish assigned deposit orders before changing your collection account.",
      });
    }
    const user = await User.findOneAndUpdate(
      { _id: req.user.userId, role: "support_agent" },
      {
        $set: {
          collectionAccount: {
            method,
            accountNumber: cleanNumber,
            accountName: cleanName,
            status: "Pending",
          },
        },
      },
      { new: true, runValidators: true },
    ).select("collectionAccount");
    if (!user) return res.status(404).json({ message: "Support agent not found." });
    await AuditLog.create({
      actorId: req.user.userId,
      action: "agent_collection_account_submitted",
      targetType: "User",
      targetId: req.user.userId,
      details: { method, status: "Pending" },
    });
    res.json({ message: "Collection account submitted for admin approval.", collectionAccount: user.collectionAccount });
  } catch (error) {
    console.error("Agent collection account submission error:", error);
    res.status(500).json({ message: "Unable to submit the collection account." });
  }
});

router.get("/deposits", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const filter = {
      collectionAgentId: req.user.userId,
      status: "Pending",
    };
    const [deposits, total] = await Promise.all([
      DepositRequest.find(filter)
        .select("orderId amount amountMinor userId reference collectionStatus collectionReference collectionReceivedAt dueAt settlementId createdAt")
        .populate("userId", "name phone")
        .populate("settlementId", "status transferReference")
        .sort({ dueAt: 1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      DepositRequest.countDocuments(filter),
    ]);
    res.json({
      deposits,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    console.error("Agent deposit list error:", error);
    res.status(500).json({ message: "Unable to load assigned deposit orders." });
  }
});

router.get("/deposits/:id/evidence/:kind", authorizeRoles("support_agent"), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) ||
      !["payment", "collection"].includes(req.params.kind)) {
      return res.status(400).json({ message: "Invalid deposit evidence request." });
    }
    const prefix = req.params.kind === "payment" ? "payment" : "collection";
    const evidenceField = `${prefix}Evidence`;
    const keyField = `${prefix}EvidenceStorageKey`;
    const contentTypeField = `${prefix}EvidenceContentType`;
    const deposit = await DepositRequest.findOne({
      _id: req.params.id,
      collectionAgentId: req.user.userId,
    }).select(`${evidenceField} ${keyField} ${contentTypeField}`).lean();
    if (!deposit) return res.status(404).json({ message: "Deposit not found." });
    const evidence = await readEvidence({
      key: deposit[keyField],
      legacyDataUri: deposit[evidenceField],
      contentType: deposit[contentTypeField],
    });
    return streamEvidence(res, evidence);
  } catch (error) {
    console.error("Agent deposit evidence error:", error.name);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to load deposit evidence.",
    });
  }
});

router.patch(
  "/deposits/:id/collect",
  authorizeRoles("support_agent"),
  validateBody(financialSchemas.agentCollection),
  async (req, res) => {
  let evidenceAsset;
  let evidenceCommitted = false;
  try {
    const { amount, reference, evidence } = req.body;
    const receivedAmountMinor = toMinorUnits(amount);
    const cleanReference = typeof reference === "string" ? reference.trim() : "";
    if (!receivedAmountMinor || receivedAmountMinor <= 0 ||
      Math.abs(Number(amount) - receivedAmountMinor / 100) > 0.0000001 ||
      !cleanReference || cleanReference.length > 120 || !validReceipt(evidence)) {
      return res.status(400).json({
        message: "Enter the collected amount and transfer reference, and attach valid receipt evidence (image or PDF, up to 1 MB).",
      });
    }
    evidenceAsset = await storeEvidence(evidence, "agent-collection");
    const deposit = await withMongoTransaction(async (session) => {
      const current = await DepositRequest.findOne({
        _id: req.params.id,
        collectionAgentId: req.user.userId,
        status: "Pending",
        collectionStatus: "Awaiting Collection",
        amountMinor: receivedAmountMinor,
      }).session(session);
      if (!current || !current.paymentReservationId) {
        const error = new Error("This deposit is not assigned to you or no longer has a valid payment reservation.");
        error.statusCode = 409;
        throw error;
      }

      const overdue = await DepositRequest.exists({
        collectionAgentId: req.user.userId,
        status: "Pending",
        collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
        dueAt: { $lte: new Date() },
        _id: { $ne: current._id },
      }).session(session);
      if (overdue) {
        const error = new Error("Settle your pending collections first.");
        error.statusCode = 409;
        throw error;
      }

      const agent = await User.findOneAndUpdate(
        {
          _id: req.user.userId,
          role: "support_agent",
          isActive: true,
          "collectionAccount.status": "Approved",
          "agentProfile.status": "active",
          "agentProfile.pendingAmountMinor": { $gte: receivedAmountMinor },
          $expr: {
            $lte: [
              {
                $add: [
                  "$agentProfile.unsettledAmountMinor",
                  receivedAmountMinor,
                ],
              },
              "$agentProfile.maxUnsettledAmountMinor",
            ],
          },
        },
        {
          $inc: {
            "agentProfile.pendingAmountMinor": -receivedAmountMinor,
            "agentProfile.unsettledAmountMinor": receivedAmountMinor,
          },
        },
        { new: true, session },
      ).select("agentProfile.settleWithinHours");
      if (!agent) {
        const error = new Error("Agent is inactive, suspended, or the collection exceeds available capacity.");
        error.statusCode = 409;
        throw error;
      }

      const reservation = await PaymentReservation.findOneAndUpdate(
        {
          _id: current.paymentReservationId,
          agentId: req.user.userId,
          status: "PaymentSubmitted",
          depositRequestId: current._id,
          amountMinor: receivedAmountMinor,
        },
        { $set: { status: "Collected" } },
        { new: true, session },
      );
      if (!reservation) {
        const error = new Error("The matching payment reservation was not found.");
        error.statusCode = 409;
        throw error;
      }

      const collectedAt = new Date();
      const dueAt = new Date(
        collectedAt.getTime() + agent.agentProfile.settleWithinHours * 60 * 60 * 1000,
      );
      const updated = await DepositRequest.findOneAndUpdate(
        {
          _id: req.params.id,
          collectionAgentId: req.user.userId,
          status: "Pending",
          collectionStatus: "Awaiting Collection",
          amountMinor: receivedAmountMinor,
        },
        {
          $set: {
            collectionStatus: "Collected",
            collectionReference: cleanReference,
            normalizedCollectionReference: cleanReference.toUpperCase(),
            collectionEvidenceUrl: evidenceAsset.url,
            collectionEvidenceStorageKey: evidenceAsset.key,
            collectionEvidenceContentType: evidenceAsset.contentType,
            collectionReceivedAt: collectedAt,
            dueAt,
          },
        },
        { new: true, session },
      );
      if (!updated) {
        const error = new Error("Deposit is not assigned to you, is no longer awaiting collection, or the received amount does not match.");
        error.statusCode = 409;
        throw error;
      }
      await registerReceiptFingerprint({
        hash: evidenceAsset.hash,
        recordType: "agent_collection",
        recordId: updated._id,
        agentId: req.user.userId,
        session,
      });
      await AuditLog.create([{
        actorId: req.user.userId,
        action: "agent_deposit_collected",
        targetType: "DepositRequest",
        targetId: updated._id,
        details: { amount: updated.amount, reference: cleanReference },
      }], { session });
      return updated;
    });
    evidenceCommitted = true;
    res.json({
      message: "Collection recorded. Include this deposit in a settlement.",
      deposit: {
        _id: deposit._id,
        orderId: deposit.orderId,
        amount: deposit.amount,
        amountMinor: deposit.amountMinor,
        collectionStatus: deposit.collectionStatus,
        collectionReference: deposit.collectionReference,
        collectionReceivedAt: deposit.collectionReceivedAt,
        dueAt: deposit.dueAt,
      },
    });
  } catch (error) {
    if (evidenceAsset && !evidenceCommitted) {
      try {
        await deleteEvidence(evidenceAsset.key);
      } catch (cleanupError) {
        console.error("Agent collection receipt cleanup failed:", cleanupError.name);
      }
    }
    console.error("Agent deposit collection error:", error.name);
    if (error.code === 11000) {
      return res.status(409).json({ message: "This collection reference or receipt image has already been recorded." });
    }
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to record the collection.",
    });
  }
});

router.get("/settlements", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const settlements = await AgentSettlement.find({ agentId: req.user.userId })
      .select("agentId amount amountMinor transferReference status submittedAt reviewedAt verificationNote officialAccountEvidenceChecked depositRequestIds")
      .populate({
        path: "depositRequestIds",
        select: "orderId amount userId collectionReference collectionStatus",
        populate: { path: "userId", select: "name phone" },
      })
      .sort({ createdAt: -1 });
    res.json(settlements);
  } catch (error) {
    console.error("Agent settlement list error:", error);
    res.status(500).json({ message: "Unable to load settlements." });
  }
});

router.post(
  "/settlements",
  authorizeRoles("support_agent"),
  validateBody(financialSchemas.agentSettlement),
  async (req, res) => {
  let evidenceAsset;
  let evidenceCommitted = false;
  try {
    const { depositIds, transferReference, transferEvidence } = req.body;
    if (!Array.isArray(depositIds) || !depositIds.length || depositIds.length > 50 ||
      depositIds.some((id) => !mongoose.isValidObjectId(id)) ||
      new Set(depositIds.map(String)).size !== depositIds.length) {
      return res.status(400).json({ message: "Select between 1 and 50 unique collected deposit orders." });
    }
    const cleanReference = typeof transferReference === "string" ? transferReference.trim() : "";
    if (!cleanReference || cleanReference.length > 120 || !validReceipt(transferEvidence)) {
      return res.status(400).json({ message: "Provide the official transfer reference and valid image or PDF settlement evidence." });
    }

    evidenceAsset = await storeEvidence(transferEvidence, "agent-settlement");
    const settlement = await withMongoTransaction(async (session) => {
      const deposits = await DepositRequest.find({
        _id: { $in: depositIds },
        collectionAgentId: req.user.userId,
        collectionStatus: "Collected",
        status: "Pending",
        settlementId: { $exists: false },
      }).session(session);
      if (deposits.length !== depositIds.length) {
        const error = new Error("One or more deposits are no longer available for settlement.");
        error.statusCode = 409;
        throw error;
      }
      const depositAmountsMinor = deposits.map(
        (deposit) => deposit.amountMinor || toMinorUnits(deposit.amount),
      );
      if (depositAmountsMinor.some((value) => !Number.isSafeInteger(value) || value <= 0)) {
        const error = new Error("One or more collected deposit amounts are invalid.");
        error.statusCode = 409;
        throw error;
      }
      const totalMinor = depositAmountsMinor.reduce((sum, value) => sum + value, 0);
      const [created] = await AgentSettlement.create([{
        agentId: req.user.userId,
        depositRequestIds: deposits.map((deposit) => deposit._id),
        amountMinor: totalMinor,
        amount: totalMinor / 100,
        transferReference: cleanReference,
        normalizedTransferReference: cleanReference.toUpperCase(),
        transferEvidenceUrl: evidenceAsset.url,
        transferEvidenceStorageKey: evidenceAsset.key,
        transferEvidenceContentType: evidenceAsset.contentType,
      }], { session });
      await registerReceiptFingerprint({
        hash: evidenceAsset.hash,
        recordType: "agent_settlement",
        recordId: created._id,
        agentId: req.user.userId,
        session,
      });
      const result = await DepositRequest.updateMany(
        {
          _id: { $in: deposits.map((deposit) => deposit._id) },
          collectionAgentId: req.user.userId,
          collectionStatus: "Collected",
          settlementId: { $exists: false },
        },
        {
          $set: {
            collectionStatus: "Submitted for Settlement",
            settlementId: created._id,
          },
        },
        { session },
      );
      if (result.modifiedCount !== deposits.length) {
        const error = new Error("The selected deposits changed while the settlement was being submitted.");
        error.statusCode = 409;
        throw error;
      }
      await AuditLog.create([{
        actorId: req.user.userId,
        action: "agent_settlement_submitted",
        targetType: "AgentSettlement",
        targetId: created._id,
        details: { amount: created.amount, depositCount: deposits.length },
      }], { session });
      return created;
    });
    evidenceCommitted = true;
    res.status(201).json({
      message: "Settlement submitted for finance verification.",
      settlement: {
        _id: settlement._id,
        amount: settlement.amount,
        amountMinor: settlement.amountMinor,
        transferReference: settlement.transferReference,
        status: settlement.status,
        submittedAt: settlement.submittedAt,
        depositRequestIds: settlement.depositRequestIds,
      },
    });
  } catch (error) {
    if (evidenceAsset && !evidenceCommitted) {
      try {
        await deleteEvidence(evidenceAsset.key);
      } catch (cleanupError) {
        console.error("Agent settlement receipt cleanup failed:", cleanupError.name);
      }
    }
    console.error("Agent settlement submission error:", error.name);
    if (error.code === 11000) {
      return res.status(409).json({ message: "This settlement reference or receipt image has already been submitted." });
    }
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to submit settlement.",
    });
  }
});

router.get("/withdrawals", authorizeRoles("finance_operator"), async (req, res) => {
  try {
    const withdrawals = await WithdrawalRequest.find({
      payoutOperatorId: req.user.userId,
      status: { $in: ["Processing", "Awaiting Verification"] },
    })
      .populate("userId", "name phone")
      .select("-payoutEvidence")
      .sort({ createdAt: -1 });
    res.json(withdrawals);
  } catch (error) {
    console.error("Finance operator withdrawal list error:", error);
    res.status(500).json({ message: "Unable to load assigned payouts." });
  }
});

router.patch(
  "/withdrawals/:id/payout",
  authorizeRoles("finance_operator"),
  validateBody(financialSchemas.payoutSubmission),
  async (req, res) => {
  try {
    const reference = typeof req.body.paymentReference === "string"
      ? req.body.paymentReference.trim()
      : "";
    const evidence = req.body.payoutEvidence;
    if (!reference || reference.length > 120 || !validReceipt(evidence)) {
      return res.status(400).json({ message: "Enter the transfer reference and attach valid payout evidence (image or PDF, up to 1 MB)." });
    }
    const withdrawal = await withMongoTransaction(async (session) => {
      const updated = await WithdrawalRequest.findOneAndUpdate(
        {
          _id: req.params.id,
          payoutOperatorId: req.user.userId,
          status: "Processing",
        },
        {
          $set: {
            status: "Awaiting Verification",
            paymentReference: reference,
            payoutEvidence: evidence,
            payoutSubmittedBy: req.user.userId,
            payoutSubmittedAt: new Date(),
          },
        },
        { new: true, session },
      );
      if (!updated) {
        const error = new Error("Payout is not assigned to you or is no longer awaiting payment.");
        error.statusCode = 409;
        throw error;
      }
      await PaymentEvent.create([{
        userId: updated.userId,
        withdrawalRequestId: updated._id,
        event: "payout_submitted",
        amount: updated.amount,
        metadata: { paymentReference: reference },
        processedBy: req.user.userId,
      }], { session });
      await AuditLog.create([{
        actorId: req.user.userId,
        action: "payout_evidence_submitted",
        targetType: "WithdrawalRequest",
        targetId: updated._id,
        details: { amount: updated.amount, paymentReference: reference },
      }], { session });
      return updated;
    });
    res.json({ message: "Payout evidence submitted for admin verification.", withdrawal });
  } catch (error) {
    console.error("Finance operator payout submission error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to submit payout evidence.",
    });
  }
});

module.exports = router;
