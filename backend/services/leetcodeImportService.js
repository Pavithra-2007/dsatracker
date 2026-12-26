const { DIFFICULTY, TOPICS } = require('../config/constants');
const Problem = require('../models/Problem');
const Revision = require('../models/Revision');
const { generateRevisionSchedule } = require('./revisionService');
const { reconcileActivity } = require('./progressService');

const importLeetCodeProblems = async (userId, fetchedProblems) => {
  const existingSlugs = await Problem.find(
    { user: userId, platform: 'LeetCode' },
    { slug: 1, problemId: 1, status: 1, dateSolved: 1 }
  ).lean();

  const { problems: newProblems, records, invalid } = normalizeAndDeduplicate(fetchedProblems, existingSlugs);
  const dateUpdates = buildSolveDateUpdates(records, existingSlugs);
  if (dateUpdates.length) {
    await Problem.bulkWrite(dateUpdates.map(({ _id, dateSolved }) => ({
      updateOne: {
        filter: { _id, user: userId, status: { $in: ['Solved', 'Revised'] } },
        update: { $set: { dateSolved } },
      },
    })), { ordered: false });
  }

  const skipped = fetchedProblems.length - newProblems.length;

  if (newProblems.length === 0) {
    if (dateUpdates.length) await reconcileActivity(userId);
    return {
      imported: 0,
      skipped,
      refreshedDates: dateUpdates.length,
      total: fetchedProblems.length,
      invalid,
      problems: [],
    };
  }

  const savedProblems = [];
  let failed = 0;

  for (const problem of newProblems) {
    let created;
    try {
      created = await Problem.create({
        user: userId,
        platform: problem.platform,
        problemId: problem.problemId,
        slug: problem.slug,
        title: problem.title,
        difficulty: problem.difficulty,
        topic: problem.topic,
        problemLink: problem.url,
        status: 'Solved',
        dateSolved: problem.dateSolved,
      });

      if (problem.dateSolved) {
        const scheduledDates = generateRevisionSchedule(problem.dateSolved);
        await Revision.create({
          user: userId,
          problem: created._id,
          scheduledDates,
          currentStep: 0,
        });
      }

      savedProblems.push(created);
    } catch {
      if (created) {
        await Revision.deleteOne({ user: userId, problem: created._id });
        await Problem.deleteOne({ _id: created._id, user: userId });
      }
      failed += 1;
      continue;
    }
  }

  if (savedProblems.length > 0 || dateUpdates.length > 0) {
    await reconcileActivity(userId);
  }

  return {
    imported: savedProblems.length,
    skipped,
    failed,
    invalid,
    refreshedDates: dateUpdates.length,
    total: fetchedProblems.length,
    problems: savedProblems.map((problem) => ({
      title: problem.title,
      difficulty: problem.difficulty,
      topic: problem.topic,
    })),
  };
};

const normalizeAndDeduplicate = (fetchedProblems, existingProblems = []) => {
  const existing = new Set(existingProblems.flatMap(({ slug, problemId }) => [slug, problemId].filter(Boolean).map(String)));
  const seen = new Set();
  const valid = [];
  const records = [];
  let invalid = 0;

  for (const problem of fetchedProblems) {
    const slug = String(problem.slug || '').trim();
    const problemId = String(problem.problemId || '').trim();
    const date = problem.dateSolved == null ? null : new Date(problem.dateSolved);
    if (!slug || slug.length > 200 || !/^[a-z0-9-]+$/i.test(slug)
      || !problemId || problemId.length > 32
      || typeof problem.title !== 'string' || !problem.title.trim() || problem.title.length > 200
      || !DIFFICULTY.includes(problem.difficulty)
      || !TOPICS.includes(problem.topic || 'Uncategorized')
      || (date !== null && (!Number.isFinite(date.getTime()) || date > new Date()))) {
      invalid += 1;
      continue;
    }

    if (seen.has(slug) || seen.has(problemId)) continue;
    seen.add(slug);
    seen.add(problemId);
    const normalized = { ...problem, slug, problemId, title: problem.title.trim(), topic: problem.topic || 'Uncategorized', dateSolved: date };
    records.push(normalized);
    if (!existing.has(slug) && !existing.has(problemId)) valid.push(normalized);
  }
  return { problems: valid, records, invalid };
};

const buildSolveDateUpdates = (records, existingProblems) => {
  const existing = new Map();
  for (const problem of existingProblems) {
    if (problem.slug) existing.set(String(problem.slug), problem);
    if (problem.problemId) existing.set(String(problem.problemId), problem);
  }
  return records.flatMap((record) => {
    const found = existing.get(record.slug) || existing.get(record.problemId);
    if (!found || !record.dateSolved || !['Solved', 'Revised'].includes(found.status)) return [];
    if (found.dateSolved && new Date(found.dateSolved).getTime() === record.dateSolved.getTime()) return [];
    return [{ _id: found._id, dateSolved: record.dateSolved }];
  });
};

const calculateContestRatingChanges = (contests) => {
  const sorted = [...contests].sort((a, b) => new Date(a.date) - new Date(b.date));
  return sorted.map((contest, index) => ({
    ...contest,
    ratingChange: index === 0 || contest.ratingAfter == null || sorted[index - 1]?.ratingAfter == null
      || !Number.isFinite(Number(contest.ratingAfter)) || !Number.isFinite(Number(sorted[index - 1]?.ratingAfter))
      ? 0
      : Math.round(Number(contest.ratingAfter) - Number(sorted[index - 1].ratingAfter)),
  }));
};

module.exports = {
  normalizeAndDeduplicate,
  buildSolveDateUpdates,
  calculateContestRatingChanges,
  importLeetCodeProblems,
};
