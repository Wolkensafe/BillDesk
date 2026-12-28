import React, { useState, useEffect } from 'react';
import { TrendingUp, AlertTriangle, Layers, Settings2, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';

export default function BatchDashboardSection({ canViewFinancials = true }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [alertSaveMsg, setAlertSaveMsg] = useState('');
  const [alertConfig, setAlertConfig] = useState({
    expiry_warning_days: 30,
    price_spike_pct: '10.00',
    min_margin_pct: '5.00',
  });

  async function loadReport() {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getBatchReports();
      if (res.data) {
        setReport(res.data);
        if (res.data.alert_config) setAlertConfig(res.data.alert_config);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load batch & profit report.');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, []);

  async function handleSaveAlerts(e) {
    e.preventDefault();
    setSavingAlerts(true);
    setAlertSaveMsg('');
    setErrorMsg('');
    try {
      await api.updateBatchAlertConfig(alertConfig);
      setAlertSaveMsg('Alert thresholds saved.');
      await loadReport();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update alert thresholds.');
    } finally {
      setSavingAlerts(false);
    }
  }

  if (loading) {
    return <div style={{ padding: '1rem 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading batch &amp; profit report...</div>;
  }

  if (errorMsg && !report) {
    return (
      <div className="banner banner-warning" style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={16} /> {errorMsg}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadReport}>
          <RefreshCw size={13} /> Retry
        </button>
      </div>
    );
  }

  if (!report) return null;

  const {
    cost_restricted: serverCostRestricted,
    stock_valuation: val,
    monthly_purchases: monthly,
    supplier_price_trends: trends,
    price_changes: changes,
    batch_stock: batchStock,
    profit_report: profit,
    alerts,
  } = report;

  const showFinancials = canViewFinancials && !serverCostRestricted && profit !== null;

  return (
    <div style={{ marginTop: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <h2 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
        <TrendingUp size={18} color="var(--color-primary)" /> {showFinancials ? 'Batch Costing, MRP & Gross Profit' : 'Batch Stock & Expiry Monitoring'}
      </h2>

      {errorMsg && (
        <div className="banner banner-warning" style={{ margin: 0 }}>
          <AlertCircle size={15} style={{ marginRight: '6px' }} /> {errorMsg}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="kpi-grid">
        {showFinancials && (
          <div className="card">
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Stock Value (Cost)</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '4px' }}>{formatCurrency(val.total_cost_value)}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>MRP Value: {formatCurrency(val.total_mrp_value)}</div>
          </div>
        )}
        {showFinancials && profit && (
          <div className="card">
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Gross Profit (Tracked Sales)</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '4px', color: 'var(--color-success)' }}>{formatCurrency(profit.gross_sales_profit)}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Margin: {profit.margin_pct !== null ? `${profit.margin_pct}%` : 'N/A'}</div>
          </div>
        )}
        {showFinancials && profit && (
          <div className="card">
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Damage / Expiry Losses</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '4px', color: 'var(--color-danger)' }}>{formatCurrency(profit.total_losses)}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Net Profit: {formatCurrency(profit.net_gross_profit)}</div>
          </div>
        )}
        <div className="card">
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Active Batches</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '4px' }}>{val.active_batch_count}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Total Units: {val.total_batched_units}
            {showFinancials && profit?.untracked_sales_count > 0 && ` · ${profit.untracked_sales_count} pre-addon sale(s) excluded`}
          </div>
        </div>
      </div>

      {/* Configurable Alerts */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.95rem' }}>
            <AlertTriangle size={16} color="var(--color-danger)" /> Alerts ({alerts.length})
          </strong>
          {showFinancials && (
            <form onSubmit={handleSaveAlerts} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.78rem' }}>
              <Settings2 size={14} color="var(--text-muted)" />
              <label>Expiry (d): <input type="number" min="0" className="form-input" style={{ width: '64px', padding: '3px 6px' }} value={alertConfig.expiry_warning_days} onChange={(e) => setAlertConfig({ ...alertConfig, expiry_warning_days: e.target.value })} /></label>
              <label>Spike %: <input type="number" min="0" step="0.1" className="form-input" style={{ width: '68px', padding: '3px 6px' }} value={alertConfig.price_spike_pct} onChange={(e) => setAlertConfig({ ...alertConfig, price_spike_pct: e.target.value })} /></label>
              <label>Min Margin %: <input type="number" step="0.1" className="form-input" style={{ width: '68px', padding: '3px 6px' }} value={alertConfig.min_margin_pct} onChange={(e) => setAlertConfig({ ...alertConfig, min_margin_pct: e.target.value })} /></label>
              <button type="submit" className="btn btn-secondary btn-sm" disabled={savingAlerts}>{savingAlerts ? 'Saving...' : 'Update'}</button>
              {alertSaveMsg && <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{alertSaveMsg}</span>}
            </form>
          )}
        </div>
        {alerts.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No active alerts.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {alerts.map((a, idx) => (
              <div key={idx} style={{ fontSize: '0.82rem', color: a.severity === 'critical' ? 'var(--color-danger)' : 'var(--text-main)' }}>
                • {a.message}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Price Changes & Monthly Purchases (Financial role gated) */}
      {showFinancials && (
        <div className="form-grid-2">
          <div className="card">
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.6rem' }}>Price Change Table</h3>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr><th>Product</th><th>Date</th><th style={{ textAlign: 'right' }}>Prev</th><th style={{ textAlign: 'right' }}>New</th><th style={{ textAlign: 'right' }}>Change</th></tr>
                </thead>
                <tbody>
                  {changes.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No purchase history yet</td></tr>
                  ) : (
                    changes.slice(0, 10).map((c) => (
                      <tr key={c.batch_id}>
                        <td>{c.product_name}</td>
                        <td>{c.purchase_date}</td>
                        <td style={{ textAlign: 'right' }}>{c.previous_cost !== null ? formatCurrency(c.previous_cost) : '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(c.new_cost)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{c.price_change_display}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.6rem' }}>Monthly Purchases</h3>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr><th>Month</th><th style={{ textAlign: 'right' }}>Batches</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Purchase Cost</th></tr>
                </thead>
                <tbody>
                  {monthly.length === 0 ? (
                    <tr><td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No purchases recorded</td></tr>
                  ) : (
                    monthly.map((m) => (
                      <tr key={m.month}>
                        <td>{m.month}</td>
                        <td style={{ textAlign: 'right' }}>{m.batch_count}</td>
                        <td style={{ textAlign: 'right' }}>{m.total_qty}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(m.total_cost)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Profit Report & Supplier Price Trends (Financial role gated) */}
      {showFinancials && profit && (
        <div className="form-grid-2">
          <div className="card">
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.6rem' }}>Gross Profit by Product</h3>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr><th>Product</th><th style={{ textAlign: 'right' }}>Sold Qty</th><th style={{ textAlign: 'right' }}>Rev (Excl GST)</th><th style={{ textAlign: 'right' }}>COGS</th><th style={{ textAlign: 'right' }}>Net Profit</th></tr>
                </thead>
                <tbody>
                  {profit.by_product.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No batch-tracked sales yet</td></tr>
                  ) : (
                    profit.by_product.map((r) => (
                      <tr key={r.product_id}>
                        <td>{r.product_name}</td>
                        <td style={{ textAlign: 'right' }}>{r.sold_qty}</td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(r.revenue_excl_gst)}</td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(r.cogs)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(r.net_profit)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.6rem' }}>Price Trend by Supplier</h3>
            {trends.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No supplier purchase trends yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {trends.map((t) => (
                  <div key={`${t.supplier_id}-${t.product_id}`} style={{ fontSize: '0.82rem' }}>
                    <strong>{t.supplier_name}</strong> — {t.product_name}:{' '}
                    {t.points.map((pt) => `${pt.date} (${formatCurrency(pt.unit_cost)})`).join(' → ')}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Batch-wise Stock */}
      <div className="card">
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Layers size={16} color="var(--color-primary)" /> Batch-Wise Stock
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Batch</th>
                <th>Supplier</th>
                <th>Expiry</th>
                <th style={{ textAlign: 'right' }}>Age (d)</th>
                <th style={{ textAlign: 'right' }}>Remaining</th>
                {showFinancials && <th style={{ textAlign: 'right' }}>Cost</th>}
                <th style={{ textAlign: 'right' }}>MRP</th>
                {showFinancials && <th style={{ textAlign: 'right' }}>Stock Value</th>}
              </tr>
            </thead>
            <tbody>
              {batchStock.length === 0 ? (
                <tr><td colSpan={showFinancials ? 9 : 7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No active stock batches</td></tr>
              ) : (
                batchStock.map((b) => (
                  <tr key={b.id}>
                    <td>{b.product_name}</td>
                    <td style={{ fontFamily: 'monospace' }}>{b.batch_no}</td>
                    <td>{b.supplier_name || '—'}</td>
                    <td>{b.expiry_date || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{b.age_days ?? 0}</td>
                    <td style={{ textAlign: 'right' }}>{b.remaining_qty}</td>
                    {showFinancials && <td style={{ textAlign: 'right' }}>{formatCurrency(b.unit_cost)}</td>}
                    <td style={{ textAlign: 'right' }}>{formatCurrency(b.mrp)}</td>
                    {showFinancials && <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(b.cost_value)}</td>}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
