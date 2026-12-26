const { fetchLeetCodeProfile } = require('./platforms/profiles/leetcodeProfile');
const { fetchCodeforcesProfile } = require('./platforms/profiles/codeforces');
const { fetchGitHubProfile } = require('./platforms/profiles/github');
const { fetchLinkOnlyProfile } = require('./platforms/profiles/linkOnly');
const { fetchGeeksforGeeksProfile } = require('./platforms/profiles/geeksforgeeks');
const { fetchHackerRankProfile } = require('./platforms/profiles/hackerrank');
const { invalidInput, upstream } = require('../utils/platformErrors');

const PLATFORM_FETCHERS = {
  leetcode: fetchLeetCodeProfile,
  codeforces: fetchCodeforcesProfile,
  github: fetchGitHubProfile,
  gfg: fetchGeeksforGeeksProfile,
  hackerrank: fetchHackerRankProfile,
};

const PLATFORM_DOMAINS = {
  leetcode: ['leetcode.com'],
  codeforces: ['codeforces.com'],
  github: ['github.com'],
  gfg: ['geeksforgeeks.org'],
  hackerrank: ['hackerrank.com'],
};

const PLATFORM_BASE_URLS = {
  leetcode: (username) => `https://leetcode.com/${encodeURIComponent(username)}/`,
  codeforces: (username) => `https://codeforces.com/profile/${encodeURIComponent(username)}`,
  github: (username) => `https://github.com/${encodeURIComponent(username)}`,
  gfg: (username) => `https://www.geeksforgeeks.org/user/${encodeURIComponent(username)}/`,
  hackerrank: (username) => `https://www.hackerrank.com/${encodeURIComponent(username)}`,
};

const isAllowedDomain = (hostname, platform) => {
  const domains = PLATFORM_DOMAINS[platform] || [];
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
};

const extractHandleFromUrl = (platform, url) => {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  switch (platform) {
    case 'leetcode':
      return segments[0] === 'u' ? segments[1] || null : segments[0];
    case 'codeforces':
      return segments[0] === 'profile' ? segments[1] || null : segments[0];
    case 'github':
      return segments[0];
    case 'gfg':
      if (segments[0] === 'user' || segments[0] === 'profile') {
        return segments[1] || null;
      }
      return segments[0];
    case 'hackerrank':
      if (segments[0] === 'profile') {
        return segments[1] || null;
      }
      return segments[0];
    default:
      return null;
  }
};

const resolveHandle = (platform, input) => {
  const value = String(input || '').trim();
  if (!value) throw invalidInput('A username or profile URL is required.');
  if (value.length > 300) throw invalidInput('That username or link is too long.');

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) {
    if (/[/?#]/.test(value)) {
      throw invalidInput('That does not look like a valid profile link.');
    }
    return value;
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw invalidInput('That is not a valid profile URL.');
  }

  if (!isAllowedDomain(url.hostname.toLowerCase(), platform)) {
    throw invalidInput(`That link is not a ${platform} profile.`);
  }

  const handle = extractHandleFromUrl(platform, url);
  if (!handle) throw invalidInput('Could not find a username in that profile link.');

  return decodeURIComponent(handle);
};

const fetchPlatformProfile = async (platform, identifier) => {
  const fetcher = PLATFORM_FETCHERS[platform];
  if (!fetcher) throw upstream(`Platform "${platform}" is not supported.`);

  const username = resolveHandle(platform, identifier);
  const result = await fetcher(username);
  const normalizedUsername = result.username || username;

  return {
    platform,
    username: normalizedUsername,
    url: result.url || PLATFORM_BASE_URLS[platform](normalizedUsername),
    data: result.data,
    submissions: result.submissions || [],
  };
};

module.exports = {
  fetchPlatformProfile,
  resolveHandle,
  PLATFORM_FETCHERS,
  PLATFORM_BASE_URLS,
};