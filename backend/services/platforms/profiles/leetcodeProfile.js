const {
  upstream,
  notFound,
  rateLimited,
} = require('../../../utils/platformErrors');
const { mapLeetCodeTopic } = require('../leetcode');

const LEETCODE_GRAPHQL = 'https://leetcode.com/graphql';
const REQUEST_TIMEOUT_MS = 10000;
const RECENT_LIMIT = 20;

const HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://leetcode.com',
  Origin: 'https://leetcode.com',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    + '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

const graphql = async (query, variables) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(LEETCODE_GRAPHQL, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    const text = await response.text();
    if (text.trim().startsWith('<')) {
      throw upstream('LeetCode blocked the request. Wait a moment and try again.');
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw upstream('LeetCode returned an unexpected response.');
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw rateLimited('LeetCode rate limit reached. Try again in a minute.');
      }
      throw upstream(`LeetCode API returned status ${response.status}.`);
    }

    if (data?.errors?.length > 0) {
      const message = data.errors[0]?.message || 'LeetCode GraphQL error';
      if (/not found|does not exist|no such user/i.test(message)) {
        throw notFound('LeetCode user not found. Check the username or link.');
      }
      throw upstream(message);
    }

    return data?.data;
  } catch (error) {
    if (error && error.statusCode) throw error;
    if (controller.signal.aborted) {
      throw upstream('LeetCode request timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const PROFILE_QUERY = `
  query leetcodeProfile($username: String!) {
    matchedUser(username: $username) {
      username
      submitStats {
        acSubmissionNum {
          difficulty
          count
        }
      }
    }
    userContestRanking(username: $username) {
      rating
      ranking
      globalRanking
      topPercentage
    }
  }
`;

const RECENT_AC_QUERY = `
  query recentAcSubmissionList($username: String!, $limit: Int) {
    recentAcSubmissionList(username: $username, limit: $limit) {
      title
      titleSlug
      timestamp
    }
  }
`;

const RECENT_SUBMISSIONS_QUERY = `
  query recentSubmissionList($username: String!, $limit: Int) {
    recentSubmissionList(username: $username, limit: $limit) {
      title
      titleSlug
      timestamp
      status
    }
  }
`;

const PROBLEM_QUERY = `
  query leetcodeProblem($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionFrontendId
      title
      difficulty
      topicTags {
        name
      }
    }
  }
`;

const normalizeTimestamp = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return numeric < 1000000000000 ? numeric * 1000 : numeric;
};

const mapWithConcurrency = async (items, limit, fn) => {
  const results = new Array(items.length);
  let index = 0;

  const worker = async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      try {
        results[current] = await fn(items[current]);
      } catch {
        results[current] = null;
      }
    }
  };

  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
};

const fetchRecentRaw = async (username) => {
  let data;
  try {
    data = await graphql(RECENT_AC_QUERY, { username, limit: RECENT_LIMIT });
  } catch (error) {
    if (error.statusCode !== 400 && error.code !== 'UPSTREAM_ERROR') throw error;
    // Older LeetCode GraphQL builds may not expose recentAcSubmissionList.
    data = await graphql(RECENT_SUBMISSIONS_QUERY, { username, limit: RECENT_LIMIT });
  }

  const ac = data?.recentAcSubmissionList;
  if (Array.isArray(ac) && ac.length > 0) {
    return ac
      .filter((item) => item?.titleSlug)
      .map((item) => ({
        title: item.title,
        titleSlug: item.titleSlug,
        timestamp: normalizeTimestamp(item.timestamp),
      }));
  }

  const submissions = data?.recentSubmissionList;
  if (Array.isArray(submissions)) {
    return submissions
      .filter((item) => item?.titleSlug
        && String(item.status || '').toLowerCase() === 'accepted')
      .map((item) => ({
        title: item.title,
        titleSlug: item.titleSlug,
        timestamp: normalizeTimestamp(item.timestamp),
      }));
  }

  return [];
};

const fetchRecentWithDetails = async (username) => {
  const recent = await fetchRecentRaw(username);
  if (recent.length === 0) return [];

  const unique = [...new Map(recent.map((item) => [item.titleSlug, item])).values()];

  const details = await mapWithConcurrency(unique, 3, async (item) => {
    const data = await graphql(PROBLEM_QUERY, { titleSlug: item.titleSlug });
    const question = data?.question;
    if (!question) return null;

    const rawDifficulty = String(question.difficulty || '').toLowerCase();
    const difficulty = rawDifficulty.charAt(0).toUpperCase() + rawDifficulty.slice(1);

    return {
      platform: 'LeetCode',
      problemId: String(question.questionFrontendId),
      slug: question.titleSlug,
      title: question.title || item.title,
      difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : null,
      topic: mapLeetCodeTopic(question.topicTags || []),
      dateSolved: item.timestamp ? new Date(item.timestamp) : null,
      url: `https://leetcode.com/problems/${question.titleSlug}/`,
    };
  });

  const valid = details.filter((problem) => problem && problem.difficulty);
  if (recent.length > 0 && valid.length === 0) {
    throw upstream('Could not load details for recent LeetCode submissions. Please try again.');
  }
  return valid;
};

const fetchLeetCodeProfile = async (username) => {
  const data = await graphql(PROFILE_QUERY, { username });
  const user = data?.matchedUser;

  if (!user) {
    throw notFound('LeetCode user not found. Check the username or link.');
  }

  const solved = { easy: 0, medium: 0, hard: 0, total: 0 };
  for (const stat of user.submitStats?.acSubmissionNum || []) {
    const count = Number(stat?.count) || 0;
    if (stat.difficulty === 'Easy') solved.easy = count;
    else if (stat.difficulty === 'Medium') solved.medium = count;
    else if (stat.difficulty === 'Hard') solved.hard = count;
  }
  solved.total = solved.easy + solved.medium + solved.hard;

  const ranking = data.userContestRanking
    ? {
        rating: data.userContestRanking.rating ?? null,
        ranking: data.userContestRanking.ranking ?? null,
        globalRanking: data.userContestRanking.globalRanking ?? null,
        topPercentage: data.userContestRanking.topPercentage ?? null,
      }
    : null;

  const recentSubmissions = await fetchRecentWithDetails(username);

  return {
    username: user.username || username,
    data: {
      solved,
      ranking,
      recentSubmissions,
      importedRecent: recentSubmissions.length,
    },
    submissions: recentSubmissions,
  };
};

module.exports = { fetchLeetCodeProfile, fetchRecentWithDetails, RECENT_LIMIT };
