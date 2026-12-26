const express = require('express');
const router = express.Router();

const {
  getPlatforms,
  connectPlatform,
  refreshPlatform,
  disconnectPlatform,
} = require('../controllers/platformController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.get('/platforms', getPlatforms);
router.post('/platform/:platform/connect', connectPlatform);
router.post('/platform/:platform/refresh', refreshPlatform);
router.delete('/platform/:platform', disconnectPlatform);

module.exports = router;