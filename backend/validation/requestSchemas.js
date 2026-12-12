const { z } = require("zod");

const phone = z.string().trim().min(1).max(32);
const password = z.string().min(1).max(128);
const money = z.union([
  z.number().finite(),
  z.string().trim().max(16).regex(/^\d+(?:\.\d{1,2})?$/),
]);

const authSchemas = {
  register: z.object({
    name: z.string().trim().min(2).max(120),
    phone,
    password,
    referralCode: z.string().trim().max(32).optional(),
  }),
  login: z.object({ phone, password }),
  forgotPassword: z.object({ phone }),
  resetPassword: z.object({
    phone,
    token: z.string().regex(/^\d{6}$/),
    newPassword: password,
  }),
};

const adminUserSchemas = {
  create: z.object({
    name: z.string().trim().min(2).max(120),
    phone,
    password,
  }),
  update: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: phone.optional(),
  }).refine((value) => Object.keys(value).length > 0),
  hardDelete: z.object({
    reason: z.string().trim().min(10).max(500),
  }),
};

const financialSchemas = {
  deposit: z.object({
    amount: money,
    paymentMethod: z.enum(["telebirr", "bank"]),
    reference: z.string().trim().min(1).max(120),
    paymentEvidence: z.string().min(1).max(1400000),
    investmentProductId: z.string().max(64).nullable().optional(),
    reservationId: z.string().max(64).nullable().optional(),
  }),
  agentPaymentReservation: z.object({
    amountMinor: z.number().int().positive(),
    paymentMethod: z.enum(["telebirr", "bank"]),
    agentId: z.string().max(64).optional(),
  }),
  withdrawal: z.object({
    amount: money,
    paymentMethod: z.enum(["telebirr", "bank"]),
    accountNumber: z.string().trim().min(1).max(64),
  }),
  storeOrder: z.object({
    items: z.array(z.object({
      productId: z.string().min(1).max(64),
      quantity: z.union([z.number().int(), z.string().max(9).regex(/^\d+$/)]),
    })).min(1).max(20),
    fulfillmentMethod: z.enum(["delivery", "collection"]),
    deliveryAddress: z.string().max(1000).optional(),
    acceptedTerms: z.boolean(),
  }),
  agentCollection: z.object({
    amount: money,
    reference: z.string().trim().min(1).max(120),
    evidence: z.string().min(1).max(1400000),
  }),
  agentSettlement: z.object({
    depositIds: z.array(z.string().min(1).max(64)).min(1).max(50),
    transferReference: z.string().trim().min(1).max(120),
    transferEvidence: z.string().min(1).max(1400000),
  }),
  payoutSubmission: z.object({
    paymentReference: z.string().trim().min(1).max(120),
    payoutEvidence: z.string().min(1).max(1400000),
  }),
  settlementReview: z.object({
    status: z.enum(["Verified", "Rejected"]),
    verificationNote: z.string().trim().min(1).max(500),
    evidenceChecked: z.boolean().optional(),
  }),
  depositReview: z.object({
    status: z.enum(["Approved", "Rejected"]),
    verificationNote: z.string().trim().min(1).max(500),
    evidenceChecked: z.boolean().optional(),
  }),
  withdrawalReview: z.object({
    status: z.enum(["Processing", "Completed", "Rejected"]),
    payoutOperatorId: z.string().max(64).optional(),
    verificationNote: z.string().max(500).optional(),
    evidenceChecked: z.boolean().optional(),
  }),
  referralReview: z.object({
    status: z.enum(["Active", "Flagged"]),
    reviewNote: z.string().trim().min(1).max(500),
  }),
};

module.exports = { authSchemas, adminUserSchemas, financialSchemas };
