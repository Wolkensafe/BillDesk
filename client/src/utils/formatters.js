/**
 * BillDesk Formatting Utilities
 */

export const GST_SLABS = [
  { value: '0', label: '0% (Exempt)' },
  { value: '5', label: '5%' },
  { value: '18', label: '18% (Standard)' },
  { value: '40', label: '40%' },
];

export function formatCurrency(amount) {
  const num = parseFloat(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen'
];

const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
];

function convertLessThanThousand(num) {
  let str = '';
  if (num >= 100) {
    str += ONES[Math.floor(num / 100)] + ' Hundred ';
    num %= 100;
  }
  if (num >= 20) {
    str += TENS[Math.floor(num / 10)] + ' ';
    num %= 10;
  }
  if (num > 0) {
    str += ONES[num] + ' ';
  }
  return str.trim();
}

/**
 * Converts numbers into words in Indian Numbering System (Crore, Lakh, Thousand)
 */
export function numberToWordsINR(num) {
  const n = Math.round(parseFloat(num) || 0);
  if (n === 0) return 'Zero Rupees Only';
  if (n < 0) return 'Minus ' + numberToWordsINR(-n);

  let crore = Math.floor(n / 10000000);
  let remainder = n % 10000000;
  let lakh = Math.floor(remainder / 100000);
  remainder %= 100000;
  let thousand = Math.floor(remainder / 1000);
  remainder %= 1000;
  let hundreds = remainder;

  let words = '';

  if (crore > 0) {
    words += convertLessThanThousand(crore) + ' Crore ';
  }
  if (lakh > 0) {
    words += convertLessThanThousand(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    words += convertLessThanThousand(thousand) + ' Thousand ';
  }
  if (hundreds > 0) {
    words += convertLessThanThousand(hundreds) + ' ';
  }

  return (words.trim() + ' Rupees Only').replace(/\s+/g, ' ');
}

/**
 * Computes inclusive GST breakdown from selling price (MRP / discounted line total):
 * Base Value = (Selling Price * 100) / (100 + Tax Slab)
 */
export function computeBaseAndGst(sellingPrice, taxSlab, isInterState = false) {
  const price = Math.max(0, parseFloat(sellingPrice) || 0);
  const rate = Math.max(0, parseFloat(taxSlab) || 0);
  const base = Math.round(((price * 100) / (100 + rate)) * 100) / 100;
  const tax = Math.round((base * (rate / 100)) * 100) / 100;
  const cgst = isInterState ? 0 : Math.round((tax / 2) * 100) / 100;
  const sgst = isInterState ? 0 : Math.round((tax - cgst) * 100) / 100;
  const igst = isInterState ? tax : 0;
  return { base, tax, cgst, sgst, igst };
}

/**
 * Step 1: Base Value = (MRP/Selling Price * 100) / (100 + Tax slab)
 * Step 2: If discount is applied, apply it on Base Value -> Changed Base = Base - Discount
 * Step 3: Calculate GST / IGST (selected tax slab) on the Changed Base Value
 * Step 4: Total = Changed Base + Tax
 */
export function computeLineWithBaseDiscount(qty, unitPrice, discountPct = 0, taxSlab = 0, isInterState = false) {
  const safeQty = Math.max(0, parseFloat(qty) || 0);
  const safePrice = Math.max(0, parseFloat(unitPrice) || 0);
  const grossSelling = Math.round(safeQty * safePrice * 100) / 100;
  const rate = Math.max(0, parseFloat(taxSlab) || 0);
  const clampedDisc = Math.min(100, Math.max(0, parseFloat(discountPct) || 0));

  const grossBase = Math.round(((grossSelling * 100) / (100 + rate)) * 100) / 100;
  const discount_amount = clampedDisc > 0 ? Math.round((grossBase * (clampedDisc / 100)) * 100) / 100 : 0;
  const base = Math.max(0, Math.round((grossBase - discount_amount) * 100) / 100);
  const tax = Math.round((base * (rate / 100)) * 100) / 100;
  const line_total = Math.round((base + tax) * 100) / 100;

  const cgst = isInterState ? 0 : Math.round((tax / 2) * 100) / 100;
  const sgst = isInterState ? 0 : Math.round((tax - cgst) * 100) / 100;
  const igst = isInterState ? tax : 0;
  return { base, discount_amount, tax, cgst, sgst, igst, line_total };
}
