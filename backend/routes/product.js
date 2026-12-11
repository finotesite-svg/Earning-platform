const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const Investment = require('../models/Investment');
const UserPlan = require('../models/UserPlan');
const User = require('../models/User');
const Referral = require('../models/Referral');
const LedgerEntry = require('../models/LedgerEntry');
const Notification = require('../models/Notification');
const SystemSetting = require('../models/SystemSetting');
const AuditLog = require('../models/AuditLog');
const withMongoTransaction = require('../utils/withMongoTransaction');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { isTaskPlanPurchasesEnabled } = require('../config/investmentCyclePolicy');
const { getDayKey, toMinorUnits } = require('../utils/taskPlanPolicy');

const MAX_PRODUCT_IMAGE_BYTES = 1024 * 1024;
const MAX_DUE_DILIGENCE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_DUE_DILIGENCE_VALUE_LENGTH = 2800000;
const calculateConfiguredCycleCredits = (dailyReturn, cycleDays) =>
  Number(dailyReturn || 0) * Number(cycleDays || 0);
const productResponse = (product) => {
  const result = product.toObject ? product.toObject() : product;
  const taskPlanPriceMinor = Number(result.taskPlanPriceMinor || 0);
  const referralBonusType = result.referralBonusType || 'none';
  return {
    ...result,
    price: taskPlanPriceMinor ? taskPlanPriceMinor / 100 : result.price,
    taskPlanPrice: taskPlanPriceMinor / 100,
    dailyTaskCap: Number(result.dailyTaskCapMinor || 0) / 100,
    totalCap: Number(result.totalCapMinor || 0) / 100,
    referralBonusValue: referralBonusType === 'percent'
      ? Number(result.referralBonusRateBps || 0) / 100
      : Number(result.referralBonusFixedMinor || 0) / 100,
    totalRevenue: calculateConfiguredCycleCredits(result.dailyReturn, result.cycleDays),
  };
};

const normalizeTaskPlanConfig = (input, current = {}) => {
  const priceInput = input.price !== undefined
    ? input.price
    : Number(current.taskPlanPriceMinor ?? toMinorUnits(current.price) ?? 0) / 100;
  const dailyCapInput = input.dailyTaskCap !== undefined
    ? input.dailyTaskCap
    : Number(current.dailyTaskCapMinor || 0) / 100;
  const durationInput = input.durationDays !== undefined
    ? input.durationDays
    : current.durationDays;
  const totalCapInput = input.totalCap !== undefined
    ? input.totalCap
    : current.totalCapIsDerived
      ? ''
      : Number(current.totalCapMinor || 0) / 100;
  const totalCapIsDerived =
    totalCapInput === '' || totalCapInput === null || totalCapInput === undefined;
  const priceMinor = toMinorUnits(priceInput);
  const dailyTaskCapMinor = toMinorUnits(dailyCapInput);
  const durationDays = Number(durationInput);
  const totalCapMinor = totalCapIsDerived
    ? dailyTaskCapMinor * durationDays
    : toMinorUnits(totalCapInput);
  const maxTasksInput = input.maxTasksPerDay !== undefined
    ? input.maxTasksPerDay
    : current.maxTasksPerDay;
  const maxTasksPerDay = maxTasksInput === '' || maxTasksInput === null || maxTasksInput === undefined
    ? null
    : Number(maxTasksInput);
  const rewardMultiplier = Number(input.rewardMultiplier ?? current.rewardMultiplier ?? 1);
  const referralBonusType = input.referralBonusType ?? current.referralBonusType ?? 'none';
  const existingReferralValue = referralBonusType === 'percent'
    ? Number(current.referralBonusRateBps || 0) / 100
    : Number(current.referralBonusFixedMinor || 0) / 100;
  const referralBonusValue = Number(input.referralBonusValue ?? existingReferralValue);
  const referralBonusRateBps = referralBonusType === 'percent'
    ? Math.round(referralBonusValue * 100)
    : 0;
  const referralBonusFixedMinor = referralBonusType === 'fixed'
    ? toMinorUnits(referralBonusValue)
    : 0;

  if (
    !Number.isSafeInteger(priceMinor) || priceMinor <= 0 ||
    !Number.isSafeInteger(dailyTaskCapMinor) || dailyTaskCapMinor <= 0 ||
    !Number.isSafeInteger(durationDays) || durationDays <= 0 ||
    !Number.isSafeInteger(totalCapMinor) || totalCapMinor < dailyTaskCapMinor ||
    maxTasksPerDay !== null &&
      (!Number.isSafeInteger(maxTasksPerDay) || maxTasksPerDay <= 0) ||
    !Number.isFinite(rewardMultiplier) || rewardMultiplier <= 0 ||
    !['none', 'percent', 'fixed'].includes(referralBonusType) ||
    !Number.isFinite(referralBonusValue) || referralBonusValue < 0 ||
    referralBonusType === 'percent' &&
      (referralBonusValue > 100 || !Number.isSafeInteger(referralBonusRateBps)) ||
    referralBonusType === 'fixed' &&
      (!Number.isSafeInteger(referralBonusFixedMinor) || referralBonusFixedMinor < 0)
  ) {
    return null;
  }
  return {
    price: priceMinor / 100,
    taskPlanPriceMinor: priceMinor,
    dailyTaskCapMinor,
    totalCapMinor,
    totalCapIsDerived,
    durationDays,
    maxTasksPerDay,
    rewardMultiplier,
    referralBonusType,
    referralBonusRateBps,
    referralBonusFixedMinor,
    taskPlanEnabled: true,
  };
};

