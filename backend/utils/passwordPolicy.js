function isStrongPassword(password) {
  return typeof password === "string" && password.length >= 6 && /[a-z]/i.test(password) && /\d/.test(password);
}

const passwordPolicyMessage =
  "Use at least 6 characters, including at least one letter and one number.";

module.exports = { isStrongPassword, passwordPolicyMessage };
