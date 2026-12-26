require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { createHealthCheck } = require('./utils/healthCheck');

const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const problemRoutes = require('./routes/problemRoutes');
const topicRoutes = require('./routes/topicRoutes');
const revisionRoutes = require('./routes/revisionRoutes');
const goalRoutes = require('./routes/goalRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const contestRoutes = require('./routes/contestRoutes');
const fetchRoutes = require('./routes/fetchRoutes');
const syncRoutes = require('./routes/syncRoutes');
const platformRoutes = require('./routes/platformRoutes');

const app = express();
app.set('trust proxy', 1);

app.use(helmet());

// ---------- CORS ----------
const allowedOrigins = [
  'http://localhost:5173',
  'https://dsatracker-omega.vercel.app',
  process.env.CLIENT_URL?.replace(/\/$/, ''), // removes a trailing slash
].filter(Boolean);

// this project's Vercel preview URLs
const previewPattern = /^https:\/\/dsatracker-[a-z0-9-]+-pavithra-m-projects9\.vercel\.app$/;

app.use(cors({
  origin: (origin, callback) => {
    // !origin covers Postman, curl and health checks
    const allowed =
      !origin || allowedOrigins.includes(origin) || previewPattern.test(origin);
    callback(null, allowed);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ---------- Rate limiting ----------
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { success: false, message: 'Too many requests. Please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many login attempts. Please try again later.' },
});

app.use('/api', globalLimiter);

// ---------- Body and cookie parsing ----------
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// ---------- Routes ----------
const healthCheck = createHealthCheck(mongoose.connection);
app.get('/health', healthCheck);

app.use(['/api/auth/login', '/api/auth/register'], authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/problems', problemRoutes);
app.use('/api/topics', topicRoutes);
app.use('/api/revision', revisionRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/contests', contestRoutes);
app.use('/api/fetch', fetchRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/sync', platformRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found.`,
  });
});

app.use(errorHandler);

// ---------- Server ----------
const startServer = async () => {
  await connectDB();
  const PORT = process.env.PORT || 5000;
  const server = app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });

  process.on('unhandledRejection', (err) => {
    console.error('❌ Unhandled rejection:', err.message);
    server.close(() => process.exit(1));
  });

  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
  });

  return server;
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error('❌ Server startup failed:', error.message);
    process.exit(1);
  });
}

module.exports = app;
module.exports.startServer = startServer;
module.exports.healthCheck = healthCheck;