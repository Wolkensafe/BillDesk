const sheetService = require('./sheetService');
const sheets = require('./sheets');

const DEFAULT_SETTINGS = {
  org_name: 'Your Company Name',
  org_address: 'Street, City, State, PIN, Country',
  org_gstin: 'your GSTIN',
  org_state: 'Delhi',
  org_phone: '',
  org_email: '',
  logo_url: '(link to your logo image)',
  terms: 'Full payment is due upon receipt of this invoice.',
  notes: 'Thanks for your business.',
  brand_color: '#0B2F93',
};

async function getSettings() {
  const rows = await sheetService.readTab('settings');
  const settingsObj = { ...DEFAULT_SETTINGS };

  if (rows && rows.length > 0) {
    rows.forEach((r) => {
      const key = String(r.key || '').trim();
      if (key) {
        settingsObj[key] = r.value !== undefined && r.value !== null ? String(r.value) : '';
      }
    });
  }

  return settingsObj;
}

async function updateSetting(key, value) {
  const cleanKey = String(key || '').trim();
  const cleanVal = value !== undefined && value !== null ? String(value) : '';

  const rows = await sheetService.readTab('settings');
  const existing = rows.find((r) => String(r.key || '').trim().toLowerCase() === cleanKey.toLowerCase());

  if (sheetService.isConfigured()) {
    if (existing) {
      await sheets.updateRow('settings', 'key', existing.key, { key: cleanKey, value: cleanVal });
    } else {
      await sheets.appendRow('settings', { key: cleanKey, value: cleanVal });
    }
  } else {
    if (existing) {
      await sheetService.updateRow('settings', existing._rowIndex, { key: cleanKey, value: cleanVal });
    } else {
      await sheetService.appendRow('settings', { key: cleanKey, value: cleanVal });
    }
  }

  return { key: cleanKey, value: cleanVal };
}

async function updateSettings(settingsObj) {
  for (const [key, value] of Object.entries(settingsObj)) {
    await updateSetting(key, value);
  }
  return getSettings();
}

module.exports = {
  DEFAULT_SETTINGS,
  getSettings,
  updateSetting,
  updateSettings,
};
