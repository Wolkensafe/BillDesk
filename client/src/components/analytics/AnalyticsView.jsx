import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  IndianRupee,
  PackageCheck,
  Boxes,
  Percent,
  RefreshCw,
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Monitor,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
} from 'lucide-react';
import Modal from '../common/Modal';
import BatchDashboardSection from '../batches/BatchDashboardSection';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';
import * as XLSX from 'xlsx';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function exportAnalyticsExcel(data, range) {
  const wb = XLSX.utils.book_new();

  const addSheet = (name, headers, rows) => {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, String(h).length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };

  addSheet(
    'Summary',
    ['Metric', 'Value'],
    [
      ['Total Sales', data.totalSales ?? 0],
      ['Paid Sales', data.paidSales ?? 0],
      ['Pending Sales', data.pendingSales ?? 0],
      ['Bills Issued', data.salesCount ?? 0],
      ['Total Qty Sold', data.totalUnitsSold ?? 0],
      ['Stock Remaining', data.totalStockUnits ?? 0],
      ['Overall Sell-Through (%)', data.sellThroughPct ?? 0],
      [`Yearly Total (${data.year})`, data.yearlyTotal ?? 0],
    ]
  );

  const trendPoints = data.trends?.[range] || [];
  addSheet(
    `Trend (${range})`,
    ['Period', 'Sales', 'Bills'],
    trendPoints.map((p) => [p.label, p.sales ?? 0, p.count ?? 0])
  );

  addSheet(
    'Monthly Progress',
    ['Month', 'Sales', 'Bills', 'Share of Year (%)'],
    (data.trends?.year || []).map((m) => [
      m.label,
      m.sales ?? 0,
      m.count ?? 0,
      data.yearlyTotal > 0 ? Math.round(((m.sales || 0) / data.yearlyTotal) * 10000) / 100 : 0,
    ])
  );

  const productHeaders = ['Rank', 'Product ID', 'Product Name', 'Qty Sold', 'Stock Left', 'Total Inventory', '% of Inventory', 'Revenue'];
  const mapProd = (p, i) => [
    i + 1,
    p.product_id,
    p.name,
    p.qty_sold,
    p.current_stock,
    p.total_inventory,
    p.pct_of_inventory,
    p.revenue,
  ];

  addSheet('Top 5 Products', productHeaders, (data.topPerformers || []).map(mapProd));
  addSheet('Least 5 Stock', productHeaders, (data.leastPerformers || []).map(mapProd));

  const dateStr = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `billdesk-analytics-${dateStr}.xlsx`);
}

const CONSUMPTION_HEADERS = ['Product Name', 'HSN Number', 'Quantity Sold', 'Remaining Quantity', 'Total Quantity'];

function toConsumptionMatrix(rows) {
  return (rows || []).map((item) => [
    String(item.name || '').replace(/[\t\r\n]+/g, ' '),
    String(item.hsn_code || '').replace(/[\t\r\n]+/g, ' ') || '—',
    Number(item.qty_sold) || 0,
    Number(item.current_stock) || 0,
    Number(item.total_inventory) || 0,
  ]);
}

function exportConsumptionExcel(rows) {
  const wb = XLSX.utils.book_new();
  const matrix = toConsumptionMatrix(rows);
  const ws = XLSX.utils.aoa_to_sheet([CONSUMPTION_HEADERS, ...matrix]);
  ws['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 16 }, { wch: 20 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory Consumption');
  const dateStr = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `billdesk-inventory-consumption-${dateStr}.xlsx`);
}

