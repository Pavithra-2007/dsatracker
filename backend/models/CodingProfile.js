const mongoose = require('mongoose');

const PLATFORMS = ['leetcode', 'codeforces', 'github', 'gfg', 'hackerrank'];

const codingProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    platform: {
      type: String,
      required: true,
      enum: PLATFORMS,
    },
    username: { type: String, default: '', trim: true, maxlength: 100 },
    url: { type: String, default: '' },
    data: { type: mongoose.Schema.Types.Mixed, default: null },
    lastSynced: { type: Date, default: null },
    lastAttempt: { type: Date, default: null },
    error: { type: String, default: null },
    private: { type: Boolean, default: false },
  },
  { timestamps: true }
);

codingProfileSchema.index({ user: 1, platform: 1 }, { unique: true });

module.exports = mongoose.models.CodingProfile
  || mongoose.model('CodingProfile', codingProfileSchema);