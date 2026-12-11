const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const StoreProduct = require("../models/StoreProduct");
const ProductOrder = require("../models/ProductOrder");
const ProductReview = require("../models/ProductReview");
const User = require("../models/User");
const SystemSetting = require("../models/SystemSetting");
const VipMembership = require("../models/VipMembership");
const LedgerEntry = require("../models/LedgerEntry");
const Notification = require("../models/Notification");
const AuditLog = require("../models/AuditLog");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");
const validateBody = require("../middleware/validateBody");
const { financialSchemas } = require("../validation/requestSchemas");
const { getVipSettings } = require("../services/vipMembership");

router.use(authMiddleware);

const ORDER_STATUSES = [
  "Payment Pending",
  "Payment Verification",
  "Confirmed",
  "Processing",
  "Ready for Delivery",
  "Completed",
  "Cancelled",
  "Refunded",
];
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_PAYMENT_EVIDENCE_BYTES = 1024 * 1024;

function parseEtbToMinor(value) {
  const text = String(value ?? "").trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

function validImage(value) {
  if (typeof value !== "string" || value.length > 1500000) return false;
  if (/^https:\/\/\S+$/i.test(value)) return true;
  const match = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+=*)$/i.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return false;
  const mime = match[1].toLowerCase();
  if (mime === "png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

function validPaymentEvidence(value) {
  if (typeof value !== "string" || value.length > 1500000) return false;
  const match = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([a-z0-9+/]+=*)$/i.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_PAYMENT_EVIDENCE_BYTES) return false;
  if (match[1].toLowerCase() === "application/pdf") return bytes.subarray(0, 5).toString() === "%PDF-";
  const mime = match[1].toLowerCase();
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

function productResponse(product) {
  const result = product.toObject ? product.toObject() : product;
  const imageIndex = Math.min(result.mainImageIndex || 0, Math.max(result.images.length - 1, 0));
  const availableStock = result.stock == null
    ? null
    : Math.max(result.stock - (result.reservedStock || 0), 0);
  return {
    ...result,
    image: result.images[imageIndex] || "",
    price: result.priceMinor / 100,
    availableStock,
    availability: availableStock == null || availableStock > 0 ? "In Stock" : "Out of Stock",
  };
}

function orderResponse(order, includeEvidence = false) {
  const result = order.toObject ? order.toObject() : { ...order };
  result.subtotal = result.subtotalMinor / 100;
  result.fees = result.feesMinor / 100;
  result.total = result.totalMinor / 100;
  result.items = result.items.map((item) => ({
    ...item,
    unitPrice: item.unitPriceMinor / 100,
    lineTotal: item.lineTotalMinor / 100,
  }));
  if (!includeEvidence) delete result.paymentEvidence;
  return result;
}

async function releaseReservation(order, session) {
  for (const item of order.items) {
    const updated = await StoreProduct.findOneAndUpdate(
      { _id: item.productId, reservedStock: { $gte: item.quantity } },
      { $inc: { reservedStock: -item.quantity } },
      { new: true, session },
    );
    if (!updated) {
      const error = new Error(`Unable to release reserved stock for ${item.name}.`);
      error.statusCode = 409;
      throw error;
    }
  }
}

function appendHistory(order, status, actorId, actorRole, note = "") {
  order.status = status;
  order.statusHistory.push({ status, actorId, actorRole, note, createdAt: new Date() });
}

router.get("/products/categories", async (_req, res) => {
  try {
    const categories = await StoreProduct.distinct("category", { status: "Published" });
    res.json(categories.filter(Boolean).sort((a, b) => a.localeCompare(b)));
  } catch (error) {
    console.error("Marketplace categories error:", error);
    res.status(500).json({ message: "Unable to load product categories." });
  }
});

router.get("/products", async (req, res) => {
  try {
    const filter = { status: "Published" };
    if (typeof req.query.category === "string" && req.query.category !== "all") {
      filter.category = req.query.category;
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const escaped = req.query.search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
        { category: { $regex: escaped, $options: "i" } },
      ];
    }
    const products = await StoreProduct.find(filter)
      .select("name category description images mainImageIndex priceMinor stock reservedStock sku deliveryInfo terms status createdAt")
      .sort({ createdAt: -1 })
      .lean();
    res.json(products.map(productResponse));
  } catch (error) {
    console.error("Marketplace product list error:", error);
    res.status(500).json({ message: "Unable to load products." });
  }
});

router.get("/products/:id", async (req, res) => {
  try {
    const product = await StoreProduct.findOne({ _id: req.params.id, status: "Published" }).lean();
    if (!product) return res.status(404).json({ message: "Product not found." });
    res.json(productResponse(product));
  } catch (error) {
    console.error("Marketplace product detail error:", error);
    res.status(400).json({ message: "Invalid product identifier." });
  }
});

router.get("/products/:id/reviews", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid product identifier." });
    }
    const productId = new mongoose.Types.ObjectId(req.params.id);
    const productExists = await StoreProduct.exists({ _id: productId, status: "Published" });
    if (!productExists) return res.status(404).json({ message: "Product not found." });
    const [reviews, reviewableOrders, myReviews, summary] = await Promise.all([
      ProductReview.find({ productId, status: "Published" })
        .select("rating comment createdAt")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      ProductOrder.find({
        userId: req.user.userId,
        status: "Completed",
        paymentStatus: "Verified",
        "items.productId": productId,
      }).select("orderId createdAt").sort({ createdAt: -1 }).lean(),
      ProductReview.find({ productId, userId: req.user.userId })
        .select("orderId status")
        .lean(),
      ProductReview.aggregate([
        { $match: { productId, status: "Published" } },
        { $group: { _id: null, reviewCount: { $sum: 1 }, averageRating: { $avg: "$rating" } } },
      ]),
    ]);
    res.json({
      reviews,
      reviewCount: summary[0]?.reviewCount || 0,
      averageRating: summary[0]?.averageRating || 0,
      reviewableOrders,
      myReviews,
    });
  } catch (error) {
    console.error("Product reviews load error:", error);
    res.status(500).json({ message: "Unable to load product reviews." });
  }
});

