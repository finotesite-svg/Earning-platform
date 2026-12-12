const test = require("node:test");
const assert = require("node:assert/strict");
const PaymentReservation = require("./PaymentReservation");

test("payment reservations do not enforce a single active reservation per user", () => {
  const hasUniqueActiveReservationIndex = PaymentReservation.schema.indexes().some(
    ([keys, options]) =>
      keys.userId === 1 &&
      keys.status === 1 &&
      options.unique === true &&
      options.partialFilterExpression?.status === "Reserved",
  );

  assert.equal(hasUniqueActiveReservationIndex, false);
});
