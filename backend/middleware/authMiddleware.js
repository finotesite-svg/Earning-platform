const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const AuthSession = require("../models/AuthSession");
const { jwtSecret } = require("../config/auth");
const { accessCookie, getRequestCookie } = require("../utils/authCookies");

const authMiddleware = async (req, res, next) => {
  const token = getRequestCookie(req, accessCookie);
  if (!token) return res.status(401).json({ message: "Authentication required." });
  try {
    const decoded = jwt.verify(token, jwtSecret);
    if (!mongoose.Types.ObjectId.isValid(decoded.sessionId)) {
      return res.status(401).json({ message: "Session is invalid or expired." });
    }
    const session = await AuthSession.findOne({
      _id: decoded.sessionId,
      userId: decoded.userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).select("_id lastSeenAt");
    if (!session) return res.status(401).json({ message: "Session is invalid or expired." });

    const user = await User.findById(decoded.userId).select("_id role isActive");
    if (!user || !user.isActive) {
      return res.status(401).json({ message: "Account is unavailable." });
    }
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      await AuthSession.updateOne(
        { _id: session._id },
        { $set: { lastSeenAt: new Date() } },
      );
    }
    req.user = {
      userId: user._id,
      role: user.role,
      sessionId: session._id,
    };
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
    next(error);
  }
};

module.exports = authMiddleware;
