const CodingProfile = require('../models/CodingProfile');
const User = require('../models/User');
const { fetchPlatformProfile, PLATFORM_BASE_URLS }
  = require('../services/platformFetcher');
const { importLeetCodeProblems } = require('../services/leetcodeImportService');
const { successResponse, errorResponse } = require('../utils/responseUtils');

const PLATFORMS = ['leetcode', 'codeforces', 'github', 'gfg', 'hackerrank'];

const PLATFORM_LABELS = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  github: 'GitHub',
  gfg: 'GeeksforGeeks',
  hackerrank: 'HackerRank',
};

const toPublic = (profile) => ({
  _id: profile._id,
  platform: profile.platform,
  username: profile.username,
  url: profile.url,
  data: profile.data,
  lastSynced: profile.lastSynced,
  lastAttempt: profile.lastAttempt,
  error: profile.error,
  private: profile.private,
  updatedAt: profile.updatedAt,
});

const syncUserCodingProfiles = async (userId) => {
  const user = await User.findById(userId).lean();
  if (!user) return;
  const profileRecords = await CodingProfile.find({ user: userId }).lean();
  const codingProfiles = {};
  for (const platform of PLATFORMS) {
    const record = profileRecords.find((p) => p.platform === platform);
    codingProfiles[platform] = {
      username: record ? record.username : '',
      url: record ? record.url : '',
    };
  }
  await User.findByIdAndUpdate(userId, { codingProfiles }, { new: true });
};

const buildProfile = async (userId, platform, identifier) => {
  const existing = await CodingProfile.findOne({ user: userId, platform }).lean();
  let fetched;
  try {
    fetched = await fetchPlatformProfile(platform, identifier);
  } catch (error) {
    return { error, existing };
  }

  let importSummary = null;
  if (platform === 'leetcode' && Array.isArray(fetched.submissions) && fetched.submissions.length > 0) {
    importSummary = await importLeetCodeProblems(userId, fetched.submissions);
  }

  const data = {
    ...fetched.data,
    ...(platform === 'leetcode' ? {
      importedRecent: importSummary?.imported ?? 0,
      skippedRecent: importSummary?.skipped ?? 0,
    } : {}),
  };

  const profile = await CodingProfile.findOneAndUpdate(
    { user: userId, platform },
    {
      $set: {
        username: fetched.username,
        url: fetched.url || PLATFORM_BASE_URLS[platform](fetched.username),
        data,
        lastSynced: new Date(),
        lastAttempt: new Date(),
        error: null,
        private: false,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  return { profile, importSummary };
};

const getPlatforms = async (req, res, next) => {
  try {
    const profiles = await CodingProfile.find({ user: req.user._id }).lean();
    return successResponse(
      res,
      { profiles: profiles.map(toPublic) },
      'Coding profiles loaded'
    );
  } catch (error) {
    next(error);
  }
};

const connectPlatform = async (req, res, next) => {
  try {
    const platform = req.params.platform;
    if (!PLATFORMS.includes(platform)) {
      return errorResponse(res, 'Unsupported platform.', 400);
    }

    const { identifier } = req.body || {};
    if (typeof identifier !== 'string' || !identifier.trim()) {
      return errorResponse(res, 'A username or profile URL is required.', 400);
    }

    const existing = await CodingProfile.findOne({ user: req.user._id, platform }).lean();

    try {
      const result = await buildProfile(req.user._id, platform, identifier);
      if (result.error) {
        return failWithExisting(req.user._id, platform, result.error, existing, res);
      }

      await syncUserCodingProfiles(req.user._id);
      return successResponse(
        res,
        { profile: result.profile, importSummary: result.importSummary },
        `Connected to ${PLATFORM_LABELS[platform]}.`
      );
    } catch (error) {
      if (existing && error.statusCode) {
        return failWithExisting(req.user._id, platform, error, existing, res);
      }
      throw error;
    }
  } catch (error) {
    next(error);
  }
};

const failWithExisting = async (userId, platform, error, existing, res) => {
    await CodingProfile.findOneAndUpdate(
      { user: userId, platform },
      { $set: { error: error.message, lastAttempt: new Date() } }
    );
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message,
      profile: { ...toPublic(existing), error: error.message, lastAttempt: new Date() },
      keptOldData: true,
    });
  };

const refreshPlatform = async (req, res, next) => {
  try {
    const platform = req.params.platform;
    if (!PLATFORMS.includes(platform)) {
      return errorResponse(res, 'Unsupported platform.', 400);
    }

    const existing = await CodingProfile.findOne({ user: req.user._id, platform }).lean();
    if (!existing || !existing.username) {
      return errorResponse(res, 'This platform is not connected yet.', 404);
    }

    try {
      const result = await buildProfile(req.user._id, platform, existing.username);
      if (result.error) {
        return failWithExisting(req.user._id, platform, result.error, existing, res);
      }

      await syncUserCodingProfiles(req.user._id);
      return successResponse(
        res,
        { profile: result.profile, importSummary: result.importSummary },
        `Refreshed ${PLATFORM_LABELS[platform]}.`
      );
    } catch (error) {
      return failWithExisting(req.user._id, platform, error, existing, res);
    }
  } catch (error) {
    next(error);
  }
};

const disconnectPlatform = async (req, res, next) => {
  try {
    const platform = req.params.platform;
    if (!PLATFORMS.includes(platform)) {
      return errorResponse(res, 'Unsupported platform.', 400);
    }

    await CodingProfile.findOneAndDelete({ user: req.user._id, platform });
    await syncUserCodingProfiles(req.user._id);

    return successResponse(
      res,
      { platform },
      `Disconnected from ${PLATFORM_LABELS[platform]}.`
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPlatforms,
  connectPlatform,
  refreshPlatform,
  disconnectPlatform,
};