router.post("/products/:id/reviews", async (req, res) => {
  const { orderId, rating, comment } = req.body;
  const numericRating = Number(rating);
  if (
    !mongoose.isValidObjectId(req.params.id) ||
    !mongoose.isValidObjectId(orderId) ||
    !Number.isInteger(numericRating) ||
    numericRating < 1 ||
    numericRating > 5 ||
    typeof comment !== "string" ||
    !comment.trim() ||
    comment.trim().length > 1000
  ) {
    return res.status(400).json({ message: "Provide a completed order, a 1–5 star rating, and a review under 1,000 characters." });
  }
  try {
    const productId = new mongoose.Types.ObjectId(req.params.id);
    const [product, order] = await Promise.all([
      StoreProduct.findOne({ _id: productId, status: "Published" }).select("_id"),
      ProductOrder.findOne({
        _id: orderId,
        userId: req.user.userId,
        status: "Completed",
        paymentStatus: "Verified",
        "items.productId": productId,
      }).select("_id"),
    ]);
    if (!product) return res.status(404).json({ message: "Product not found." });
    if (!order) {
      return res.status(403).json({ message: "Only customers with a completed, verified order for this product can review it." });
    }
    const review = await ProductReview.create({
      productId,
      userId: req.user.userId,
      orderId,
      rating: numericRating,
      comment: comment.trim(),
    });
    res.status(201).json({
      message: "Review submitted for admin moderation.",
      review: { _id: review._id, orderId: review.orderId, status: review.status },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "A review has already been submitted for this order and product." });
    }
    console.error("Product review submission error:", error);
    res.status(500).json({ message: "Unable to submit product review." });
  }
});

