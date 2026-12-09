const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const Investment = require('../models/Investment');
const User = require('../models/User');
const LedgerEntry = require('../models/LedgerEntry');
const PaymentEvent = require('../models/PaymentEvent');
const Notification = require('../models/Notification');
const SystemSetting = require('../models/SystemSetting');
const AuditLog = require('../models/AuditLog');
const {
  creditInvestmentReferralCommissions,
} = require('../services/investmentReferralCommissions');
const withMongoTransaction = require('../utils/withMongoTransaction');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { isInvestmentPurchasesEnabled } = require('../config/investmentCyclePolicy');

const MAX_PRODUCT_IMAGE_BYTES = 1024 * 1024;
const MAX_DUE_DILIGENCE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_DUE_DILIGENCE_VALUE_LENGTH = 2800000;
const calculateConfiguredCycleCredits = (dailyReturn, cycleDays) =>
  Number(dailyReturn || 0) * Number(cycleDays || 0);
const productResponse = (product) => {
  const result = product.toObject ? product.toObject() : product;
  return {
    ...result,
    totalRevenue: calculateConfiguredCycleCredits(result.dailyReturn, result.cycleDays),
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
  res.json({ purchasesEnabled: isInvestmentPurchasesEnabled() });
});

// Get all active products
router.get('/', async (req, res) => {
  try {
    const { category, search } = req.query;
    const filter = { isActive: true };
    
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
    const product = await Product.findOne({ _id: req.params.id, isActive: true });
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    res.json(productResponse(product));
  } catch (error) {
    console.error('Error loading product:', error);
    res.status(500).json({ message: 'Unable to load product.' });
  }
});

