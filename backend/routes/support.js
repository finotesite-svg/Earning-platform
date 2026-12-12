const express = require("express");
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const router = express.Router();
const SupportTicket = require("../models/SupportTicket");
const Notification = require("../models/Notification");
const ProductOrder = require("../models/ProductOrder");
const User = require("../models/User");
const SystemSetting = require("../models/SystemSetting");
const AuditLog = require("../models/AuditLog");
const withMongoTransaction = require("../utils/withMongoTransaction");
const authMiddleware = require("../middleware/authMiddleware");
const {
  getCoolingUntil,
  getTelegramBotUsername,
  hashCredential,
  isTelegramConfigured,
  sendTelegramMessage,
} = require("../services/telegramBot");

router.use(authMiddleware);

async function createTelegramLink(req, res, purpose) {
  try {
    if (!isTelegramConfigured()) {
      return res.status(503).json({ message: "Telegram is not configured." });
    }
    const [botUsername, settings] = await Promise.all([
      getTelegramBotUsername(),
      SystemSetting.findOne({ key: "platform" }).select("telegramLinkExpiryMinutes"),
    ]);
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.now() + (settings?.telegramLinkExpiryMinutes ?? 10) * 60 * 1000,
    );
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      {
        $set: {
          telegramLinkTokenHash: hashCredential(token),
          telegramLinkExpiresAt: expiresAt,
          telegramLinkPurpose: purpose,
        },
      },
      { new: true },
    ).select("_id");
    if (!user) return res.status(404).json({ message: "User not found." });

    await AuditLog.create({
      actorId: req.user.userId,
      action: "telegram_link_requested",
      targetType: "User",
      targetId: user._id,
      details: { purpose, expiresAt },
    });
    res.json({
      linkUrl: `https://t.me/${botUsername}?start=${token}`,
      expiresAt,
    });
  } catch (error) {
    console.error("Telegram link creation error:", error.name || "Error");
    res.status(error.statusCode || 500).json({
      message: error.statusCode === 503
        ? "Telegram is not configured."
        : "Unable to create a Telegram link.",
    });
  }
}

router.get("/telegram/status", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId)
      .select("telegramUsername telegramConnectedAt telegramVerifiedAt supportAgentId")
      .populate("supportAgentId", "name phone telegramUsername");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({
      configured: isTelegramConfigured(),
      telegram: {
        connected: Boolean(user.telegramConnectedAt),
        verified: Boolean(user.telegramVerifiedAt),
        username: user.telegramUsername || "",
        connectedAt: user.telegramConnectedAt || null,
        verifiedAt: user.telegramVerifiedAt || null,
      },
      agent: user.supportAgentId ? {
        id: user.supportAgentId._id,
        name: user.supportAgentId.name,
        phone: user.supportAgentId.phone,
        telegramUsername: user.supportAgentId.telegramUsername || "",
      } : null,
    });
  } catch (error) {
    console.error("Telegram support status error:", error);
    res.status(500).json({ message: "Unable to load Telegram support status." });
  }
});

router.post("/telegram/link", (req, res) => createTelegramLink(req, res, "support"));

router.post("/telegram/verification-link", (req, res) =>
  createTelegramLink(req, res, "verification"),
);

