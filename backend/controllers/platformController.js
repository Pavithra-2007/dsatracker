const CodingProfile = require('../models/CodingProfile');
const User = require('../models/User');
const { fetchPlatformProfile, PLATFORM_BASE_URLS, resolveHandle }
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

const toPublic = (profile) => {
  const username = profile && profile.username === 'profile' ? '' : (profile ? profile.username : '');
  return {
    _id: profile ? profile._id : null,
    platform: profile ? profile.platform : null,
    username,
    url: username ? (profile ? profile.url : '') : '',
    data: username ? (profile ? profile.data : null) : null,
    lastSynced: username ? (profile ? profile.lastSynced : null) : null,
    lastAttempt: profile ? profile.lastAttempt : null,
    error: profile ? profile.error : null,
    private: profile ? profile.private : false,
    updatedAt: profile ? profile.updatedAt : null,
  };
};

const syncUserCodingProfiles = async (userId) => {
  const user = await User.findById(userId).lean();
  if (!user) return;
  const profileRecords = await CodingProfile.find({ user: userId }).lean();
  const codingProfiles = {};
  for (const platform of PLATFORMS) {
    const record = profileRecords.find((p) => p.platform === platform);
    const username = record && record.username !== 'profile' ? record.username : '';
    codingProfiles[platform] = {
      username,
      url: username ? record.url : '',
    };
  }
  await User.findByIdAndUpdate(userId, { codingProfiles }, { new: true });
};

const buildProfile = async (userId, platform, identifier) => {
  const existing = await CodingProfile.findOne({ user: userId, platform }).lean();
  let fetched;
  let fetchError = null;
  try {
    fetched = await fetchPlatformProfile(platform, identifier);
  } catch (error) {
    fetchError = error;
  }

  // GFG/HackerRank: if the profile exists but stats are unavailable (upstream/rate
  // limit/timeout), still save the link-only card instead of failing the connect.
  if (fetchError && (platform === 'gfg' || platform === 'hackerrank')) {
    if (fetchError.statusCode === 400 || fetchError.statusCode === 404) {
      return { error: fetchError, existing };
    }
    let username = '';
    try {
      username = resolveHandle(platform, identifier);
      const url = PLATFORM_BASE_URLS[platform](username);
      const profile = await CodingProfile.findOneAndUpdate(
        { user: userId, platform },
        {
          $set: {
            username,
            url,
            data: { available: false, note: 'Statistics could not be fetched; showing the profile link only.' },
            lastSynced: new Date(),
            lastAttempt: new Date(),
            error: null,
            private: false,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      return { profile, importSummary: null, linkOnlyFallback: true };
    } catch {
      return { error: fetchError, existing };
    }
  }

  if (fetchError) {
    return { error: fetchError, existing };
  }

  let importSummary = null;
  if (platform === 'leetcode' && Array.isArray(fetched.submissions) && fetched.submissions.length > 0) {
    importSummary = await importLeetCodeProblems(userId, fetched.submissions);
  }

  const data = {
    ...fetched.data,
    ...(platform === 'leetcode' ? {
      importedRecent: importSummary ? (importSummary.imported || 0) : 0,
      skippedRecent: importSummary ? (importSummary.skipped || 0) : 0,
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

const getPlatforms = async (req, res, next) => {
  try {
    const profiles = await CodingProfile.find({ user: req.user._id }).lean();
    return successResponse(
      res,
      { profiles: profiles.map(toPublic) },
      'Coding profiles loaded'
    );
  } catch (error) {
    console.error('[platform] getPlatforms failed:', error);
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
        if (existing) {
          return failWithExisting(req.user._id, platform, result.error, existing, res);
        }
        console.error(`[platform:${platform}] connect failed:`, result.error);
        const status = result.error.statusCode || 500;
        const message = result.error.statusCode ? result.error.message : 'Something went wrong. Please try again.';
        return res.status(status).json({ success: false, message, keptOldData: false });
      }

      await syncUserCodingProfiles(req.user._id);
      return successResponse(
        res,
        { profile: result.profile, importSummary: result.importSummary },
        `Connected to ${PLATFORM_LABELS[platform]}.`
      );
    } catch (error) {
      console.error(`[platform:${platform}] connect failed:`, error);
      if (existing && error && error.statusCode) {
        return failWithExisting(req.user._id, platform, error, existing, res);
      }
      const status = error && error.statusCode ? error.statusCode : 500;
      const message = error && error.statusCode ? error.message : 'Something went wrong. Please try again.';
      return res.status(status).json({ success: false, message, keptOldData: false });
    }
  } catch (error) {
    console.error(`[platform] connectPlatform error:`, error);
    next(error);
  }
};

const refreshPlatform = async (req, res, next) => {
  try {
    const platform = req.params.platform;
    if (!PLATFORMS.includes(platform)) {
      return errorResponse(res, 'Unsupported platform.', 400);
    }

    const existing = await CodingProfile.findOne({ user: req.user._id, platform }).lean();
    if (!existing || !existing.username || existing.username === 'profile') {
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
      console.error(`[platform:${platform}] refresh failed:`, error);
      return failWithExisting(req.user._id, platform, error, existing, res);
    }
  } catch (error) {
    console.error(`[platform] refreshPlatform error:`, error);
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
    console.error(`[platform] disconnectPlatform error:`, error);
    next(error);
  }
};

module.exports = {
  getPlatforms,
  connectPlatform,
  refreshPlatform,
  disconnectPlatform,
};