const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const apiRoutes = require('./routes/api');
const errorHandler = require('./middlewares/errorHandler');
const { isConfigured } = require('./services/sheetService');

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for frontend development
app.use(cors());
app.use(express.json());

// Request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${req.method}] ${req.originalUrl} - ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// API Routes
app.use('/api', apiRoutes);

// Health check root
app.get('/', (req, res) => {
  res.json({
    app: 'BillDesk API',
    status: 'running',
    docs: '/api/status',
  });
});

// Global Error Handler
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  console.log(`\n===========================================`);
  console.log(`🚀 BillDesk API server running on port ${PORT}`);
  console.log(`📊 Mode: ${isConfigured() ? 'LIVE (Connected to Google Sheets)' : 'TEST (In-memory storage & seed data)'}`);
  console.log(`📡 URL: http://localhost:${PORT}`);
  console.log(`===========================================\n`);
});
