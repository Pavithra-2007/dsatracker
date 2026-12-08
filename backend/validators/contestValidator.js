const { body } = require('express-validator');
const { CONTEST_FIELDS } = require('../controllers/contestController');

const numericRules = [
  body('rank').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Rank must be a positive integer'),
  body('solved').optional({ values: 'null' }).isInt({ min: 0 }).withMessage('Solved must be a non-negative integer'),
  body('totalProblems').optional({ values: 'null' }).isInt({ min: 0 }).withMessage('Total problems must be a non-negative integer'),
  body('ratingChange').optional({ values: 'null' }).isFloat().withMessage('Rating change must be a number'),
  body('ratingAfter').optional({ values: 'null' }).isFloat({ min: 0 }).withMessage('Rating must be a non-negative number'),
];

const commonRules = [
  body('name').optional().isString().withMessage('Contest name must be text').trim().notEmpty().withMessage('Contest name is required').isLength({ max: 200 }).withMessage('Contest name cannot exceed 200 characters'),
  body('platform').optional().isIn(['LeetCode', 'Codeforces', 'CodeChef', 'AtCoder', 'HackerRank', 'Other']).withMessage('Invalid contest platform'),
  ...numericRules,
  body('date').optional().isISO8601().withMessage('Contest date must be a valid date'),
  body('notes').optional().isString().withMessage('Notes must be text').isLength({ max: 10000 }).withMessage('Notes cannot exceed 10000 characters'),
  body().custom((value) => Object.keys(value).every((key) => CONTEST_FIELDS.includes(key))).withMessage('Unsupported contest field'),
];

const contestCreateValidator = [
  ...commonRules,
  body('name').exists().withMessage('Contest name is required'),
  body('platform').exists().withMessage('Platform is required'),
  body('date').exists().withMessage('Contest date is required'),
];

const contestUpdateValidator = [
  ...commonRules,
  body().custom((value) => Object.keys(value).some((key) => CONTEST_FIELDS.includes(key))).withMessage('No updateable contest fields provided'),
];

module.exports = { contestCreateValidator, contestUpdateValidator };
