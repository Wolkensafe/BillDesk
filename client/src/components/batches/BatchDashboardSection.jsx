import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Layers,
  AlertCircle,
  RefreshCw,
  Boxes,
  IndianRupee,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';

export default function BatchDashboardSection({ canViewFinancials = true, refreshTrigger = 0, embeddedInScreen = false }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  async function loadReport() {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getBatchReports();
      if (res.data) {
        setReport(res.data);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load P&L report.');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [refreshTrigger]);

  if (loading) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
        Loading P&amp;L...
      </div>
    );
  }

  if (errorMsg && !report) {
    return (
      <div className="banner banner-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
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
    price_changes: changes,
    batch_stock: batchStock,
    profit_report: profit,
  } = report;

  const showFinancials = canViewFinancials && !serverCostRestricted && profit !== null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Section Heading */}
      {embeddedInScreen ? (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }} className="no-print">
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadReport}>
            <RefreshCw size={14} /> Refresh P&amp;L
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
              <TrendingUp size={20} color="var(--color-primary)" />
              {showFinancials ? 'P&L' : 'Stock & Expiry'}
            </h2>
          </div>
          <button type="button" className="btn btn-secondary btn-sm no-print" onClick={loadReport}>
            <RefreshCw size={14} /> Refresh P&amp;L
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="banner banner-warning" style={{ margin: 0 }}>
          <AlertCircle size={15} style={{ marginRight: '6px' }} /> {errorMsg}
        </div>
      )}

      {/* Enterprise KPI Tiles */}
      <div className="kpi-grid">
        {showFinancials && (
          <div className="stat-card">
            <div className="stat-icon indigo">
              <IndianRupee size={22} />
            </div>
            <div className="stat-content">
              <span className="stat-label">Stock Value (Cost)</span>
              <span className="stat-value">{formatCurrency(val.total_cost_value)}</span>
              <span className="stat-subtext">MRP Value: {formatCurrency(val.total_mrp_value)}</span>
            </div>
          </div>
        )}
        {showFinancials && profit && (
          <div className="stat-card">
            <div className="stat-icon green">
              <TrendingUp size={22} />
            </div>
            <div className="stat-content">
              <span className="stat-label">Gross Profit (Tracked)</span>
              <span className="stat-value" style={{ color: 'var(--color-success)' }}>
                {formatCurrency(profit.gross_sales_profit)}
              </span>
              <span className="stat-subtext">
                Margin: {profit.margin_pct !== null ? `${profit.margin_pct}%` : 'N/A'}
                {profit.paid_sales_profit !== undefined && (
                  <> · Paid Profit: {formatCurrency(profit.paid_sales_profit)} · Pending: {formatCurrency(profit.pending_sales_profit)}</>
                )}
              </span>
              {profit.paid_billed_total !== undefined && (
                <span className="stat-subtext" style={{ marginTop: '2px' }}>
                  <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>
                    Paid Bills: {formatCurrency(profit.paid_billed_total)}
                  </span>
                  {' · '}
                  <span style={{ color: 'var(--color-warning, #d97706)', fontWeight: 600 }}>
                    Pending: {formatCurrency(profit.pending_billed_total)}
                  </span>
                </span>
              )}
            </div>
          </div>
        )}
        {showFinancials && profit && (
          <div className="stat-card">
            <div className="stat-icon rose">
              <ShieldAlert size={22} />
            </div>
            <div className="stat-content">
              <span className="stat-label">Damage &amp; Expiry Losses</span>
              <span className="stat-value" style={{ color: 'var(--color-danger)' }}>
                {formatCurrency(profit.total_losses)}
              </span>
              <span className="stat-subtext">Net Profit: {formatCurrency(profit.net_gross_profit)}</span>
            </div>
          </div>
        )}
        <div className="stat-card">
          <div className="stat-icon amber">
            <Boxes size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Active Batches</span>
            <span className="stat-value">{val.active_batch_count}</span>
            <span className="stat-subtext">{val.total_batched_units} units</span>
          </div>
        </div>
      </div>

      {/* Price Changes & Monthly Purchases (Financial role gated) */}
      {showFinancials && (
        <div className="form-grid-2" style={{ gap: '1.5rem' }}>
          <div className="card enterprise-card-flush">
            <div className="enterprise-card-header">
              <h3>Purchase Price Changes</h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="enterprise-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Prev</th>
                    <th style={{ textAlign: 'right' }}>New</th>
                    <th style={{ textAlign: 'right' }}>Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No purchase history yet</td></tr>
                  ) : (
                    changes.slice(0, 10).map((c) => {
                      const pct = c.price_change_pct;
                      const badgeCls = pct === null ? 'badge' : pct > 0 ? 'badge badge-cancelled' : pct < 0 ? 'badge badge-paid' : 'badge';
                      return (
                        <tr key={c.batch_id}>
                          <td style={{ fontWeight: 600 }}>{c.product_name}</td>
                          <td style={{ color: 'var(--text-secondary)' }}>{c.purchase_date}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>
                            {c.previous_cost !== null ? formatCurrency(c.previous_cost) : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(c.new_cost)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <span className={badgeCls} style={{ fontSize: '0.72rem' }}>{c.price_change_display}</span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card enterprise-card-flush">
            <div className="enterprise-card-header">
              <h3>Monthly Purchases</h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="enterprise-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th style={{ textAlign: 'right' }}>Batches</th>
                    <th style={{ textAlign: 'right' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Purchase Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {monthly.length === 0 ? (
                    <tr><td colSpan="4" style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No purchases recorded</td></tr>
                  ) : (
                    monthly.map((m) => (
                      <tr key={m.month}>
                        <td style={{ fontWeight: 600 }}>{m.month}</td>
                        <td style={{ textAlign: 'right' }}>{m.batch_count}</td>
                        <td style={{ textAlign: 'right' }}>{m.total_qty}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(m.total_cost)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Profit Report (Financial role gated) */}
      {showFinancials && profit && (
        <div className="card enterprise-card-flush">
          <div className="enterprise-card-header">
            <h3>Gross Profit by Product</h3>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th style={{ textAlign: 'right' }}>Sold</th>
                  <th style={{ textAlign: 'right' }}>Rev (Excl GST)</th>
                  <th style={{ textAlign: 'right' }}>COGS</th>
                  <th style={{ textAlign: 'right' }}>Net Profit</th>
                </tr>
              </thead>
              <tbody>
                {profit.by_product.length === 0 ? (
                  <tr><td colSpan="5" style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No batch-tracked sales yet</td></tr>
                ) : (
                  profit.by_product.map((r) => (
                    <tr key={r.product_id}>
                      <td style={{ fontWeight: 600 }}>{r.product_name}</td>
                      <td style={{ textAlign: 'right' }}>{r.sold_qty}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(r.revenue_excl_gst)}</td>
                      <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{formatCurrency(r.cogs)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: r.net_profit >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                        {formatCurrency(r.net_profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Batch-wise Stock */}
      <div className="card enterprise-card-flush">
        <div className="enterprise-card-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Layers size={16} color="var(--color-primary)" /> Batch-Wise Stock Ledger
          </h3>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="enterprise-table">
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
                <tr><td colSpan={showFinancials ? 9 : 7} style={{ textAlign: 'center', padding: '1.75rem', color: 'var(--text-muted)' }}>No active stock batches</td></tr>
              ) : (
                batchStock.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 600 }}>{b.product_name}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{b.batch_no}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{b.supplier_name || '—'}</td>
                    <td style={{ color: b.is_expired ? 'var(--color-danger)' : 'var(--text-secondary)' }}>{b.expiry_date || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{b.age_days ?? 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{b.remaining_qty}</td>
                    {showFinancials && <td style={{ textAlign: 'right' }}>{formatCurrency(b.unit_cost)}</td>}
                    <td style={{ textAlign: 'right' }}>{formatCurrency(b.mrp)}</td>
                    {showFinancials && <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(b.cost_value)}</td>}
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