const isSecureUrl = (value) => {
  if (typeof value !== 'string' || !value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const isValidDueDiligenceResource = (value) => {
  if (typeof value !== 'string' || value.length > MAX_DUE_DILIGENCE_VALUE_LENGTH) return false;
  if (isSecureUrl(value)) return true;
  const match = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([a-z0-9+/]+=*)$/i.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_DUE_DILIGENCE_FILE_BYTES) return false;
  const mime = match[1].toLowerCase();
  if (mime === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (mime === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mime === 'image/jpeg') {
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  }
  return bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';
};

const isValidProductImage = (value) => {
  if (typeof value !== 'string' || value.length > 1500000) return false;
  if (/^https:\/\/\S+$/i.test(value)) return isSecureUrl(value);
  const match = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+=*)$/i.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_PRODUCT_IMAGE_BYTES) return false;
  const mime = match[1].toLowerCase();
  if (mime === 'png') {
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mime === 'jpeg') {
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  }
  return bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';
};

// USER ROUTES

router.get('/status', (_req, res) => {
  res.json({ purchasesEnabled: isTaskPlanPurchasesEnabled() });
});

// Get all active products
router.get('/', async (req, res) => {
  try {
    const { category, search } = req.query;
    const filter = { isActive: true, taskPlanEnabled: true };
    
    if (category && category !== 'all') {
      filter.category = category;
    }
    
    if (search?.trim()) {
      filter.$or = [
        { name: { $regex: search.trim(), $options: 'i' } },
        { description: { $regex: search.trim(), $options: 'i' } }
      ];
    }
    
    const products = await Product.find(filter).sort({ createdAt: -1 });
    res.json(products.map(productResponse));
  } catch (error) {
    console.error('Error loading products:', error);
    res.status(500).json({ message: 'Unable to load products.' });
  }
});

// Get single product details
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      isActive: true,
      taskPlanEnabled: true,
    });
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    res.json(productResponse(product));
  } catch (error) {
    console.error('Error loading product:', error);
    res.status(500).json({ message: 'Unable to load product.' });
  }
});

router.post('/:id/invest', authMiddleware, (_req, res) => {
  res.status(410).json({
    message: 'Investment-cycle purchases are retired. Purchase a task plan instead; existing investments are unaffected.',
  });
});

