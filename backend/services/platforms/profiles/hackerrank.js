const { upstream, notFound, rateLimited } = require('../../../utils/platformErrors');

const REQUEST_TIMEOUT_MS = 10000;
const BASE_URL = 'https://www.hackerrank.com';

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
      throw notFound('HackerRank profile not found. Check the username or link.');
    }
    if (response.status === 429) {
      throw rateLimited('HackerRank rate limit reached. Try again in a minute.');
    }
    if (!response.ok) {
      throw upstream(`HackerRank returned status ${response.status}.`);
    }

    return await response.text();
  } catch (error) {
    if (error && error.statusCode) throw error;
    if (controller.signal.aborted) {
      throw upstream('HackerRank request timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// Extract the URL-encoded badge array embedded in the public profile HTML.
const extractBadges = (html) => {
  const marker = '%22badge_category%22';
  const index = html.indexOf(marker);
  if (index === -1) return null;

  const start = html.lastIndexOf('%5B', index);
  if (start === -1) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(html.slice(start, index + 500000));
  } catch {
    return null;
  }

  // Parse the top-level JSON array with bracket/quote-aware depth tracking.
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;

  for (let i = 0; i < decoded.length; i += 1) {
    const ch = decoded[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }

  if (end === -1) return null;

  try {
    const parsed = JSON.parse(decoded.slice(0, end + 1));
    if (!Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
};

const normalizeBadges = (raw) =>
  raw
    .filter((badge) => badge && (badge.badge_name || badge.category_name))
    .map((badge) => ({
      name: badge.badge_name || badge.category_name,
      badgeType: badge.badge_type || badge.badge_category || null,
      stars: Number.isFinite(Number(badge.stars)) ? Number(badge.stars) : 0,
      totalStars: Number.isFinite(Number(badge.total_stars)) ? Number(badge.total_stars) : 0,
      solved: Number.isFinite(Number(badge.solved)) ? Number(badge.solved) : 0,
      totalChallenges: Number.isFinite(Number(badge.total_challenges)) ? Number(badge.total_challenges) : 0,
      hackerRank: Number.isFinite(Number(badge.hacker_rank)) ? Number(badge.hacker_rank) : null,
      url: badge.url || null,
    }));

const fetchHackerRankProfile = async (username) => {
  const html = await fetchPage(`${BASE_URL}/${encodeURIComponent(username)}`);
  const rawBadges = extractBadges(html);

  if (!rawBadges || rawBadges.length === 0) {
    throw upstream('HackerRank profile found but no public badge/star data was available.');
  }

  const badges = normalizeBadges(rawBadges);
  const totalStars = badges.reduce((sum, badge) => sum + badge.totalStars, 0);
  const solved = badges.reduce((sum, badge) => sum + badge.solved, 0);

  return {
    username,
    data: {
      available: true,
      badges,
      totalStars,
      solved,
    },
    submissions: [],
  };
};

module.exports = { fetchHackerRankProfile };