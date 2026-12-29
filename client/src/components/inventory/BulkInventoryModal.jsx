import React, { useState, useMemo, useRef } from 'react';
import {
  Download,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';
import {
  ALLOWED_GST_SLABS,
  downloadInventoryTemplate,
  parseInventoryWorkbook,
} from '../../utils/inventoryExcel';

function parseNum(raw, { label, allowBlank, defaultVal, min = 0, max = Infinity, stripPercent = false }) {
  const str = raw === null || raw === undefined ? '' : String(raw).trim();
  if (str === '') {
    if (allowBlank) return defaultVal;
    return { error: `${label} is required` };
  }
  const clean = stripPercent ? str.replace(/%$/g, '').trim() : str;
  const num = Number(clean);
  if (!Number.isFinite(num)) return { error: `${label} "${str}" is not a number` };
  if (num < min) return { error: `${label} < ${min}` };
  if (num > max) return { error: `${label} > ${max}` };
  return { value: num };
}

export default function BulkInventoryModal({
  isOpen,
  onClose,
  products = [],
  canCreate = true,
  canEdit = true,
  onSuccess,
}) {
  const fileInputRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [stockMode, setStockMode] = useState('replace'); // 'replace' | 'add'
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const productsById = useMemo(() => {
    const map = new Map();
    for (const p of products) {
      map.set(String(p.product_id || '').toLowerCase(), p);
    }
    return map;
  }, [products]);

  const previewRows = useMemo(() => {
    const seenIds = new Map();
    return parsedRows.map((row, idx) => {
      const rowNum = idx + 2;
      const rawId = row.product_id || '';
      const idKey = rawId.toLowerCase();
      const existing = idKey ? productsById.get(idKey) : null;
      const rowErrors = [];

      if (idKey) {
        if (seenIds.has(idKey)) {
          rowErrors.push(`Duplicate product_id (Row ${seenIds.get(idKey)})`);
        } else {
          seenIds.set(idKey, rowNum);
        }
      }

      if (existing && !canEdit) {
        rowErrors.push('No inventory edit permission');
      } else if (!existing && !canCreate) {
        rowErrors.push('No inventory create permission');
      }

      if (!existing && !row.name) {
        rowErrors.push('Product Name required');
      }

      const priceRes = parseNum(row.price, {
        label: 'Price',
        allowBlank: Boolean(existing),
        defaultVal: existing ? { value: Number(existing.price) || 0 } : undefined,
        min: 0,
      });
      if (priceRes?.error) rowErrors.push(priceRes.error);

      const stockRes = parseNum(row.stock_qty, {
        label: 'Stock',
        allowBlank: true,
        defaultVal: { value: null },
        min: existing && stockMode === 'add' ? -Infinity : 0,
      });
      if (stockRes?.error) rowErrors.push(stockRes.error);

      let nextStock = 0;
      if (existing) {
        const deltaOrTarget = stockRes?.value;
        nextStock =
          deltaOrTarget === null || deltaOrTarget === undefined
            ? Number(existing.stock_qty) || 0
            : stockMode === 'add'
              ? (Number(existing.stock_qty) || 0) + deltaOrTarget
              : deltaOrTarget;
        if (nextStock < 0) rowErrors.push(`Resulting stock (${nextStock}) < 0`);
      } else {
        nextStock = stockRes?.value ?? 0;
      }

      const gstRes = parseNum(row.gst_rate, {
        label: 'GST %',
        allowBlank: true,
        defaultVal: { value: existing ? Number(existing.gst_rate) || 0 : 18 },
        min: 0,
        max: 100,
        stripPercent: true,
      });
      if (gstRes?.error) {
        rowErrors.push(gstRes.error);
      } else {
        const gstVal = gstRes.value;
        const unchangedLegacy = existing && gstVal === Number(existing.gst_rate);
        if (!unchangedLegacy && !ALLOWED_GST_SLABS.has(gstVal)) {
          rowErrors.push(`GST ${gstVal}% invalid (use 0, 5, 18, 40)`);
        }
      }

      const discRes = parseNum(row.discount_pct, {
        label: 'Discount %',
        allowBlank: true,
        defaultVal: { value: existing ? Number(existing.discount_pct) || 0 : 0 },
        min: 0,
        max: 100,
        stripPercent: true,
      });
      if (discRes?.error) rowErrors.push(discRes.error);

      const minRes = parseNum(row.min_stock, {
        label: 'Min Stock',
        allowBlank: true,
        defaultVal: { value: existing ? Number(existing.min_stock) || 0 : 0 },
        min: 0,
      });
      if (minRes?.error) rowErrors.push(minRes.error);

      return {
        rowNum,
        action: rowErrors.length > 0 ? 'ERROR' : existing ? 'UPDATE' : 'NEW',
        product_id: existing ? existing.product_id : rawId || '(Auto)',
        name: row.name || existing?.name || '',
        unit: row.unit || existing?.unit || 'pcs',
        price: priceRes?.value ?? 0,
        prevStock: existing ? Number(existing.stock_qty) || 0 : null,
        nextStock,
        gst_rate: gstRes?.value ?? 18,
        errors: rowErrors,
      };
    });
  }, [parsedRows, productsById, stockMode, canCreate, canEdit]);

  const summary = useMemo(() => {
    let created = 0;
    let updated = 0;
    let errors = 0;
    for (const r of previewRows) {
      if (r.action === 'ERROR') errors += 1;
      else if (r.action === 'UPDATE') updated += 1;
      else created += 1;
    }
    return { total: previewRows.length, created, updated, errors };
  }, [previewRows]);

  function resetSelection() {
    setFileName('');
    setParsedRows([]);
    setErrorMsg('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    if (submitting) return;
    resetSelection();
    onClose();
  }

  function processFile(file) {
    if (!file) return;
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const cleaned = parseInventoryWorkbook(evt.target.result);

        if (cleaned.length === 0) {
          setErrorMsg('No product rows found in the selected spreadsheet.');
          setParsedRows([]);
          setFileName('');
          return;
        }
        if (cleaned.length > 2000) {
          setErrorMsg(`File has ${cleaned.length} rows. Maximum supported per upload is 2000 rows.`);
          setParsedRows([]);
          setFileName('');
          return;
        }

        setFileName(file.name);
        setParsedRows(cleaned);
      } catch (err) {
        setErrorMsg(err.message || 'Could not parse spreadsheet file.');
        setParsedRows([]);
        setFileName('');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleConfirmUpload() {
    if (parsedRows.length === 0 || summary.errors > 0) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await api.bulkUpsertProducts({
        rows: parsedRows,
        stockMode,
      });
      resetSelection();
      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Bulk upload failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="extra-large"
      title="Bulk Inventory Update (.xlsx)"
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleConfirmUpload}
            disabled={submitting || parsedRows.length === 0 || summary.errors > 0}
          >
            <Upload size={15} />
            {submitting
              ? 'Uploading...'
              : parsedRows.length > 0
                ? `Apply ${summary.total} Row(s)`
                : 'Upload & Apply'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {errorMsg && (
          <div className="banner banner-warning" style={{ margin: 0, whiteSpace: 'pre-line', alignItems: 'flex-start' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span style={{ fontSize: '0.85rem' }}>{errorMsg}</span>
          </div>
        )}

        {/* Step 1: Template Download */}
        <div
          style={{
            border: '1px solid var(--border-light)',
            borderRadius: 'var(--radius-md)',
            padding: '0.9rem 1rem',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileSpreadsheet size={16} color="var(--color-primary)" />
              Step 1: Download Excel Template
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Downloads a blank Excel template (column headers + Instructions sheet only). Enter existing product_id to update or leave blank for new items.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadInventoryTemplate()}
            >
              <Download size={14} /> Download Template (.xlsx)
            </button>
          </div>
        </div>

        {/* Step 2: File Selection & Stock Mode */}
        <div
          style={{
            border: '1px dashed var(--border-medium, #cbd5e1)',
            borderRadius: 'var(--radius-md)',
            padding: '1rem',
            background: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) processFile(file);
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onChange={(e) => processFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting}
            >
              <Upload size={14} /> {fileName ? 'Choose Another File' : 'Select Excel / CSV File'}
            </button>
            {fileName ? (
              <span style={{ fontSize: '0.82rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                {fileName}
                <button
                  type="button"
                  onClick={resetSelection}
                  title="Clear file"
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                >
                  <X size={14} />
                </button>
              </span>
            ) : (
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                or drag &amp; drop a `.xlsx`, `.xls`, or `.csv` file here
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
              Existing Stock Update:
            </label>
            <select
              className="form-select"
              style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={stockMode}
              onChange={(e) => setStockMode(e.target.value)}
            >
              <option value="replace">Set Stock Qty (Replace)</option>
              <option value="add">Add to Existing Stock</option>
            </select>
          </div>
        </div>

        {/* Step 3: Preview Table */}
        {parsedRows.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge" style={{ background: '#f1f5f9', color: '#334155', fontWeight: 700 }}>
                Total: {summary.total}
              </span>
              {summary.updated > 0 && (
                <span className="badge badge-info">Updates: {summary.updated}</span>
              )}
              {summary.created > 0 && (
                <span className="badge badge-ok">New: {summary.created}</span>
              )}
              {summary.errors > 0 ? (
                <span className="badge badge-danger">Errors: {summary.errors} (fix before upload)</span>
              ) : (
                <span style={{ fontSize: '0.78rem', color: 'var(--color-success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <CheckCircle2 size={14} /> Ready to upload
                </span>
              )}
            </div>

            <div className="table-container" style={{ maxHeight: '300px', overflowY: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Action</th>
                    <th>Product ID</th>
                    <th>Name</th>
                    <th>Unit</th>
                    <th style={{ textAlign: 'right' }}>Price</th>
                    <th style={{ textAlign: 'center' }}>Stock Qty</th>
                    <th style={{ textAlign: 'center' }}>GST</th>
                    <th>Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 100).map((r) => (
                    <tr
                      key={r.rowNum}
                      style={r.action === 'ERROR' ? { backgroundColor: 'rgba(239, 68, 68, 0.06)' } : undefined}
                    >
                      <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{r.rowNum}</td>
                      <td>
                        <span
                          className={`badge ${
                            r.action === 'ERROR'
                              ? 'badge-danger'
                              : r.action === 'UPDATE'
                                ? 'badge-info'
                                : 'badge-ok'
                          }`}
                        >
                          {r.action}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600, fontSize: '0.8rem' }}>{r.product_id}</td>
                      <td style={{ fontWeight: 600, fontSize: '0.82rem' }}>{r.name || '—'}</td>
                      <td style={{ fontSize: '0.8rem' }}>{r.unit}</td>
                      <td style={{ textAlign: 'right', fontSize: '0.82rem', fontWeight: 600 }}>
                        {formatCurrency(r.price)}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: '0.82rem', fontWeight: 700 }}>
                        {r.prevStock !== null && r.prevStock !== r.nextStock
                          ? `${r.prevStock} → ${r.nextStock}`
                          : r.nextStock}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: '0.8rem' }}>{r.gst_rate}%</td>
                      <td style={{ fontSize: '0.76rem', color: r.errors.length > 0 ? 'var(--color-danger)' : 'var(--text-secondary)' }}>
                        {r.errors.length > 0 ? r.errors.join('; ') : 'OK'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {previewRows.length > 100 && (
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Showing first 100 of {previewRows.length} rows. All {previewRows.length} rows will be applied on upload.
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