router.post('/:id/buy-plan', authMiddleware, async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key');
  if (!idempotencyKey || idempotencyKey.length > 128) {
    return res.status(400).json({ message: 'A valid Idempotency-Key header is required.' });
  }
  try {
    const previousPlan = await UserPlan.findOne({
      userId: req.user.userId,
      idempotencyKey,
    });
    if (previousPlan) {
      return res.status(200).json({ message: 'Existing task plan purchase returned.', plan: previousPlan });
    }
    if (!isTaskPlanPurchasesEnabled()) {
      return res.status(503).json({ message: 'Task plan purchases are paused by configuration.' });
    }

    const now = new Date();
    const plan = await withMongoTransaction(async (session) => {
      const previous = await UserPlan.findOne({
        userId: req.user.userId,
        idempotencyKey,
      }).session(session);
      if (previous) return previous;

      await UserPlan.updateMany(
        { userId: req.user.userId, status: 'Active', endDate: { $lt: now } },
        { $set: { status: 'Completed', completedAt: now } },
        { session },
      );
      await UserPlan.updateMany(
        {
          userId: req.user.userId,
          status: 'Active',
          $expr: { $gte: ['$totalEarnedMinor', '$totalCapMinor'] },
        },
        { $set: { status: 'Completed', completedAt: now } },
        { session },
      );
      const activePlan = await UserPlan.findOne({
        userId: req.user.userId,
        status: 'Active',
        startDate: { $lte: now },
        endDate: { $gte: now },
      }).session(session);
      if (activePlan) {
        const error = new Error('Complete your current task plan before buying another one.');
        error.statusCode = 409;
        throw error;
      }

      const product = await Product.findOne({
        _id: req.params.id,
        isActive: true,
        taskPlanEnabled: true,
      }).session(session);
      if (!product) {
        const error = new Error('Task plan not found or no longer available.');
        error.statusCode = 404;
        throw error;
      }
      if (product.stock !== null && product.stock <= 0) {
        const error = new Error('Task plan is out of stock.');
        error.statusCode = 400;
        throw error;
      }

      const priceMinor = Number(product.taskPlanPriceMinor);
      if (!Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
        const error = new Error('This task plan is not configured for purchases.');
        error.statusCode = 409;
        throw error;
      }
      const user = await User.findById(req.user.userId).session(session);
      if (!user) {
        const error = new Error('User not found.');
        error.statusCode = 404;
        throw error;
      }
      const price = priceMinor / 100;
      if (Number(user.balance) < price) {
        const error = new Error(`Insufficient balance. You need ${price.toFixed(2)} ETB but have ${Number(user.balance).toFixed(2)} ETB.`);
        error.statusCode = 400;
        throw error;
      }

      if (product.minimumRechargeBalance > 0) {
        const totalDeposits = await LedgerEntry.aggregate([
          { $match: { userId: user._id, type: 'deposit' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]).session(session);
        const verifiedRecharge = totalDeposits.length ? totalDeposits[0].total : 0;
        if (verifiedRecharge < product.minimumRechargeBalance) {
          const error = new Error(`This plan requires verified deposits of at least ${product.minimumRechargeBalance} ETB.`);
          error.statusCode = 400;
          throw error;
        }
      }

      user.balance = Number((Number(user.balance) - price).toFixed(2));
      await user.save({ session });
      if (product.stock !== null) {
        product.stock -= 1;
        await product.save({ session });
      }

      const endDate = new Date(now.getTime() + product.durationDays * 24 * 60 * 60 * 1000);
      if (!Number.isFinite(endDate.getTime())) {
        const error = new Error('Task plan duration is invalid.');
        error.statusCode = 400;
        throw error;
      }
      const settings = await SystemSetting.findOne({ key: 'platform' }).session(session);
      const dayTimezone = settings?.taskPlanDayTimezone || 'Africa/Addis_Ababa';
      const [createdPlan] = await UserPlan.create([{
        userId: user._id,
        productId: product._id,
        productName: product.name,
        productImage: product.image,
        idempotencyKey,
        priceMinor,
        durationDays: product.durationDays,
        dailyTaskCapMinor: product.dailyTaskCapMinor,
        totalCapMinor: product.totalCapMinor,
        totalCapIsDerived: product.totalCapIsDerived,
        maxTasksPerDay: product.maxTasksPerDay,
        rewardMultiplier: product.rewardMultiplier,
        referralBonusType: product.referralBonusType,
        referralBonusRateBps: product.referralBonusRateBps,
        referralBonusFixedMinor: product.referralBonusFixedMinor,
        startDate: now,
        endDate,
        todayDate: getDayKey(now, dayTimezone),
      }], { session });

      await LedgerEntry.create([{
        userId: user._id,
        type: 'task_plan_purchase',
        amount: -price,
        transactionKey: `task-plan-purchase:${createdPlan._id}`,
        reference: {
          userPlanId: createdPlan._id,
          productId: product._id,
          productName: product.name,
          priceMinor,
        },
      }], { session });

      if (user.referredBy && product.referralBonusType !== 'none') {
        const referral = await Referral.findOne({
          referrerId: user.referredBy,
          referredUserId: user._id,
          status: 'Active',
        }).session(session);
        const referrer = referral
          ? await User.findOne({
            _id: user.referredBy,
            role: 'user',
            isActive: true,
          }).session(session)
          : null;
        const bonusMinor = product.referralBonusType === 'percent'
          ? Math.floor((priceMinor * Number(product.referralBonusRateBps || 0)) / 10000)
          : Number(product.referralBonusFixedMinor || 0);
        if (referrer && Number.isSafeInteger(bonusMinor) && bonusMinor > 0) {
          const bonus = bonusMinor / 100;
          referrer.balance = Number((Number(referrer.balance || 0) + bonus).toFixed(2));
          await referrer.save({ session });
          await LedgerEntry.create([{
            userId: referrer._id,
            type: 'referral_bonus',
            amount: bonus,
            transactionKey: `task-plan-referral:${createdPlan._id}`,
            reference: {
              source: 'task_plan_purchase',
              userPlanId: createdPlan._id,
              productId: product._id,
              productName: product.name,
              purchaserId: user._id,
              bonusType: product.referralBonusType,
              bonusRateBps: product.referralBonusRateBps,
              bonusMinor,
            },
          }], { session });
          await Notification.create([{
            userId: referrer._id,
            title: 'Direct referral task-plan bonus',
            message: `${bonus.toFixed(2)} ETB was credited after your direct referral purchased ${product.name}.`,
          }], { session });
        }
      }

      await Notification.create([{
        userId: user._id,
        title: 'Task plan activated',
        message: `${product.name} is active. Earnings depend on completing tasks and admin approval; no daily amount is credited automatically.`,
      }], { session });
      await AuditLog.create([{
        actorId: user._id,
        action: 'task_plan_purchase',
        targetType: 'UserPlan',
        targetId: createdPlan._id,
        details: { productId: product._id, priceMinor },
      }], { session });
      return createdPlan;
    });

    res.status(201).json({
      message: 'Task plan purchased. Complete tasks and submit proof to earn approved rewards.',
      plan,
    });
  } catch (error) {
    console.error('Task plan purchase error:', error);
    if (error.code === 11000) {
      const existing = await UserPlan.findOne({
        userId: req.user.userId,
        idempotencyKey,
      });
      if (existing) {
        return res.status(200).json({ message: 'Existing task plan purchase returned.', plan: existing });
      }
      const active = await UserPlan.findOne({
        userId: req.user.userId,
        status: 'Active',
        endDate: { $gte: new Date() },
      });
      if (active) {
        return res.status(409).json({ message: 'Complete your current task plan before buying another one.' });
      }
    }
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Unable to purchase the task plan.',
    });
  }
});