router.post("/orders", validateBody(financialSchemas.storeOrder), async (req, res) => {
  const idempotencyKey = req.get("Idempotency-Key");
  if (!idempotencyKey || idempotencyKey.length > 128) {
    return res.status(400).json({ message: "A valid idempotency key is required." });
  }
  const { items, fulfillmentMethod, deliveryAddress, acceptedTerms } = req.body;
  if (
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 20 ||
    !["delivery", "collection"].includes(fulfillmentMethod) ||
    acceptedTerms !== true ||
    fulfillmentMethod === "delivery" &&
      (typeof deliveryAddress !== "string" || deliveryAddress.trim().length < 8 || deliveryAddress.trim().length > 1000)
  ) {
    return res.status(400).json({ message: "Provide valid order items, fulfillment, address, and terms confirmation." });
  }
  const quantities = new Map();
  for (const item of items) {
    if (!mongoose.isValidObjectId(item?.productId) || !Number.isSafeInteger(Number(item?.quantity)) || Number(item.quantity) < 1) {
      return res.status(400).json({ message: "Each order line must include a valid product and positive whole-number quantity." });
    }
    const productId = String(item.productId);
    quantities.set(productId, (quantities.get(productId) || 0) + Number(item.quantity));
  }
  try {
    const order = await withMongoTransaction(async (session) => {
      const existing = await ProductOrder.findOne({
        userId: req.user.userId,
        idempotencyKey,
      }).session(session);
      if (existing) return existing;

      const user = await User.findById(req.user.userId).session(session);
      const products = await StoreProduct.find({
        _id: { $in: [...quantities.keys()] },
        status: "Published",
      }).session(session);
      if (!user) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }
      if (products.length !== quantities.size) {
        const error = new Error("One or more products are no longer available.");
        error.statusCode = 409;
        throw error;
      }

      const orderItems = [];
      let subtotalMinor = 0;
      for (const [productId, quantity] of quantities.entries()) {
        const product = products.find((entry) => String(entry._id) === productId);
        const purchased = product.stock == null
          ? await StoreProduct.findOneAndUpdate(
            { _id: product._id, status: "Published", stock: null },
            { $set: { updatedAt: new Date() } },
            { new: true, session },
          )
          : await StoreProduct.findOneAndUpdate(
            {
              _id: product._id,
              status: "Published",
              stock: { $ne: null },
              $expr: {
                $gte: [
                  { $subtract: ["$stock", { $ifNull: ["$reservedStock", 0] }] },
                  quantity,
                ],
              },
            },
            { $inc: { stock: -quantity } },
            { new: true, session },
          );
        if (!purchased) {
          const error = new Error(`${product.name} does not have enough available stock.`);
          error.statusCode = 409;
          throw error;
        }
        const lineTotalMinor = product.priceMinor * quantity;
        if (!Number.isSafeInteger(lineTotalMinor) || !Number.isSafeInteger(subtotalMinor + lineTotalMinor)) {
          const error = new Error("Order total exceeds supported limits.");
          error.statusCode = 400;
          throw error;
        }
        subtotalMinor += lineTotalMinor;
        orderItems.push({
          productId: product._id,
          sku: product.sku,
          name: product.name,
          image: product.images[product.mainImageIndex] || product.images[0],
          quantity,
          unitPriceMinor: product.priceMinor,
          lineTotalMinor,
          deliveryInfo: product.deliveryInfo || "",
          terms: product.terms || "",
        });
      }
      const totalAmount = subtotalMinor / 100;
      const debit = await User.updateOne(
        { _id: user._id, balance: { $gte: totalAmount } },
        { $inc: { balance: -totalAmount } },
        { session },
      );
      if (debit.modifiedCount !== 1) {
        const error = new Error("Insufficient wallet balance for this order.");
        error.statusCode = 400;
        throw error;
      }

      const initialStatus = "Confirmed";
      const paymentVerifiedAt = new Date();
      const [createdOrder] = await ProductOrder.create([{
        userId: user._id,
        idempotencyKey,
        buyer: { name: user.name, phone: user.phone },
        items: orderItems,
        subtotalMinor,
        feesMinor: 0,
        totalMinor: subtotalMinor,
        paymentMethod: "wallet",
        paymentRecipient: { accountNumber: "" },
        paymentStatus: "Verified",
        paymentVerifiedAt,
        paymentVerificationNote: "Wallet payment was debited when the order was placed.",
        fulfillmentMethod,
        deliveryAddress: fulfillmentMethod === "delivery" ? deliveryAddress.trim() : "",
        status: initialStatus,
        statusHistory: [{
          status: initialStatus,
          actorId: user._id,
          actorRole: "user",
          note: "Wallet payment was debited and inventory was committed.",
        }],
      }], { session });
      await LedgerEntry.create([{
        userId: user._id,
        type: "store_order_purchase",
        amount: -totalAmount,
        transactionKey: `store-order-purchase:${createdOrder._id}`,
        reference: {
          orderId: createdOrder._id,
          orderNumber: createdOrder.orderId,
        },
      }], { session });
      await Notification.create([{
        userId: user._id,
        title: "Order confirmed",
        message: `Order ${createdOrder.orderId} was paid from your wallet and is ready for fulfillment.`,
      }], { session });
      return createdOrder;
    });
    res.status(201).json({
      message: "Order placed and paid from your wallet. The store will now prepare your items.",
      order: orderResponse(order),
    });
  } catch (error) {
    console.error("Store order creation error:", error);
    if (error.code === 11000) {
      const order = await ProductOrder.findOne({ userId: req.user.userId, idempotencyKey });
      if (order) return res.status(200).json({ message: "Existing order returned.", order: orderResponse(order) });
    }
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to create order." });
  }
});