router.post("/telegram/unlink", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(
      "+telegramId telegramUsername telegramConnectedAt telegramVerifiedAt",
    );
    if (!user) return res.status(404).json({ message: "User not found." });
    if (!user.telegramId) {
      return res.status(409).json({ message: "No Telegram account is linked." });
    }

    const [settings] = await Promise.all([
      SystemSetting.findOne({ key: "platform" }).select("withdrawalCoolingHours"),
    ]);
    const now = new Date();
    const coolingHours = settings?.withdrawalCoolingHours ?? 24;
    const update = {
      $set: {
        isVerified: false,
        withdrawalCoolingUntil: getCoolingUntil(
          now,
          coolingHours,
          user.withdrawalCoolingUntil,
        ),
      },
      $unset: {
        telegramId: 1,
        telegramUsername: 1,
        telegramConnectedAt: 1,
        telegramVerifiedAt: 1,
        telegramVerificationChallengeExpiresAt: 1,
        telegramLinkTokenHash: 1,
        telegramLinkExpiresAt: 1,
        telegramLinkPurpose: 1,
      },
    };
    const updated = await User.findOneAndUpdate(
      { _id: user._id, telegramId: user.telegramId },
      update,
      { new: true },
    ).select("_id");
    if (!updated) return res.status(409).json({ message: "Telegram account changed. Try again." });

    await Promise.all([
      AuditLog.create({
        actorId: req.user.userId,
        action: "telegram_unlinked",
        targetType: "User",
        targetId: user._id,
        details: { withdrawalCoolingUntil: update.$set.withdrawalCoolingUntil },
      }),
      Notification.create({
        userId: user._id,
        title: "Telegram disconnected",
        message: "Your Telegram account was disconnected. Withdrawals are temporarily on hold.",
      }),
    ]);
    try {
      await sendTelegramMessage(
        user.telegramId,
        "Your Telegram account was disconnected from your platform account.",
      );
    } catch (error) {
      console.error("Telegram unlink notification failed:", error.name || "Error");
    }
    res.json({
      message: "Telegram account disconnected.",
      withdrawalCoolingUntil: update.$set.withdrawalCoolingUntil,
    });
  } catch (error) {
    console.error("Telegram unlink error:", error.name || "Error");
    res.status(500).json({ message: "Unable to disconnect Telegram." });
  }
});

router.get("/config", async (_req, res) => {
  try {
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("supportFirstReplyMinutes supportResolveHours supportTicketCategories supportCannedReplies")
      .lean();
    res.json({
      firstReplyMinutes: settings?.supportFirstReplyMinutes || 60,
      resolveHours: settings?.supportResolveHours || 24,
      categories: (settings?.supportTicketCategories || []).filter((item) => item.isActive !== false),
      cannedReplies: settings?.supportCannedReplies || [],
    });
  } catch (error) {
    console.error("Support config error:", error);
    res.status(500).json({ message: "Unable to load support configuration." });
  }
});

router.get("/tickets", async (req, res) => {
  try {
    const tickets = await SupportTicket.find({ userId: req.user.userId })
      .populate("orderId", "orderId")
      .populate("assignedAgentId", "name phone telegramUsername")
      .sort({ createdAt: -1 });
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ message: "Unable to load support tickets." });
  }
});

