const crypto = require("node:crypto");
const { csrfSecret } = require("../config/auth");
const { csrfCookie, getRequestCookie } = require("../utils/authCookies");

function sign(nonce) {
  return crypto.createHmac("sha256", csrfSecret).update(nonce).digest("base64url");
}

function createCsrfToken() {
  const nonce = crypto.randomBytes(32).toString("base64url");
  return `${nonce}.${sign(nonce)}`;
}

function validToken(token) {
  const [nonce, signature, ...rest] = String(token || "").split(".");
  if (!nonce || !signature || rest.length) return false;
  const expected = Buffer.from(sign(nonce));
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function csrfMiddleware(req, res, next) {
  if (
    req.method === "POST" &&
    req.path === "/api/support/telegram/webhook"
  ) {
    return next();
  }
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  const cookieToken = getRequestCookie(req, csrfCookie);
  const headerToken = req.get("X-CSRF-Token");
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken !== headerToken ||
    !validToken(cookieToken)
  ) {
    return res.status(403).json({ message: "CSRF validation failed. Refresh the page and try again." });
  }
  next();
}

module.exports = { csrfMiddleware, createCsrfToken };
