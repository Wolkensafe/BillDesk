const dashboardService = require('../services/dashboardService');

async function getDashboard(req, res, next) {
  try {
    const summary = await dashboardService.getDashboardSummary();
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboard,
};
