const Goal = require('../models/Goal');
const Problem = require('../models/Problem');
const { successResponse, errorResponse } = require('../utils/responseUtils');
const { APP_TIME_ZONE, dayKey, dateFromDayKeyInTimeZone } = require('../services/progressService');

const shiftDayKey = (key, offset) => {
  const date = new Date(`${key}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const getPeriodKeys = (type, now = new Date()) => {
  const today = dayKey(now, APP_TIME_ZONE);
  let startKey = today;
  if (type === 'weekly') {
    const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    startKey = shiftDayKey(today, -((weekday + 6) % 7));
  } else if (type === 'monthly') {
    startKey = `${today.slice(0, 7)}-01`;
  }
  let endKey;
  if (type === 'daily') endKey = shiftDayKey(startKey, 1);
  else if (type === 'weekly') endKey = shiftDayKey(startKey, 7);
  else {
    const nextMonth = new Date(`${startKey}T00:00:00.000Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    endKey = nextMonth.toISOString().slice(0, 10);
  }
  return { period: dateFromDayKeyInTimeZone(startKey, APP_TIME_ZONE), periodEnd: dateFromDayKeyInTimeZone(endKey, APP_TIME_ZONE) };
};

const getPeriodStart = (type, now = new Date()) => getPeriodKeys(type, now).period;

const getGoals = async (req, res, next) => {
  try {
    const types = ['daily', 'weekly', 'monthly'];
    const goals = await Promise.all(
      types.map(async (type) => {
        const { period, periodEnd } = getPeriodKeys(type);
        let goal = await Goal.findOne({ user: req.user._id, type, period });

        if (!goal) {
          // Return default goal structure if none set
          return { type, period, target: 0, achieved: 0, isCompleted: false };
        }

        // Recalculate achieved from actual solved problems
        const achieved = await Problem.countDocuments({
          user: req.user._id,
          status: { $in: ['Solved', 'Revised'] },
          dateSolved: { $gte: period, $lt: periodEnd },
        });

        goal.achieved = achieved;
        goal.isCompleted = achieved >= goal.target;
        await goal.save();

        return goal;
      })
    );

    return successResponse(res, goals, 'Goals fetched');
  } catch (error) {
    if (error.code === 11000) return errorResponse(res, 'This goal was updated concurrently. Please retry.', 409);
    next(error);
  }
};

const setGoal = async (req, res, next) => {
  try {
    const { type, target } = req.body;
    if (!['daily', 'weekly', 'monthly'].includes(type)) {
      return errorResponse(res, 'Invalid goal type', 400);
    }
    if (typeof target !== 'number' || !Number.isSafeInteger(target) || target < 1) {
      return errorResponse(res, 'Goal target must be a positive whole number', 400);
    }

    const period = getPeriodStart(type);
    const goal = await Goal.findOneAndUpdate(
      { user: req.user._id, type, period },
      { $set: { target, achieved: 0, isCompleted: false } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    return successResponse(res, goal, 'Goal set');
  } catch (error) {
    if (error.code === 11000) return errorResponse(res, 'This goal was updated concurrently. Please retry.', 409);
    next(error);
  }
};

module.exports = { getGoals, setGoal, getPeriodStart, getPeriodKeys };
