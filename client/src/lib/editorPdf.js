import { downloadBlob } from './utils';
import vkPageUrl from '../assets/vk-invoice.jpg?url';

// Fixed 'Edits by VK' invoice banner, added automatically as page 2 (landscape, full page) of every PDF.
const VK_W = 1536, VK_H = 1024;
async function loadVkPage() {
  try {
    const r = await fetch(vkPageUrl);
    if (!r.ok) return null;
    return { w: VK_W, h: VK_H, bytes: new Uint8Array(await r.arrayBuffer()) };
  } catch (e) { return null; }
}

// Generic invoice / estimate PDF for the Editor workspace (no external libraries, works offline).
// Uses the editor's own business profile - never the owner's Kent letterhead.

function assemble(content, logo, page2) {
  const PW = 595, PH = 842;
  const enc = new TextEncoder(), chunks = [], off = [];
  let len = 0;
  const put = (u) => { chunks.push(u); len += u.length; };
  const ps = (s) => put(enc.encode(s));
  const obj = (i, s) => { off[i] = len; ps(`${i} 0 obj\n${s}\nendobj\n`); };
  const img = (i, im) => {
    off[i] = len;
    ps(`${i} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
    put(im.bytes);
    ps('\nendstream\nendobj\n');
  };
  const hasImg = !!logo;
  const total = page2 ? 11 : 8;   // object 8 is always written (logo or an empty placeholder) so numbering never has gaps
  ps('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, page2 ? '<< /Type /Pages /Kids [6 0 R 9 0 R] /Count 2 >>' : '<< /Type /Pages /Kids [6 0 R] /Count 1 >>');
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, '<< >>');
  obj(6, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${hasImg ? ' /XObject << /Im1 8 0 R >>' : ''} >> /Contents 7 0 R >>`);
  obj(7, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  if (hasImg) img(8, logo); else obj(8, '<< >>');
  if (page2) {
    // Page 2: landscape A4 width (842 pt); height follows the image ratio so the picture fills the whole page.
    const LW = 842, LH = +(LW * page2.h / page2.w).toFixed(2);
    const c2 = `q ${LW} 0 0 ${LH} 0 0 cm /Im2 Do Q`;
    obj(9, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LW} ${LH}] /Resources << /XObject << /Im2 11 0 R >> >> /Contents 10 0 R >>`);
    obj(10, `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`);
    img(11, page2);
  }
  const xr = len;
  ps(`xref\n0 ${total + 1}\n0000000000 65535 f \n` + off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}

const clean = (s) => String(s == null ? '' : s).replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[×]/g, 'x').replace(/[^\x20-\x7E]/g, '?');
const esc = (s) => clean(s).replace(/([\\()])/g, '\\$1');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const n2 = (n) => r2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const W = { ' ': 0.278, ',': 0.278, '.': 0.278, '-': 0.333, i: 0.222, l: 0.222, I: 0.278, '1': 0.556, t: 0.278, f: 0.278, j: 0.222, r: 0.333 };
const tw = (s, z) => [...clean(s)].reduce((q, c) => q + (W[c] || 0.556), 0) * z;
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const v = m ? m[1] : '0a4a9a'; return [0, 2, 4].map((i) => (parseInt(v.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '); };
const wrap = (s, z, maxW) => {
  const out = []; let cur = '';
  for (const w of String(s || '').split(/\s+/)) {
    const t = cur ? cur + ' ' + w : w;
    if (tw(t, z) > maxW && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
};

function inWords(n) {
  n = Math.round(Math.abs(Number(n) || 0));
  if (!n) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = (x) => (x > 99 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const parts = [];
  const cr = Math.floor(n / 1e7), lk = Math.floor((n % 1e7) / 1e5), th = Math.floor((n % 1e5) / 1e3), re = n % 1e3;
  if (cr) parts.push(three(cr) + ' Crore');
  if (lk) parts.push(two(lk) + ' Lakh');
  if (th) parts.push(two(th) + ' Thousand');
  if (re) parts.push(three(re));
  return parts.join(' ');
}

// Same maths as the server (server/totalsOf) so the preview, the PDF and the saved record always agree.
export function calcTotals(profile, d) {
  const lines = (d.lines || []).filter((l) => l.name && Number(l.qty) > 0);
  const gross = lines.reduce((t, l) => t + (Number(l.qty) || 0) * (Number(l.price) || 0), 0) + Math.max(0, Number(d.other) || 0);
  const discount = Math.min(Math.max(0, Number(d.discount) || 0), gross);
  const net = gross - discount;
  const mode = profile.gstMode || 'inclusive';
  const rate = mode === 'none' ? 0 : Number(profile.gstRate) || 0;
  let taxable, tax, total;
  if (mode === 'exclusive') { taxable = net; tax = r2((net * rate) / 100); total = r2(net + tax); }
  else if (mode === 'none') { taxable = net; tax = 0; total = net; }
  else { taxable = r2(net / (1 + rate / 100)); tax = r2(net - taxable); total = net; }
  return { gross, discount, taxable, tax, total, rate, mode };
}

// Reads a data-URL logo. Only JPEG can be embedded without a library, so PNG/WebP are re-encoded to JPEG with a canvas first.
async function logoToJpeg(dataUrl) {
  if (!dataUrl) return null;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
    const scale = Math.min(1, 300 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { w, h, bytes };
  } catch (e) { return null; }
}

export async function downloadDocPdf(kind, profile, d) {
  const isBill = kind === 'bill';
  const title = isBill ? (profile.gstMode === 'none' ? 'BILL / INVOICE' : 'TAX INVOICE') : 'ESTIMATE / QUOTATION';
  const col = hexRgb(profile.color);
  const t = calcTotals(profile, d);
  const logo = await logoToJpeg(profile.logo);
  const page2 = await loadVkPage();
  const o = [];
  const T = (x, y, z, b, s, al = 'l', c = '0.1 0.14 0.2') => {
    const w = al === 'r' ? tw(s, z) : al === 'c' ? tw(s, z) / 2 : 0;
    o.push(`${c} rg BT /F${b ? 2 : 1} ${z} Tf ${(x - w).toFixed(1)} ${y.toFixed(1)} Td (${esc(s)}) Tj ET`);
  };
  const Box = (x, y, w, h, fill, stroke, lw = 0.7) => o.push(`${fill ? fill + ' rg ' : ''}${stroke ? stroke + ' RG ' + lw + ' w ' : ''}${x} ${y} ${w} ${h} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
  const L = (x1, y1, x2, y2, w = 0.6, c = '0.8 0.85 0.9') => o.push(`${w} w ${c} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  const GREY = '0.38 0.43 0.49', WHITE = '1 1 1';

  // ---- header ----
  Box(0, 826, 595, 16, col);
  let hx = 40;
  if (logo) {
    const lh = 54, lw = Math.min(110, (logo.w / logo.h) * lh);
    o.push(`q ${lw.toFixed(1)} 0 0 ${lh} 40 758 cm /Im1 Do Q`);
    hx = 40 + lw + 12;
  }
  T(hx, 800, 17, 1, (profile.business || 'Your Business Name').slice(0, 34).toUpperCase(), 'l', col);
  if (profile.tagline) T(hx, 786, 8.5, 0, profile.tagline.slice(0, 60), 'l', GREY);
  let ay = profile.tagline ? 773 : 786;
  for (const ln of wrap(profile.address || '', 8.5, 330 - (hx - 40)).slice(0, 2)) { T(hx, ay, 8.5, 0, ln, 'l', GREY); ay -= 11; }
  const contact = [profile.phone && 'Phone: ' + profile.phone, profile.email].filter(Boolean).join('   ');
  if (contact) { T(hx, ay, 8.5, 0, contact.slice(0, 70), 'l', GREY); ay -= 11; }
  const ids = [profile.gstin && 'GSTIN: ' + profile.gstin, profile.pan && 'PAN: ' + profile.pan].filter(Boolean).join('    ');
  if (ids) T(hx, ay, 8.5, 1, ids, 'l');
  T(555, 798, 8, 1, title, 'r', col);
  L(40, 738, 555, 738, 2, col);

  // ---- meta boxes ----
  const top = 724;
  Box(40, top - 14, 285, 14, '0.93 0.96 0.98'); Box(40, top - 70, 285, 70, null, '0.8 0.85 0.9', 0.9);
  Box(335, top - 14, 220, 14, '0.93 0.96 0.98'); Box(335, top - 70, 220, 70, null, '0.8 0.85 0.9', 0.9);
  T(48, top - 10, 7.5, 1, isBill ? 'BILL TO' : 'QUOTATION FOR', 'l', col);
  T(343, top - 10, 7.5, 1, isBill ? 'INVOICE DETAILS' : 'ESTIMATE DETAILS', 'l', col);
  T(48, top - 28, 10.5, 1, (d.customer || '-').slice(0, 40), 'l', col);
  T(48, top - 42, 9, 0, 'Phone:  ' + (d.phone || '-'));
  const adl = wrap('Address:  ' + (d.address || '-'), 8.8, 270);
  T(48, top - 55, 8.8, 0, adl[0] || ''); if (adl[1]) T(48, top - 65, 8.8, 0, adl[1].slice(0, 60));
  const meta = [[isBill ? 'Invoice No.' : 'Estimate No.', d.no || 'Preview'], ['Date', d.date || '']];
  if (d.gstin) meta.push(['Customer GSTIN', d.gstin]);
  else if (isBill) meta.push(['Payment', String(d.payMode || 'cash').toUpperCase()]);
  if (!isBill && d.validDays) meta.push(['Valid for', d.validDays + ' days']);
  meta.slice(0, 4).forEach((r, i) => { T(343, top - 28 - i * 13, 9, 0, r[0], 'l', GREY); T(547, top - 28 - i * 13, 9, 1, String(r[1]).slice(0, 24), 'r', col); });

  // ---- table ----
  let y = top - 90;
  const showHsn = (d.lines || []).some((l) => l.hsn);
  const cols = showHsn ? { n: 45, name: 60, hsn: 290, qty: 395, rate: 465, amt: 551 } : { n: 45, name: 60, qty: 395, rate: 465, amt: 551 };
  Box(40, y - 20, 515, 20, col, col);
  T(cols.n, y - 13, 7.5, 1, '#', 'l', WHITE); T(cols.name, y - 13, 7.5, 1, 'DESCRIPTION', 'l', WHITE);
  if (showHsn) T(cols.hsn, y - 13, 7.5, 1, 'HSN/SAC', 'l', WHITE);
  T(cols.qty, y - 13, 7.5, 1, 'QTY', 'r', WHITE); T(cols.rate, y - 13, 7.5, 1, 'RATE', 'r', WHITE); T(cols.amt, y - 13, 7.5, 1, 'AMOUNT', 'r', WHITE);
  y -= 20;
  const rows = (d.lines || []).filter((l) => l.name && Number(l.qty) > 0).map((l) => ({ name: l.name, hsn: l.hsn, qty: l.qty, price: l.price }));
  if (Number(d.other) > 0) rows.push({ name: d.otherLabel || 'Service / Other Charges', hsn: '', qty: 1, price: Number(d.other) });
  rows.slice(0, 22).forEach((r, i) => {
    Box(40, y - 20, 515, 20, i % 2 ? '0.965 0.98 0.99' : WHITE, '0.8 0.85 0.9', 0.5);
    const ty = y - 13;
    T(cols.n, ty, 8, 0, String(i + 1), 'l', GREY); T(cols.name, ty, 8.6, 1, String(r.name).slice(0, showHsn ? 45 : 62));
    if (showHsn) T(cols.hsn, ty, 8, 0, String(r.hsn || '-').slice(0, 12));
    T(cols.qty, ty, 8.4, 0, String(r.qty), 'r'); T(cols.rate, ty, 8.4, 0, n2(r.price), 'r'); T(cols.amt, ty, 8.6, 1, n2(r.qty * r.price), 'r', col);
    y -= 20;
  });

  // ---- totals ----
  y -= 12;
  const sy = y;
  Box(40, sy - 92, 285, 92, '0.965 0.98 0.99', '0.8 0.85 0.9', 0.8);
  T(50, sy - 16, 7.8, 1, 'AMOUNT IN WORDS', 'l', col);
  const words = wrap(`Rupees ${inWords(t.total)} Only`, 9, 265);
  words.slice(0, 3).forEach((w, i) => T(50, sy - 30 - i * 11, 9, 1, w, 'l', col));
  if (d.notes) wrap('Notes: ' + d.notes, 8, 265).slice(0, 2).forEach((w, i) => T(50, sy - 68 - i * 10, 8, 0, w, 'l', GREY));
  Box(335, sy - 92, 220, 92, WHITE, col, 1);
  const sl = [];
  if (t.mode !== 'none') { sl.push(['Taxable Value', 'Rs. ' + n2(t.taxable)]); sl.push([`CGST (${t.rate / 2}%)`, 'Rs. ' + n2(t.tax / 2)]); sl.push([`SGST (${t.rate / 2}%)`, 'Rs. ' + n2(t.tax / 2)]); }
  else sl.push(['Subtotal', 'Rs. ' + n2(t.gross)]);
  if (t.discount > 0) sl.push(['Discount', '- Rs. ' + n2(t.discount)]);
  sl.slice(0, 5).forEach((s, i) => { T(345, sy - 15 - i * 12.5, 8.5, 0, s[0], 'l', GREY); T(547, sy - 15 - i * 12.5, 8.5, 1, s[1], 'r'); });
  Box(335, sy - 92, 220, 24, col);
  T(345, sy - 84, 10, 1, 'GRAND TOTAL', 'l', WHITE); T(547, sy - 84, 11, 1, 'Rs. ' + n2(t.total), 'r', WHITE);
  y = sy - 106;
  if (isBill && Number(d.paid) > 0) { T(555, y, 9, 0, 'Paid: Rs. ' + n2(d.paid) + '     Balance: Rs. ' + n2(Math.max(0, t.total - d.paid)), 'r', GREY); y -= 14; }

  // ---- bank + terms ----
  const bank = [profile.bankName && 'Bank: ' + profile.bankName, profile.bankAcc && 'A/c No: ' + profile.bankAcc, profile.bankIfsc && 'IFSC: ' + profile.bankIfsc, profile.upi && 'UPI: ' + profile.upi].filter(Boolean);
  if (bank.length) { T(40, y, 8, 1, 'BANK DETAILS', 'l', col); bank.forEach((b, i) => T(40, y - 12 - i * 10.5, 8.4, 0, b)); }
  if (profile.terms) {
    T(300, y, 8, 1, 'TERMS & CONDITIONS', 'l', col);
    wrap(profile.terms, 7.8, 255).slice(0, 6).forEach((w, i) => T(300, y - 12 - i * 10, 7.8, 0, w, 'l', GREY));
  }
  // ---- signatures + footer ----
  const sgY = 96;
  L(40, sgY, 210, sgY, 0.8, '0.1 0.14 0.2'); T(40, sgY - 12, 8, 0, 'Customer Signature', 'l', GREY);
  L(365, sgY, 555, sgY, 0.8, '0.1 0.14 0.2');
  T(460, sgY + 6, 8.5, 1, ('For ' + (profile.business || 'Your Business')).slice(0, 36), 'c', col); T(460, sgY - 12, 8, 0, 'Authorised Signatory', 'c', GREY);
  Box(0, 0, 595, 26, col);
  T(297, 9, 8.5, 1, (profile.footer || 'Thank you for your business!').slice(0, 90), 'c', WHITE);

  downloadBlob(`${isBill ? 'Invoice' : 'Estimate'}-${d.no || 'preview'}.pdf`, assemble(o.join('\n'), logo, page2));
}
