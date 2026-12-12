const crypto = require("node:crypto");

function isTelegramConfigured() {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN &&
    process.env.TELEGRAM_WEBHOOK_SECRET,
  );
}

async function telegramRequest(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    const error = new Error("Telegram bot is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    const error = new Error(`Telegram request failed with status ${response.status}.`);
    error.statusCode = 502;
    throw error;
  }
  const result = await response.json();
  if (!result.ok) {
    const error = new Error("Telegram rejected the request.");
    error.statusCode = 502;
    throw error;
  }
  return result.result;
}

async function getTelegramBotUsername() {
  const bot = await telegramRequest("getMe", {});
  if (typeof bot?.username !== "string" || !/^[A-Za-z0-9_]{5,32}$/.test(bot.username)) {
    const error = new Error("Telegram bot returned an invalid username.");
    error.statusCode = 502;
    throw error;
  }
  return bot.username;
}

function sendTelegramMessage(chatId, text, replyMarkup) {
  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

function normalizeEthiopianPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const national = digits.startsWith("251")
    ? digits.slice(3)
    : digits.startsWith("0")
      ? digits.slice(1)
      : digits;
  return /^\d{9}$/.test(national) ? `+251${national}` : null;
}

function doesTelegramContactMatch(contact, telegramUserId, registeredPhone) {
  const ownsContact = contact?.user_id !== undefined &&
    String(contact.user_id) === String(telegramUserId);
  const contactPhone = normalizeEthiopianPhone(contact?.phone_number);
  const registeredNumber = normalizeEthiopianPhone(registeredPhone);
  return ownsContact && Boolean(contactPhone) && contactPhone === registeredNumber;
}

function getTelegramVerificationChallengeExpiry(purpose, now = new Date()) {
  return purpose === "verification"
    ? new Date(now.getTime() + 10 * 60 * 1000)
    : null;
}

function getEffectiveDailyWithdrawalLimit(normalLimitEtb, unverifiedLimitMinor, verified) {
  const normalLimit = Number(normalLimitEtb) || 0;
  const unverifiedLimit = Number(unverifiedLimitMinor) > 0
    ? Number(unverifiedLimitMinor) / 100
    : 0;
  if (verified || unverifiedLimit === 0) return normalLimit;
  return normalLimit > 0 ? Math.min(normalLimit, unverifiedLimit) : unverifiedLimit;
}

function shouldBlockUnverifiedWithdrawal(settings, user) {
  return Boolean(settings?.withdrawalRequiresVerification && !user?.telegramVerifiedAt);
}

function hashCredential(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function safeHashMatches(storedHash, suppliedValue) {
  if (typeof storedHash !== "string" || typeof suppliedValue !== "string") return false;
  const storedBytes = Buffer.from(storedHash, "hex");
  const suppliedBytes = Buffer.from(hashCredential(suppliedValue), "hex");
  return storedBytes.length === suppliedBytes.length &&
    crypto.timingSafeEqual(storedBytes, suppliedBytes);
}

function isRecoveryCodeValid({
  attempts = 0,
  expiresAt,
  lockedUntil,
  now = new Date(),
  suppliedCode,
  storedHash,
}) {
  return Boolean(
    storedHash &&
    suppliedCode &&
    safeHashMatches(storedHash, suppliedCode) &&
    expiresAt &&
    new Date(expiresAt) > now &&
    Number(attempts) < 5 &&
    !(lockedUntil && new Date(lockedUntil) > now),
  );
}

function isTelegramLinkTokenValid({ expiresAt, now = new Date(), storedHash, token }) {
  return Boolean(
    expiresAt &&
    new Date(expiresAt) > now &&
    safeHashMatches(storedHash, token),
  );
}

function isWithdrawalCooling(coolingUntil, now = new Date()) {
  return Boolean(coolingUntil && new Date(coolingUntil) > now);
}

function getCoolingUntil(now, coolingHours, currentUntil) {
  const nextUntil = new Date(now.getTime() + coolingHours * 60 * 60 * 1000);
  return currentUntil && currentUntil > nextUntil ? currentUntil : nextUntil;
}

module.exports = {
  getCoolingUntil,
  getEffectiveDailyWithdrawalLimit,
  getTelegramBotUsername,
  getTelegramVerificationChallengeExpiry,
  doesTelegramContactMatch,
  hashCredential,
  isTelegramConfigured,
  isTelegramLinkTokenValid,
  isRecoveryCodeValid,
  isWithdrawalCooling,
  normalizeEthiopianPhone,
  shouldBlockUnverifiedWithdrawal,
  sendTelegramMessage,
};

