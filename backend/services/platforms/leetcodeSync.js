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

const safeFetch = async (body) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(LEETCODE_GRAPHQL, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    if (text.trim().startsWith('<')) {
      throw new Error('LeetCode blocked the request. Wait a moment and try again.');
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('LeetCode returned an unexpected response.');
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error('LeetCode rate limit reached. Try again in a minute.');
      }
      throw new Error(`LeetCode API returned status ${response.status}.`);
    }

    if (data?.errors?.length > 0) {
      throw new Error(data.errors[0]?.message || 'LeetCode GraphQL error');
    }

    return data?.data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('LeetCode request timed out. Please retry.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const verifyUser = async (username) => {
  if (!username?.trim()) throw new Error('LeetCode username is required');

  const data = await safeFetch({
    query: `
      query getUserProfile($username: String!) {
        matchedUser(username: $username) {
          username
          submitStats {
            acSubmissionNum {
              difficulty
              count
            }
          }
        }
      }
    `,
    variables: { username },
  });

  if (!data?.matchedUser) {
    throw new Error(`LeetCode user "${username}" not found. Check the username.`);
  }

  return data.data.matchedUser;
};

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

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => worker())
  );
  return results;
};

const fetchRecentAccepted = async (username, limit = RECENT_LIMIT) => {
  if (!username?.trim()) throw new Error('LeetCode username is required');

  let data;
  try {
    data = await safeFetch({
      query: RECENT_AC_QUERY,
      variables: { username, limit },
    });
  } catch (error) {
    if (!/recentAcSubmissionList|Cannot query field|Unexpected/i.test(error.message)) throw error;
    data = await safeFetch({
      query: RECENT_SUBMISSIONS_QUERY,
      variables: { username, limit },
    });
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

const fetchProblemDetails = async (titleSlug) => {
  const data = await safeFetch({
    query: PROBLEM_QUERY,
    variables: { titleSlug },
  });
  const question = data?.question;

  if (!question) throw new Error(`Problem "${titleSlug}" not found on LeetCode`);

  return question;
};

const fetchRecentSolvedProblems = async (username, limit = RECENT_LIMIT) => {
  const recent = await fetchRecentAccepted(username, limit);
  if (recent.length === 0) return [];

  const unique = [...new Map(recent.map((item) => [item.titleSlug, item])).values()];
  const { mapLeetCodeTopic } = require('./leetcode');

  const details = await mapWithConcurrency(unique, 3, async (item) => {
    const question = await fetchProblemDetails(item.titleSlug);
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

  return details.filter((problem) => problem && problem.difficulty);
};

const fetchContestHistory = async (username) => {
  const data = await safeFetch({
    query: `
      query userContestRankingInfo($username: String!) {
        userContestRanking(username: $username) {
          attendedContestsCount
          rating
          globalRanking
          totalParticipants
          topPercentage
        }
        userContestRankingHistory(username: $username) {
          attended
          trendDirection
          problemsSolved
          totalProblems
          finishTimeInSeconds
          rating
          ranking
          contest {
            title
            startTime
          }
        }
      }
    `,
    variables: { username },
  });

  const history = data?.userContestRankingHistory || [];
  const ranking = data?.userContestRanking || null;
  const attended = history.filter((contest) => contest.attended);

  return {
    ranking,
    contests: attended.map((contest) => ({
      name: contest.contest.title,
      platform: 'LeetCode',
      date: new Date(contest.contest.startTime * 1000),
      rank: contest.ranking,
      solved: contest.problemsSolved,
      totalProblems: contest.totalProblems,
      ratingAfter: Math.round(contest.rating),
      ratingChange: 0,
      finishTime: contest.finishTimeInSeconds,
    })),
  };
};

module.exports = {
  verifyUser,
  fetchRecentAccepted,
  fetchRecentSolvedProblems,
  fetchContestHistory,
};