// Get user's investments (requires auth)
router.get('/user/my-investments', authMiddleware, async (req, res) => {
  try {
    const { status = 'all' } = req.query;
    const filter = { userId: req.user.userId };
    
    if (status !== 'all') {
      filter.status = status === 'active' ? 'Active' : 'Completed';
    }
    
    const investments = await Investment.find(filter)
      .populate('productId', 'name image category')
      .sort({ purchasedAt: -1 });
    
    // Calculate statistics
    const stats = {
      totalInvested: 0,
      totalEarned: 0,
      activeCount: 0,
      completedCount: 0
    };
    
    investments.forEach(inv => {
      stats.totalInvested += inv.investmentAmount;
      stats.totalEarned += inv.totalEarned;
      if (inv.status === 'Active') stats.activeCount++;
      if (inv.status === 'Completed') stats.completedCount++;
    });
    
    res.json({ investments, stats });
  } catch (error) {
    console.error('Error loading investments:', error);
    res.status(500).json({ message: 'Unable to load investments.' });
  }
});

router.get('/user/my-plans', authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    const userId = req.user.userId;
    await UserPlan.updateMany(
      {
        userId,
        status: 'Active',
        $or: [
          { endDate: { $lt: now } },
          { $expr: { $gte: ['$totalEarnedMinor', '$totalCapMinor'] } },
        ],
      },
      { $set: { status: 'Completed', completedAt: now } },
    );
    const { status = 'all' } = req.query;
    const filter = { userId };
    if (status === 'active') filter.status = 'Active';
    if (status === 'completed') filter.status = 'Completed';
    const [plans, settings] = await Promise.all([
      UserPlan.find(filter).sort({ startDate: -1 }),
      SystemSetting.findOne({ key: 'platform' }).select('taskPlanDayTimezone'),
    ]);
    const dayTimezone = settings?.taskPlanDayTimezone || 'Africa/Addis_Ababa';
    const todayDate = getDayKey(now, dayTimezone);
    const planResponses = plans.map((plan) => {
      const currentTodayEarnedMinor =
        plan.todayDate === todayDate ? plan.todayEarnedMinor : 0;
      const currentTodayTaskCount =
        plan.todayDate === todayDate ? plan.todayTaskCount : 0;
      return {
        ...plan.toObject(),
        todayDate,
        todayEarnedMinor: currentTodayEarnedMinor,
        todayTaskCount: currentTodayTaskCount,
        todayRemainingMinor: Math.max(0, plan.dailyTaskCapMinor - currentTodayEarnedMinor),
        totalRemainingMinor: Math.max(0, plan.totalCapMinor - plan.totalEarnedMinor),
      };
    });
    const activePlan = planResponses.find((plan) =>
      plan.status === 'Active' &&
      plan.startDate <= now &&
      plan.endDate >= now &&
      plan.totalRemainingMinor > 0,
    ) || null;
    res.json({
      plans: planResponses,
      activePlan,
      dayTimezone,
      stats: {
        activeCount: planResponses.filter((plan) => plan.status === 'Active').length,
        completedCount: planResponses.filter((plan) => plan.status === 'Completed').length,
        totalTaskEarnedMinor: planResponses.reduce((total, plan) => total + plan.totalEarnedMinor, 0),
      },
    });
  } catch (error) {
    console.error('Task plan list error:', error);
    res.status(500).json({ message: 'Unable to load your task plans.' });
  }
});

