const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { authLimiter } = require('./middleware/rateLimitMiddleware');
const { csrfMiddleware } = require('./middleware/csrfMiddleware');
const telegramWebhookRoutes = require('./routes/telegramWebhook');
const { processInvestmentReturns } = require('./cron/processInvestmentReturns');
const { isInvestmentReturnsEnabled } = require('./config/investmentCyclePolicy');
const Investment = require('./models/Investment');
const LedgerEntry = require('./models/LedgerEntry');
const PaymentEvent = require('./models/PaymentEvent');
const ScheduledJobRun = require('./models/ScheduledJobRun');
const ProductReview = require('./models/ProductReview');
const AgentSettlement = require('./models/AgentSettlement');
const DepositRequest = require('./models/DepositRequest');
const User = require('./models/User');
const WithdrawalRequest = require('./models/WithdrawalRequest');
const UserPlan = require('./models/UserPlan');
const PaymentReservation = require('./models/PaymentReservation');
const { agentReservationJob } = require('./cron/processAgentReservations');

const app = express();

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
}
app.set('trust proxy', trustProxyHops);
app.use(helmet());
app.use(express.json({ limit: '10mb' }));
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use('/api/support/telegram/webhook', telegramWebhookRoutes);
app.use(csrfMiddleware);

const authRoutes = require('./routes/auth');
const taskRoutes = require('./routes/task');
const withdrawalRoutes = require('./routes/withdrawal');
const adminRoutes = require('./routes/admin');
const userRoutes = require('./routes/user');
const supportRoutes = require('./routes/support');
const productRoutes = require('./routes/product');
const marketplaceRoutes = require('./routes/marketplace');
const agentRoutes = require('./routes/agent');

// Verification requests use a stricter route-level limiter than other auth requests.
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/withdrawal', withdrawalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/users', userRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/products', productRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/agent', agentRoutes);

app.get('/', (req, res) => {
  res.json({ message: 'Earning Platform Backend is running successfully!' });
});

app.use((_req, res) => {
  res.status(404).json({ message: 'Not found.' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Unhandled API error:', {
    method: req.method,
    path: req.path,
    name: error.name,
    status: error.status,
  });
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status
    : 500;
  const message = status === 413
    ? 'Request body is too large.'
    : status < 500
      ? 'Invalid request.'
      : 'Internal server error.';
  res.status(status).json({ message });
});

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/earning_platform';

mongoose
  .connect(MONGO_URI, { dbName: 'earning_platform' })
  .then(() => {
    console.log('Connected to MongoDB successfully! 🍃');
    return mongoose.connection.db.admin().command({ hello: 1 });
  })
  .then(async (hello) => {
    if (!hello.setName) {
      console.error('MongoDB is not running as a replica set; transaction-dependent financial operations will return 503.');
    }
    await Promise.all([
      Investment.init(),
      LedgerEntry.init(),
      PaymentEvent.init(),
      ScheduledJobRun.init(),
      ProductReview.init(),
      AgentSettlement.init(),
      DepositRequest.init(),
      User.init(),
      WithdrawalRequest.init(),
      UserPlan.init(),
      PaymentReservation.init(),
    ]);
    if (isInvestmentReturnsEnabled()) {
      processInvestmentReturns.start();
      console.log('Investment returns cron job started');
    } else {
      console.log('Investment returns cron job is paused by configuration');
    }
    agentReservationJob.start();
    console.log('Agent reservation expiry job started');
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT} 🚀`);
    });
  })
  .catch((err) => {
    console.error('Database connection error:', err);
    process.exit(1);
  });
