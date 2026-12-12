const crypto = require("node:crypto");
const express = require("express");
const AuditLog = require("../models/AuditLog");
const Notification = require("../models/Notification");
const SystemSetting = require("../models/SystemSetting");
const User = require("../models/User");
const {
  getCoolingUntil,
  doesTelegramContactMatch,
  hashCredential,
  getTelegramVerificationChallengeExpiry,
  isTelegramLinkTokenValid,
  sendTelegramMessage,
} = require("../services/telegramBot");

const router = express.Router();
const maxVerificationAttempts = 5;
const verificationLockDurationMs = 15 * 60 * 1000;

function matchesSecret(received, expected) {
  if (!received || !expected) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length &&
    crypto.timingSafeEqual(receivedBytes, expectedBytes);
}

async function reply(chatId, text, replyMarkup) {
  try {
    await sendTelegramMessage(chatId, text, replyMarkup);
  } catch (error) {
    console.error("Telegram webhook reply failed:", error.name || "Error");
  }
}

async function consumeLinkToken(message, token) {
  const now = new Date();
  const tokenHash = hashCredential(token);
  const pendingUser = await User.findOne({
    telegramLinkTokenHash: tokenHash,
    telegramLinkExpiresAt: { $gt: now },
  }).select(
    "+telegramId +telegramLinkTokenHash +telegramLinkExpiresAt +telegramLinkPurpose telegramConnectedAt telegramVerifiedAt withdrawalCoolingUntil",
  );
  if (
    !pendingUser ||
    !["support", "verification"].includes(pendingUser.telegramLinkPurpose) ||
    !isTelegramLinkTokenValid({
      expiresAt: pendingUser.telegramLinkExpiresAt,
      now,
      storedHash: pendingUser.telegramLinkTokenHash,
      token,
    })
  ) {
    await reply(
      message.chat.id,
      "This link is invalid or expired. Request a new Telegram link from the platform.",
    );
    return;
  }

  const telegramId = String(message.from.id);
  const accountChanged = Boolean(pendingUser.telegramId && pendingUser.telegramId !== telegramId);
  const relinked = Boolean(pendingUser.telegramConnectedAt);
  const settings = relinked
    ? await SystemSetting.findOne({ key: "platform" }).select("withdrawalCoolingHours")
    : null;
  const update = {
    $set: {
      telegramId,
      telegramUsername: typeof message.from.username === "string"
        ? message.from.username.slice(0, 64)
        : "",
      telegramConnectedAt: now,
      isVerified: Boolean(pendingUser.telegramVerifiedAt),
    },
    $unset: {
      telegramLinkTokenHash: 1,
      telegramLinkExpiresAt: 1,
      telegramLinkPurpose: 1,
    },
  };
  const challengeExpiry = getTelegramVerificationChallengeExpiry(
    pendingUser.telegramLinkPurpose,
    now,
  );
  if (challengeExpiry) {
    update.$set.telegramVerificationChallengeExpiresAt = challengeExpiry;
  } else {
    update.$unset.telegramVerificationChallengeExpiresAt = 1;
  }
  if (relinked) {
    update.$set.isVerified = false;
    update.$unset.telegramVerifiedAt = 1;
    update.$set.withdrawalCoolingUntil = getCoolingUntil(
      now,
      settings?.withdrawalCoolingHours ?? 24,
      pendingUser.withdrawalCoolingUntil,
    );
  }
  if (accountChanged) {
    update.$set.telegramAccountVerificationAttempts = 0;
    update.$set.telegramAccountVerificationLockedUntil = null;
  }

  let result;
  try {
    result = await User.findOneAndUpdate(
      {
        _id: pendingUser._id,
        telegramLinkTokenHash: tokenHash,
        telegramLinkExpiresAt: { $gt: now },
      },
      update,
      { new: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    const failedLink = await User.findOneAndUpdate(
      { _id: pendingUser._id, telegramLinkTokenHash: tokenHash },
      {
        $unset: {
          telegramLinkTokenHash: 1,
          telegramLinkExpiresAt: 1,
          telegramLinkPurpose: 1,
        },
      },
      { new: true },
    ).select("_id");
    if (failedLink) {
      await AuditLog.create({
        actorId: pendingUser._id,
        action: "telegram_account_link_failed",
        targetType: "User",
        targetId: pendingUser._id,
        details: { reason: "telegram_account_already_linked" },
      });
    }
    await reply(
      message.chat.id,
      "We could not link this Telegram account. It may already be linked to another platform account.",
    );
    return;
  }
  if (!result) {
    await reply(
      message.chat.id,
      "This link is invalid or expired. Request a new Telegram link from the platform.",
    );
    return;
  }

  await Promise.all([
    AuditLog.create({
      actorId: pendingUser._id,
      action: "telegram_account_linked",
      targetType: "User",
      targetId: pendingUser._id,
      details: {
        purpose: pendingUser.telegramLinkPurpose,
        relinked,
        withdrawalCoolingUntil: update.$set.withdrawalCoolingUntil || null,
      },
    }),
    Notification.create({
      userId: pendingUser._id,
      title: relinked ? "Telegram account changed" : "Telegram connected",
      message: relinked
        ? "Your Telegram account was changed. Withdrawals are temporarily on hold."
        : "Your Telegram account was connected.",
    }),
  ]);

  if (pendingUser.telegramLinkPurpose === "verification") {
    await reply(
      message.chat.id,
      `${relinked ? "Your Telegram account was relinked. Withdrawals are temporarily on hold. " : ""}To verify your account, use the button below to share your own Telegram phone contact.`,
      {
        keyboard: [[{ text: "Share my phone number", request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    );
  } else if (relinked) {
    await reply(
      message.chat.id,
      "Your Telegram account was changed. Withdrawals are temporarily on hold. Return to the platform to verify this account.",
    );
  } else {
    await reply(
      message.chat.id,
      "Your Telegram account is connected. This support link does not verify your account.",
    );
  }
}

async function recordVerificationFailure(user, telegramId, reason, now) {
  if (
    user.telegramVerificationLockedUntil > now ||
    user.telegramAccountVerificationLockedUntil > now
  ) return;
  if (user.telegramVerificationLockedUntil && user.telegramVerificationLockedUntil <= now) {
    await User.updateOne(
      { _id: user._id, telegramId, telegramVerificationLockedUntil: user.telegramVerificationLockedUntil },
      {
        $set: {
          telegramVerificationAttempts: 0,
          telegramVerificationLockedUntil: null,
        },
      },
    );
  }
  if (
    user.telegramAccountVerificationLockedUntil &&
    user.telegramAccountVerificationLockedUntil <= now
  ) {
    await User.updateOne(
      {
        _id: user._id,
        telegramId,
        telegramAccountVerificationLockedUntil: user.telegramAccountVerificationLockedUntil,
      },
      {
        $set: {
          telegramAccountVerificationAttempts: 0,
          telegramAccountVerificationLockedUntil: null,
        },
      },
    );
  }

  const updated = await User.findOneAndUpdate(
    {
      _id: user._id,
      telegramId,
      $and: [
        {
          $or: [
            { telegramVerificationAttempts: { $lt: maxVerificationAttempts } },
            { telegramVerificationAttempts: { $exists: false } },
          ],
        },
        {
          $or: [
            { telegramAccountVerificationAttempts: { $lt: maxVerificationAttempts } },
            { telegramAccountVerificationAttempts: { $exists: false } },
          ],
        },
        {
          $or: [
            { telegramVerificationLockedUntil: { $exists: false } },
            { telegramVerificationLockedUntil: null },
            { telegramVerificationLockedUntil: { $lte: now } },
          ],
        },
        {
          $or: [
            { telegramAccountVerificationLockedUntil: { $exists: false } },
            { telegramAccountVerificationLockedUntil: null },
            { telegramAccountVerificationLockedUntil: { $lte: now } },
          ],
        },
      ],
    },
    { $inc: { telegramVerificationAttempts: 1, telegramAccountVerificationAttempts: 1 } },
    { new: true },
  ).select("+telegramVerificationAttempts +telegramAccountVerificationAttempts");

  if (
    updated &&
    updated.telegramVerificationAttempts >= maxVerificationAttempts
  ) {
    await User.updateOne(
      {
        _id: updated._id,
        telegramId,
        telegramVerificationAttempts: { $gte: maxVerificationAttempts },
        $or: [
          { telegramVerificationLockedUntil: { $exists: false } },
          { telegramVerificationLockedUntil: null },
          { telegramVerificationLockedUntil: { $lte: now } },
        ],
      },
      { $set: { telegramVerificationLockedUntil: new Date(now.getTime() + verificationLockDurationMs) } },
    );
  }
  if (updated && updated.telegramAccountVerificationAttempts >= maxVerificationAttempts) {
    await User.updateOne(
      {
        _id: updated._id,
        telegramId,
        telegramAccountVerificationAttempts: { $gte: maxVerificationAttempts },
        $or: [
          { telegramAccountVerificationLockedUntil: { $exists: false } },
          { telegramAccountVerificationLockedUntil: null },
          { telegramAccountVerificationLockedUntil: { $lte: now } },
        ],
      },
      { $set: { telegramAccountVerificationLockedUntil: new Date(now.getTime() + verificationLockDurationMs) } },
    );
  }
  await AuditLog.create({
    actorId: user._id,
    action: "telegram_verification_failed",
    targetType: "User",
    targetId: user._id,
    details: { reason },
  });
}

async function verifyContact(message) {
  const telegramId = String(message.from.id);
  const now = new Date();
  const user = await User.findOne({ telegramId }).select(
    "phone +telegramId +telegramVerificationChallengeExpiresAt +telegramVerificationLockedUntil +telegramAccountVerificationLockedUntil +telegramVerificationAttempts +telegramAccountVerificationAttempts",
  );
  const chatId = message.chat.id;
  if (
    !user ||
    !user.telegramVerificationChallengeExpiresAt ||
    user.telegramVerificationChallengeExpiresAt <= now
  ) {
    await reply(chatId, "We could not verify this contact. Request a new verification link from the platform.");
    return;
  }

  if (
    user.telegramVerificationLockedUntil > now ||
    user.telegramAccountVerificationLockedUntil > now ||
    user.telegramVerificationAttempts >= maxVerificationAttempts ||
    user.telegramAccountVerificationAttempts >= maxVerificationAttempts
  ) {
    await reply(chatId, "We could not verify this contact. Try again later.");
    return;
  }

  const contact = message.contact;
  if (!doesTelegramContactMatch(contact, telegramId, user.phone)) {
    const ownsContact = contact?.user_id !== undefined &&
      String(contact.user_id) === telegramId;
    const reason = ownsContact ? "phone_mismatch" : "contact_owner_mismatch";
    await recordVerificationFailure(user, telegramId, reason, now);
    await reply(chatId, "We could not verify this contact. Check that you shared your own registered phone number.");
    return;
  }

  const verified = await User.findOneAndUpdate(
    {
      _id: user._id,
      telegramId,
      telegramVerificationChallengeExpiresAt: { $gt: now },
    },
    {
      $set: {
        isVerified: true,
        telegramVerifiedAt: now,
        telegramVerificationAttempts: 0,
        telegramAccountVerificationAttempts: 0,
        telegramVerificationLockedUntil: null,
        telegramAccountVerificationLockedUntil: null,
      },
      $unset: { telegramVerificationChallengeExpiresAt: 1 },
    },
    { new: true },
  ).select("_id");
  if (!verified) {
    await reply(chatId, "We could not verify this contact. Request a new verification link from the platform.");
    return;
  }

  await Promise.all([
    AuditLog.create({
      actorId: user._id,
      action: "telegram_verification_succeeded",
      targetType: "User",
      targetId: user._id,
      details: { verifiedAt: now },
    }),
    Notification.create({
      userId: user._id,
      title: "Telegram verification complete",
      message: "Your registered phone was verified through Telegram.",
    }),
  ]);
  await reply(chatId, "Your account is now verified. You can return to the platform.");
}

router.post("/", async (req, res) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !process.env.TELEGRAM_BOT_TOKEN) {
    return res.status(503).json({ message: "Telegram webhook is not configured." });
  }
  if (!matchesSecret(req.get("X-Telegram-Bot-Api-Secret-Token"), secret)) {
    return res.status(401).json({ message: "Invalid webhook secret." });
  }

  const message = req.body?.message;
  if (!message?.from?.id || !message?.chat?.id) return res.sendStatus(200);
  if (message.chat.type && message.chat.type !== "private") return res.sendStatus(200);

  try {
    const isStartCommand = typeof message.text === "string" &&
      /^\/start(?:\s|$)/.test(message.text);
    const tokenMatch = isStartCommand
      ? message.text.match(/^\/start\s+([A-Za-z0-9_-]{32,128})$/)
      : null;
    if (isStartCommand && tokenMatch) {
      await consumeLinkToken(message, tokenMatch[1]);
    } else if (isStartCommand) {
      await reply(
        message.chat.id,
        "This link is invalid or expired. Request a new Telegram link from the platform.",
      );
    } else if (message.contact) {
      await verifyContact(message);
    }
    return res.sendStatus(200);
  } catch (error) {
    if (error.code === 11000) {
      await reply(
        message.chat.id,
        "We could not link this Telegram account. It may already be linked to another platform account.",
      );
      return res.sendStatus(200);
    }
    console.error("Telegram webhook processing error:", error.name || "Error");
    return res.status(500).json({ message: "Unable to process Telegram update." });
  }
});

module.exports = router;