router.get("/orders/my-orders", async (req, res) => {
  try {
    const filter = { userId: req.user.userId };
    if (typeof req.query.status === "string" && ORDER_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const orders = await ProductOrder.find(filter)
      .select("-paymentEvidence")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json(orders.map((order) => orderResponse(order)));
  } catch (error) {
    console.error("User order history error:", error);
    res.status(500).json({ message: "Unable to load your orders." });
  }
});

router.get("/orders/:id", async (req, res) => {
  try {
    const filter = {
      userId: req.user.userId,
      $or: [{ _id: mongoose.isValidObjectId(req.params.id) ? req.params.id : null }, { orderId: req.params.id }],
    };
    const order = await ProductOrder.findOne(filter);
    if (!order) return res.status(404).json({ message: "Order not found." });
    res.json(orderResponse(order, true));
  } catch (error) {
    console.error("Order detail error:", error);
    res.status(500).json({ message: "Unable to load order details." });
  }
});

router.post("/orders/:id/payment-evidence", async (req, res) => {
  const { reference, evidence, fileName } = req.body;
  if (
    typeof reference !== "string" ||
    !reference.trim() ||
    reference.trim().length > 120 ||
    !validPaymentEvidence(evidence) ||
    typeof fileName !== "string" ||
    !fileName.trim() ||
    fileName.length > 160
  ) {
    return res.status(400).json({ message: "Provide a payment reference and a valid image or PDF receipt up to 1 MB." });
  }
  try {
    const order = await withMongoTransaction(async (session) => {
      const current = await ProductOrder.findOneAndUpdate(
        {
          _id: req.params.id,
          userId: req.user.userId,
          status: "Payment Pending",
          paymentStatus: "Pending",
        },
        {
          $set: {
            paymentReference: reference.trim(),
            paymentReferenceNormalized: reference.trim().normalize("NFKC").replace(/\s+/g, " ").toUpperCase(),
            paymentEvidence: evidence,
            paymentEvidenceName: fileName.trim(),
            paymentStatus: "Verification",
            status: "Payment Verification",
          },
          $push: {
            statusHistory: {
              status: "Payment Verification",
              actorId: req.user.userId,
              actorRole: "user",
              note: "Payment reference and evidence submitted.",
            },
          },
        },
        { new: true, session },
      );
      if (!current) {
        const error = new Error("This order is not awaiting payment evidence.");
        error.statusCode = 409;
        throw error;
      }
      await Notification.create([{
        userId: current.userId,
        title: "Payment evidence received",
        message: `Payment evidence for order ${current.orderId} is awaiting verification.`,
      }], { session });
      return current;
    });
    res.json({ message: "Payment evidence submitted for manual verification.", order: orderResponse(order) });
  } catch (error) {
    console.error("Order payment evidence error:", error);
    if (error.code === 11000) {
      return res.status(409).json({ message: "That payment reference has already been submitted for another order." });
    }
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to submit payment evidence." });
  }
});

router.post("/orders/:id/cancel", async (req, res) => {
  try {
    const order = await withMongoTransaction(async (session) => {
      const current = await ProductOrder.findOne({
        _id: req.params.id,
        userId: req.user.userId,
        status: "Payment Pending",
        paymentStatus: "Pending",
      }).session(session);
      if (!current) {
        const error = new Error("Only orders awaiting payment without submitted evidence can be cancelled by the customer.");
        error.statusCode = 409;
        throw error;
      }
      await releaseReservation(current, session);
      appendHistory(current, "Cancelled", req.user.userId, "user", "Cancelled before payment evidence was submitted.");
      await current.save({ session });
      return current;
    });
    res.json({ message: "Order cancelled.", order: orderResponse(order) });
  } catch (error) {
    console.error("User order cancellation error:", error);
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to cancel order." });
  }
});

router.get("/admin/summary", adminMiddleware, async (_req, res) => {
  try {
    const [products, totalOrders, pendingOrders] = await Promise.all([
      StoreProduct.aggregate([
        {
          $group: {
            _id: null,
            totalProducts: { $sum: 1 },
            activeProducts: { $sum: { $cond: [{ $eq: ["$status", "Published"] }, 1, 0] } },
            inactiveProducts: { $sum: { $cond: [{ $in: ["$status", ["Inactive", "Draft"]] }, 1, 0] } },
            outOfStockProducts: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: [{ $ifNull: ["$stock", null] }, null] },
                      { $lte: [{ $subtract: ["$stock", { $ifNull: ["$reservedStock", 0] }] }, 0] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      ProductOrder.countDocuments(),
      ProductOrder.countDocuments({ status: { $in: ["Payment Pending", "Payment Verification"] } }),
    ]);
    res.json({
      ...(products[0] || { totalProducts: 0, activeProducts: 0, inactiveProducts: 0, outOfStockProducts: 0 }),
      totalOrders,
      pendingOrders,
    });
  } catch (error) {
    console.error("Store admin summary error:", error);
    res.status(500).json({ message: "Unable to load product management summary." });
  }
});

router.get("/admin/products", adminMiddleware, async (_req, res) => {
  try {
    const products = await StoreProduct.find().sort({ createdAt: -1 }).lean();
    res.json(products.map(productResponse));
  } catch (error) {
    console.error("Store admin product list error:", error);
    res.status(500).json({ message: "Unable to load products." });
  }
});

function validateProductInput(body, partial = false) {
  const required = ["name", "category", "description", "images", "price", "sku"];
  if (!partial && required.some((field) => body[field] === undefined || body[field] === "")) {
    return "Complete all required product fields.";
  }
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > 160)) {
    return "Product name must contain 1 to 160 characters.";
  }
  if (body.category !== undefined && (typeof body.category !== "string" || !body.category.trim() || body.category.length > 80)) {
    return "Product category must contain 1 to 80 characters.";
  }
  if (body.description !== undefined && (typeof body.description !== "string" || !body.description.trim() || body.description.length > 4000)) {
    return "Product description must contain 1 to 4000 characters.";
  }
  if (body.price !== undefined && parseEtbToMinor(body.price) === null) {
    return "Product price must be greater than zero and have no more than two decimal places.";
  }
  if (
    body.stock !== undefined &&
    body.stock !== null &&
    body.stock !== "" &&
    (!Number.isSafeInteger(Number(body.stock)) || Number(body.stock) < 0)
  ) {
    return "Stock must be a non-negative whole number.";
  }
  if (body.sku !== undefined && (typeof body.sku !== "string" || !/^[a-z0-9][a-z0-9_-]{1,39}$/i.test(body.sku.trim()))) {
    return "SKU must be 2 to 40 letters, numbers, dashes, or underscores.";
  }
  if (body.images !== undefined && (
    !Array.isArray(body.images) ||
    body.images.length < 1 ||
    body.images.length > 5 ||
    body.images.some((image) => !validImage(image))
  )) {
    return "Upload one to five HTTPS or valid image files up to 1 MB each.";
  }
  if (
    body.mainImageIndex !== undefined &&
    (!Number.isInteger(Number(body.mainImageIndex)) || Number(body.mainImageIndex) < 0 || Number(body.mainImageIndex) > 4)
  ) {
    return "Choose a valid main product image.";
  }
  if (body.specifications !== undefined && (
    !Array.isArray(body.specifications) ||
    body.specifications.length > 30 ||
    body.specifications.some((item) =>
      typeof item?.name !== "string" ||
      typeof item?.value !== "string" ||
      !item.name.trim() ||
      !item.value.trim() ||
      item.name.length > 80 ||
      item.value.length > 500
    )
  )) {
    return "Product specifications are invalid.";
  }
  if (body.deliveryInfo !== undefined && (typeof body.deliveryInfo !== "string" || body.deliveryInfo.length > 1000)) {
    return "Delivery information must be 1000 characters or fewer.";
  }
  if (body.terms !== undefined && (typeof body.terms !== "string" || body.terms.length > 2000)) {
    return "Product terms must be 2000 characters or fewer.";
  }
  return "";
}

router.post("/admin/products", adminMiddleware, async (req, res) => {
  const validationError = validateProductInput(req.body);
  if (validationError) return res.status(400).json({ message: validationError });
  const status = req.body.status || "Draft";
  if (!["Draft", "Published", "Inactive"].includes(status)) {
    return res.status(400).json({ message: "Choose Draft, Published, or Inactive." });
  }
  try {
    const product = await StoreProduct.create({
      name: req.body.name.trim(),
      category: req.body.category.trim(),
      description: req.body.description.trim(),
      images: req.body.images,
      mainImageIndex: Number(req.body.mainImageIndex || 0),
      priceMinor: parseEtbToMinor(req.body.price),
      specifications: req.body.specifications || [],
      stock: req.body.stock == null || req.body.stock === "" ? null : Number(req.body.stock),
      sku: req.body.sku.trim().toUpperCase(),
      deliveryInfo: req.body.deliveryInfo?.trim() || "",
      terms: req.body.terms?.trim() || "",
      status,
      createdBy: req.user.userId,
      updatedBy: req.user.userId,
    });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "store_product_create",
      targetType: "StoreProduct",
      targetId: product._id,
      details: { name: product.name, sku: product.sku, status: product.status },
    });
    res.status(201).json({ message: "Product saved.", product: productResponse(product) });
  } catch (error) {
    console.error("Store product creation error:", error);
    res.status(error.code === 11000 ? 409 : 500).json({
      message: error.code === 11000 ? "That SKU is already in use." : "Unable to save product.",
    });
  }
});

router.put("/admin/products/:id", adminMiddleware, async (req, res) => {
  const validationError = validateProductInput(req.body, true);
  if (validationError) return res.status(400).json({ message: validationError });
  try {
    const current = await StoreProduct.findById(req.params.id);
    if (!current) return res.status(404).json({ message: "Product not found." });
    const updates = {};
    for (const field of ["name", "category", "description", "images", "specifications", "deliveryInfo", "terms"]) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    if (req.body.price !== undefined) updates.priceMinor = parseEtbToMinor(req.body.price);
    if (req.body.stock !== undefined) {
      const nextStock = req.body.stock === null || req.body.stock === ""
        ? null
        : Number(req.body.stock);
      if (nextStock !== null && nextStock < current.reservedStock) {
        return res.status(409).json({ message: "Stock cannot be reduced below quantities reserved for unpaid orders." });
      }
      updates.stock = nextStock;
    }
    if (req.body.sku !== undefined) updates.sku = req.body.sku.trim().toUpperCase();
    if (req.body.mainImageIndex !== undefined) updates.mainImageIndex = Number(req.body.mainImageIndex);
    if (req.body.status !== undefined) {
      if (!["Draft", "Published", "Inactive", "Archived"].includes(req.body.status)) {
        return res.status(400).json({ message: "Product status is invalid." });
      }
      updates.status = req.body.status;
    }
    updates.updatedBy = req.user.userId;
    Object.assign(current, updates);
    await current.save();
    await AuditLog.create({
      adminId: req.user.userId,
      action: "store_product_update",
      targetType: "StoreProduct",
      targetId: current._id,
      details: Object.keys(updates),
    });
    res.json({ message: "Product updated.", product: productResponse(current) });
  } catch (error) {
    console.error("Store product update error:", error);
    res.status(error.code === 11000 ? 409 : 500).json({
      message: error.code === 11000 ? "That SKU is already in use." : "Unable to update product.",
    });
  }
});

router.patch("/admin/products/:id/status", adminMiddleware, async (req, res) => {
  const { status } = req.body;
  if (!["Draft", "Published", "Inactive", "Archived"].includes(status)) {
    return res.status(400).json({ message: "Product status is invalid." });
  }
  try {
    const product = await StoreProduct.findByIdAndUpdate(
      req.params.id,
      { $set: { status, updatedBy: req.user.userId } },
      { new: true, runValidators: true },
    );
    if (!product) return res.status(404).json({ message: "Product not found." });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "store_product_status",
      targetType: "StoreProduct",
      targetId: product._id,
      details: { status },
    });
    res.json({ message: "Product status updated.", product: productResponse(product) });
  } catch (error) {
    console.error("Store product status error:", error);
    res.status(500).json({ message: "Unable to update product status." });
  }
});

