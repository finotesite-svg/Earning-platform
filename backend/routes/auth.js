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
const { verificationLimiter } = require('../middleware/rateLimitMiddleware');
const { jwtSecret } = require('../config/auth');
const { refreshCookie, setAuthCookies, setCsrfCookie, clearAuthCookies, getRequestCookie } = require('../utils/authCookies');
const { createCsrfToken } = require('../middleware/csrfMiddleware');
const { isStrongPassword, passwordPolicyMessage } = require('../utils/passwordPolicy');

const exposeDevelopmentCredentials =
  process.env.NODE_ENV === 'development' &&
  process.env.AUTH_EXPOSE_CODES === 'true';

const refreshLifetimeMs = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const isTransactionUnavailable = (error) =>
  error.code === 20 ||
  /transaction numbers are only allowed|transactions? (?:are|is) not supported|replica set/i.test(error.message || '');
const fingerprint = (value) =>
  crypto.createHmac('sha256', jwtSecret).update(value || 'unknown').digest('hex');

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

router.post('/refresh', async (req, res) => {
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
router.post('/register', async (req, res) => {
  let session;
  let newUser;
  try {
    const { name, phone, password, referralCode } = req.body;
    if (!name?.trim() || !phone || !isStrongPassword(password)) {
      return res.status(400).json({
        message: `Name, phone, and a valid password are required. ${passwordPolicyMessage}`,
      });
    }
    const existingUser = await User.findOne({ phone });
    if (existingUser) return res.status(400).json({ message: 'User with this phone number already exists.' });

    let referrer = null;
    if (referralCode?.trim()) {
      referrer = await User.findOne({ referralCode: referralCode.trim().toUpperCase(), isActive: true })
        .select("+registrationIpHash +registrationUserAgentHash");
      if (!referrer) return res.status(400).json({ message: 'Referral code is invalid.' });
    }

    const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(10));
    const registrationFingerprint = (value) =>
      crypto.createHmac('sha256', jwtSecret).update(value || 'unknown').digest('hex');
    const registrationIpHash = registrationFingerprint(req.ip);
    const registrationUserAgentHash = registrationFingerprint(req.get('user-agent'));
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
          const sameFingerprint =
            referrer.registrationIpHash === registrationIpHash &&
            referrer.registrationUserAgentHash === registrationUserAgentHash;
          await Referral.create([{
            referrerId: referrer._id,
            referredUserId: newUser._id,
            reward: 0,
            status: sameFingerprint ? 'Flagged' : 'Active',
            fraudFlags: sameFingerprint ? ['matching_registration_fingerprint'] : [],
          }], { session });
        });
      } catch (error) {
        if (!isTransactionUnavailable(error)) throw error;
        // Referral registration remains usable on standalone development MongoDB.
        // Compensate by removing the new user if the referral record cannot be saved.
        newUser = await User.create(userData);
        const sameFingerprint =
          referrer.registrationIpHash === registrationIpHash &&
          referrer.registrationUserAgentHash === registrationUserAgentHash;
        try {
          await Referral.create({
            referrerId: referrer._id,
            referredUserId: newUser._id,
            reward: 0,
            status: sameFingerprint ? 'Flagged' : 'Active',
            fraudFlags: sameFingerprint ? ['matching_registration_fingerprint'] : [],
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

    await createSession(newUser, req, res);
    res.status(201).json({
      message: 'User registered successfully!',
      user: { id: newUser._id, name: newUser.name, phone: newUser.phone, balance: newUser.balance, role: newUser.role, referralCode: newUser.referralCode }
    });
  } catch (error) {
    console.error('Registration error:', error);
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this phone number already exists.' });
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
router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    if (!phone || !password) return res.status(400).json({ message: 'Phone and password are required.' });
    const user = await User.findOne({ phone });
    if (!user || !user.isActive) return res.status(400).json({ message: 'Invalid phone number or password.' });
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid phone number or password.' });
    await createSession(user, req, res);
    res.json({ message: 'Login successful', user: { id: user._id, name: user.name, phone: user.phone, balance: user.balance, role: user.role, referralCode: user.referralCode } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Unable to login at this time.' });
  }
});

// Send verification code - Finding #4: Hash verification code
router.post('/send-verification', verificationLimiter, async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ message: 'Phone number is required.' });
    const user = await User.findOne({ phone });
    if (!user) return res.json({ message: 'If the account exists, a verification code can be used to verify it.' });
    const code = String(Math.floor(100000 + Math.random() * 900000));
    user.verificationCode = crypto.createHash('sha256').update(code).digest('hex');
    user.verificationExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();
    res.json({
      message: 'Verification code generated.',
      ...(exposeDevelopmentCredentials ? { developmentCode: code } : {}),
    });
  } catch (error) {
    console.error('Verification code error:', error);
    res.status(500).json({ message: 'Unable to send a verification code.' });
  }
});

// Verify phone - Finding #4: Compare hashed verification code
router.post('/verify-phone', async (req, res) => {
  try {
    const { phone, code } = req.body;
    if (!phone || !code) return res.status(400).json({ message: 'Phone number and verification code are required.' });
    const user = await User.findOne({ phone });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const hashedCode = crypto.createHash('sha256').update(code).digest('hex');
    if (!user.verificationCode || user.verificationCode !== hashedCode || !user.verificationExpiry || user.verificationExpiry < new Date()) {
      return res.status(400).json({ message: 'Invalid or expired verification code.' });
    }
    user.isVerified = true;
    user.verificationCode = null;
    user.verificationExpiry = null;
    await user.save();
    res.json({ message: 'Phone number verified successfully.' });
  } catch (error) {
    console.error('Phone verification error:', error);
    res.status(500).json({ message: 'Unable to verify the phone number.' });
  }
});

// Forgot password
router.post('/forgot-password', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ message: 'Phone number is required.' });
    const user = await User.findOne({ phone });
    if (!user) return res.json({ message: 'If the account exists, a valid reset token is required to continue.' });
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpiry = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    res.json({
      message: 'If the account exists, a valid reset token is required to continue.',
      ...(exposeDevelopmentCredentials ? { developmentToken: resetToken } : {}),
    });
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({ message: 'Unable to request a password reset.' });
  }
});

// Reset password
router.post('/reset-password', async (req, res) => {
  try {
    const { phone, token, newPassword } = req.body;
    if (!phone || !token || !isStrongPassword(newPassword)) {
      return res.status(400).json({ message: `Phone, token, and a valid new password are required. ${passwordPolicyMessage}` });
    }
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ phone });
    if (!user) return res.status(400).json({ message: 'Invalid or expired reset token.' });
    if (!user.resetPasswordToken || user.resetPasswordToken !== hashedToken || !user.resetPasswordExpiry || user.resetPasswordExpiry < new Date()) {
      return res.status(400).json({ message: 'Invalid or expired reset token.' });
    }
    user.password = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
    user.resetPasswordToken = null;
    user.resetPasswordExpiry = null;
    await user.save();
    res.json({ message: 'Password reset successfully.' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ message: 'Unable to reset the password.' });
  }
});

module.exports = router;
