const jwtSecret = process.env.JWT_SECRET;
const csrfSecret = process.env.CSRF_SECRET;
const fingerprintSecret = process.env.FINGERPRINT_SECRET;

for (const [name, value] of Object.entries({
  JWT_SECRET: jwtSecret,
  CSRF_SECRET: csrfSecret,
  FINGERPRINT_SECRET: fingerprintSecret,
})) {
  if (!value || value.length < 32) {
    throw new Error(`${name} must be set to a random value of at least 32 characters.`);
  }
}

module.exports = { jwtSecret, csrfSecret, fingerprintSecret };
