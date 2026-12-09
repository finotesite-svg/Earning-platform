const express = require("express");
const mongoose = require("mongoose");
const AgentSettlement = require("../models/AgentSettlement");
const AuditLog = require("../models/AuditLog");
const DepositRequest = require("../models/DepositRequest");
const Notification = require("../models/Notification");
const PaymentEvent = require("../models/PaymentEvent");
const SupportTicket = require("../models/SupportTicket");
const User = require("../models/User");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");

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
      { $set: { status } },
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

router.put("/collection-account", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const { method, accountNumber, accountName } = req.body;
    const cleanNumber = typeof accountNumber === "string" ? accountNumber.trim() : "";
    const cleanName = typeof accountName === "string" ? accountName.trim() : "";
    if (!["telebirr", "bank"].includes(method) || !cleanNumber || cleanNumber.length > 64 || !cleanName || cleanName.length > 120) {
      return res.status(400).json({ message: "Provide a valid Telebirr or bank account number and account owner name." });
    }
    const pendingDeposits = await DepositRequest.countDocuments({
      collectionAgentId: req.user.userId,
      status: "Pending",
    });
    if (pendingDeposits) {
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
    const deposits = await DepositRequest.find({
      collectionAgentId: req.user.userId,
      status: "Pending",
    })
      .populate("userId", "name phone")
      .populate("settlementId", "status transferReference")
      .sort({ createdAt: -1 });
    res.json(deposits);
  } catch (error) {
    console.error("Agent deposit list error:", error);
    res.status(500).json({ message: "Unable to load assigned deposit orders." });
  }
});

router.patch("/deposits/:id/collect", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const { amount, reference, evidence } = req.body;
    const receivedAmount = Number(amount);
    const cleanReference = typeof reference === "string" ? reference.trim() : "";
    if (!Number.isFinite(receivedAmount) || receivedAmount <= 0 ||
      !cleanReference || cleanReference.length > 120 || !validReceipt(evidence)) {
      return res.status(400).json({
        message: "Enter the collected amount and transfer reference, and attach valid receipt evidence (image or PDF, up to 1 MB).",
      });
    }
    const deposit = await withMongoTransaction(async (session) => {
      const updated = await DepositRequest.findOneAndUpdate(
        {
          _id: req.params.id,
          collectionAgentId: req.user.userId,
          status: "Pending",
          collectionStatus: "Awaiting Collection",
          amount: receivedAmount,
        },
        {
          $set: {
            collectionStatus: "Collected",
            collectionReference: cleanReference,
            normalizedCollectionReference: cleanReference.toUpperCase(),
            collectionEvidence: evidence,
            collectionReceivedAt: new Date(),
          },
        },
        { new: true, session },
      );
      if (!updated) {
        const error = new Error("Deposit is not assigned to you, is no longer awaiting collection, or the received amount does not match.");
        error.statusCode = 409;
        throw error;
      }
      await AuditLog.create([{
        actorId: req.user.userId,
        action: "agent_deposit_collected",
        targetType: "DepositRequest",
        targetId: updated._id,
        details: { amount: updated.amount, reference: cleanReference },
      }], { session });
      return updated;
    });
    res.json({ message: "Collection recorded. Include this deposit in a settlement.", deposit });
  } catch (error) {
    console.error("Agent deposit collection error:", error);
    if (error.code === 11000) {
      return res.status(409).json({ message: "This collection reference has already been recorded." });
    }
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to record the collection.",
    });
  }
});

router.get("/settlements", authorizeRoles("support_agent"), async (req, res) => {
  try {
    const settlements = await AgentSettlement.find({ agentId: req.user.userId })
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

router.post("/settlements", authorizeRoles("support_agent"), async (req, res) => {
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
      const totalMinor = deposits.reduce((sum, deposit) => sum + Math.round(deposit.amount * 100), 0);
      const [created] = await AgentSettlement.create([{
        agentId: req.user.userId,
        depositRequestIds: deposits.map((deposit) => deposit._id),
        amount: totalMinor / 100,
        transferReference: cleanReference,
        normalizedTransferReference: cleanReference.toUpperCase(),
        transferEvidence,
      }], { session });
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
    res.status(201).json({ message: "Settlement submitted for finance verification.", settlement });
  } catch (error) {
    console.error("Agent settlement submission error:", error);
    if (error.code === 11000) {
      return res.status(409).json({ message: "This settlement transfer reference has already been submitted." });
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

router.patch("/withdrawals/:id/payout", authorizeRoles("finance_operator"), async (req, res) => {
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
