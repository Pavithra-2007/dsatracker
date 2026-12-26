const { upstream } = require('../../../utils/platformErrors');

const LINK_ONLY_NOTE = 'Public metrics are not available from a reliable public source for this platform. The profile link is saved; no data is guessed.';

const fetchLinkOnlyProfile = async (username) => ({
  username,
  data: {
    available: false,
    note: LINK_ONLY_NOTE,
  },
  submissions: [],
});

module.exports = { fetchLinkOnlyProfile, LINK_ONLY_NOTE };
