const sheetService = require('./sheetService');

const DEFAULT_SETTINGS = {
  org_name: '',
  org_address: '',
  org_gstin: '',
  org_state: 'Delhi',
  org_phone: '',
  org_email: '',
  bank_account_holder: '',
  bank_name: '',
  bank_account_no: '',
  bank_ifsc: '',
  bank_branch: '',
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
      if (key && !key.startsWith('__')) {
        settingsObj[key] = r.value !== undefined && r.value !== null ? String(r.value) : '';
      }
    });
  }

  return settingsObj;
}

async function updateSetting(key, value) {
  const cleanKey = String(key || '').trim();
  const cleanVal = value !== undefined && value !== null ? String(value) : '';

  // Check if setting already exists
  const rows = await sheetService.readTab('settings');
  const existing = (rows || []).find((r) => String(r.key || '').trim() === cleanKey);

  if (existing) {
    await sheetService.updateRow('settings', 'key', cleanKey, { key: cleanKey, value: cleanVal });
  } else {
    await sheetService.appendRow('settings', { key: cleanKey, value: cleanVal });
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
