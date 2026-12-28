/**
 * decimal.js — Exact fixed-point decimal arithmetic (BigInt-backed).
 * Never uses binary floating point for money, cost, MRP, GST, or profit calculations.
 */

'use strict';

const INTERNAL_SCALE = 8n;
const TEN = 10n;

function pow10(exp) {
  return TEN ** BigInt(exp);
}

/**
 * Parse a decimal string/number into { neg, digits, fracLen } or throw on invalid input.
 */
function parseRawDecimal(input) {
  if (input === null || input === undefined || input === '') return '0';
  const s = String(input).trim().replace(/,/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) {
    throw new Error(`Invalid decimal value: "${input}"`);
  }
  return s;
}

/**
 * Convert input to scaled BigInt at `scale` decimal places (half-up rounding).
 */
function toScaled(input, scale = 8) {
  const s = parseRawDecimal(input);
  const neg = s.startsWith('-');
  const clean = s.replace(/^[+-]/, '');
  const [intPartRaw, fracPartRaw = ''] = clean.split('.');
  const intPart = intPartRaw || '0';

  let scaled;
  if (fracPartRaw.length <= scale) {
    const padded = fracPartRaw.padEnd(scale, '0');
    scaled = BigInt(intPart + padded);
  } else {
    const kept = fracPartRaw.slice(0, scale);
    const nextDigit = parseInt(fracPartRaw[scale], 10);
    scaled = BigInt(intPart + kept);
    if (nextDigit >= 5) {
      scaled += 1n;
    }
  }
  return neg && scaled !== 0n ? -scaled : scaled;
}

/**
 * Format a BigInt scaled by `scale` to canonical string with fixed `outScale` decimal places.
 */
function fromScaled(bigVal, scale = 8, outScale = scale) {
  let val = bigVal;
  if (outScale < scale) {
    const diff = scale - outScale;
    const factor = pow10(diff);
    const half = factor / 2n;
    const neg = val < 0n;
    const abs = neg ? -val : val;
    const q = abs / factor;
    const r = abs % factor;
    const rounded = r >= half ? q + 1n : q;
    val = neg && rounded !== 0n ? -rounded : rounded;
  } else if (outScale > scale) {
    val = val * pow10(outScale - scale);
  }

  const neg = val < 0n;
  const abs = neg ? -val : val;
  const str = abs.toString().padStart(outScale + 1, '0');
  const sign = neg && abs !== 0n ? '-' : '';
  if (outScale === 0) return sign + str;
  const intPart = str.slice(0, str.length - outScale);
  const fracPart = str.slice(str.length - outScale);
  return `${sign}${intPart}.${fracPart}`;
}

function add(a, b, outScale = 4) {
  const sum = toScaled(a, 8) + toScaled(b, 8);
  return fromScaled(sum, 8, outScale);
}

function sub(a, b, outScale = 4) {
  const diff = toScaled(a, 8) - toScaled(b, 8);
  return fromScaled(diff, 8, outScale);
}

function mul(a, b, outScale = 4) {
  const prod = toScaled(a, 8) * toScaled(b, 8);
  return fromScaled(prod, 16, outScale);
}

function div(a, b, outScale = 4) {
  const num = toScaled(a, 8);
  const den = toScaled(b, 8);
  if (den === 0n) throw new Error('Division by zero in decimal.div');

  const neg = (num < 0n) !== (den < 0n);
  const absNum = num < 0n ? -num : num;
  const absDen = den < 0n ? -den : den;

  const extraScale = outScale + 1;
  const scaledNum = absNum * pow10(extraScale);
  const qWithGuard = scaledNum / absDen;
  const lastDigit = qWithGuard % 10n;
  let q = qWithGuard / 10n;
  if (lastDigit >= 5n) q += 1n;

  const signed = neg && q !== 0n ? -q : q;
  return fromScaled(signed, outScale, outScale);
}

function cmp(a, b) {
  const va = toScaled(a, 8);
  const vb = toScaled(b, 8);
  if (va < vb) return -1;
  if (va > vb) return 1;
  return 0;
}

function round(a, scale = 2) {
  return fromScaled(toScaled(a, 8), 8, scale);
}

function round2(a) {
  return round(a, 2);
}

function round4(a) {
  return round(a, 4);
}

function round3(a) {
  return round(a, 3);
}

function min(a, b, outScale = 4) {
  return cmp(a, b) <= 0 ? round(a, outScale) : round(b, outScale);
}

function max(a, b, outScale = 4) {
  return cmp(a, b) >= 0 ? round(a, outScale) : round(b, outScale);
}

/**
 * Compute Price Change % = (newCost - prevCost) / prevCost * 100.
 * Returns null if there is no valid positive previous cost.
 */
function percentChange(newCost, prevCost) {
  if (prevCost === null || prevCost === undefined || prevCost === '') return null;
  if (cmp(prevCost, '0') <= 0) return null;
  const diff = sub(newCost, prevCost, 6);
  const ratio = div(diff, prevCost, 6);
  return mul(ratio, '100', 2);
}

module.exports = {
  INTERNAL_SCALE,
  toScaled,
  fromScaled,
  add,
  sub,
  mul,
  div,
  cmp,
  min,
  max,
  round,
  round2,
  round3,
  round4,
  percentChange,
};
