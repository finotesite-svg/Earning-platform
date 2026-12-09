const accessCookie = "earning_access";
const refreshCookie = "earning_refresh";
const csrfCookie = "earning_csrf";

const sameSite = (process.env.AUTH_COOKIE_SAME_SITE || "lax").toLowerCase();
const secure = process.env.NODE_ENV === "production";

function cookie(name, value, { httpOnly = false, path = "/", maxAge } = {}) {
  const attributes = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `SameSite=${sameSite}`,
  ];
  if (httpOnly) attributes.push("HttpOnly");
  if (secure) attributes.push("Secure");
  if (maxAge !== undefined) attributes.push(`Max-Age=${maxAge}`);
  return attributes.join("; ");
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.append("Set-Cookie", cookie(accessCookie, accessToken, {
    httpOnly: true,
    maxAge: 15 * 60,
  }));
  res.append("Set-Cookie", cookie(refreshCookie, refreshToken, {
    httpOnly: true,
    path: "/api/auth",
    maxAge: 30 * 24 * 60 * 60,
  }));
}

function setCsrfCookie(res, token) {
  res.append("Set-Cookie", cookie(csrfCookie, token, { maxAge: 30 * 24 * 60 * 60 }));
}

function clearAuthCookies(res) {
  res.append("Set-Cookie", cookie(accessCookie, "", { httpOnly: true, maxAge: 0 }));
  res.append("Set-Cookie", cookie(refreshCookie, "", {
    httpOnly: true,
    path: "/api/auth",
    maxAge: 0,
  }));
}

function getRequestCookie(req, name) {
  const value = req.headers.cookie
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

module.exports = {
  accessCookie,
  refreshCookie,
  csrfCookie,
  setAuthCookies,
  setCsrfCookie,
  clearAuthCookies,
  getRequestCookie,
};
