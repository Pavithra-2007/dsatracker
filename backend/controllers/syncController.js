const { fetchRecentSolvedProblems, fetchContestHistory }
  = require('../services/platforms/leetcodeSync');
const { calculateContestRatingChanges, importLeetCodeProblems }
  = require('../services/leetcodeImportService');

const User = require('../models/User');

const { successResponse, errorResponse } = require('../utils/responseUtils');
const LEETCODE_METADATA_NOTICE = 'LeetCode does not provide topic tags or a submission date for every solved problem. Missing topics are labeled Uncategorized and unknown dates are left blank.';

/**
 * POST /api/sync/leetcode
 * Import recent accepted submissions from LeetCode's public GraphQL API.
 * No session cookie is used or accepted.
 */
const syncLeetCode = async (req, res, next) => {
  try {
    const userId = req.user._id;

    let { username } = req.body;

    if (!username || !username.trim()) {
      const user = await User.findById(userId);
      username = user?.codingProfiles?.leetcode?.username;
    }

    if (!username || !username.trim()) {
      return errorResponse(
        res,
        'LeetCode username is required. Save it in your Coding Profile first.',
        400
      );
    }

    const syncStart = new Date();

    const fetchedProblems = await fetchRecentSolvedProblems(username.trim(), 20);

    if (fetchedProblems.length === 0) {
      return successResponse(res, {
        imported:  0,
        skipped:   0,
        total:     0,
        syncTime:  new Date() - syncStart,
        username,
        metadataNotice: LEETCODE_METADATA_NOTICE,
      }, 'No recent accepted submissions found on LeetCode');
    }

    const result = await importLeetCodeProblems(userId, fetchedProblems);

    return successResponse(res, {
      ...result,
      syncTime: new Date() - syncStart,
      username,
      metadataNotice: LEETCODE_METADATA_NOTICE,
    }, result.imported > 0
      ? `Synced ${result.imported} new problems from LeetCode!`
      : 'Already up to date!');
  } catch (error) {
    if (error.statusCode === 404) return errorResponse(res, error.message, 404);
    if (error.statusCode === 429) return errorResponse(res, error.message, 429);
    next(error);
  }
};

const Contest = require('../models/Contest');

/**
 * POST /api/sync/leetcode/contests
 * Sync contest history from LeetCode.
 */
const syncContests = async (req, res, next) => {
  try {
    const userId = req.user._id;

    let { username } = req.body;

    if (!username || !username.trim()) {
      const user = await User.findById(userId);
      username = user?.codingProfiles?.leetcode?.username;
    }

    if (!username || !username.trim()) {
      return errorResponse(res, 'LeetCode username is required.', 400);
    }

    const syncStart = new Date();

    // Fetch contest history from LeetCode
    const { contests: fetched, ranking } = await fetchContestHistory(username.trim());

    if (fetched.length === 0) {
      return successResponse(res, {
        imported: 0, skipped: 0, total: 0,
        syncTime: new Date() - syncStart,
      }, 'No contests found on LeetCode');
    }

    // Get existing contest names to avoid duplicates
    const existing = await Contest.find(
      { user: userId, platform: 'LeetCode' },
      { name: 1 }
    ).lean();

    const existingNames = new Set(existing.map((c) => c.name));

    const withRatingChanges = calculateContestRatingChanges(fetched);
    const newContests = withRatingChanges.filter((c) => !existingNames.has(c.name));
    const skipped = fetched.length - newContests.length;

    const sorted = newContests;

    // Save new contests
    const saved = [];
    for (const c of sorted) {
      try {
        const contest = await Contest.create({ ...c, user: userId });
        saved.push(contest);
      } catch {
        continue;
      }
    }

    return successResponse(res, {
      imported:  saved.length,
      skipped,
      total:     fetched.length,
      syncTime:  new Date() - syncStart,
      username,
      ranking,
      contests:  saved.map((c) => ({
        name:        c.name,
        rank:        c.rank,
        ratingAfter: c.ratingAfter,
        date:        c.date,
      })),
    }, `Synced ${saved.length} contests from LeetCode!`);

  } catch (error) {
    if (error.message.includes('not found') || error.message.includes('required')) {
      return errorResponse(res, error.message, 400);
    }
    next(error);
  }
};

module.exports = { syncLeetCode, syncContests };
