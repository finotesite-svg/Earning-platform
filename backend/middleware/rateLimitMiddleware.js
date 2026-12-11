const rateLimit = require("express-rate-limit");

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  message: "Too many authentication attempts. Please try again later.",
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    (req.method === "GET" && req.path === "/csrf") ||
    (req.method === "POST" && req.path === "/refresh"),
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many session refresh requests. Please try again later.",
  standardHeaders: true,
  legacyHeaders: false,
});

const withdrawalLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 requests per window
  message: "Too many withdrawal requests. Please try again later.",
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== "POST",
});

const verificationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 requests per window
  message: "Too many verification requests. Please try again later.",
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { authLimiter, refreshLimiter, withdrawalLimiter, verificationLimiter };
