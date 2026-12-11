const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const AuthSession = require('../models/AuthSession');
const User = require('../models/User');
const Referral = require('../models/Referral');
const Notification = require('../models/Notification');
const { verificationLimiter, refreshLimiter } = require('../middleware/rateLimitMiddleware');
const { jwtSecret, fingerprintSecret } = require('../config/auth');
const { refreshCookie, setAuthCookies, setCsrfCookie, clearAuthCookies, getRequestCookie } = require('../utils/authCookies');
const { createCsrfToken } = require('../middleware/csrfMiddleware');
const { isStrongPassword, passwordPolicyMessage } = require('../utils/passwordPolicy');
const validateBody = require('../middleware/validateBody');
const { authSchemas } = require('../validation/requestSchemas');

const exposeDevelopmentCredentials =
  process.env.NODE_ENV === 'development' &&
  process.env.AUTH_EXPOSE_CODES === 'true';

const refreshLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const accountLockDurationMs = 15 * 60 * 1000;
const sendWindowMs = 60 * 60 * 1000;
const sendCooldownMs = 60 * 1000;
const maxCredentialSendsPerWindow = 3;
let dummyPasswordHash;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const isTransactionUnavailable = (error) =>
  error.code === 20 ||
  /transaction numbers are only allowed|transactions? (?:are|is) not supported|replica set/i.test(error.message || '');
const fingerprint = (value) =>
  crypto.createHmac('sha256', fingerprintSecret).update(value || 'unknown').digest('hex');

function isAccountLocked(user, field, now = new Date()) {
  return Boolean(user[field] && user[field] > now);
}

async function clearExpiredAccountLock(user, attemptsField, lockedUntilField) {
  const now = new Date();
  if (!user[lockedUntilField] || user[lockedUntilField] > now) return;
  await User.updateOne(
    { _id: user._id, [lockedUntilField]: user[lockedUntilField] },
    { $set: { [attemptsField]: 0, [lockedUntilField]: null } },
  );
  user[attemptsField] = 0;
  user[lockedUntilField] = null;
}

async function recordFailedAttempt(userId, attemptsField, lockedUntilField, maximum) {
  const now = new Date();
  const unlockedFilter = {
    _id: userId,
    $or: [
      { [lockedUntilField]: { $exists: false } },
      { [lockedUntilField]: null },
      { [lockedUntilField]: { $lte: now } },
    ],
  };
  const updated = await User.findOneAndUpdate(
    unlockedFilter,
    { $inc: { [attemptsField]: 1 } },
    { returnDocument: 'after' },
  ).select(`+${attemptsField}`);
  if (updated?.[attemptsField] >= maximum) {
    await User.updateOne({ ...unlockedFilter, [attemptsField]: { $gte: maximum } }, {
      $set: { [lockedUntilField]: new Date(now.getTime() + accountLockDurationMs) },
    });
  }
}

function allowCredentialSend(user, sentAtField, windowStartField, countField, now) {
  if (user[sentAtField] && now - user[sentAtField] < sendCooldownMs) return false;
  let windowStart = user[windowStartField];
  let count = Number(user[countField] || 0);
  if (!windowStart || now - windowStart >= sendWindowMs) {
    windowStart = now;
    count = 0;
  }
  if (count >= maxCredentialSendsPerWindow) return false;
  user[sentAtField] = now;
  user[windowStartField] = windowStart;
  user[countField] = count + 1;
  return true;
}

async function compareAgainstDummyHash(password) {
  if (!dummyPasswordHash) {
    dummyPasswordHash = await bcrypt.hash(
      crypto.randomBytes(32).toString('hex'),
      await bcrypt.genSalt(12),
    );
  }
  await bcrypt.compare(password, dummyPasswordHash);
}

