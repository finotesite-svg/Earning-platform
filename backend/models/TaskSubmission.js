const mongoose = require('mongoose');

const taskSnapshotSchema = new mongoose.Schema({
  title: { type: String, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 4000 },
  instructions: { type: String, trim: true, maxlength: 4000 },
  reward: { type: Number, min: 0 },
  category: { type: String, trim: true, maxlength: 60 },
  difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'] },
  checklist: [{ type: String, trim: true }],
  link: { type: String, trim: true, maxlength: 2000 },
  imageUrl: { type: String, trim: true, maxlength: 2800000 },
  deadline: { type: Date },
  startsAt: { type: Date },
  expiresAt: { type: Date },
}, { _id: false });

const taskSubmissionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  evidence: { type: String, default: '' },
  evidenceItems: [{ type: String, maxlength: 2800000 }],
  evidenceHash: { type: String, default: '', index: true },
  checkedChecklist: [{ type: String, trim: true }],
  status: { type: String, enum: ['In Progress', 'Pending', 'Approved', 'Rejected', 'Appealed', 'Cancelled'], default: 'Pending' },
  activeTaskKey: { type: String, maxlength: 100 },
  taskSnapshot: { type: taskSnapshotSchema },
  rewardSnapshot: { type: Number, min: 0 },
  userPlanId: { type: mongoose.Schema.Types.ObjectId, ref: 'UserPlan' },
  creditedRewardMinor: { type: Number, default: 0, min: 0 },
  planEarningReason: {
    type: String,
    enum: ['paid', 'daily_cap_reached', 'total_cap_reached', 'max_tasks_reached', 'plan_ended', 'missing_plan', 'zero_reward'],
  },
  startedAt: { type: Date },
  rejectionReason: { type: String, trim: true, maxlength: 500 },
  appealText: { type: String, trim: true, maxlength: 1000 },
  appealCount: { type: Number, default: 0, min: 0 },
  appealAt: { type: Date },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  reviewHistory: [{
    status: { type: String, enum: ['In Progress', 'Pending', 'Approved', 'Rejected', 'Appealed', 'Cancelled'] },
    reason: { type: String, trim: true, maxlength: 1000 },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
  }]
}, { timestamps: true });

taskSubmissionSchema.index(
  { activeTaskKey: 1 },
  { unique: true, partialFilterExpression: { activeTaskKey: { $type: 'string' } } },
);

module.exports = mongoose.model('TaskSubmission', taskSubmissionSchema);
