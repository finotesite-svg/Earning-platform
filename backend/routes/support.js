const express = require("express");
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const router = express.Router();
const SupportTicket = require("../models/SupportTicket");
const Notification = require("../models/Notification");
const ProductOrder = require("../models/ProductOrder");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");

router.use(authMiddleware);

router.get("/telegram/status", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId)
      .select("telegramUsername telegramConnectedAt supportAgentId")
      .populate("supportAgentId", "name phone telegramUsername collectionAccount");
    if (!user) return res.status(404).json({ message: "User not found." });
    const account = user.supportAgentId?.collectionAccount;
    res.json({
      configured: Boolean(
        process.env.TELEGRAM_BOT_USERNAME &&
        process.env.TELEGRAM_BOT_TOKEN &&
        process.env.TELEGRAM_WEBHOOK_SECRET
      ),
      telegram: {
        connected: Boolean(user.telegramConnectedAt),
        username: user.telegramUsername || "",
        connectedAt: user.telegramConnectedAt || null,
      },
      agent: user.supportAgentId ? {
        id: user.supportAgentId._id,
        name: user.supportAgentId.name,
        phone: user.supportAgentId.phone,
        telegramUsername: user.supportAgentId.telegramUsername || "",
        collectionAccount: account?.status === "Approved" ? {
          method: account.method,
          accountNumber: account.accountNumber,
          accountName: account.accountName,
        } : null,
      } : null,
    });
  } catch (error) {
    console.error("Telegram support status error:", error);
    res.status(500).json({ message: "Unable to load Telegram support status." });
  }
});

router.post("/telegram/link", async (req, res) => {
  try {
    const botUsername = process.env.TELEGRAM_BOT_USERNAME;
    if (
      !botUsername ||
      !process.env.TELEGRAM_BOT_TOKEN ||
      !process.env.TELEGRAM_WEBHOOK_SECRET ||
      !/^[A-Za-z0-9_]{5,32}$/.test(botUsername)
    ) {
      return res.status(503).json({ message: "Telegram linking is not configured." });
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      {
        $set: {
          telegramLinkTokenHash: crypto.createHash("sha256").update(token).digest("hex"),
          telegramLinkExpiresAt: expiresAt,
        },
      },
      { new: true },
    ).select("_id");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({
      linkUrl: `https://t.me/${botUsername}?start=${token}`,
      expiresAt,
    });
  } catch (error) {
    console.error("Telegram link creation error:", error);
    res.status(500).json({ message: "Unable to create a Telegram link." });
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
    const { subject, message, orderId } = req.body;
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
    const user = await User.findById(req.user.userId).select("supportAgentId");
    const ticket = await SupportTicket.create({
      userId: req.user.userId,
      assignedAgentId: user?.supportAgentId,
      subject: subject.trim(),
      message: message.trim(),
      messages: [{
        senderId: req.user.userId,
        senderRole: "user",
        message: message.trim(),
      }],
      orderId: relatedOrderId,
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