// ADMIN ROUTES

// Create product (admin only)
router.post('/admin/products', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { 
      name, description, image, dailyReturn, cycleDays,
      minimumRechargeBalance, category, stock, businessActivity = '',
      businessEvidenceUrl = '', termsUrl = '', termsReviewed = false,
    } = req.body;
    
    if (
      typeof name !== 'string' ||
      typeof description !== 'string' ||
      typeof image !== 'string' ||
      !name.trim() ||
      !description.trim() ||
      !isValidProductImage(image.trim())
    ) {
      return res.status(400).json({ message: 'Name and description are required; provide a valid HTTPS image URL or PNG, JPEG, or WebP image up to 1 MB.' });
    }
    const taskPlanConfig = normalizeTaskPlanConfig(req.body);
    if (!taskPlanConfig) {
      return res.status(400).json({
        message: 'Provide a valid price, daily task cap, duration, total cap, task limit, reward multiplier, and direct referral bonus.',
      });
    }

    const numericDailyReturn = dailyReturn === undefined || dailyReturn === ''
      ? 0
      : Number(dailyReturn);
    const numericCycleDays = cycleDays === undefined || cycleDays === ''
      ? taskPlanConfig.durationDays
      : Number(cycleDays);
    const numericStock = stock === null || stock === '' || stock === undefined
      ? null
      : Number(stock);
    if (!Number.isFinite(numericDailyReturn) || numericDailyReturn < 0) {
      return res.status(400).json({ message: 'Legacy daily return must be zero or a positive number.' });
    }
    
    if (!Number.isInteger(numericCycleDays) || numericCycleDays <= 0) {
      return res.status(400).json({ message: 'Duration must be a positive integer.' });
    }
    if (
      typeof businessActivity !== 'string' ||
      typeof businessEvidenceUrl !== 'string' ||
      typeof termsUrl !== 'string' ||
      businessActivity.length > 1000 ||
      (businessEvidenceUrl && !isValidDueDiligenceResource(businessEvidenceUrl)) ||
      (termsUrl && !isValidDueDiligenceResource(termsUrl)) ||
      typeof termsReviewed !== 'boolean' ||
      (numericStock !== null && (!Number.isInteger(numericStock) || numericStock < 0))
    ) {
      return res.status(400).json({ message: 'Business evidence, terms, or stock details are invalid.' });
    }
    const numericMinimumRecharge = Number(minimumRechargeBalance || 0);
    if (!Number.isFinite(numericMinimumRecharge) || numericMinimumRecharge < 0) {
      return res.status(400).json({ message: 'Minimum verified deposits must be zero or a positive number.' });
    }
    
    const dueDiligenceComplete = Boolean(
      businessActivity.trim() &&
      isValidDueDiligenceResource(businessEvidenceUrl) &&
      isValidDueDiligenceResource(termsUrl) &&
      termsReviewed,
    );
    const totalRevenue = calculateConfiguredCycleCredits(numericDailyReturn, numericCycleDays);
    
    const product = await Product.create({
      name: name.trim(),
      description: description.trim(),
      image: image.trim(),
      ...taskPlanConfig,
      dailyReturn: numericDailyReturn,
      cycleDays: numericCycleDays,
      totalRevenue,
      minimumRechargeBalance: numericMinimumRecharge,
      category: typeof category === 'string' && category.trim() ? category.trim() : 'general',
      businessActivity: businessActivity.trim(),
      businessEvidenceUrl: businessEvidenceUrl.trim(),
      termsUrl: termsUrl.trim(),
      termsReviewedAt: dueDiligenceComplete ? new Date() : undefined,
      termsReviewedBy: dueDiligenceComplete ? req.user.userId : undefined,
      isActive: dueDiligenceComplete && req.body.isActive === true,
      stock: numericStock,
      createdBy: req.user.userId
    });
    await AuditLog.create({
      adminId: req.user.userId,
      action: 'task_plan_create',
      targetType: 'Product',
      targetId: product._id,
      details: {
        name: product.name,
        isActive: product.isActive,
        termsReviewed: dueDiligenceComplete,
        taskPlan: {
          priceMinor: product.taskPlanPriceMinor,
          dailyTaskCapMinor: product.dailyTaskCapMinor,
          totalCapMinor: product.totalCapMinor,
          durationDays: product.durationDays,
          maxTasksPerDay: product.maxTasksPerDay,
          rewardMultiplier: product.rewardMultiplier,
          referralBonusType: product.referralBonusType,
          referralBonusRateBps: product.referralBonusRateBps,
          referralBonusFixedMinor: product.referralBonusFixedMinor,
        },
      },
    });
    res.status(201).json({ message: 'Product created successfully.', product });
  } catch (error) {
    console.error('Product creation error:', error);
    res.status(500).json({ message: 'Unable to create product.' });
  }
});

