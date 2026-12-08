const express = require('express');
const router = express.Router();

const {
  createContest,
  getContests,
  updateContest,
  deleteContest,
} = require('../controllers/contestController');

const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { contestCreateValidator, contestUpdateValidator } = require('../validators/contestValidator');

router.use(protect);

router.route('/')
  .get(getContests)
  .post(contestCreateValidator, validate, createContest);

router.route('/:id')
  .put(contestUpdateValidator, validate, updateContest)
  .delete(deleteContest);

module.exports = router;
