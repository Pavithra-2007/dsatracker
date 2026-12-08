const createHealthCheck = (connection) => (req, res) => {
  const ready = connection.readyState === 1;
  return res.status(ready ? 200 : 503).json({
    success: ready,
    message: ready ? 'DSA Tracker API is running 🚀' : 'Database is not ready',
    environment: process.env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
};

module.exports = { createHealthCheck };
