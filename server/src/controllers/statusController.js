'use strict';

const supabaseAdapter = require('../services/supabaseAdapter');

function getStatus(req, res) {
  const isSupabase = supabaseAdapter.isConfigured();
  res.json({
    success: true,
    data: {
      status: 'online',
      app: 'BillDesk API',
      version: '1.0.0',
      database: isSupabase ? 'Supabase' : 'SQLite',
      isDatabaseConnected: true,
      mode: isSupabase ? 'SUPABASE' : 'SQLITE',
      tenant: req.orgId || (req.isGuest ? 'guest (demo)' : 'default'),
      instructions: isSupabase
        ? 'BillDesk is running on Supabase database.'
        : 'BillDesk is running on SQLite database.',
    },
  });
}

module.exports = {
  getStatus,
};
