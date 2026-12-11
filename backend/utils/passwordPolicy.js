function isStrongPassword(password) {
  return typeof password === "string" && password.length >= 12 && /[a-z]/i.test(password) && /\d/.test(password);
}

const passwordPolicyMessage =
  "Use at least 12 characters, including at least one letter and one number.";

module.exports = { isStrongPassword, passwordPolicyMessage };
