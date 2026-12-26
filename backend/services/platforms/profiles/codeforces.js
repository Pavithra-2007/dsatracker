const { mapWithConcurrency } = require('../concurrency');
const { upstream, notFound, rateLimited } = require('../../../utils/platformErrors');

const CODE_FORCES_API = 'https://codeforces.com/api';
const REQUEST_TIMEOUT_MS = 10000;

const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'DSA-Tracker/1.0 (+https://github.com)',
};

const cfGet = async (path, params) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = new URL(`${CODE_FORCES_API}/${path}`);
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    });

    const response = await fetch(url, { headers: HEADERS, signal: controller.signal });
    if (!response.ok) {
      if (response.status === 429) {
        throw rateLimited('Codeforces rate limit reached. Try again in a minute.');
      }
      throw upstream(`Codeforces API returned status ${response.status}.`);
    }

    const payload = await response.json();
    if (payload?.status !== 'OK') {
      const comment = String(payload?.comment || '');
      if (/not found|does not exist/i.test(comment)) {
        throw notFound('Codeforces user not found. Check the handle.');
      }
      if (/rate limit|too many requests/i.test(comment)) {
        throw rateLimited('Codeforces rate limit reached. Try again in a minute.');
      }
      throw upstream(comment || 'Codeforces returned an error.');
    }

    return payload.result;
  } catch (error) {
    if (error && error.statusCode) throw error;
    if (controller.signal.aborted) throw upstream('Codeforces request timed out.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const fetchCodeforcesProfile = async (handle) => {
  const users = await cfGet('user.info', { handle });
  const user = Array.isArray(users) ? users[0] : null;
  if (!user) throw notFound('Codeforces user not found. Check the handle.');

  const submissions = await cfGet('user.status', { handle, count: 100 });
  const acceptedAll = (submissions || [])
    .filter((submission) => submission.verdict === 'OK')
    .sort((a, b) => Number(b.time) - Number(a.time));
  const recentAccepted = acceptedAll.slice(0, 30);

  const contestIds = [...new Set(recentAccepted.map((submission) => submission.contestId))]
    .slice(-10);

  const names = new Map();
  await mapWithConcurrency(contestIds, 3, async (contestId) => {
    try {
      const data = await cfGet('contest.status', { contestId, handle });
      for (const problem of data?.problems || []) {
        names.set(`${contestId}:${problem.index}`, problem.name);
      }
    } catch {
      // Per-contest enrichment is optional; fall back to a generated label.
    }
  });

  const recent = recentAccepted.slice(0, 20).reverse().map((submission) => ({
    problemId: `${submission.contestId}${submission.problem.index}`,
    contestId: submission.contestId,
    index: submission.problem.index,
    title: names.get(`${submission.contestId}:${submission.problem.index}`)
      || `Contest ${submission.contestId} Problem ${submission.problem.index}`,
    dateSolved: new Date(submission.time),
    url: `https://codeforces.com/contest/${submission.contestId}/problem/${submission.problem.index}`,
  }));

  return {
    username: user.handle || handle,
    data: {
      handle: user.handle || handle,
      rating: Number.isFinite(Number(user.rating)) ? Number(user.rating) : null,
      maxRating: Number.isFinite(Number(user.maxRating)) ? Number(user.maxRating) : null,
      rank: user.rank || null,
      maxRank: user.maxRank || null,
      acceptedCount: acceptedAll.length,
      recentAccepted: recent,
    },
    submissions: [],
  };
};

module.exports = { fetchCodeforcesProfile };