router.delete("/admin/products/:id", adminMiddleware, async (req, res) => {
  try {
    const product = await StoreProduct.findById(req.params.id);
    if (!product) return res.status(404).json({ message: "Product not found." });
    const hasOrders = await ProductOrder.exists({ "items.productId": product._id });
    if (hasOrders) {
      product.status = "Archived";
      product.updatedBy = req.user.userId;
      await product.save();
    } else {
      await product.deleteOne();
    }
    await AuditLog.create({
      adminId: req.user.userId,
      action: hasOrders ? "store_product_archived" : "store_product_deleted",
      targetType: "StoreProduct",
      targetId: product._id,
      details: { name: product.name },
    });
    res.json({ message: hasOrders ? "Product archived to preserve order history." : "Product deleted." });
  } catch (error) {
    console.error("Store product delete error:", error);
    res.status(500).json({ message: "Unable to delete product." });
  }
});

router.get("/admin/orders", adminMiddleware, async (req, res) => {
  try {
    const filter = {};
    if (typeof req.query.status === "string" && ORDER_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (["telebirr", "bank", "wallet"].includes(req.query.paymentMethod)) {
      filter.paymentMethod = req.query.paymentMethod;
    }
    if (typeof req.query.from === "string" || typeof req.query.to === "string") {
      filter.createdAt = {};
      if (typeof req.query.from === "string" && Number.isFinite(new Date(req.query.from).getTime())) {
        filter.createdAt.$gte = new Date(req.query.from);
      }
      if (typeof req.query.to === "string" && Number.isFinite(new Date(req.query.to).getTime())) {
        filter.createdAt.$lte = new Date(req.query.to);
      }
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const search = req.query.search.trim().slice(0, 100);
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { orderId: { $regex: escaped, $options: "i" } },
        { "buyer.name": { $regex: escaped, $options: "i" } },
        { "buyer.phone": { $regex: escaped, $options: "i" } },
        { "items.name": { $regex: escaped, $options: "i" } },
        { "items.sku": { $regex: escaped, $options: "i" } },
      ];
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const requestedPage = Number.parseInt(req.query.page, 10);
    const page = paginated && Number.isInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = paginated && Number.isInteger(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : paginated ? 25 : 250;
    const total = paginated ? await ProductOrder.countDocuments(filter) : null;
    const totalPages = paginated ? Math.max(1, Math.ceil(total / limit)) : 1;
    const effectivePage = Math.min(page, totalPages);
    const orders = await ProductOrder.find(filter)
      .select("-paymentEvidence")
      .sort({ createdAt: -1 })
      .skip((effectivePage - 1) * limit)
      .limit(limit)
      .lean();
    const mappedOrders = orders.map((order) => orderResponse(order));
    if (paginated) {
      return res.json({
        orders: mappedOrders,
        pagination: {
          page: effectivePage,
          limit,
          total,
          totalPages,
        },
      });
    }
    res.json(mappedOrders);
  } catch (error) {
    console.error("Admin order list error:", error);
    res.status(500).json({ message: "Unable to load orders." });
  }
});

router.get("/admin/orders/:id", adminMiddleware, async (req, res) => {
  try {
    const order = await ProductOrder.findById(req.params.id).populate("userId", "name phone");
    if (!order) return res.status(404).json({ message: "Order not found." });
    res.json(orderResponse(order, true));
  } catch (error) {
    console.error("Admin order detail error:", error);
    res.status(400).json({ message: "Invalid order identifier." });
  }
});

router.patch("/admin/orders/:id/status", adminMiddleware, async (req, res) => {
  const { status, note = "", refundReference, restock } = req.body;
  if (!ORDER_STATUSES.includes(status) || typeof note !== "string" || note.trim().length > 1000) {
    return res.status(400).json({ message: "Provide a valid order status and note." });
  }
  if (
    status === "Refunded" &&
    (typeof restock !== "boolean" ||
      note.trim().length < 5)
  ) {
    return res.status(400).json({ message: "A refund requires a decision note and explicit stock disposition." });
  }
  if (status === "Confirmed" && note.trim().length < 5) {
    return res.status(400).json({ message: "Record how the external payment was verified before confirming the order." });
  }
  try {
    const order = await withMongoTransaction(async (session) => {
      const current = await ProductOrder.findById(req.params.id).session(session);
      if (!current) {
        const error = new Error("Order not found.");
        error.statusCode = 404;
        throw error;
      }
      const nextByStatus = {
        "Payment Pending": ["Confirmed", "Cancelled"],
        "Payment Verification": ["Confirmed", "Cancelled"],
        Confirmed: ["Processing", "Refunded"],
        Processing: ["Ready for Delivery", "Refunded"],
        "Ready for Delivery": ["Completed", "Refunded"],
        Completed: ["Refunded"],
        Pending: ["Confirmed", "Cancelled"],
        Cancelled: [],
        Refunded: [],
      };
      if (status === current.status) {
        const error = new Error("Order already has that status.");
        error.statusCode = 409;
        throw error;
      }
      if (!nextByStatus[current.status]?.includes(status)) {
        const error = new Error(`Cannot change an order from ${current.status} to ${status}.`);
        error.statusCode = 409;
        throw error;
      }
      if (status === "Confirmed") {
        if (current.paymentStatus !== "Pending" && current.paymentStatus !== "Verification") {
          const error = new Error("This order is not awaiting payment verification.");
          error.statusCode = 409;
          throw error;
        }
        for (const item of current.items) {
          const finiteStockProduct = await StoreProduct.findOneAndUpdate(
            {
              _id: item.productId,
              stock: { $ne: null, $gte: item.quantity },
              reservedStock: { $gte: item.quantity },
            },
            { $inc: { stock: -item.quantity, reservedStock: -item.quantity } },
            { new: true, session },
          );
          const product = finiteStockProduct || await StoreProduct.findOneAndUpdate(
            {
              _id: item.productId,
              stock: null,
              reservedStock: { $gte: item.quantity },
            },
            { $inc: { reservedStock: -item.quantity } },
            { new: true, session },
          );
          if (!product) {
            const error = new Error(`Reserved inventory for ${item.name} is no longer available.`);
            error.statusCode = 409;
            throw error;
          }
        }
        current.paymentStatus = "Verified";
        current.paymentVerificationNote = note.trim();
        current.paymentVerifiedBy = req.user.userId;
        current.paymentVerifiedAt = new Date();
      } else if (status === "Cancelled") {
        if (current.paymentStatus === "Verified") {
          const error = new Error("Verified payments require the documented refund workflow.");
          error.statusCode = 409;
          throw error;
        }
        if (current.paymentStatus === "Verification" && note.trim().length < 5) {
          const error = new Error("Explain how the submitted transfer was checked before cancelling.");
          error.statusCode = 400;
          throw error;
        }
        if (current.paymentStatus === "Verification") current.paymentStatus = "Rejected";
        await releaseReservation(current, session);
      } else if (status === "Refunded") {
        if (current.paymentStatus !== "Verified") {
          const error = new Error("Only paid and verified orders can be refunded.");
          error.statusCode = 409;
          throw error;
        }
        const walletPayment = current.paymentMethod === "wallet";
        if (
          !walletPayment &&
          (typeof refundReference !== "string" ||
            !refundReference.trim() ||
            refundReference.trim().length > 120)
        ) {
          const error = new Error("An external refund requires a valid transfer reference.");
          error.statusCode = 400;
          throw error;
        }
        if (restock) {
          for (const item of current.items) {
            await StoreProduct.updateOne(
              { _id: item.productId, stock: { $ne: null } },
              { $inc: { stock: item.quantity } },
              { session },
            );
          }
        }
        let refundReferenceValue =
          typeof refundReference === "string" ? refundReference.trim() : "";
        if (walletPayment) {
          const user = await User.findById(current.userId).session(session);
          if (!user) {
            const error = new Error("Order owner no longer exists; the wallet refund was not recorded.");
            error.statusCode = 404;
            throw error;
          }
          const refundAmount = current.totalMinor / 100;
          user.balance = Math.round((Number(user.balance || 0) + refundAmount) * 100) / 100;
          await user.save({ session });
          refundReferenceValue = `wallet-order-refund:${current._id}`;
          await LedgerEntry.create([{
            userId: current.userId,
            type: "store_order_refund",
            amount: refundAmount,
            transactionKey: refundReferenceValue,
            reference: {
              orderId: current._id,
              orderNumber: current.orderId,
            },
          }], { session });
        }
        current.paymentStatus = "Refunded";
        current.refund = {
          method: walletPayment ? "wallet" : "external",
          reference: refundReferenceValue,
          note: note.trim(),
          amountMinor: current.totalMinor,
          restocked: restock,
          processedBy: req.user.userId,
          processedAt: new Date(),
        };
        if (current.vipCommissionAmountMinor > 0 && !current.vipCommissionReversedAt) {
          const user = await User.findById(current.userId).session(session);
          if (!user) {
            const error = new Error("Order owner no longer exists; the commission refund was not recorded.");
            error.statusCode = 404;
            throw error;
          }
          const reversalAmount = current.vipCommissionAmountMinor / 100;
          user.balance -= reversalAmount;
          await user.save({ session });
          current.vipCommissionReversedAt = new Date();
          await LedgerEntry.create([{
            userId: current.userId,
            type: "vip_commission_reversal",
            amount: -reversalAmount,
            transactionKey: `vip-store-order-refund:${current._id}`,
            reference: {
              orderId: current._id,
              orderNumber: current.orderId,
              originalCommissionMinor: current.vipCommissionAmountMinor,
            },
          }], { session });
        }
      } else if (["Processing", "Ready for Delivery", "Completed"].includes(status) &&
        current.paymentStatus !== "Verified") {
        const error = new Error("Verify the manual payment before fulfillment.");
        error.statusCode = 409;
        throw error;
      }
      if (status === "Completed") {
        const membership = await VipMembership.findOne({
          userId: current.userId,
          status: "Approved",
        }).session(session);
        const platformSettings = await SystemSetting.findOne({ key: "platform" })
          .select("vipSettings")
          .session(session);
        const user = await User.findById(current.userId).session(session);
        if (!user) {
          const error = new Error("Order owner no longer exists.");
          error.statusCode = 404;
          throw error;
        }
        const vipSettings = getVipSettings(platformSettings);
        const commissionMinor =
          membership && vipSettings.enabled
            ? Math.round(current.totalMinor * vipSettings.storeOrderCommissionPercent / 100)
            : 0;
        if (commissionMinor > 0) {
          const commissionAmount = commissionMinor / 100;
          user.balance += commissionAmount;
          await user.save({ session });
          current.vipCommissionAmountMinor = commissionMinor;
          await LedgerEntry.create([{
            userId: current.userId,
            type: "vip_commission",
            amount: commissionAmount,
            transactionKey: `vip-store-order:${current._id}`,
            reference: {
              orderId: current._id,
              orderNumber: current.orderId,
              baseAmount: current.totalMinor / 100,
              commissionPercent: vipSettings.storeOrderCommissionPercent,
            },
          }], { session });
        }
      }

      appendHistory(current, status, req.user.userId, "admin", note.trim());
      await current.save({ session });
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "store_order_status",
        targetType: "ProductOrder",
        targetId: current._id,
        details: {
          orderId: current.orderId,
          previousStatus: current.statusHistory[current.statusHistory.length - 2]?.status,
          status,
          note: note.trim(),
          refundReference: status === "Refunded" ? current.refund.reference : undefined,
          refundMethod: status === "Refunded" ? current.refund.method : undefined,
          restocked: status === "Refunded" ? restock : undefined,
        },
      }], { session });
      await Notification.create([{
        userId: current.userId,
        title: status === "Confirmed" ? "Order payment verified" : `Order ${status.toLowerCase()}`,
        message: `Order ${current.orderId} is now ${status}.${note.trim() ? ` ${note.trim()}` : ""}`,
      }], { session });
      return current;
    });
    res.json({ message: "Order updated.", order: orderResponse(order) });
  } catch (error) {
    console.error("Admin order update error:", error);
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to update order." });
  }
});

module.exports = router;
