const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const PaymentReservation = require("../models/PaymentReservation");

async function main() {
  const mongoUri = process.env.MONGO_URI || "mongodb://localhost:27017/earning_platform";
  await mongoose.connect(mongoUri, { dbName: "earning_platform" });

  const collectionExists = await mongoose.connection.db
    .listCollections({ name: PaymentReservation.collection.collectionName })
    .hasNext();
  if (!collectionExists) {
    console.log("Payment reservation collection does not exist; no index migration is needed.");
    return;
  }

  const indexes = await PaymentReservation.collection.indexes();
  const obsoleteIndex = indexes.find(
    (index) => index.name === "one_reserved_payment_per_user",
  );
  if (!obsoleteIndex) {
    console.log("Single-active-reservation index is already absent.");
    return;
  }
  if (
    !obsoleteIndex.unique ||
    obsoleteIndex.key?.userId !== 1 ||
    obsoleteIndex.key?.status !== 1
  ) {
    throw new Error("The index named one_reserved_payment_per_user has an unexpected definition.");
  }

  await PaymentReservation.collection.dropIndex(obsoleteIndex.name);
  console.log("Removed the single-active-reservation index.");
}

main()
  .catch((error) => {
    console.error("Payment reservation index migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