// Update product (admin only)
router.patch('/admin/products/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const updates = {};
    const allowed = [
      'name', 'description', 'image', 'price', 'dailyReturn', 'cycleDays',
      'minimumRechargeBalance', 'category', 'stock', 'isActive',
      'businessActivity', 'businessEvidenceUrl', 'termsUrl',
    ];
    
    allowed.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });
    const currentProduct = await Product.findById(req.params.id);
    if (!currentProduct) return res.status(404).json({ message: 'Product not found.' });

    if (updates.price !== undefined) updates.price = Number(updates.price);
    if (updates.dailyReturn !== undefined) updates.dailyReturn = Number(updates.dailyReturn);
    if (updates.cycleDays !== undefined) updates.cycleDays = Number(updates.cycleDays);
    if (updates.stock !== undefined && updates.stock !== null) updates.stock = Number(updates.stock);
    if (updates.image !== undefined) {
      if (typeof updates.image !== 'string') {
        return res.status(400).json({
          message: 'Provide a valid HTTPS image URL or PNG, JPEG, or WebP image up to 1 MB.',
        });
      }
      const image = updates.image.trim();
      if (!isValidProductImage(image) && image !== currentProduct.image) {
        return res.status(400).json({
          message: 'Provide a valid HTTPS image URL or PNG, JPEG, or WebP image up to 1 MB.',
        });
      }
      updates.image = image === currentProduct.image ? currentProduct.image : image;
    }
    if (
      req.body.isActive !== undefined &&
      typeof req.body.isActive !== 'boolean'
    ) {
      return res.status(400).json({ message: 'Product activation must be explicitly selected.' });
    }
    if (req.body.termsReviewed !== undefined && typeof req.body.termsReviewed !== 'boolean') {
      return res.status(400).json({ message: 'Terms review must be explicitly confirmed.' });
    }
    if (
      updates.price !== undefined && (!Number.isFinite(updates.price) || updates.price <= 0) ||
      updates.dailyReturn !== undefined && (!Number.isFinite(updates.dailyReturn) || updates.dailyReturn <= 0) ||
      updates.cycleDays !== undefined && (!Number.isInteger(updates.cycleDays) || updates.cycleDays <= 0) ||
      updates.stock !== undefined && updates.stock !== null &&
        (!Number.isInteger(updates.stock) || updates.stock < 0) ||
      updates.minimumRechargeBalance !== undefined &&
        (!Number.isFinite(Number(updates.minimumRechargeBalance)) || Number(updates.minimumRechargeBalance) < 0)
    ) {
      return res.status(400).json({ message: 'Product price, return, cycle, stock, or minimum balance is invalid.' });
    }
    if (updates.minimumRechargeBalance !== undefined) {
      updates.minimumRechargeBalance = Number(updates.minimumRechargeBalance);
    }
    if (
      (updates.businessActivity !== undefined &&
        (typeof updates.businessActivity !== 'string' || updates.businessActivity.length > 1000)) ||
      (updates.businessEvidenceUrl !== undefined &&
        (typeof updates.businessEvidenceUrl !== 'string' ||
          (updates.businessEvidenceUrl &&
            !isValidDueDiligenceResource(updates.businessEvidenceUrl)))) ||
      (updates.termsUrl !== undefined &&
        (typeof updates.termsUrl !== 'string' ||
          (updates.termsUrl && !isValidDueDiligenceResource(updates.termsUrl))))
    ) {
      return res.status(400).json({ message: 'Business activity and evidence details are invalid.' });
    }

    const taskPlanConfig = normalizeTaskPlanConfig(req.body, currentProduct.toObject());
    if (!taskPlanConfig) {
      return res.status(400).json({
        message: 'Provide a valid price, daily task cap, duration, total cap, task limit, reward multiplier, and direct referral bonus.',
      });
    }
    Object.assign(updates, taskPlanConfig);
    
    // Recalculate totalRevenue if daily return or cycle days changed
    const newDailyReturn = updates.dailyReturn !== undefined ? updates.dailyReturn : currentProduct.dailyReturn;
    const newCycleDays = updates.cycleDays !== undefined ? updates.cycleDays : currentProduct.cycleDays;
    updates.totalRevenue = calculateConfiguredCycleCredits(newDailyReturn, newCycleDays);
    
    const diligenceFields = ['businessActivity', 'businessEvidenceUrl', 'termsUrl'];
    const diligenceChanged = diligenceFields.some((field) =>
      updates[field] !== undefined && updates[field] !== currentProduct[field],
    );
    const financialTermFields = [
      'price',
      'dailyReturn',
      'cycleDays',
      'minimumRechargeBalance',
      'taskPlanPriceMinor',
      'dailyTaskCapMinor',
      'totalCapMinor',
      'totalCapIsDerived',
      'durationDays',
      'maxTasksPerDay',
      'rewardMultiplier',
      'referralBonusType',
      'referralBonusRateBps',
      'referralBonusFixedMinor',
    ];
    const financialTermsChanged = financialTermFields.some((field) => {
      const currentValue = currentProduct[field];
      const nextValue = updates[field];
      if (currentValue === undefined || currentValue === null) {
        return nextValue !== undefined && nextValue !== null;
      }
      return typeof currentValue === 'number' && typeof nextValue === 'number'
        ? currentValue !== nextValue
        : currentValue !== nextValue;
    });
    const reviewInvalidated = diligenceChanged || financialTermsChanged;
    const nextProduct = {
      ...currentProduct.toObject(),
      ...updates,
    };
    const termsReviewed = req.body.termsReviewed === true;
    if (
      updates.isActive === true &&
      !termsReviewed &&
      (!currentProduct.termsReviewedAt || reviewInvalidated)
    ) {
      return res.status(400).json({
        message: 'Review the updated business evidence and terms before activating this product.',
      });
    }
    if (termsReviewed) {
      if (
        !nextProduct.businessActivity?.trim() ||
        !isValidDueDiligenceResource(nextProduct.businessEvidenceUrl) ||
        !isValidDueDiligenceResource(nextProduct.termsUrl)
      ) {
        return res.status(400).json({
          message: 'Provide the underlying activity, valid evidence and terms files, and confirm review.',
        });
      }
      updates.termsReviewedAt = new Date();
      updates.termsReviewedBy = req.user.userId;
    } else if (req.body.termsReviewed === false || reviewInvalidated) {
      updates.termsReviewedAt = null;
      updates.termsReviewedBy = null;
      updates.isActive = false;
    }
    const product = await Product.findByIdAndUpdate(
      req.params.id, updates, { new: true, runValidators: true },
    );
    
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    const auditedFields = [
      'price',
      'dailyReturn',
      'cycleDays',
      'totalRevenue',
      'minimumRechargeBalance',
      'taskPlanPriceMinor',
      'dailyTaskCapMinor',
      'totalCapMinor',
      'totalCapIsDerived',
      'durationDays',
      'maxTasksPerDay',
      'rewardMultiplier',
      'referralBonusType',
      'referralBonusRateBps',
      'referralBonusFixedMinor',
      'isActive',
    ];
    const changes = auditedFields.reduce((result, field) => {
      if (currentProduct[field] !== product[field]) {
        result[field] = { from: currentProduct[field], to: product[field] };
      }
      return result;
    }, {});
    await AuditLog.create({
      adminId: req.user.userId,
      action: 'task_plan_update',
      targetType: 'Product',
      targetId: product._id,
      details: {
        changes,
        isActive: product.isActive,
        termsReviewed: Boolean(product.termsReviewedAt),
      },
    });
    res.json({ message: 'Product updated successfully.', product });
  } catch (error) {
    console.error('Product update error:', error);
    res.status(500).json({ message: 'Unable to update product.' });
  }
});