router.post("/tickets", async (req, res) => {
  try {
    const { subject, message, orderId, category } = req.body;
    if (
      typeof subject !== "string" ||
      typeof message !== "string" ||
      !subject.trim() ||
      !message.trim() ||
      subject.trim().length > 160 ||
      message.trim().length > 4000
    ) {
      return res.status(400).json({ message: "Enter a subject (up to 160 characters) and message (up to 4,000 characters)." });
    }
    let relatedOrderId;
    if (orderId) {
      if (!mongoose.isValidObjectId(orderId)) {
        return res.status(400).json({ message: "Invalid order identifier." });
      }
      const order = await ProductOrder.findOne({ _id: orderId, userId: req.user.userId }).select("_id");
      if (!order) return res.status(404).json({ message: "Order not found." });
      relatedOrderId = order._id;
    }
    const ticket = await withMongoTransaction(async (session) => {
      const user = await User.findById(req.user.userId)
        .select("supportAgentId")
        .session(session);
      const settings = await SystemSetting.findOne({ key: "platform" })
        .select("supportFirstReplyMinutes supportResolveHours supportTicketCategories agentMaxCustomersPerAgent")
        .session(session);
      const firstReplyMinutes = settings?.supportFirstReplyMinutes || 60;
      const resolveHours = settings?.supportResolveHours || 24;
      const now = new Date();
      let assignedAgentId = user?.supportAgentId || null;
      if (!assignedAgentId) {
        const maxCustomers = settings?.agentMaxCustomersPerAgent || 0;
        const candidates = await User.find({
          role: "support_agent",
          isActive: true,
          "agentProfile.status": "active",
          "collectionAccount.status": "Approved",
        }).select("_id").session(session).lean();
        const workloadRows = candidates.length
          ? await User.aggregate([
              { $match: { role: "user", supportAgentId: { $in: candidates.map((item) => item._id) } } },
              { $group: { _id: "$supportAgentId", count: { $sum: 1 } } },
            ]).session(session)
          : [];
        const workloads = new Map(workloadRows.map((row) => [String(row._id), row.count]));
        const available = candidates
          .filter((candidate) => !maxCustomers ||
            (workloads.get(String(candidate._id)) || 0) < maxCustomers)
          .sort((left, right) =>
            (workloads.get(String(left._id)) || 0) -
              (workloads.get(String(right._id)) || 0) ||
            String(left._id).localeCompare(String(right._id)));
        if (available[0]) {
          assignedAgentId = available[0]._id;
          await User.updateOne(
            { _id: req.user.userId, role: "user" },
            { $set: { supportAgentId: assignedAgentId } },
            { session },
          );
        }
      }
      const cleanCategory = typeof category === "string" ? category.trim().slice(0, 80) : "";
      const allowedCategories = (settings?.supportTicketCategories || [])
        .filter((item) => item.isActive !== false)
        .map((item) => item.name);
      const normalizedCategory = cleanCategory &&
        (!allowedCategories.length || allowedCategories.includes(cleanCategory))
        ? cleanCategory
        : "General";
      const [created] = await SupportTicket.create([{
        userId: req.user.userId,
        assignedAgentId,
        subject: subject.trim(),
        message: message.trim(),
        category: normalizedCategory,
        firstReplyDueAt: new Date(now.getTime() + firstReplyMinutes * 60 * 1000),
        resolveDueAt: new Date(now.getTime() + resolveHours * 60 * 60 * 1000),
        messages: [{
          senderId: req.user.userId,
          senderRole: "user",
          message: message.trim(),
        }],
        orderId: relatedOrderId,
      }], { session });
      return created;
    });
    res.status(201).json({ message: "Support ticket submitted.", ticket });
  } catch (error) {
    res.status(500).json({ message: "Unable to submit support ticket." });
  }
});

router.get("/notifications", async (req, res) => {
  try {
    const notifications = await Notification.find({
      userId: req.user.userId,
    }).sort({ createdAt: -1 });
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ message: "Unable to load notifications." });
  }
});

router.patch("/notifications/:id/read", async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.userId },
      { $set: { isRead: true } },
      { new: true },
    );
    if (!notification) {
      return res.status(404).json({ message: "Notification not found." });
    }
    res.json(notification);
  } catch (error) {
    res.status(500).json({ message: "Unable to update notification." });
  }
});

router.patch("/notifications/read-all", async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { userId: req.user.userId, isRead: false },
      { $set: { isRead: true } },
    );
    res.json({
      message: "All notifications marked as read.",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: "Unable to update notifications." });
  }
});

router.delete("/notifications/:id", async (req, res) => {
  try {
    const notification = await Notification.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.userId,
    });
    if (!notification) {
      return res.status(404).json({ message: "Notification not found." });
    }
    res.json({ message: "Notification deleted." });
  } catch (error) {
    res.status(500).json({ message: "Unable to delete notification." });
  }
});

router.get("/notifications/unread-count", async (req, res) => {
  try {
    const count = await Notification.countDocuments({
      userId: req.user.userId,
      isRead: false,
    });
    res.json({ count });
  } catch (error) {
    res.status(500).json({ message: "Unable to count notifications." });
  }
});

module.exports = router;
