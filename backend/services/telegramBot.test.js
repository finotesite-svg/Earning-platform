const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/User");
const {
  doesTelegramContactMatch,
  getCoolingUntil,
  getEffectiveDailyWithdrawalLimit,
  getTelegramVerificationChallengeExpiry,
  hashCredential,
  isRecoveryCodeValid,
  isTelegramLinkTokenValid,
  isWithdrawalCooling,
  shouldBlockUnverifiedWithdrawal,
} = require("./telegramBot");

test("Telegram contact verification rejects forwarded and mismatched contacts", () => {
  const registeredPhone = "+251911234567";
  assert.equal(
    doesTelegramContactMatch(
      { user_id: 123, phone_number: "0911234567" },
      123,
      registeredPhone,
    ),
    true,
  );
  assert.equal(
    doesTelegramContactMatch(
      { user_id: 456, phone_number: "+251911234567" },
      123,
      registeredPhone,
    ),
    false,
  );
  assert.equal(
    doesTelegramContactMatch(
      { user_id: 123, phone_number: "+251922222222" },
      123,
      registeredPhone,
    ),
    false,
  );
});

test("support linking does not open a verification contact challenge", () => {
  const now = new Date("2025-01-01T00:00:00.000Z");
  assert.equal(getTelegramVerificationChallengeExpiry("support", now), null);
  assert.equal(
    getTelegramVerificationChallengeExpiry("verification", now).getTime(),
    now.getTime() + 10 * 60 * 1000,
  );
});

test("Telegram link tokens are hashed, expire, and become invalid when consumed", () => {
  const now = new Date("2025-01-01T00:00:00.000Z");
  const token = "one-time-telegram-link-token";
  const storedHash = hashCredential(token);
  assert.notEqual(storedHash, token);
  assert.equal(
    isTelegramLinkTokenValid({
      token,
      storedHash,
      expiresAt: new Date(now.getTime() + 60_000),
      now,
    }),
    true,
  );
  assert.equal(
    isTelegramLinkTokenValid({
      token,
      storedHash,
      expiresAt: now,
      now,
    }),
    false,
  );
  assert.equal(
    isTelegramLinkTokenValid({
      token,
      storedHash: null,
      expiresAt: new Date(now.getTime() + 60_000),
      now,
    }),
    false,
  );
});

test("Telegram account identity has a unique sparse index", () => {
  const telegramId = User.schema.path("telegramId");
  assert.equal(telegramId.options.unique, true);
  assert.equal(telegramId.options.sparse, true);
});

test("unverified withdrawal limit and required-verification policy are applied", () => {
  assert.equal(getEffectiveDailyWithdrawalLimit(1000, 2500, false), 25);
  assert.equal(getEffectiveDailyWithdrawalLimit(10, 2500, false), 10);
  assert.equal(getEffectiveDailyWithdrawalLimit(0, 2500, false), 25);
  assert.equal(getEffectiveDailyWithdrawalLimit(1000, 2500, true), 1000);
  assert.equal(getEffectiveDailyWithdrawalLimit(1000, 0, false), 1000);
  assert.equal(shouldBlockUnverifiedWithdrawal({ withdrawalRequiresVerification: false }, {}), false);
  assert.equal(shouldBlockUnverifiedWithdrawal({ withdrawalRequiresVerification: true }, {}), true);
  assert.equal(
    shouldBlockUnverifiedWithdrawal(
      { withdrawalRequiresVerification: true },
      { telegramVerifiedAt: new Date() },
    ),
    false,
  );
});

test("withdrawal cooling applies regardless of verification status", () => {
  const now = new Date("2025-01-01T00:00:00.000Z");
  const until = getCoolingUntil(now, 24);
  assert.equal(isWithdrawalCooling(until, now), true);
  assert.equal(isWithdrawalCooling(until, new Date(until.getTime())), false);
  assert.equal(isWithdrawalCooling(null, now), false);
});

test("password recovery codes are single-use, expire, and stop after five attempts", () => {
  const now = new Date("2025-01-01T00:00:00.000Z");
  const code = "123456";
  const storedHash = hashCredential(code);
  const currentCode = {
    attempts: 0,
    expiresAt: new Date(now.getTime() + 60_000),
    now,
    suppliedCode: code,
    storedHash,
  };
  assert.equal(isRecoveryCodeValid(currentCode), true);
  assert.equal(isRecoveryCodeValid({ ...currentCode, suppliedCode: "654321" }), false);
  assert.equal(isRecoveryCodeValid({ ...currentCode, expiresAt: now }), false);
  assert.equal(isRecoveryCodeValid({ ...currentCode, attempts: 5 }), false);
  assert.equal(
    isRecoveryCodeValid({
      ...currentCode,
      lockedUntil: new Date(now.getTime() + 60_000),
    }),
    false,
  );
  assert.equal(isRecoveryCodeValid({ ...currentCode, storedHash: null }), false);
});
