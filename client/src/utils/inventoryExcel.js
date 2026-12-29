import * as XLSX from 'xlsx';

export const TEMPLATE_COLUMNS = [
  'product_id',
  'name',
  'unit',
  'price',
  'stock_qty',
  'min_stock',
  'hsn_code',
  'gst_rate',
  'discount_pct',
  'description',
];

const FIELD_ALIASES = {
  productid: 'product_id',
  id: 'product_id',
  sku: 'product_id',
  name: 'name',
  productname: 'name',
  itemname: 'name',
  unit: 'unit',
  unitofmeasure: 'unit',
  uom: 'unit',
  price: 'price',
  priceperunit: 'price',
  unitprice: 'price',
  rate: 'price',
  sellingprice: 'price',
  mrp: 'price',
  stockqty: 'stock_qty',
  stockquantity: 'stock_qty',
  stock: 'stock_qty',
  qty: 'stock_qty',
  quantity: 'stock_qty',
  minstock: 'min_stock',
  minstockthreshold: 'min_stock',
  reorderlevel: 'min_stock',
  hsncode: 'hsn_code',
  hsn: 'hsn_code',
  hsnsac: 'hsn_code',
  hsnsaccode: 'hsn_code',
  sac: 'hsn_code',
  gstrate: 'gst_rate',
  gst: 'gst_rate',
  taxrate: 'gst_rate',
  taxslab: 'gst_rate',
  gstpct: 'gst_rate',
  discountpct: 'discount_pct',
  discount: 'discount_pct',
  disc: 'discount_pct',
  description: 'description',
  specifications: 'description',
  desc: 'description',
  notes: 'description',
};

export const ALLOWED_GST_SLABS = new Set([0, 5, 18, 40]);

/**
 * Generates and downloads a blank Excel (.xlsx) template for bulk inventory creation/updates.
 * Contains only column headers (no existing inventory data) plus an Instructions sheet.
 */
export function downloadInventoryTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS]);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 12 },
    { wch: 36 },
  ];

  const instructions = [
    { Column: 'product_id', Required: 'For updates', Notes: 'Existing Product ID (e.g. PRD-0001) to update that item. Leave blank to auto-generate for a new product.' },
    { Column: 'name', Required: 'Yes (new)', Notes: 'Product Name. Required for new products; leave blank on existing products to keep current name.' },
    { Column: 'unit', Required: 'Optional', Notes: 'Unit of Measure (pcs, box, pkt, kg, mtr, set). Defaults to pcs for new items.' },
    { Column: 'price', Required: 'Yes (new)', Notes: 'Selling price per unit in ₹ (>= 0).' },
    { Column: 'stock_qty', Required: 'Optional', Notes: 'Stock quantity (>= 0). Defaults to 0 for new items; blank keeps existing stock on updates.' },
    { Column: 'min_stock', Required: 'Optional', Notes: 'Low-stock alert threshold (>= 0).' },
    { Column: 'hsn_code', Required: 'Optional', Notes: 'HSN / SAC code.' },
    { Column: 'gst_rate', Required: 'Optional', Notes: 'GST slab percentage: 0, 5, 18, or 40 (defaults to 18 for new items).' },
    { Column: 'discount_pct', Required: 'Optional', Notes: 'Default discount percentage (0 to 100).' },
    { Column: 'description', Required: 'Optional', Notes: 'Technical description or remarks.' },
  ];
  const infoWs = XLSX.utils.json_to_sheet(instructions);
  infoWs['!cols'] = [{ wch: 15 }, { wch: 14 }, { wch: 78 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
  XLSX.utils.book_append_sheet(wb, infoWs, 'Instructions');

  XLSX.writeFile(wb, 'BillDesk_Inventory_Template.xlsx');
}

function normalizeHeader(key) {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function normalizeInventoryRow(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const field = FIELD_ALIASES[normalizeHeader(k)];
    if (field && out[field] === undefined) {
      out[field] = v === null || v === undefined ? '' : String(v).trim();
    }
  }
  return out;
}

/**
 * Parses an ArrayBuffer from an uploaded .xlsx, .xls, or .csv inventory sheet.
 */
export function parseInventoryWorkbook(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const targetSheetName =
    wb.SheetNames.find((s) => s.toLowerCase() === 'inventory') ||
    wb.SheetNames.find((s) => s.toLowerCase() !== 'instructions') ||
    wb.SheetNames[0];
  const ws = wb.Sheets[targetSheetName];
  const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
  return raw
    .map(normalizeInventoryRow)
    .filter((r) => Object.values(r).some((v) => v !== ''));
}
