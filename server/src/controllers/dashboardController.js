const dashboardService = require('../services/dashboardService');
const analyticsService = require('../services/analyticsService');

async function getDashboard(req, res, next) {
  try {
    const summary = await dashboardService.getDashboardSummary();
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const analytics = await analyticsService.getAnalyticsSummary();
    res.json({ success: true, data: analytics });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboard,
  getAnalytics,
};
