const { mapWithConcurrency } = require('../concurrency');
const { upstream, notFound, rateLimited } = require('../../../utils/platformErrors');

const GITHUB_API = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 10000;

const HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'DSA-Tracker/1.0',
  'X-GitHub-Api-Version': '2022-11-28',
};

const ghGet = async (path, params) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = new URL(`${GITHUB_API}${path}`);
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    });

    const response = await fetch(url, { headers: HEADERS, signal: controller.signal });

    if (response.status === 404) {
      throw notFound('GitHub user not found. Check the username or link.');
    }
    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      if (remaining === '0' || response.status === 429) {
        throw rateLimited('GitHub API rate limit reached. Try again later.');
      }
      throw upstream('GitHub denied the request. Check the profile or try again later.');
    }
    if (!response.ok) {
      throw upstream(`GitHub API returned status ${response.status}.`);
    }

    return await response.json();
  } catch (error) {
    if (error && error.statusCode) throw error;
    if (controller.signal.aborted) throw upstream('GitHub request timed out.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const fetchGitHubProfile = async (username) => {
  const user = await ghGet(`/users/${encodeURIComponent(username)}`);

  let repos = [];
  try {
    repos = await ghGet(`/users/${encodeURIComponent(username)}/repos`, {
      sort: 'stars',
      direction: 'desc',
      per_page: 6,
    }) || [];
  } catch {
    repos = [];
  }

  return {
    username: user.login,
    data: {
      login: user.login,
      name: user.name || null,
      avatarUrl: user.avatar_url,
      bio: user.bio || null,
      company: user.company || null,
      location: user.location || null,
      blog: user.blog || null,
      twitterUsername: user.twitter_username || null,
      followers: user.followers,
      following: user.following,
      publicRepos: user.public_repos,
      publicGists: user.public_gists,
      createdAt: user.created_at,
      htmlUrl: user.html_url,
      repos: (repos || []).map((repo) => ({
        name: repo.name,
        description: repo.description,
        stars: repo.stargazers_count,
        language: repo.language,
        url: repo.html_url,
        updatedAt: repo.updated_at,
      })),
    },
    submissions: [],
  };
};

module.exports = { fetchGitHubProfile };