async function createSession(user, req, res) {
  const now = new Date();
  const ipHash = fingerprint(req.ip);
  const existingSessions = await AuthSession.find({
    userId: user._id,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).select('ipHash').limit(20);
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const session = await AuthSession.create({
    userId: user._id,
    refreshTokenHash: hashToken(refreshToken),
    deviceLabel: (req.get('user-agent') || 'Unknown device').slice(0, 160),
    ipHash,
    expiresAt: new Date(now.getTime() + refreshLifetimeMs),
  });
  if (existingSessions.some((item) => item.ipHash !== ipHash)) {
    await Notification.create({
      userId: user._id,
      title: 'New login detected',
      message: `A new session was created from a different network at ${now.toISOString()}. Review active sessions in your profile.`,
    });
  }

  const accessToken = jwt.sign(
    { userId: user._id, role: user.role, sessionId: session._id },
    jwtSecret,
    { expiresIn: '15m' },
  );
  setAuthCookies(res, accessToken, refreshToken);
  return session;
}

router.get('/csrf', (_req, res) => {
  const token = createCsrfToken();
  setCsrfCookie(res, token);
  res.json({ message: 'CSRF token initialized.' });
});

router.post('/refresh', refreshLimiter, async (req, res) => {
  const currentToken = getRequestCookie(req, refreshCookie);
  if (!currentToken) {
    clearAuthCookies(res);
    return res.status(401).json({ message: 'Refresh session is unavailable.' });
  }
  try {
    const now = new Date();
    const tokenHash = hashToken(currentToken);
    const session = await AuthSession.findOne({
      refreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now },
    });
    if (!session) {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Refresh session is invalid or expired.' });
    }

    const user = await User.findOne({ _id: session.userId, isActive: true });
    if (!user) {
      await AuthSession.findByIdAndUpdate(session._id, { $set: { revokedAt: now } });
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Account is unavailable.' });
    }

    const nextRefreshToken = crypto.randomBytes(48).toString('base64url');
    const rotated = await AuthSession.findOneAndUpdate(
      { _id: session._id, refreshTokenHash: tokenHash, revokedAt: null, expiresAt: { $gt: now } },
      {
        $set: {
          refreshTokenHash: hashToken(nextRefreshToken),
          lastSeenAt: now,
          expiresAt: new Date(now.getTime() + refreshLifetimeMs),
        },
      },
      { new: true },
    );
    if (!rotated) {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Refresh token was already rotated.' });
    }

    const accessToken = jwt.sign(
      { userId: user._id, role: user.role, sessionId: rotated._id },
      jwtSecret,
      { expiresIn: '15m' },
    );
    setAuthCookies(res, accessToken, nextRefreshToken);
    res.json({
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        balance: user.balance,
        role: user.role,
        referralCode: user.referralCode,
      },
    });
  } catch (error) {
    console.error('Session refresh error:', error);
    res.status(500).json({ message: 'Unable to refresh the session.' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const refreshToken = getRequestCookie(req, refreshCookie);
    if (refreshToken) {
      await AuthSession.findOneAndUpdate(
        { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }
    clearAuthCookies(res);
    res.json({ message: 'Signed out.' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ message: 'Unable to end this session.' });
  }
});

// Register
router.post('/register', validateBody(authSchemas.register), async (req, res) => {
  let session;
  let newUser;
  try {
    const { name, phone, password, referralCode } = req.body;
    if (!name?.trim() || !phone || !isStrongPassword(password)) {
      return res.status(400).json({
        message: `Name, phone, and a valid password are required. ${passwordPolicyMessage}`,
      });
    }
    const registrationMessage =
      'If registration can be completed, sign in to continue. Phone verification is required before withdrawals.';

    let referrer = null;
    if (referralCode?.trim()) {
      referrer = await User.findOne({ referralCode: referralCode.trim().toUpperCase(), isActive: true })
        .select("+registrationIpHash +registrationUserAgentHash +registrationFingerprintVersion");
      if (!referrer) return res.status(400).json({ message: 'Referral code is invalid.' });
    }

    const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(12));
    const existingUser = await User.findOne({ phone });
    if (existingUser) return res.status(202).json({ message: registrationMessage });
    const registrationIpHash = fingerprint(req.ip);
    const registrationUserAgentHash = fingerprint(req.get('user-agent'));
    const fraudFlagsForReferrer = referrer?.registrationFingerprintVersion === 2
      ? [
          referrer.registrationIpHash === registrationIpHash && 'matching_registration_ip',
          referrer.registrationUserAgentHash === registrationUserAgentHash &&
            req.get('user-agent') && 'matching_registration_user_agent',
        ].filter(Boolean)
      : [];
    const isReferralFlagged = fraudFlagsForReferrer.length > 0;
    const userData = {
      name: name.trim(),
      phone,
      password: hashedPassword,
      balance: 0.0,
      role: 'user',
      referralCode: `EP${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      referredBy: referrer ? referrer._id : null,
      registrationIpHash,
      registrationUserAgentHash,
      registrationFingerprintVersion: 2,
    };

    if (!referrer) {
      // Creating a user does not need a multi-document transaction. This keeps
      // ordinary registration available on standalone local MongoDB instances.
      newUser = await User.create(userData);
    } else {
      session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          [newUser] = await User.create([userData], { session });
          await Referral.create([{
            referrerId: referrer._id,
            referredUserId: newUser._id,
            reward: 0,
            status: isReferralFlagged ? 'Flagged' : 'Active',
            fraudFlags: fraudFlagsForReferrer,
          }], { session });
        });
      } catch (error) {
        if (!isTransactionUnavailable(error)) throw error;
        // Referral registration remains usable on standalone development MongoDB.
        // Compensate by removing the new user if the referral record cannot be saved.
        newUser = await User.create(userData);
        try {
          await Referral.create({
            referrerId: referrer._id,
            referredUserId: newUser._id,
            reward: 0,
            status: isReferralFlagged ? 'Flagged' : 'Active',
            fraudFlags: fraudFlagsForReferrer,
          });
        } catch (referralError) {
          try {
            await User.deleteOne({ _id: newUser._id });
          } catch (cleanupError) {
            console.error('Registration rollback failed:', cleanupError);
          }
          throw referralError;
        }
      }
    }

    res.status(202).json({ message: registrationMessage });
  } catch (error) {
    console.error('Registration error:', error);
    if (error.code === 11000) {
      return res.status(202).json({
        message: 'If registration can be completed, sign in to continue. Phone verification is required before withdrawals.',
      });
    }
    res.status(error.statusCode || (isTransactionUnavailable(error) ? 503 : 500)).json({
      message: error.statusCode
        ? error.message
        : isTransactionUnavailable(error)
          ? 'This registration operation requires MongoDB to run as a replica set.'
          : 'Unable to register at this time.',
    });
  } finally {
    if (session) await session.endSession();
  }
});

// Login
router.post('/login', validateBody(authSchemas.login), async (req, res) => {
  try {
    const { phone, password } = req.body;
    const invalidCredentials = () =>
      res.status(401).json({ message: 'Invalid phone number or password.' });
    const user = await User.findOne({ phone })
      .select('+loginFailedAttempts +loginLockedUntil');
    if (!user) {
      await compareAgainstDummyHash(password);
      return invalidCredentials();
    }
    if (!user.isActive) {
      await bcrypt.compare(password, user.password);
      return invalidCredentials();
    }
    if (isAccountLocked(user, 'loginLockedUntil')) {
      await bcrypt.compare(password, user.password);
      return invalidCredentials();
    }
    await clearExpiredAccountLock(user, 'loginFailedAttempts', 'loginLockedUntil');
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      await recordFailedAttempt(user._id, 'loginFailedAttempts', 'loginLockedUntil', 10);
      return invalidCredentials();
    }
    await User.updateOne(
      { _id: user._id },
      { $set: { loginFailedAttempts: 0, loginLockedUntil: null } },
    );
    await createSession(user, req, res);
    res.json({ message: 'Login successful', user: { id: user._id, name: user.name, phone: user.phone, balance: user.balance, role: user.role, referralCode: user.referralCode } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Unable to login at this time.' });
  }
});

// Send verification code - Finding #4: Hash verification code
router.post('/send-verification', verificationLimiter, validateBody(authSchemas.sendVerification), async (req, res) => {
  try {
    const { phone } = req.body;
    if (!exposeDevelopmentCredentials) {
      return res.status(503).json({ message: 'Phone verification delivery is not configured.' });
    }
    const user = await User.findOne({ phone }).select(
      '+verificationCode +verificationExpiry +verificationAttempts +verificationLockedUntil +verificationCodeSentAt +verificationSendWindowStartedAt +verificationSendCount',
    );
    const message = 'If the account exists, a verification code can be used to verify it.';
    if (!user) return res.status(202).json({ message });
    const now = new Date();
    if (isAccountLocked(user, 'verificationLockedUntil', now)) {
      return res.status(202).json({ message });
    }
    await clearExpiredAccountLock(user, 'verificationAttempts', 'verificationLockedUntil');
    if (!allowCredentialSend(
      user,
      'verificationCodeSentAt',
      'verificationSendWindowStartedAt',
      'verificationSendCount',
      now,
    )) {
      return res.status(202).json({ message });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    user.verificationCode = crypto.createHash('sha256').update(code).digest('hex');
    user.verificationExpiry = new Date(now.getTime() + 10 * 60 * 1000);
    user.verificationAttempts = 0;
    await user.save();
    res.status(202).json({
      message,
      ...(exposeDevelopmentCredentials ? { developmentCode: code } : {}),
    });
  } catch (error) {
    console.error('Verification code error:', error);
    res.status(500).json({ message: 'Unable to send a verification code.' });
  }
});

// Verify phone - Finding #4: Compare hashed verification code
router.post('/verify-phone', validateBody(authSchemas.verifyPhone), async (req, res) => {
  try {
    const { phone, code } = req.body;
    if (!exposeDevelopmentCredentials) {
      return res.status(503).json({ message: 'Phone verification delivery is not configured.' });
    }
    const user = await User.findOne({ phone }).select(
      '+verificationCode +verificationExpiry +verificationAttempts +verificationLockedUntil',
    );
    const invalidCode = () =>
      res.status(400).json({ message: 'Invalid or expired verification code.' });
    if (!user) return invalidCode();
    if (isAccountLocked(user, 'verificationLockedUntil')) return invalidCode();
    await clearExpiredAccountLock(user, 'verificationAttempts', 'verificationLockedUntil');
    const hashedCode = crypto.createHash('sha256').update(code).digest('hex');
    if (!user.verificationCode || user.verificationCode !== hashedCode || !user.verificationExpiry || user.verificationExpiry < new Date()) {
      await recordFailedAttempt(user._id, 'verificationAttempts', 'verificationLockedUntil', 5);
      return invalidCode();
    }
    user.isVerified = true;
    user.verificationCode = null;
    user.verificationExpiry = null;
    user.verificationAttempts = 0;
    user.verificationLockedUntil = null;
    await user.save();
    res.json({ message: 'Phone number verified successfully.' });
  } catch (error) {
    console.error('Phone verification error:', error);
    res.status(500).json({ message: 'Unable to verify the phone number.' });
  }
});

// Forgot password
router.post('/forgot-password', validateBody(authSchemas.forgotPassword), async (req, res) => {
  try {
    const { phone } = req.body;
    if (!exposeDevelopmentCredentials) {
      return res.status(503).json({ message: 'Password reset delivery is not configured.' });
    }
    const user = await User.findOne({ phone }).select(
      '+resetPasswordToken +resetPasswordExpiry +resetPasswordAttempts +resetPasswordLockedUntil +resetPasswordRequestedAt +resetPasswordRequestWindowStartedAt +resetPasswordRequestCount',
    );
    const message = 'If the account exists, a valid reset token is required to continue.';
    if (!user) return res.status(202).json({ message });
    const now = new Date();
    if (isAccountLocked(user, 'resetPasswordLockedUntil', now)) {
      return res.status(202).json({ message });
    }
    await clearExpiredAccountLock(user, 'resetPasswordAttempts', 'resetPasswordLockedUntil');
    if (!allowCredentialSend(
      user,
      'resetPasswordRequestedAt',
      'resetPasswordRequestWindowStartedAt',
      'resetPasswordRequestCount',
      now,
    )) {
      return res.status(202).json({ message });
    }
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpiry = new Date(now.getTime() + 60 * 60 * 1000);
    user.resetPasswordAttempts = 0;
    await user.save();
    res.status(202).json({
      message,
      ...(exposeDevelopmentCredentials ? { developmentToken: resetToken } : {}),
    });
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({ message: 'Unable to request a password reset.' });
  }
});

// Reset password
router.post('/reset-password', validateBody(authSchemas.resetPassword), async (req, res) => {
  try {
    const { phone, token, newPassword } = req.body;
    if (!isStrongPassword(newPassword)) {
      return res.status(400).json({ message: `Phone, token, and a valid new password are required. ${passwordPolicyMessage}` });
    }
    if (!exposeDevelopmentCredentials) {
      return res.status(503).json({ message: 'Password reset delivery is not configured.' });
    }
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ phone }).select(
      '+resetPasswordToken +resetPasswordExpiry +resetPasswordAttempts +resetPasswordLockedUntil',
    );
    if (!user) return res.status(400).json({ message: 'Invalid or expired reset token.' });
    if (isAccountLocked(user, 'resetPasswordLockedUntil')) {
      return res.status(400).json({ message: 'Invalid or expired reset token.' });
    }
    await clearExpiredAccountLock(user, 'resetPasswordAttempts', 'resetPasswordLockedUntil');
    if (!user.resetPasswordToken || user.resetPasswordToken !== hashedToken || !user.resetPasswordExpiry || user.resetPasswordExpiry < new Date()) {
      await recordFailedAttempt(user._id, 'resetPasswordAttempts', 'resetPasswordLockedUntil', 5);
      return res.status(400).json({ message: 'Invalid or expired reset token.' });
    }
    user.password = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    user.resetPasswordToken = null;
    user.resetPasswordExpiry = null;
    user.resetPasswordAttempts = 0;
    user.resetPasswordLockedUntil = null;
    user.loginFailedAttempts = 0;
    user.loginLockedUntil = null;
    await user.save();
    res.json({ message: 'Password reset successfully.' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ message: 'Unable to reset the password.' });
  }
});

module.exports = router;
