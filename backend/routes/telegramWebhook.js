const crypto = require("node:crypto");
const express = require("express");
const User = require("../models/User");

const router = express.Router();

function matchesSecret(received, expected) {
  if (!received || !expected) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length &&
    crypto.timingSafeEqual(receivedBytes, expectedBytes);
}

router.post("/", async (req, res) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(503).json({ message: "Telegram webhook is not configured." });
  }
  if (!matchesSecret(req.get("X-Telegram-Bot-Api-Secret-Token"), secret)) {
    return res.status(401).json({ message: "Invalid webhook secret." });
  }

  const message = req.body?.message;
  const tokenMatch = typeof message?.text === "string"
    ? message.text.match(/^\/start\s+([A-Za-z0-9_-]{32,128})$/)
    : null;
  if (!tokenMatch || !message?.from?.id) return res.sendStatus(200);

  const now = new Date();
  const tokenHash = crypto.createHash("sha256").update(tokenMatch[1]).digest("hex");
  try {
    const result = await User.findOneAndUpdate(
      {
        telegramLinkTokenHash: tokenHash,
        telegramLinkExpiresAt: { $gt: now },
      },
      {
        $set: {
          telegramId: String(message.from.id),
          telegramUsername: typeof message.from.username === "string"
            ? message.from.username.slice(0, 64)
            : "",
          telegramConnectedAt: now,
        },
        $unset: {
          telegramLinkTokenHash: 1,
          telegramLinkExpiresAt: 1,
        },
      },
      { new: true },
    );
    if (result && process.env.TELEGRAM_BOT_TOKEN) {
      try {
        const telegramResponse = await fetch(
          `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              chat_id: message.chat.id,
              text: "Your Telegram account is now connected. Return to SILK ROAD to view your assigned support agent.",
            }),
          },
        );
        if (!telegramResponse.ok) {
          console.error("Telegram connection confirmation failed:", telegramResponse.status);
        }
      } catch (error) {
        console.error("Telegram connection confirmation request failed:", error);
      }
    }
    return res.sendStatus(200);
  } catch (error) {
    if (error.code === 11000) {
      const pendingUser = await User.findOneAndUpdate(
        { telegramLinkTokenHash: tokenHash },
        { $unset: { telegramLinkTokenHash: 1, telegramLinkExpiresAt: 1 } },
        { new: true },
      ).select("_id");
      if (pendingUser && process.env.TELEGRAM_BOT_TOKEN) {
        try {
          const telegramResponse = await fetch(
            `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                chat_id: message.chat.id,
                text: "This Telegram account is already linked to another SILK ROAD account. Contact support if you need help.",
              }),
            },
          );
          if (!telegramResponse.ok) {
            console.error("Telegram duplicate-link notice failed:", telegramResponse.status);
          }
        } catch (noticeError) {
          console.error("Telegram duplicate-link notice request failed:", noticeError);
        }
      }
      return res.sendStatus(200);
    }
    console.error("Telegram account linking error:", error);
    return res.status(500).json({ message: "Unable to process Telegram link." });
  }
});

module.exports = router;
