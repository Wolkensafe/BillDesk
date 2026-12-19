import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Download,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';

const DEFAULT_FIELDS = [
  { key: 'doc_no', label: 'Invoice No', enabled: true, type: 'string' },
  { key: 'doc_date', label: 'Invoice Date', enabled: true, type: 'string' },
  { key: 'due_date', label: 'Due Date', enabled: false, type: 'string' },
  { key: 'status', label: 'Status', enabled: true, type: 'string' },
  { key: 'customer_name', label: 'Customer Name', enabled: true, type: 'string' },
  { key: 'customer_gstin', label: 'Customer GSTIN', enabled: false, type: 'string' },
  { key: 'place_of_supply', label: 'Place of Supply', enabled: false, type: 'string' },
  { key: 'product_id', label: 'Product ID', enabled: true, type: 'string' },
  { key: 'product_name', label: 'Product Name', enabled: true, type: 'string' },
  { key: 'hsn_code', label: 'HSN Number', enabled: true, type: 'string' },
  { key: 'qty', label: 'Quantity', enabled: true, type: 'number' },
  { key: 'unit_price', label: 'Unit Price', enabled: true, type: 'number' },
  { key: 'discount_pct', label: 'Discount (%)', enabled: true, type: 'number' },
  { key: 'discount_amount', label: 'Discount Amount', enabled: false, type: 'number' },
  { key: 'gst_rate', label: 'GST Rate (%)', enabled: true, type: 'number' },
  { key: 'tax_type', label: 'Tax Type', enabled: false, type: 'string' },
  { key: 'cgst', label: 'CGST', enabled: false, type: 'number' },
  { key: 'sgst', label: 'SGST', enabled: false, type: 'number' },
  { key: 'igst', label: 'IGST', enabled: false, type: 'number' },
  { key: 'line_total', label: 'Amount', enabled: true, type: 'number' },
  { key: 'total', label: 'Invoice Total', enabled: true, type: 'number' },
  { key: 'balance_due', label: 'Balance Due', enabled: false, type: 'number' },
];

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildRows(documents) {
  const rows = [];
  for (const doc of documents) {
    const items = (doc.items || []).filter(
      (i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0
    );

    if (items.length === 0) {
      rows.push({
        doc_no: doc.doc_no || '',
        doc_date: doc.doc_date || '',
        due_date: doc.due_date || '',
        status: doc.status || '',
        customer_name: doc.customer_name || '',
        customer_gstin: doc.customer_gstin || '',
        place_of_supply: doc.place_of_supply || '',
        product_id: '',
        product_name: '',
        hsn_code: '',
        qty: 0,
        unit_price: 0,
        discount_pct: doc.discount_pct || 0,
        discount_amount: doc.discount_amount || 0,
        gst_rate: doc.tax_pct || 0,
        tax_type: doc.tax_type || '',
        cgst: doc.cgst || 0,
        sgst: doc.sgst || 0,
        igst: doc.igst || 0,
        line_total: doc.total || 0,
        total: doc.total || 0,
        balance_due: doc.balance_due || 0,
      });
      continue;
    }

    for (const item of items) {
      const lineTotal = parseFloat(item.line_total) || 0;
      const gstRate = parseFloat(item.gst_rate) || 0;
      const itemTax = lineTotal * (gstRate / 100);
      const isInterState = doc.tax_type === 'INTER_STATE' || (parseFloat(doc.igst) || 0) > 0;
      const itemCgst = isInterState ? 0 : Math.round((itemTax / 2) * 100) / 100;
      const itemSgst = isInterState ? 0 : Math.round((itemTax - itemCgst) * 100) / 100;
      const itemIgst = isInterState ? Math.round(itemTax * 100) / 100 : 0;

      rows.push({
        doc_no: doc.doc_no || '',
        doc_date: doc.doc_date || '',
        due_date: doc.due_date || '',
        status: doc.status || '',
        customer_name: doc.customer_name || '',
        customer_gstin: doc.customer_gstin || '',
        place_of_supply: doc.place_of_supply || '',
        product_id: item.product_id || '',
        product_name: item.product_name || '',
        hsn_code: item.hsn_code || '',
        qty: parseFloat(item.qty) || 0,
        unit_price: parseFloat(item.unit_price) || 0,
        discount_pct: parseFloat(item.discount_pct) || 0,
        discount_amount: parseFloat(item.discount_amount) || 0,
        gst_rate: gstRate,
        tax_type: doc.tax_type || '',
        cgst: itemCgst,
        sgst: itemSgst,
        igst: itemIgst,
        line_total: lineTotal,
        total: parseFloat(doc.total) || 0,
        balance_due: parseFloat(doc.balance_due) || 0,
      });
    }
  }
  return rows;
}

function downloadExcelXls(rows, selectedFields, filename) {
  const headerCells = selectedFields
    .map(
      (f) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(f.label || f.key)}</Data></Cell>`
    )
    .join('');

  const bodyRows = rows
    .map((row) => {
      const cells = selectedFields
        .map((f) => {
          const val = row[f.key];
          if (f.type === 'number' && !Number.isNaN(Number(val)) && val !== '' && val !== null && val !== undefined) {
            return `<Cell><Data ss:Type="Number">${Number(val)}</Data></Cell>`;
          }
          return `<Cell><Data ss:Type="String">${escapeXml(val)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:Size="10" ss:FontName="Calibri"/>
    </Style>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Size="10" ss:Color="#FFFFFF" ss:FontName="Calibri"/>
      <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Invoices">
    <Table>
      <Row>${headerCells}</Row>
      ${bodyRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function openPdfPrintWindow(rows, selectedFields, docType) {
  const title = `BillDesk ${docType} Export (${new Date().toISOString().split('T')[0]})`;
  const thead = selectedFields
    .map((f) => `<th style="text-align:${f.type === 'number' ? 'right' : 'left'}">${escapeHtml(f.label || f.key)}</th>`)
    .join('');

  const tbody = rows
    .map((row) => {
      const tds = selectedFields
        .map((f) => {
          const val = row[f.key];
          const display =
            f.type === 'number' && typeof val === 'number'
              ? val.toLocaleString('en-IN', { maximumFractionDigits: 2 })
              : val ?? '';
          return `<td style="text-align:${f.type === 'number' ? 'right' : 'left'}">${escapeHtml(display)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: landscape; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; }
    h1 { font-size: 16px; margin: 0 0 4px 0; }
    .meta { font-size: 11px; color: #64748b; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th { background: #1e3a8a; color: #fff; padding: 6px 5px; border: 1px solid #1e3a8a; white-space: nowrap; }
    td { padding: 5px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">Total rows: ${rows.length} • Generated on ${escapeHtml(new Date().toLocaleString('en-IN'))}</div>
  <table>
    <thead><tr>${thead}</tr></thead>
    <tbody>${tbody}</tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1100,height=750');
  if (!win) {
    throw new Error('Pop-up blocked. Please allow pop-ups to export PDF.');
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

export default function BulkExportModal({ isOpen, onClose, docType = 'INVOICE' }) {
  const [format, setFormat] = useState('excel'); // 'excel' | 'pdf'
  const [fields, setFields] = useState(() => DEFAULT_FIELDS.map((f) => ({ ...f })));
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setError('');
    }
  }, [isOpen]);

  const selectedFields = fields.filter((f) => f.enabled);

  function toggleField(index) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, enabled: !f.enabled } : f)));
  }

  function updateFieldLabel(index, label) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, label } : f)));
  }

  function moveField(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
  }

  function setAllEnabled(enabled) {
    setFields((prev) => prev.map((f) => ({ ...f, enabled })));
  }

  function resetDefaults() {
    setFields(DEFAULT_FIELDS.map((f) => ({ ...f })));
  }

  async function handleExport() {
    setError('');
    if (selectedFields.length === 0) {
      setError('Please select at least one field to export.');
      return;
    }

    setExporting(true);
    try {
      const res = await api.getDocuments(docType, { includeItems: true });
      const documents = res.data || [];
      if (documents.length === 0) {
        setError(`No ${docType.toLowerCase()} records found to export.`);
        return;
      }

      const rows = buildRows(documents);
      const dateStr = new Date().toISOString().split('T')[0];

      if (format === 'excel') {
        downloadExcelXls(rows, selectedFields, `${docType.toLowerCase()}s-export-${dateStr}.xls`);
      } else {
        openPdfPrintWindow(rows, selectedFields, docType);
      }

      onClose();
    } catch (err) {
      setError(err.message || 'Failed to export records.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Bulk Export ${docType === 'INVOICE' ? 'Invoices' : docType === 'ESTIMATE' ? 'Estimates' : 'Cash Memos'}`}
      size="large"
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '1rem' }}>
          <span style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>
            {selectedFields.length} of {fields.length} fields selected
          </span>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={exporting}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleExport}
              disabled={exporting || selectedFields.length === 0}
            >
              <Download size={16} />
              {exporting ? 'Exporting...' : `Export ${format === 'excel' ? 'Excel' : 'PDF'}`}
            </button>
          </div>
        </div>
      }
    >
      {error && (
        <div className="banner banner-warning" style={{ marginBottom: '1rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Format Selector */}
      <div style={{ marginBottom: '1.25rem' }}>
        <label className="form-label" style={{ fontWeight: 700, marginBottom: '0.5rem', display: 'block' }}>
          1. Choose Export Format
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={() => setFormat('excel')}
            className={`btn ${format === 'excel' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ justifyContent: 'center', padding: '0.75rem' }}
          >
            <FileSpreadsheet size={18} /> Excel (.xls)
          </button>
          <button
            type="button"
            onClick={() => setFormat('pdf')}
            className={`btn ${format === 'pdf' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ justifyContent: 'center', padding: '0.75rem' }}
          >
            <FileText size={18} /> PDF (Print / Save)
          </button>
        </div>
      </div>

      {/* Field Selection & Customization */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
            2. Select, Rename & Reorder Fields
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAllEnabled(true)}>
              Select All
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAllEnabled(false)}>
              Clear All
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetDefaults}>
              <RotateCcw size={13} /> Reset
            </button>
          </div>
        </div>

        <div
          style={{
            border: '1px solid var(--border-light)',
            borderRadius: 'var(--radius-md)',
            maxHeight: '340px',
            overflowY: 'auto',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 1 }}>
                <th style={{ width: '44px', padding: '8px', textAlign: 'center', fontSize: '0.75rem' }}>Use</th>
                <th style={{ padding: '8px', textAlign: 'left', fontSize: '0.75rem' }}>Field Key</th>
                <th style={{ padding: '8px', textAlign: 'left', fontSize: '0.75rem' }}>Column Header (Editable)</th>
                <th style={{ width: '80px', padding: '8px', textAlign: 'center', fontSize: '0.75rem' }}>Order</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field, idx) => (
                <tr key={field.key} style={{ borderTop: '1px solid var(--border-light)', opacity: field.enabled ? 1 : 0.6 }}>
                  <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={field.enabled}
                      onChange={() => toggleField(idx)}
                      aria-label={`Include ${field.label}`}
                    />
                  </td>
                  <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {field.key}
                  </td>
                  <td style={{ padding: '6px 8px' }}>
                    <input
                      type="text"
                      className="form-input"
                      style={{ height: '32px', padding: '4px 8px', fontSize: '0.825rem' }}
                      value={field.label}
                      onChange={(e) => updateFieldLabel(idx, e.target.value)}
                      disabled={!field.enabled}
                      placeholder={field.key}
                    />
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn btn-icon btn-secondary btn-sm"
                      onClick={() => moveField(idx, -1)}
                      disabled={idx === 0}
                      title="Move up"
                      style={{ marginRight: '4px' }}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-secondary btn-sm"
                      onClick={() => moveField(idx, 1)}
                      disabled={idx === fields.length - 1}
                      title="Move down"
                    >
                      <ArrowDown size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
