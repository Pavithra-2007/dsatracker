const { upstream, notFound, rateLimited } = require('../../../utils/platformErrors');

const REQUEST_TIMEOUT_MS = 10000;
const BASE_URL = 'https://www.geeksforgeeks.org';

const fetchPage = async (url) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
          + '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (response.status === 404) {
      throw notFound('GeeksforGeeks profile not found. Check the username or link.');
    }
    if (response.status === 429) {
      throw rateLimited('GeeksforGeeks rate limit reached. Try again in a minute.');
    }
    if (!response.ok) {
      throw upstream(`GeeksforGeeks returned status ${response.status}.`);
    }

    return await response.text();
  } catch (error) {
    if (error && error.statusCode) throw error;
    if (controller.signal.aborted) {
      throw upstream('GeeksforGeeks request timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// The public profile page embeds the stats in a Next.js flight payload.
// We read the "score" and "total_problems_solved" fields from that payload.
const extractStats = (html) => {
  // The flight payload JSON is embedded with escaped/URL-encoded quotes.
  const normalized = html.replace(/\\"/g, '"').replace(/%22/g, '"');

  const combined = normalized.match(
    /"score":\s*(\d+),\s*"monthly_score":\s*\d+,\s*"total_problems_solved":\s*(\d+)/
  );

  let totalSolved = null;
  let codingScore = null;

  if (combined) {
    codingScore = Number(combined[1]);
    totalSolved = Number(combined[2]);
  } else {
    const totalMatch = normalized.match(/"total_problems_solved":\s*(\d+)/);
    if (totalMatch) totalSolved = Number(totalMatch[1]);
    const scoreMatch = normalized.match(/"score":\s*(\d+),"monthly_score"/);
    if (scoreMatch) codingScore = Number(scoreMatch[1]);
  }

  if (totalSolved === null && codingScore === null) return null;

  return {
    totalSolved,
    codingScore,
    // The public profile page does not expose an Easy/Medium/Hard breakdown today.
    difficulty: null,
  };
};

const fetchGeeksforGeeksProfile = async (username) => {
  const html = await fetchPage(`${BASE_URL}/profile/${encodeURIComponent(username)}/`);
  const stats = extractStats(html);

  if (!stats) {
    throw upstream('GeeksforGeeks profile found but no public statistics were available.');
  }

  const data = {
    ...stats,
    available: true,
    note: stats.difficulty
      ? undefined
      : 'Difficulty breakdown is not exposed by the public GeeksforGeeks profile page.',
  };

  return {
    username,
    data,
    submissions: [],
  };
};

module.exports = { fetchGeeksforGeeksProfile };