// Purchase investment product (requires auth)
router.post('/:id/invest', authMiddleware, async (req, res) => {
  if (!isInvestmentPurchasesEnabled()) {
    return res.status(503).json({
      message: 'Investment cycle purchases are paused pending validation of their underlying activity and terms.',
    });
  }

  try {
    const idempotencyKey = req.get('Idempotency-Key');
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return res.status(400).json({ message: 'A valid Idempotency-Key header is required.' });
    }
    
    const investment = await withMongoTransaction(async (session) => {
      const previousInvestment = await Investment.findOne({
        userId: req.user.userId,
        idempotencyKey,
      }).session(session);
      if (previousInvestment) {
        return previousInvestment;
      }

      const product = await Product.findOne({ 
        _id: req.params.id, 
        isActive: true 
      }).session(session);
      
      if (!product) {
        const error = new Error('Product not found or no longer available.');
        error.statusCode = 404;
        throw error;
      }
      
      // Check stock
      if (product.stock !== null && product.stock <= 0) {
        const error = new Error('Product is out of stock.');
        error.statusCode = 400;
        throw error;
      }
      
      const user = await User.findById(req.user.userId).session(session);
      if (!user) {
        const error = new Error('User not found.');
        error.statusCode = 404;
        throw error;
      }
      
      // Check if user has sufficient balance
      if (user.balance < product.price) {
        const error = new Error(`Insufficient balance. You need ${product.price} ETB but have ${user.balance.toFixed(2)} ETB.`);
        error.statusCode = 400;
        throw error;
      }
      
      // Check minimum recharge balance requirement (if any)
      if (product.minimumRechargeBalance > 0) {
        const totalDeposits = await LedgerEntry.aggregate([
          { $match: { userId: user._id, type: 'deposit' } },
          { $group: { _id: null, total: { $sum: '$amount' } } }
        ]).session(session);
        
        const verifiedRecharge = totalDeposits.length > 0 ? totalDeposits[0].total : 0;
        
        if (verifiedRecharge < product.minimumRechargeBalance) {
          const error = new Error(`This product requires a minimum verified recharge balance of ${product.minimumRechargeBalance} ETB. Your current verified balance is ${verifiedRecharge.toFixed(2)} ETB.`);
          error.statusCode = 400;
          throw error;
        }
      }
      
      // Deduct investment amount from user balance
      user.balance -= product.price;
      await user.save({ session });
      
      // Decrease product stock (if tracked)
      if (product.stock !== null) {
        product.stock -= 1;
        await product.save({ session });
      }
      
      // Calculate completion date
      const completesAt = new Date();
      completesAt.setDate(completesAt.getDate() + product.cycleDays);
      
      // Create investment record
      let investment;
      [investment] = await Investment.create([{
        userId: user._id,
        productId: product._id,
        idempotencyKey,
        productName: product.name,
        productImage: product.image,
        investmentAmount: product.price,
        dailyReturn: product.dailyReturn,
        cycleDays: product.cycleDays,
        totalRevenue: calculateConfiguredCycleCredits(product.dailyReturn, product.cycleDays),
        completesAt,
        status: 'Active'
      }], { session });
      
      // Create ledger entry for investment purchase
      await LedgerEntry.create([{
        userId: user._id,
        type: 'investment_purchase',
        amount: -product.price,
        transactionKey: `investment-purchase:${investment._id}`,
        reference: { 
          investmentId: investment._id,
          productId: product._id,
          productName: product.name
        }
      }], { session });
      
      // Create payment event
      await PaymentEvent.create([{
        userId: user._id,
        type: 'investment_purchase',
        relatedModel: 'Investment',
        relatedId: investment._id,
        amount: product.price,
        status: 'completed',
        reference: { productName: product.name }
      }], { session });

      const platformSettings = await SystemSetting.findOne({ key: 'platform' })
        .session(session);
      await creditInvestmentReferralCommissions({
        purchaser: user,
        investment,
        purchaseAmount: product.price,
        platformSettings,
        session,
      });
      
      // Create notification
      await Notification.create([{
        userId: user._id,
        title: 'Investment Successful',
        message: `Your cycle purchase for ${product.name} was recorded. Review your investment history for credits actually posted.`
      }], { session });
      return investment;
    });
    
    res.status(201).json({
      message: 'Investment cycle purchased. Review your investment history for credits actually posted.',
      investment
    });
  } catch (error) {
    console.error('Investment purchase error:', error);
    if (error.code === 11000) {
      const investment = await Investment.findOne({
        userId: req.user.userId,
        idempotencyKey: req.get('Idempotency-Key'),
      });
      if (investment) {
        return res.status(200).json({
          message: 'Existing investment returned.',
          investment,
        });
      }
    }
    res.status(error.statusCode || 500).json({ 
      message: error.message || 'Unable to complete investment.' 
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

// ADMIN ROUTES

// Create product (admin only)
router.post('/admin/products', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { 
      name, description, image, price, dailyReturn, cycleDays, 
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
    
    const numericPrice = Number(price);
    const numericDailyReturn = Number(dailyReturn);
    const numericCycleDays = Number(cycleDays);
    const numericStock = stock === null || stock === '' || stock === undefined
      ? null
      : Number(stock);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({ message: 'Price must be a positive number.' });
    }
    
    if (!Number.isFinite(numericDailyReturn) || numericDailyReturn <= 0) {
      return res.status(400).json({ message: 'Daily return must be a positive number.' });
    }
    
    if (!Number.isInteger(numericCycleDays) || numericCycleDays <= 0) {
      return res.status(400).json({ message: 'Cycle days must be a positive integer.' });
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
    const totalRevenue = numericDailyReturn * numericCycleDays;
    
    const product = await Product.create({
      name: name.trim(),
      description: description.trim(),
      image: image.trim(),
      price: numericPrice,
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
      action: 'investment_product_create',
      targetType: 'Product',
      targetId: product._id,
      details: {
        name: product.name,
        isActive: product.isActive,
        termsReviewed: dueDiligenceComplete,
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
    ];
    const financialTermsChanged = financialTermFields.some((field) =>
      updates[field] !== undefined && Number(updates[field]) !== Number(currentProduct[field]),
    );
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
      action: 'investment_product_update',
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
