const { body } = require('express-validator');

const profileUpdateValidator = [
  body('name').optional().isString().withMessage('Name must be text').trim().notEmpty().withMessage('Name cannot be empty').isLength({ max: 50 }).withMessage('Name cannot exceed 50 characters'),
  body('avatar').optional().isString().withMessage('Avatar must be a URL').trim().isLength({ max: 2048 }).withMessage('Avatar URL cannot exceed 2048 characters')
    .custom((value) => {
      if (!value) return true;
      try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
      } catch {
        return false;
      }
    }).withMessage('Avatar must be a valid http or https URL'),
];

module.exports = { profileUpdateValidator };
