const test = require("node:test");
const assert = require("node:assert/strict");
const { isStrongPassword, passwordPolicyMessage } = require("./passwordPolicy");

test("password policy requires six characters, a letter, and a number", () => {
  assert.equal(isStrongPassword("abc12"), false);
  assert.equal(isStrongPassword("abc123"), true);
  assert.equal(isStrongPassword("abcdef"), false);
  assert.equal(isStrongPassword("123456"), false);
  assert.equal(isStrongPassword("abc123456789"), true);
  assert.equal(
    passwordPolicyMessage,
    "Use at least 6 characters, including at least one letter and one number.",
  );
});