// Get all products (admin only)
router.get('/admin/products', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 });
    res.json(products.map(productResponse));
  } catch (error) {
    console.error('Error loading products:', error);
    res.status(500).json({ message: 'Unable to load products.' });
  }
});

// Get all investments (admin only)
router.get('/admin/investments', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const investments = await Investment.find()
      .populate('userId', 'name phone')
      .populate('productId', 'name category')
      .sort({ purchasedAt: -1 });
    
    res.json(investments);
  } catch (error) {
    console.error('Error loading investments:', error);
    res.status(500).json({ message: 'Unable to load investments.' });
  }
});

// Investment analytics (admin only)
router.get('/admin/investment-analytics', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const stats = await Investment.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalInvested: { $sum: '$investmentAmount' },
          totalEarned: { $sum: '$totalEarned' }
        }
      }
    ]);
    
    const analytics = {
      active: { count: 0, totalInvested: 0, totalEarned: 0 },
      completed: { count: 0, totalInvested: 0, totalEarned: 0 },
      total: { count: 0, totalInvested: 0, totalEarned: 0 }
    };
    
    stats.forEach(stat => {
      const key = stat._id.toLowerCase();
      if (key === 'active' || key === 'completed') {
        analytics[key] = {
          count: stat.count,
          totalInvested: stat.totalInvested,
          totalEarned: stat.totalEarned
        };
      }
      analytics.total.count += stat.count;
      analytics.total.totalInvested += stat.totalInvested;
      analytics.total.totalEarned += stat.totalEarned;
    });
    
    res.json(analytics);
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ message: 'Unable to load analytics.' });
  }
});

module.exports = router;