function exportAnalyticsPdfData(data) {
  const yearlyRows = (data.trends?.year || [])
    .map((m) => {
      const pct = data.yearlyTotal > 0 ? Math.round(((m.sales || 0) / data.yearlyTotal) * 100) : 0;
      return `<tr><td>${escapeHtml(m.label)}</td><td style="text-align:right">${escapeHtml(formatCurrency(m.sales))}</td><td style="text-align:center">${m.count}</td><td style="text-align:right">${pct}%</td></tr>`;
    })
    .join('');

  const buildProdRows = (list) =>
    (list || [])
      .map(
        (p, i) =>
          `<tr><td>${i + 1}</td><td>${escapeHtml(p.product_id)}</td><td>${escapeHtml(p.name)}</td><td style="text-align:right">${p.qty_sold} ${escapeHtml(p.unit)}</td><td style="text-align:right">${p.current_stock}</td><td style="text-align:right">${p.total_inventory}</td><td style="text-align:right">${p.pct_of_inventory}%</td></tr>`
      )
      .join('') || '<tr><td colspan="7" style="text-align:center;color:#64748b">No data</td></tr>';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>BillDesk Analytics Report</title>
  <style>
    @page { size: portrait; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 4px 0; }
    h2 { font-size: 13px; margin: 18px 0 6px 0; color: #1e3a8a; }
    .meta { font-size: 11px; color: #64748b; margin-bottom: 14px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .kpi-label { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 15px; font-weight: 800; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #1e3a8a; color: #fff; padding: 6px; text-align: left; }
    td { padding: 5px 6px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <h1>BillDesk Sales & Inventory Analytics</h1>
  <div class="meta">Generated on ${escapeHtml(new Date().toLocaleString('en-IN'))} • Year ${escapeHtml(data.year)}</div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Total Sales</div><div class="kpi-val">${escapeHtml(formatCurrency(data.totalSales))}</div></div>
    <div class="kpi"><div class="kpi-label">Qty Sold</div><div class="kpi-val">${escapeHtml(data.totalUnitsSold)}</div></div>
    <div class="kpi"><div class="kpi-label">Stock Left</div><div class="kpi-val">${escapeHtml(data.totalStockUnits)}</div></div>
    <div class="kpi"><div class="kpi-label">Sold vs Inventory</div><div class="kpi-val">${escapeHtml(data.sellThroughPct)}%</div></div>
  </div>
  <h2>Monthly Sales Progress (${escapeHtml(data.year)})</h2>
  <table><thead><tr><th>Month</th><th style="text-align:right">Sales</th><th style="text-align:center">Bills</th><th style="text-align:right">Share</th></tr></thead><tbody>${yearlyRows}</tbody></table>
  <h2>Top 5 Performing Products</h2>
  <table><thead><tr><th>#</th><th>Product ID</th><th>Name</th><th style="text-align:right">Sold</th><th style="text-align:right">Stock Left</th><th style="text-align:right">Total Inv.</th><th style="text-align:right">% of Inv.</th></tr></thead><tbody>${buildProdRows(data.topPerformers)}</tbody></table>
  <h2>Least Performing Stock (Top 5)</h2>
  <table><thead><tr><th>#</th><th>Product ID</th><th>Name</th><th style="text-align:right">Sold</th><th style="text-align:right">Stock Left</th><th style="text-align:right">Total Inv.</th><th style="text-align:right">% of Inv.</th></tr></thead><tbody>${buildProdRows(data.leastPerformers)}</tbody></table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=960,height=780');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function SalesLineChart({ points, range }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 760;
  const height = 240;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 38;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(...points.map((p) => p.sales || 0), 1);
  const stepX = points.length > 1 ? chartW / (points.length - 1) : chartW / 2;

  const coords = points.map((p, idx) => {
    const x = points.length > 1 ? padLeft + idx * stepX : padLeft + chartW / 2;
    const y = padTop + chartH - ((p.sales || 0) / maxVal) * chartH;
    return { ...p, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  // 4 horizontal gridlines
  const yTicks = [0, 0.33, 0.66, 1].map((t) => ({
    y: padTop + chartH - t * chartH,
    val: Math.round(maxVal * t),
  }));

  // Show fewer X labels for the 30-day Month chart so labels never collide
  const labelInterval = range === 'month' ? 5 : 1;

  const hovered = hoveredIdx !== null && coords[hoveredIdx] ? coords[hoveredIdx] : null;
  const tooltipText = hovered ? formatCurrency(hovered.sales || 0) : '';
  const tooltipW = Math.max(46, tooltipText.length * 6.5 + 14);
  const tooltipH = 22;
  const tooltipX = hovered
    ? Math.min(Math.max(hovered.x - tooltipW / 2, padLeft), width - padRight - tooltipW)
    : 0;
  const tooltipY = hovered
    ? hovered.y - tooltipH - 10 >= 2
      ? hovered.y - tooltipH - 10
      : Math.min(hovered.y + 10, padTop + chartH - tooltipH)
    : 0;

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', minWidth: '560px', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`Sales line chart for ${range}`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke="#e2e8f0"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft - 8}
              y={tick.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748b"
            >
              {tick.val >= 1000 ? `₹${(tick.val / 1000).toFixed(tick.val >= 10000 ? 0 : 1)}k` : `₹${tick.val}`}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#salesAreaGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#4f46e5"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {hovered && (
          <line
            x1={hovered.x}
            y1={padTop}
            x2={hovered.x}
            y2={padTop + chartH}
            stroke="#6366f1"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.7"
          />
        )}

        {coords.map((c, idx) => {
          const showLabel = idx % labelInterval === 0 || idx === coords.length - 1;
          const isHovered = hoveredIdx === idx;
          return (
            <g key={idx}>
              {isHovered && (
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={10}
                  fill="#4f46e5"
                  opacity="0.18"
                  style={{ pointerEvents: 'none' }}
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? 6 : c.sales > 0 ? 4.5 : 3.5}
                fill={isHovered || c.sales > 0 ? '#4f46e5' : '#94a3b8'}
                stroke="#ffffff"
                strokeWidth="1.5"
                style={{ pointerEvents: 'none' }}
              />
              {/* Larger transparent hit area for easy hovering */}
              <circle
                cx={c.x}
                cy={c.y}
                r={14}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill={isHovered ? '#0f172a' : '#64748b'}
                  fontWeight={isHovered ? '700' : '400'}
                >
                  {c.label}
                </text>
              )}
            </g>
          );
        })}

        {hovered && (
          <g style={{ pointerEvents: 'none' }}>
            <rect
              x={tooltipX}
              y={tooltipY}
              width={tooltipW}
              height={tooltipH}
              rx="6"
              fill="rgba(15, 23, 42, 0.72)"
              stroke="none"
            />
            <text
              x={tooltipX + tooltipW / 2}
              y={tooltipY + tooltipH / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="11"
              fill="#ffffff"
              fontWeight="600"
            >
              {tooltipText}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function MonthlySalesBarChart({ points, yearlyTotal }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 760;
  const height = 240;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 30;
  const padBottom = 38;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(...points.map((p) => p.sales || 0), 1);
  const slotW = points.length > 0 ? chartW / points.length : chartW;
  const barW = Math.min(34, Math.max(16, slotW * 0.56));

  const yTicks = [0, 0.33, 0.66, 1].map((t) => ({
    y: padTop + chartH - t * chartH,
    val: Math.round(maxVal * t),
  }));

  const bars = points.map((p, idx) => {
    const val = p.sales || 0;
    const rawH = (val / maxVal) * chartH;
    const barH = val > 0 ? Math.max(4, rawH) : 0;
    const x = padLeft + idx * slotW + (slotW - barW) / 2;
    const y = padTop + chartH - barH;
    const pctOfYear = yearlyTotal > 0 ? Math.round((val / yearlyTotal) * 100) : 0;
    return { ...p, x, y, barH, centerX: x + barW / 2, pctOfYear };
  });

  const hovered = hoveredIdx !== null && bars[hoveredIdx] ? bars[hoveredIdx] : null;
  const tooltipText = hovered
    ? `${hovered.label}: ${formatCurrency(hovered.sales || 0)} (${hovered.pctOfYear}%)`
    : '';
  const tooltipW = Math.max(90, tooltipText.length * 6.3 + 18);
  const tooltipH = 24;
  const tooltipX = hovered
    ? Math.min(Math.max(hovered.centerX - tooltipW / 2, padLeft), width - padRight - tooltipW)
    : 0;
  const tooltipY = hovered
    ? hovered.y - tooltipH - 8 >= 2
      ? hovered.y - tooltipH - 8
      : Math.max(4, hovered.y + 8)
    : 0;

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', minWidth: '560px', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Monthly sales bar chart"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="monthlyBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.82" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke="#e2e8f0"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft - 8}
              y={tick.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748b"
            >
              {tick.val >= 1000 ? `₹${(tick.val / 1000).toFixed(tick.val >= 10000 ? 0 : 1)}k` : `₹${tick.val}`}
            </text>
          </g>
        ))}

        {/* Baseline */}
        <line
          x1={padLeft}
          y1={padTop + chartH}
          x2={width - padRight}
          y2={padTop + chartH}
          stroke="#cbd5e1"
          strokeWidth="1"
        />

        {bars.map((b, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={b.month || idx}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
            >
              {/* Full-column hover target */}
              <rect
                x={padLeft + idx * slotW}
                y={padTop}
                width={slotW}
                height={chartH}
                fill={isHovered ? 'rgba(79, 70, 229, 0.05)' : 'transparent'}
                rx="6"
              />

              {/* Track placeholder for zero-sales months */}
              {b.barH === 0 ? (
                <rect
                  x={b.x}
                  y={padTop + chartH - 3}
                  width={barW}
                  height={3}
                  rx="1.5"
                  fill={isHovered ? '#94a3b8' : '#e2e8f0'}
                />
              ) : (
                <rect
                  x={b.x}
                  y={b.y}
                  width={barW}
                  height={b.barH}
                  rx="5"
                  fill={isHovered ? '#4338ca' : 'url(#monthlyBarGrad)'}
                />
              )}

              <text
                x={b.centerX}
                y={height - 12}
                textAnchor="middle"
                fontSize="11"
                fill={isHovered ? '#0f172a' : '#64748b'}
                fontWeight={isHovered ? '700' : '500'}
              >
                {b.label}
              </text>
            </g>
          );
        })}

        {hovered && (
          <g style={{ pointerEvents: 'none' }}>
            <rect
              x={tooltipX}
              y={tooltipY}
              width={tooltipW}
              height={tooltipH}
              rx="6"
              fill="rgba(15, 23, 42, 0.85)"
            />
            <text
              x={tooltipX + tooltipW / 2}
              y={tooltipY + tooltipH / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="11"
              fill="#ffffff"
              fontWeight="600"
            >
              {tooltipText}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function ProductBarChart({ items, color, emptyText, accentBg }) {
  if (!items || items.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
        {emptyText}
      </div>
    );
  }

  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((item, idx) => {
        const pct = item.total_inventory > 0
          ? Math.min(100, Math.max(0, Math.round((item.qty_sold / item.total_inventory) * 1000) / 10))
          : 0;
        const pctLabel = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
        const isLast = idx === items.length - 1;

        return (
          <li
            key={item.product_id || idx}
            style={{
              padding: '0.85rem 0',
              borderBottom: isLast ? 'none' : '1px solid var(--border-light)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '6px',
                    background: accentBg,
                    color,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.name}
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace', flexShrink: 0 }}>
                  {item.product_id}
                </span>
              </div>

              <div style={{ whiteSpace: 'nowrap', flexShrink: 0, fontSize: '0.8rem' }}>
                <strong style={{ color }}>{pctLabel}</strong>
                <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>
                  ({item.qty_sold} / {item.total_inventory} {item.unit})
                </span>
              </div>
            </div>

            <div
              style={{
                width: '100%',
                height: '8px',
                background: '#e2e8f0',
                borderRadius: '999px',
                overflow: 'hidden',
              }}
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${item.name}: ${pctLabel} of inventory sold`}
              title={`Sold: ${item.qty_sold} / ${item.total_inventory} ${item.unit} (${pctLabel})`}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: color,
                  borderRadius: '999px',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function AnalyticsView({ refreshTrigger = 0, canViewFinancials = true }) {
  const [data, setData] = useState(null);
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [analyticsScreen, setAnalyticsScreen] = useState('sales'); // 'sales' | 'pnl'
  const [range, setRange] = useState('year'); // 'week' | 'month' | 'year'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('visual'); // 'excel' | 'pdf' | 'visual'
  const [consumptionModalOpen, setConsumptionModalOpen] = useState(false);
  const [consumptionSearch, setConsumptionSearch] = useState('');
  const [selectedProductNames, setSelectedProductNames] = useState([]); // [] = all products
  const [productFilterOpen, setProductFilterOpen] = useState(false);
  const productFilterRef = useRef(null);
  const [consumptionSortField, setConsumptionSortField] = useState('qty_sold');
  const [consumptionSortDir, setConsumptionSortDir] = useState('desc');

  useEffect(() => {
    function handleOutsideClick(e) {
      if (productFilterRef.current && !productFilterRef.current.contains(e.target)) {
        setProductFilterOpen(false);
      }
    }
    if (productFilterOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [productFilterOpen]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, batchRes] = await Promise.all([
        api.getAnalytics(),
        api.getBatchStatus().catch(() => ({ data: { enabled: false } })),
      ]);
      setData(res.data || null);
      setBatchEnabled(Boolean(batchRes?.data?.enabled));
    } catch (err) {
      setError(err.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, refreshTrigger]);

  if (loading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading sales & inventory analytics...
      </div>
    );
  }

  if (error) {
    return (
      <div className="banner banner-warning">
        <AlertCircle size={18} />
        <span>{error}</span>
      </div>
    );
  }

  const totalSales = data?.totalSales ?? 0;
  const totalUnitsSold = data?.totalUnitsSold ?? 0;
  const totalStockUnits = data?.totalStockUnits ?? 0;
  const sellThroughPct = data?.sellThroughPct ?? 0;
  const topPerformers = data?.topPerformers || [];
  const leastPerformers = data?.leastPerformers || [];
  const allProductsConsumption = data?.allProductsConsumption || [];
  const uniqueProductNames = Array.from(
    new Set(allProductsConsumption.map((i) => String(i.name || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredConsumption = allProductsConsumption
    .filter((item) => {
      const pName = String(item.name || '').trim();
      if (selectedProductNames.length > 0 && !selectedProductNames.includes(pName)) return false;

      const q = consumptionSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        pName.toLowerCase().includes(q) ||
        String(item.hsn_code || '').toLowerCase().includes(q) ||
        String(item.product_id || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const dir = consumptionSortDir === 'asc' ? 1 : -1;
      if (consumptionSortField === 'name' || consumptionSortField === 'hsn_code') {
        const va = String(a[consumptionSortField] || '').toLowerCase();
        const vb = String(b[consumptionSortField] || '').toLowerCase();
        return va.localeCompare(vb) * dir;
      }
      const na = Number(a[consumptionSortField]) || 0;
      const nb = Number(b[consumptionSortField]) || 0;
      if (na !== nb) return (na - nb) * dir;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

  function toggleConsumptionSort(field) {
    if (consumptionSortField === field) {
      setConsumptionSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setConsumptionSortField(field);
      setConsumptionSortDir(field === 'name' || field === 'hsn_code' ? 'asc' : 'desc');
    }
  }
  const activePoints = data?.trends?.[range] || [];
  const yearlyPoints = data?.trends?.year || [];
  const yearlyTotal = data?.yearlyTotal || 0;

  function handleRunExport() {
    if (!data) return;
    setExportModalOpen(false);
    if (exportFormat === 'excel') {
      exportAnalyticsExcel(data, range);
    } else if (exportFormat === 'pdf') {
      exportAnalyticsPdfData(data);
    } else {
      // Full visual screen export (keeps all live SVG charts, bars, and KPI cards)
      setTimeout(() => window.print(), 150);
    }
  }

  return (
    <div className="analytics-print-root">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>
            {batchEnabled && analyticsScreen === 'pnl' ? 'P&L' : 'Sales & Inventory Analytics'}
          </h1>
          {!(batchEnabled && analyticsScreen === 'pnl') && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '2px' }}>
              Simple overview of total sales, product performance, and monthly progress (Invoices + Cash Memos).
            </p>
          )}
        </div>

        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {batchEnabled && (
            <div
              role="tablist"
              aria-label="Analytics View Switcher"
              style={{
                display: 'inline-flex',
                background: '#f1f5f9',
                border: '1px solid var(--border-light)',
                borderRadius: '8px',
                padding: '3px',
                gap: '2px',
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={analyticsScreen === 'sales'}
                onClick={() => setAnalyticsScreen('sales')}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: '6px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  background: analyticsScreen === 'sales' ? '#ffffff' : 'transparent',
                  color: analyticsScreen === 'sales' ? 'var(--color-primary)' : 'var(--text-secondary)',
                  boxShadow: analyticsScreen === 'sales' ? 'var(--shadow-sm)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                Sales &amp; Inventory
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={analyticsScreen === 'pnl'}
                onClick={() => setAnalyticsScreen('pnl')}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: '6px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  background: analyticsScreen === 'pnl' ? '#ffffff' : 'transparent',
                  color: analyticsScreen === 'pnl' ? 'var(--color-primary)' : 'var(--text-secondary)',
                  boxShadow: analyticsScreen === 'pnl' ? 'var(--shadow-sm)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                P&amp;L
              </button>
            </div>
          )}

          {analyticsScreen === 'sales' && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setExportModalOpen(true)}>
                <Download size={14} /> Export Report
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadAnalytics}>
                <RefreshCw size={14} /> Refresh
              </button>
            </>
          )}
        </div>
      </div>

      {batchEnabled && analyticsScreen === 'pnl' ? (
        <BatchDashboardSection
          canViewFinancials={canViewFinancials}
          refreshTrigger={refreshTrigger}
          embeddedInScreen
        />
      ) : (
        <>
      {/* KPI Summary Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card">
          <div className="stat-icon indigo">
            <IndianRupee size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Total Sales</span>
            <span className="stat-value">{formatCurrency(totalSales)}</span>
            <span className="stat-subtext">
              {data?.salesCount || 0} bills ·{' '}
              <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>
                Paid: {formatCurrency(data?.paidSales ?? 0)}
              </span>
              {' · '}
              <span style={{ color: 'var(--color-warning, #d97706)', fontWeight: 600 }}>
                Pending: {formatCurrency(data?.pendingSales ?? 0)}
              </span>
            </span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green">
            <PackageCheck size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Total Qty Sold</span>
            <span className="stat-value">{totalUnitsSold}</span>
            <span className="stat-subtext">Units across all products</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon amber">
            <Boxes size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Stock Remaining</span>
            <span className="stat-value">{totalStockUnits}</span>
            <span className="stat-subtext">Current units in inventory</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon indigo" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
            <Percent size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Sold vs Inventory</span>
            <span className="stat-value">{sellThroughPct}%</span>
            <span className="stat-subtext">Overall sell-through rate</span>
          </div>
        </div>
      </div>

      {/* Total Inventory Consumption Bar */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '10px' }}>
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>Total Inventory Consumption</h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Percentage of total items sold out of all inventory units
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm no-print"
              onClick={() => {
                setConsumptionSearch('');
                setSelectedProductNames([]);
                setProductFilterOpen(false);
                setConsumptionSortField('qty_sold');
                setConsumptionSortDir('desc');
                setConsumptionModalOpen(true);
              }}
            >
              <FileSpreadsheet size={14} /> See All Inventory Consumption
            </button>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-primary)' }}>
              {sellThroughPct}%
            </div>
          </div>
        </div>

        <div
          style={{
            width: '100%',
            height: '16px',
            background: '#e2e8f0',
            borderRadius: '999px',
            overflow: 'hidden',
          }}
          role="progressbar"
          aria-valuenow={Math.min(100, Math.max(0, sellThroughPct))}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Total inventory consumption: ${sellThroughPct}%`}
        >
          <div
            style={{
              width: `${Math.min(100, Math.max(0, sellThroughPct))}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #4f46e5 0%, #10b981 100%)',
              borderRadius: '999px',
              transition: 'width 0.35s ease',
            }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginTop: '8px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          <span>Sold: <strong style={{ color: 'var(--text-main)' }}>{totalUnitsSold}</strong> units</span>
          <span>Remaining: <strong style={{ color: 'var(--text-main)' }}>{totalStockUnits}</strong> units</span>
          <span>Total Inventory: <strong style={{ color: 'var(--text-main)' }}>{Math.round((totalUnitsSold + totalStockUnits) * 100) / 100}</strong> units</span>
        </div>
      </div>

      {/* Sales Trend Line Chart with Week / Month / Year Switcher */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {range === 'week'
                ? 'Weekly Sales Trend (Last 7 Days)'
                : range === 'month'
                ? 'Monthly Sales Trend (Last 30 Days)'
                : `Yearly Sales Report (${data?.year || new Date().getFullYear()})`}
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Hover over any dot to view exact sales and bill count.
            </p>
          </div>

          <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '4px', borderRadius: 'var(--radius-md)', gap: '4px' }}>
            {[
              { id: 'week', label: 'Week' },
              { id: 'month', label: 'Month' },
              { id: 'year', label: 'Year' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${range === tab.id ? 'btn-primary' : 'btn-secondary'}`}
                style={range === tab.id ? undefined : { border: 'none', background: 'transparent' }}
                onClick={() => setRange(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <SalesLineChart points={activePoints} range={range} />
      </div>

      {/* Monthly Sales Bar Chart for the Year */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Monthly Sales ({data?.year || new Date().getFullYear()})</h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Yearly total: <strong>{formatCurrency(yearlyTotal)}</strong> • Hover over a bar for exact monthly figures.
            </p>
          </div>
        </div>

        <MonthlySalesBarChart points={yearlyPoints} yearlyTotal={yearlyTotal} />
      </div>

      {/* Top 5 Performers & Least 5 Performing Stock (Bar Charts) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <TrendingUp size={18} color="var(--color-success)" /> Top 5 Performing Products
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Highest quantity sold and % of total inventory
              </p>
            </div>
          </div>

          <ProductBarChart
            items={topPerformers}
            color="#10b981"
            accentBg="#dcfce7"
            emptyText="No product sales recorded yet."
          />
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <TrendingDown size={18} color="var(--color-warning)" /> Least Performing Stock (Top 5)
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Lowest quantity sold and % of total inventory
              </p>
            </div>
          </div>

          <ProductBarChart
            items={leastPerformers}
            color="#f59e0b"
            accentBg="#fef3c7"
            emptyText="No products in inventory yet."
          />
        </div>
      </div>
        </>
      )}

      <Modal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        title="Export Analytics Report"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setExportModalOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleRunExport}>
              <Download size={15} /> Export Now
            </button>
          </>
        }
      >
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: 0, marginBottom: '1rem' }}>
          Choose how you want to export your sales and inventory analytics:
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[
            {
              id: 'visual',
              title: 'Full Visual Report (PDF with Charts & Bars)',
              desc: 'Exports the live analytics screen including KPI cards, line chart, monthly progress bars, and Top/Least 5 bar charts.',
              icon: Monitor,
            },
            {
              id: 'pdf',
              title: 'PDF Data Summary (Tables)',
              desc: 'Exports a compact printable PDF report with KPIs, monthly breakdown, and product performance tables.',
              icon: FileText,
            },
            {
              id: 'excel',
              title: 'Excel Workbook (.xlsx)',
              desc: 'Downloads multi-sheet Excel data (Summary, Sales Trend, Monthly Progress, Top 5, Least 5).',
              icon: FileSpreadsheet,
            },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = exportFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setExportFormat(opt.id)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  textAlign: 'left',
                  padding: '0.9rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: active ? '2px solid var(--color-primary)' : '1px solid var(--border-light)',
                  background: active ? 'rgba(79, 70, 229, 0.06)' : '#ffffff',
                  cursor: 'pointer',
                  width: '100%',
                }}
              >
                <Icon size={20} color={active ? 'var(--color-primary)' : 'var(--text-muted)'} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>{opt.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{opt.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal
        isOpen={consumptionModalOpen}
        onClose={() => setConsumptionModalOpen(false)}
        title={`All Inventory Consumption (${filteredConsumption.length} of ${allProductsConsumption.length})`}
        size="extra-large"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.75rem' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Showing &amp; exporting <strong>{filteredConsumption.length}</strong> filtered item(s)
            </span>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConsumptionModalOpen(false)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => exportConsumptionExcel(filteredConsumption)}
                disabled={filteredConsumption.length === 0}
              >
                <FileSpreadsheet size={14} /> Download Excel (.xlsx)
              </button>
            </div>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '32px' }}
                placeholder="Filter by product name or HSN number..."
                value={consumptionSearch}
                onChange={(e) => setConsumptionSearch(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {/* Multi-Select Product Name Filter */}
              <div ref={productFilterRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  aria-label="Filter by product names"
                  aria-expanded={productFilterOpen}
                  onClick={() => setProductFilterOpen((prev) => !prev)}
                  className="form-select"
                  style={{
                    width: '215px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '6px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    backgroundImage: 'none',
                    paddingRight: '0.75rem',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedProductNames.length === 0
                      ? `All Products (${uniqueProductNames.length})`
                      : `${selectedProductNames.length} product${selectedProductNames.length === 1 ? '' : 's'} selected`}
                  </span>
                  <ChevronDown size={14} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
                </button>

                {productFilterOpen && (
                  <div
                    role="listbox"
                    aria-multiselectable="true"
                    aria-label="Select product names"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 4px)',
                      right: 0,
                      width: '260px',
                      background: '#ffffff',
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius-md)',
                      boxShadow: 'var(--shadow-lg)',
                      zIndex: 50,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.5rem 0.75rem',
                        borderBottom: '1px solid var(--border-subtle)',
                        background: '#f8fafc',
                        fontSize: '0.75rem',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProductNames([...uniqueProductNames])}
                        style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedProductNames([])}
                        style={{ fontWeight: 600, color: 'var(--text-secondary)' }}
                      >
                        Clear ({selectedProductNames.length})
                      </button>
                    </div>
                    <div style={{ maxHeight: '220px', overflowY: 'auto', padding: '0.35rem 0' }}>
                      {uniqueProductNames.length === 0 ? (
                        <div style={{ padding: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                          No products available
                        </div>
                      ) : (
                        uniqueProductNames.map((pName) => {
                          const checked = selectedProductNames.includes(pName);
                          return (
                            <label
                              key={pName}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '0.45rem 0.75rem',
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                                background: checked ? 'var(--color-primary-light)' : 'transparent',
                                fontWeight: checked ? 600 : 400,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedProductNames((prev) => (prev.includes(pName) ? prev : [...prev, pName]));
                                  } else {
                                    setSelectedProductNames((prev) => prev.filter((n) => n !== pName));
                                  }
                                }}
                              />
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pName}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <select
                aria-label="Sort consumption column"
                className="form-select"
                style={{ width: '185px' }}
                value={`${consumptionSortField}:${consumptionSortDir}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split(':');
                  setConsumptionSortField(f);
                  setConsumptionSortDir(d);
                }}
              >
                <option value="qty_sold:desc">Qty Sold (High → Low)</option>
                <option value="qty_sold:asc">Qty Sold (Low → High)</option>
                <option value="current_stock:desc">Remaining Qty (High → Low)</option>
                <option value="current_stock:asc">Remaining Qty (Low → High)</option>
                <option value="total_inventory:desc">Total Qty (High → Low)</option>
                <option value="total_inventory:asc">Total Qty (Low → High)</option>
                <option value="name:asc">Product Name (A → Z)</option>
                <option value="name:desc">Product Name (Z → A)</option>
                <option value="hsn_code:asc">HSN Number (A → Z)</option>
                <option value="hsn_code:desc">HSN Number (Z → A)</option>
              </select>
            </div>
          </div>

          <div style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: 'var(--radius-md)' }}>
            <table
              className="enterprise-table"
              style={{ borderCollapse: 'collapse', width: '100%', background: '#ffffff' }}
            >
              <thead>
                <tr style={{ background: '#f1f5f9', position: 'sticky', top: 0, zIndex: 1 }}>
                  {[
                    { key: 'name', label: 'Product Name', align: 'left' },
                    { key: 'hsn_code', label: 'HSN Number', align: 'center' },
                    { key: 'qty_sold', label: 'Quantity Sold', align: 'right' },
                    { key: 'current_stock', label: 'Remaining Quantity', align: 'right' },
                    { key: 'total_inventory', label: 'Total Quantity', align: 'right' },
                  ].map((col) => {
                    const isSorted = consumptionSortField === col.key;
                    const SortIcon = !isSorted ? ArrowUpDown : consumptionSortDir === 'asc' ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={col.key}
                        style={{ border: '1px solid #cbd5e1', textAlign: col.align, padding: 0 }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleConsumptionSort(col.key)}
                          style={{
                            width: '100%',
                            padding: '0.7rem 0.9rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start',
                            gap: '5px',
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            color: isSorted ? 'var(--color-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          <span>{col.label}</span>
                          <SortIcon size={13} />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredConsumption.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                      No products match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredConsumption.map((row) => (
                    <tr key={row.product_id || row.name}>
                      <td style={{ border: '1px solid #e2e8f0', fontWeight: 600 }}>{row.name}</td>
                      <td style={{ border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace' }}>
                        {row.hsn_code || '—'}
                      </td>
                      <td style={{ border: '1px solid #e2e8f0', textAlign: 'right' }}>{row.qty_sold}</td>
                      <td style={{ border: '1px solid #e2e8f0', textAlign: 'right' }}>{row.current_stock}</td>
                      <td style={{ border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 700 }}>{row.total_inventory}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredConsumption.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                    <td colSpan="2" style={{ border: '1px solid #cbd5e1' }}>Total ({filteredConsumption.length} items)</td>
                    <td style={{ border: '1px solid #cbd5e1', textAlign: 'right' }}>
                      {Math.round(filteredConsumption.reduce((s, r) => s + (Number(r.qty_sold) || 0), 0) * 100) / 100}
                    </td>
                    <td style={{ border: '1px solid #cbd5e1', textAlign: 'right' }}>
                      {Math.round(filteredConsumption.reduce((s, r) => s + (Number(r.current_stock) || 0), 0) * 100) / 100}
                    </td>
                    <td style={{ border: '1px solid #cbd5e1', textAlign: 'right' }}>
                      {Math.round(filteredConsumption.reduce((s, r) => s + (Number(r.total_inventory) || 0), 0) * 100) / 100}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </Modal>
    </div>
  );
}
