import { today, pay, downloadBlob, num } from './utils';

// ---------- Core PDF-1.4 Engine (Zero External Dependencies, Instant Offline Download) ----------
function assemble(pages) {
  const PW = 595, PH = 842;
  const enc = new TextEncoder(), chunks = [], off = [];
  let len = 0;
  const put = (u) => { chunks.push(u); len += u.length; };
  const ps = (s) => put(enc.encode(s));
  const obj = (i, s) => { off[i] = len; ps(`${i} 0 obj\n${s}\nendobj\n`); };
  const total = 6 + pages.length * 2;
  const kids = [];
  ps('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pages.forEach((_, i) => kids.push((6 + i * 2) + ' 0 R'));
  obj(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, '<< >>');
  pages.forEach((c, i) => {
    const st = c.join('\n');
    obj(
      6 + i * 2,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`
    );
    obj(7 + i * 2, `<< /Length ${st.length} >>\nstream\n${st}\nendstream`);
  });
  const xr = len;
  ps(
    `xref\n0 ${total}\n0000000000 65535 f \n` +
      off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`
  );
  return new Blob(chunks, { type: 'application/pdf' });
}

const clean = (s) =>
  String(s == null ? '' : s)
    .replace(/₹/g, 'Rs.')
    .replace(/[–—]/g, '-')
    .replace(/[×]/g, 'x')
    .replace(/[•·]/g, '\u00B7')
    .replace(/[^\x20-\x7E\u00B7]/g, '?');

const escPdf = (s) => clean(s).replace(/([\\()])/g, '\\$1').replace(/\u00B7/g, '\\267');
const rs = (n) => 'Rs. ' + (Math.round(n) || 0).toLocaleString('en-IN');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const n2 = (n) => r2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const W = { ' ': 0.278, ',': 0.278, '.': 0.278, '-': 0.333, 'R': 0.722, 's': 0.5, 'i': 0.278, 'l': 0.278, 'I': 0.278, '1': 0.556, '\u00B7': 0.278 };
const tw = (s, z, sp = 0) => [...clean(s)].reduce((q, c) => q + (W[c] || 0.556), 0) * z + sp * String(s || '').length;

function inWords(n) {
  n = Math.round(Math.abs(Number(n) || 0));
  if (!n) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = (x) => (x > 99 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  let s = '';
  const cr = Math.floor(n / 1e7), lk = Math.floor((n % 1e7) / 1e5), th = Math.floor((n % 1e5) / 1e3), re = n % 1e3;
  if (cr) s += three(cr) + ' Crore ';
  if (lk) s += two(lk) + ' Lakh ';
  if (th) s += two(th) + ' Thousand ';
  if (re) s += three(re);
  return s.trim();
}

const fmtHumanDate = (d) => {
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (e) {
    return d || '';
  }
};

// Shared Palette & Canvas Helper
const PAL = {
  NAVY: '0 0.235 0.45',
  TEAL: '0 0.56 0.66',
  DEEP: '0 0.34 0.46',
  LIGHT: '0.91 0.965 0.98',
  ZEBRA: '0.965 0.982 0.992',
  WHITE: '1 1 1',
  DARK: '0.1 0.14 0.2',
  GREY: '0.38 0.43 0.49',
  LINE: '0.76 0.85 0.89',
  GREEN: '0.02 0.48 0.33',
  GREEN_BG: '0.92 0.98 0.95',
  BLUE: '0.08 0.36 0.78',
  BLUE_BG: '0.93 0.96 1',
  AMBER: '0.72 0.36 0',
  RED: '0.76 0.14 0.2'
};

function createDoc(docTitle, contSub) {
  const pages = [];
  let y = 790;
  const out = (c) => pages[pages.length - 1].push(c);
  const T = (px, py, z, b, s, al, col, sp = 0) => {
    const w = al === 'r' ? tw(s, z, sp) : al === 'c' ? tw(s, z, sp) / 2 : 0;
    out(`${col || PAL.DARK} rg BT /F${b ? 2 : 1} ${z} Tf ${sp} Tc ${(px - w).toFixed(1)} ${py.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  };
  const L = (x1, y1, x2, y2, w = 0.6, col = PAL.LINE) => out(`${w} w ${col} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  const Box = (x0, y0, w, h, fill, stroke, lw = 0.7) =>
    out(`${fill ? fill + ' rg ' : ''}${stroke ? stroke + ' RG ' + lw + ' w ' : ''}${x0} ${y0} ${w} ${h} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
  const Grad = (x0, y0, w, h) => {
    const N = 26;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      Box(x0 + (i * w) / N, y0, w / N + 0.7, h, `0 ${(0.235 + 0.33 * t).toFixed(3)} ${(0.45 + 0.22 * t).toFixed(3)}`);
    }
  };

  const chrome = () => {
    Box(0, 0, 6, 842, PAL.TEAL);
    Box(0, 0, 595, 34, PAL.DEEP);
    T(40, 20, 8.5, 1, 'Phone: 9440756347', 0, PAL.WHITE);
    T(40, 9, 8, 0, 'Email: rajammathalliservices@gmail.com', 0, PAL.WHITE);
    L(320, 7, 320, 27, 0.7, PAL.WHITE);
    T(334, 20, 8.5, 1, 'WATER PURIFIER SALES & SERVICE', 0, PAL.WHITE, 0.5);
    T(334, 9, 7.5, 0, 'Sri Rajammathalli Services  \u00B7  Srikakulam', 0, PAL.WHITE);
  };

  const newPage = (cont = false) => {
    pages.push([]);
    chrome();
    if (cont) {
      T(40, 808, 12, 1, 'SRI RAJAMMATHALLI SERVICES', 0, PAL.NAVY);
      T(555, 808, 9, 1, `${docTitle}${contSub ? ' - ' + contSub : ''} (cont.)`, 'r', PAL.TEAL);
      L(40, 798, 555, 798, 1.5, PAL.NAVY);
      y = 778;
    } else {
      y = 812;
    }
  };

  const drawKentHeader = (bannerTitle, rightLabel, rightValue) => {
    newPage(false);
    T(40, 814, 7.5, 1, 'PURE WATER. RELIABLE SERVICE.', 0, PAL.TEAL, 1.3);
    T(40, 788, 22, 1, 'SRI RAJAMMATHALLI', 0, PAL.NAVY);
    T(40, 764, 22, 1, 'SERVICES', 0, PAL.NAVY);
    Box(40, 734, 212, 18, PAL.LIGHT);
    Box(40, 734, 3, 18, PAL.TEAL);
    T(50, 740, 7.8, 1, 'KENT AUTHORIZED SERVICE CENTER', 0, PAL.DEEP, 0.4);
    T(40, 718, 8.2, 0, 'Medicover Hospital Back Side, Bhyrivani Peta,', 0, PAL.GREY);
    T(40, 707, 8.2, 0, 'Srikakulam, Andhra Pradesh - 532410', 0, PAL.GREY);

    // KENT Mineral RO Badge
    Box(440, 704, 115, 114, PAL.WHITE, PAL.LINE, 0.9);
    Grad(447, 772, 101, 40);
    T(497.5, 783, 28, 1, 'KENT', 'c', PAL.WHITE);
    Box(447, 751, 101, 19, PAL.LIGHT);
    T(497.5, 757, 9.5, 1, 'Mineral RO', 'c', PAL.NAVY);
    T(497.5, 739, 6.3, 0, 'WATER PURIFIERS', 'c', PAL.GREY, 0.9);
    T(497.5, 722, 7.2, 0, 'Pure \u00B7 Safe \u00B7 Healthy', 'c', PAL.TEAL);

    L(40, 695, 400, 695, 2.2, PAL.NAVY);
    L(400, 695, 555, 695, 2.2, PAL.TEAL);

    // Title Banner
    Box(40, 656, 515, 28, PAL.LIGHT);
    Box(40, 656, 4, 28, PAL.TEAL);
    T(54, 666, 12.5, 1, bannerTitle, 0, PAL.NAVY, 0.8);
    if (rightValue) {
      T(545, 667, 11, 1, rightValue, 'r', PAL.NAVY);
      if (rightLabel) T(545 - tw(rightValue, 11) - 8, 667, 8.5, 0, rightLabel, 'r', PAL.TEAL);
    }
    y = 642;
  };

  const need = (h, onNew) => {
    if (y - h < 48) {
      newPage(true);
      if (onNew) onNew();
    }
  };

  const drawSignatures = (leftLabel = 'Verified By / Technician', rightLabel = 'Authorised Signatory') => {
    need(64);
    y -= 28;
    L(40, y, 210, y, 0.8, PAL.DARK);
    T(40, y - 12, 8, 0, leftLabel, 0, PAL.GREY);
    L(365, y, 555, y, 0.8, PAL.DARK);
    T(460, y + 6, 8.5, 1, 'For Sri Rajammathalli Services', 'c', PAL.NAVY);
    T(460, y - 12, 8, 0, rightLabel, 'c', PAL.GREY);
    y -= 20;
  };

  const finish = (filename) => {
    // Stamp page numbers on every page footer
    const total = pages.length;
    pages.forEach((p, idx) => {
      const lbl = `Page ${idx + 1} of ${total}`;
      const w = tw(lbl, 8);
      p.push(`${PAL.WHITE} rg BT /F2 8 Tf ${(555 - w).toFixed(1)} 14.0 Td (${escPdf(lbl)}) Tj ET`);
    });
    downloadBlob(filename, assemble(pages));
  };

  return {
    pages,
    get y() { return y; },
    set y(v) { y = v; },
    out, T, L, Box, Grad, newPage, drawKentHeader, need, drawSignatures, finish
  };
}

// ---------- 1. SALES & SPARES PERIOD REPORT PDF (Cash + PhonePe + Spares + Date-Wise Breakdown) ----------
export function downloadPeriodPdf({ techName, techId, from, to, data }) {
  const whoLabel = techName ? `${techName}${techId ? ' (' + techId + ')' : ''}` : 'All Technicians';
  const periodLabel = from === to ? fmtHumanDate(from) : `${fmtHumanDate(from)} to ${fmtHumanDate(to)}`;
  const doc = createDoc('SALES & SPARES REPORT', `${from} to ${to}`);
  const { T, L, Box, need } = doc;

  doc.drawKentHeader('SALES & SPARES PERIOD REPORT', 'PERIOD', from === to ? from : `${from} to ${to}`);

  // Info strip
  Box(40, doc.y - 38, 515, 38, PAL.WHITE, PAL.LINE, 0.8);
  T(50, doc.y - 14, 10, 1, `Technician: ${whoLabel}`, 0, PAL.NAVY);
  T(50, doc.y - 29, 8.8, 0, `Date Range: ${periodLabel}   \u00B7   Generated: ${fmtHumanDate(today())}`, 0, PAL.GREY);
  T(545, doc.y - 14, 10, 1, `Total Cases: ${data.rows.length}`, 'r', PAL.NAVY);
  T(545, doc.y - 29, 8.8, 1, `Total Spares Sold: ${data.items.reduce((s, b) => s + b.q, 0)} unit(s)`, 'r', PAL.TEAL);
  doc.y -= 48;

  // KPI Summary Boxes (Cash | PhonePe | Grand Total)
  const kY = doc.y - 50;
  const cashPct = data.total ? Math.round((data.cash / data.total) * 100) : 0;
  const ppPct = data.total ? Math.round((data.pp / data.total) * 100) : 0;

  Box(40, kY, 165, 50, PAL.GREEN_BG, PAL.LINE, 0.8);
  Box(40, kY + 46, 165, 4, PAL.GREEN);
  T(50, kY + 31, 7.8, 1, 'CASH RECEIVED', 0, PAL.GREEN);
  T(50, kY + 11, 13.5, 1, rs(data.cash), 0, PAL.GREEN);
  T(196, kY + 13, 8, 0, `${data.cc} case(s) (${cashPct}%)`, 'r', PAL.GREY);

  Box(215, kY, 165, 50, PAL.BLUE_BG, PAL.LINE, 0.8);
  Box(215, kY + 46, 165, 4, PAL.BLUE);
  T(225, kY + 31, 7.8, 1, 'PHONEPE (UPI)', 0, PAL.BLUE);
  T(225, kY + 11, 13.5, 1, rs(data.pp), 0, PAL.BLUE);
  T(371, kY + 13, 8, 0, `${data.pc} case(s) (${ppPct}%)`, 'r', PAL.GREY);

  Box(390, kY, 165, 50, PAL.LIGHT, PAL.NAVY, 1.1);
  Box(390, kY + 46, 165, 4, PAL.NAVY);
  T(400, kY + 31, 7.8, 1, 'GRAND TOTAL', 0, PAL.NAVY);
  T(400, kY + 11, 14, 1, rs(data.total), 0, PAL.NAVY);
  T(546, kY + 13, 8, 0, `${data.rows.length} case(s)`, 'r', PAL.GREY);

  doc.y = kY - 18;

  // Helper for 3-col table
  const drawHead3 = (a, b, c) => {
    need(26);
    Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
    T(48, doc.y - 12, 8.2, 1, a, 0, PAL.WHITE);
    T(430, doc.y - 12, 8.2, 1, b, 'r', PAL.WHITE);
    T(547, doc.y - 12, 8.2, 1, c, 'r', PAL.WHITE);
    doc.y -= 20;
  };
  let rIdx = 0;
  const drawRow3 = (a, b, c, bold = false, colA = PAL.DARK, colC = PAL.DARK, fill = null) => {
    need(20);
    const bg = fill || (rIdx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE);
    Box(40, doc.y - 18, 515, 20, bg, PAL.LINE, 0.5);
    T(48, doc.y - 12, 9.2, bold ? 1 : 0, a, 0, colA);
    if (b !== '') T(430, doc.y - 12, 9.2, bold ? 1 : 0, String(b), 'r', PAL.DARK);
    T(547, doc.y - 12, 9.2, bold ? 1 : 0, c, 'r', colC);
    L(380, doc.y + 2, 380, doc.y - 18, 0.4, PAL.LINE);
    L(442, doc.y + 2, 442, doc.y - 18, 0.4, PAL.LINE);
    doc.y -= 20;
    rIdx++;
  };

  let sec = 1;
  // Section 1: Spares & Charges Used
  T(40, doc.y, 10, 1, `${sec++}. SPARES & CHARGES USED`, 0, PAL.NAVY);
  doc.y -= 10;
  rIdx = 0;
  drawHead3('SPARE PART / DESCRIPTION', 'QTY', 'AMOUNT');
  if (!data.items.length && !data.other) {
    drawRow3('No paid spares or service charges in this period', '', rs(0), false, PAL.GREY, PAL.GREY);
  } else {
    data.items.forEach((b) => drawRow3(b.n.slice(0, 56), b.q, rs(b.a)));
    if (data.other > 0) drawRow3('Service / Other Charges', '', rs(data.other));
    if (data.disc > 0) drawRow3('Approved Discounts', '', '- ' + rs(data.disc), false, PAL.AMBER, PAL.AMBER);
  }
  drawRow3('TOTAL COLLECTABLE', data.items.reduce((s, b) => s + b.q, 0) || '', rs(data.total), true, PAL.NAVY, PAL.NAVY, PAL.LIGHT);

  // Amount in words strip
  need(24);
  Box(40, doc.y - 16, 515, 18, PAL.ZEBRA, PAL.LINE, 0.5);
  T(48, doc.y - 10, 8, 1, `In Words: Rupees ${inWords(data.total)} Only`, 0, PAL.NAVY);
  doc.y -= 30;

  // Section 2: Payment Summary (Cash vs PhonePe)
  need(90);
  T(40, doc.y, 10, 1, `${sec++}. PAYMENT SUMMARY (CASH vs PHONEPE)`, 0, PAL.NAVY);
  doc.y -= 10;
  rIdx = 0;
  drawHead3('PAYMENT MODE', 'CASES', 'AMOUNT');
  drawRow3(`Cash (${cashPct}%)`, data.cc, rs(data.cash), false, PAL.GREEN, PAL.GREEN);
  drawRow3(`PhonePe / UPI (${ppPct}%)`, data.pc, rs(data.pp), false, PAL.BLUE, PAL.BLUE);
  drawRow3('FINAL TOTAL', data.rows.length, rs(data.total), true, PAL.NAVY, PAL.NAVY, PAL.LIGHT);
  doc.y -= 14;

  // Section 3 (Optional): Multi-day Date-Wise Summary
  const byDate = {};
  (data.rows || []).forEach((r) => {
    const o = byDate[r.date] || (byDate[r.date] = { d: r.date, c: 0, cash: 0, pp: 0, spares: 0 });
    o.c++;
    const p = pay(r);
    if (r.payMode === 'PhonePe') o.pp += p; else o.cash += p;
    o.spares += (r.lines || []).reduce((s, l) => s + (l.qty || 0), 0);
  });
  const dateRows = Object.values(byDate).sort((a, b) => a.d.localeCompare(b.d));
  if (dateRows.length > 1) {
    need(70);
    T(40, doc.y, 10, 1, `${sec++}. DATE-WISE SUMMARY (${dateRows.length} ACTIVE DAYS)`, 0, PAL.NAVY);
    doc.y -= 10;
    const drawDateHead = () => {
      Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
      T(48, doc.y - 12, 8, 1, 'DATE', 0, PAL.WHITE);
      T(210, doc.y - 12, 8, 1, 'CASES', 'r', PAL.WHITE);
      T(285, doc.y - 12, 8, 1, 'SPARES QTY', 'r', PAL.WHITE);
      T(375, doc.y - 12, 8, 1, 'CASH', 'r', PAL.WHITE);
      T(462, doc.y - 12, 8, 1, 'PHONEPE', 'r', PAL.WHITE);
      T(547, doc.y - 12, 8, 1, 'TOTAL', 'r', PAL.WHITE);
      doc.y -= 20;
    };
    drawDateHead();
    dateRows.forEach((dr, idx) => {
      need(20, drawDateHead);
      Box(40, doc.y - 18, 515, 20, idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE, PAL.LINE, 0.5);
      T(48, doc.y - 12, 8.8, 1, dr.d, 0, PAL.DARK);
      T(210, doc.y - 12, 8.8, 0, String(dr.c), 'r', PAL.DARK);
      T(285, doc.y - 12, 8.8, 0, String(dr.spares), 'r', PAL.DARK);
      T(375, doc.y - 12, 8.8, 0, rs(dr.cash), 'r', PAL.GREEN);
      T(462, doc.y - 12, 8.8, 0, rs(dr.pp), 'r', PAL.BLUE);
      T(547, doc.y - 12, 8.8, 1, rs(dr.cash + dr.pp), 'r', PAL.NAVY);
      doc.y -= 20;
    });
    doc.y -= 14;
  }

  // FOC Spares (if any)
  if (data.foc && data.foc.length > 0) {
    need(60);
    T(40, doc.y, 10, 1, `${sec++}. FOC SPARES USED (FREE OF COST - NOT CHARGED)`, 0, PAL.NAVY);
    doc.y -= 10;
    rIdx = 0;
    drawHead3('FOC SPARE PART', 'QTY', 'CHARGE');
    data.foc.forEach((b) => drawRow3(b.n.slice(0, 56), b.q, 'FOC', false, PAL.DARK, PAL.GREY));
    drawRow3('TOTAL FOC UNITS', data.foc.reduce((s, b) => s + b.q, 0), 'FOC', true, PAL.NAVY, PAL.GREY, PAL.LIGHT);
    doc.y -= 14;
  }

  // Case-by-case itemized log
  if (data.rows && data.rows.length > 0) {
    need(68);
    T(40, doc.y, 10, 1, `${sec++}. DATE-WISE CASE & SPARES LOG (${data.rows.length} CASES)`, 0, PAL.NAVY);
    doc.y -= 10;

    const drawCaseHead = () => {
      Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
      T(46, doc.y - 12, 7.8, 1, 'DATE', 0, PAL.WHITE);
      T(102, doc.y - 12, 7.8, 1, 'CASE / CUSTOMER', 0, PAL.WHITE);
      T(250, doc.y - 12, 7.8, 1, 'SPARES USED', 0, PAL.WHITE);
      T(452, doc.y - 12, 7.8, 1, 'MODE', 0, PAL.WHITE);
      T(549, doc.y - 12, 7.8, 1, 'AMOUNT', 'r', PAL.WHITE);
      doc.y -= 20;
    };
    drawCaseHead();

    const sorted = [...data.rows].sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.ts || 0) - (b.ts || 0));
    sorted.forEach((r, idx) => {
      const sparesStr =
        (r.lines || [])
          .map((l) => `${l.name} x${l.qty}${l.foc ? '(FOC)' : ''}`)
          .concat(r.other ? [`Svc ${rs(r.other)}`] : [])
          .join(', ') || (r.serviceOnly ? 'Service only' : '-');
      const maxC = 35;
      const l1 = sparesStr.slice(0, maxC);
      const l2 = sparesStr.length > maxC ? sparesStr.slice(maxC, maxC * 2 - 2) + (sparesStr.length > maxC * 2 ? '..' : '') : '';
      const hasSubLeft = !techId && r.techName;
      const rh = l2 || hasSubLeft ? 28 : 20;
      need(rh + 2, drawCaseHead);
      Box(40, doc.y - rh + 2, 515, rh, idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE, PAL.LINE, 0.5);
      const topY = doc.y - 10;
      T(46, topY, 8, 0, r.date || '', 0, PAL.DARK);
      T(102, topY, 8, 1, `${r.caseId || '-'} - ${(r.customer || '').slice(0, 18)}`.slice(0, 27), 0, PAL.DARK);
      if (hasSubLeft) T(102, topY - 10, 7.2, 0, `Tech: ${r.techName}`, 0, PAL.GREY);
      T(250, topY, 8, 0, l1, 0, PAL.DARK);
      if (l2) T(250, topY - 10, 7.5, 0, l2, 0, PAL.GREY);
      const isPp = r.payMode === 'PhonePe';
      T(452, topY, 8, 1, isPp ? 'PhonePe' : 'Cash', 0, isPp ? PAL.BLUE : PAL.GREEN);
      T(549, topY, 8.4, 1, rs(pay(r)), 'r', PAL.DARK);
      doc.y -= rh;
    });
  }

  doc.y -= 10;
  need(20);
  T(40, doc.y, 7.5, 0, 'Amounts include 18% GST. Discounts apply only after admin approval. FOC spares are excluded from payable totals.', 0, PAL.GREY);
  doc.drawSignatures(techName ? `Technician (${techName})` : 'Prepared By', 'Authorised Signatory');

  const safeTech = (techId || 'all-technicians').replace(/[^a-z0-9_-]/gi, '_');
  doc.finish(`Kent-Report-${safeTech}-${from}${to !== from ? '-to-' + to : ''}.pdf`);
}

// ---------- 2. BRANDED GST ESTIMATE / QUOTATION PDF ----------
export function downloadEstimatePdf(x) {
  const doc = createDoc('ESTIMATE', x.no);
  const { T, L, Box, need } = doc;
  const dt = fmtHumanDate(x.date);
  doc.drawKentHeader('ESTIMATE / QUOTATION', 'ESTIMATE #', x.no);

  // Customer & Estimate Meta Boxes
  const topY = doc.y;
  Box(40, topY - 14, 285, 14, PAL.LIGHT);
  Box(40, topY - 64, 285, 64, null, PAL.LINE, 0.9);
  Box(335, topY - 14, 220, 14, PAL.LIGHT);
  Box(335, topY - 64, 220, 64, null, PAL.LINE, 0.9);
  T(48, topY - 10, 7.5, 1, 'CUSTOMER DETAILS', 0, PAL.TEAL, 0.8);
  T(343, topY - 10, 7.5, 1, 'ESTIMATE INFORMATION', 0, PAL.TEAL, 0.8);
  T(48, topY - 28, 10.5, 1, (x.customer || '').slice(0, 38), 0, PAL.NAVY);
  T(48, topY - 42, 9, 0, 'Phone:  ' + (x.phone || '-'), 0, PAL.DARK);
  T(48, topY - 56, 8.8, 0, 'Address:  ' + (x.address || '-').slice(0, 44), 0, PAL.DARK);

  [
    ['Estimate No.', x.no],
    ['Date', dt],
    ['Tax', '18% GST Included']
  ].forEach((r, i) => {
    T(343, topY - 28 - i * 14, 9, 0, r[0], 0, PAL.GREY);
    T(547, topY - 28 - i * 14, 9, 1, r[1], 'r', PAL.NAVY);
  });

  doc.y = topY - 82;
  T(40, doc.y, 8.5, 1, 'SPARE-WISE GST & SERVICE BREAKDOWN', 0, PAL.NAVY, 0.4);
  T(555, doc.y, 7.5, 0, 'All prices are inclusive of 9% CGST + 9% SGST', 'r', PAL.GREY);
  doc.y -= 10;

  const C = [40, 56, 192, 246, 320, 372, 400, 449, 498, 555];
  const drawHead = () => {
    Box(40, doc.y - 20, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
    const hy = doc.y - 13;
    T(45, hy, 7.5, 1, '#', 0, PAL.WHITE);
    T(60, hy, 7.5, 1, 'SPARE / DESCRIPTION', 0, PAL.WHITE);
    T(196, hy, 7.5, 1, 'HSN', 0, PAL.WHITE);
    T(250, hy, 7.5, 1, 'PART CODE', 0, PAL.WHITE);
    T(368, hy, 7.5, 1, 'RATE', 'r', PAL.WHITE);
    T(396, hy, 7.5, 1, 'QTY', 'r', PAL.WHITE);
    T(445, hy, 7.5, 1, 'CGST 9%', 'r', PAL.WHITE);
    T(494, hy, 7.5, 1, 'SGST 9%', 'r', PAL.WHITE);
    T(551, hy, 7.5, 1, 'TOTAL', 'r', PAL.WHITE);
    doc.y -= 20;
  };
  drawHead();

  const splitGst = (gr) => {
    const b = r2(gr / 1.18), tx = r2(gr - b), c = r2(tx / 2);
    return { b, c, s: r2(tx - c) };
  };
  const rows = (x.lines || []).map((l, i) => {
    const gr = l.qty * l.price;
    const p = splitGst(gr);
    return [String(i + 1), (l.name || '').slice(0, 27), l.hsn || '-', l.partCode || '-', n2(r2(l.price / 1.18)), String(l.qty), n2(p.c), n2(p.s), n2(gr)];
  });
  if (x.other > 0) {
    const p = splitGst(x.other);
    rows.push([String(rows.length + 1), 'Service / Other Charges', '998719', 'SVC', n2(p.b), '1', n2(p.c), n2(p.s), n2(x.other)]);
  }

  let totBase = 0, totCgst = 0, totSgst = 0;
  (x.lines || []).forEach((l) => {
    const p = splitGst(l.qty * l.price);
    totBase += p.b; totCgst += p.c; totSgst += p.s;
  });
  if (x.other > 0) {
    const p = splitGst(x.other);
    totBase += p.b; totCgst += p.c; totSgst += p.s;
  }

  rows.forEach((r, idx) => {
    need(20, drawHead);
    Box(40, doc.y - 20, 515, 20, idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE, PAL.LINE, 0.5);
    const ty = doc.y - 13;
    T(45, ty, 8, 0, r[0], 0, PAL.GREY);
    T(60, ty, 8.2, 1, r[1], 0, PAL.DARK);
    T(196, ty, 7.8, 0, r[2], 0, PAL.DARK);
    T(250, ty, 7.8, 0, r[3], 0, PAL.DARK);
    T(368, ty, 8, 0, r[4], 'r', PAL.DARK);
    T(396, ty, 8, 1, r[5], 'r', PAL.DARK);
    T(445, ty, 8, 0, r[6], 'r', PAL.GREY);
    T(494, ty, 8, 0, r[7], 'r', PAL.GREY);
    T(551, ty, 8.4, 1, r[8], 'r', PAL.NAVY);
    for (let i = 1; i < C.length - 1; i++) L(C[i], doc.y, C[i], doc.y - 20, 0.35, PAL.LINE);
    doc.y -= 20;
  });

  // Totals block
  doc.y -= 10;
  need(115);
  const sumY = doc.y;
  Box(40, sumY - 78, 285, 78, PAL.ZEBRA, PAL.LINE, 0.8);
  T(50, sumY - 16, 7.8, 1, 'AMOUNT IN WORDS', 0, PAL.TEAL, 0.7);
  const words = `Rupees ${inWords(x.total)} Only`;
  T(50, sumY - 32, 9.2, 1, words.slice(0, 44), 0, PAL.NAVY);
  if (words.length > 44) T(50, sumY - 45, 9.2, 1, words.slice(44, 88), 0, PAL.NAVY);
  if (x.notes) T(50, sumY - 64, 8, 0, ('Notes: ' + x.notes).slice(0, 52), 0, PAL.GREY);

  Box(335, sumY - 78, 220, 78, PAL.WHITE, PAL.NAVY, 1);
  const sLines = [
    ['Taxable Value', 'Rs. ' + n2(totBase)],
    ['CGST (9%)', 'Rs. ' + n2(totCgst)],
    ['SGST (9%)', 'Rs. ' + n2(totSgst)]
  ];
  if (x.discount > 0) sLines.push(['Discount', '- Rs. ' + n2(x.discount)]);
  sLines.forEach((sl, i) => {
    T(345, sumY - 15 - i * 13, 8.5, 0, sl[0], 0, PAL.GREY);
    T(547, sumY - 15 - i * 13, 8.5, 1, sl[1], 'r', PAL.DARK);
  });
  Box(335, sumY - 78, 220, 22, PAL.NAVY);
  T(345, sumY - 71, 10, 1, 'GRAND TOTAL', 0, PAL.WHITE);
  T(547, sumY - 71, 11, 1, rs(x.total), 'r', PAL.WHITE);

  doc.y = sumY - 90;
  doc.drawSignatures('Customer Signature', 'Authorised Signatory');
  doc.finish(`Estimate-${x.no}.pdf`);
}

// ---------- 3. SINGLE CASE CUSTOMER SERVICE RECEIPT / BILL PDF ----------
export function downloadCaseReceiptPdf(r) {
  const doc = createDoc('SERVICE RECEIPT', r.caseId || '');
  const { T, L, Box, need } = doc;
  const totalPay = pay(r);
  doc.drawKentHeader('SERVICE BILL / CUSTOMER RECEIPT', 'CASE ID', r.caseId || '-');

  const topY = doc.y;
  Box(40, topY - 14, 285, 14, PAL.LIGHT);
  Box(40, topY - 68, 285, 68, null, PAL.LINE, 0.9);
  Box(335, topY - 14, 220, 14, PAL.LIGHT);
  Box(335, topY - 68, 220, 68, null, PAL.LINE, 0.9);
  T(48, topY - 10, 7.5, 1, 'CUSTOMER DETAILS', 0, PAL.TEAL, 0.8);
  T(343, topY - 10, 7.5, 1, 'SERVICE DETAILS', 0, PAL.TEAL, 0.8);
  T(48, topY - 28, 10.5, 1, (r.customer || '').slice(0, 38), 0, PAL.NAVY);
  T(48, topY - 42, 9, 0, 'Phone:  ' + (r.phone || '-'), 0, PAL.DARK);
  T(48, topY - 56, 8.5, 0, 'Address:  ' + (r.address || '-').slice(0, 44), 0, PAL.DARK);

  [
    ['Date', fmtHumanDate(r.date)],
    ['Service Type', r.type || 'Service'],
    ['Technician', r.techName || r.techId || '-'],
    ['Payment Mode', r.payMode || 'Cash']
  ].forEach((row, i) => {
    T(343, topY - 26 - i * 12, 8.5, 0, row[0], 0, PAL.GREY);
    T(547, topY - 26 - i * 12, 8.5, 1, row[1], 'r', i === 3 ? (r.payMode === 'PhonePe' ? PAL.BLUE : PAL.GREEN) : PAL.NAVY);
  });

  doc.y = topY - 84;
  T(40, doc.y, 9.5, 1, 'SPARES REPLACED & SERVICE CHARGES', 0, PAL.NAVY);
  doc.y -= 10;

  const drawHead = () => {
    Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
    T(48, doc.y - 12, 8.2, 1, '#', 0, PAL.WHITE);
    T(72, doc.y - 12, 8.2, 1, 'SPARE / SERVICE ITEM', 0, PAL.WHITE);
    T(365, doc.y - 12, 8.2, 1, 'RATE', 'r', PAL.WHITE);
    T(430, doc.y - 12, 8.2, 1, 'QTY', 'r', PAL.WHITE);
    T(547, doc.y - 12, 8.2, 1, 'AMOUNT', 'r', PAL.WHITE);
    doc.y -= 20;
  };
  drawHead();

  const items = r.lines || [];
  let idx = 0;
  const drawLine = (no, name, rate, qty, amt, colAmt = PAL.DARK, bold = false, fill = null) => {
    need(20, drawHead);
    Box(40, doc.y - 18, 515, 20, fill || (idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE), PAL.LINE, 0.5);
    T(48, doc.y - 12, 8.8, 0, no, 0, PAL.GREY);
    T(72, doc.y - 12, 9, bold ? 1 : 0, name, 0, bold ? PAL.NAVY : PAL.DARK);
    if (rate) T(365, doc.y - 12, 8.8, 0, rate, 'r', PAL.DARK);
    if (qty) T(430, doc.y - 12, 8.8, bold ? 1 : 0, String(qty), 'r', PAL.DARK);
    T(547, doc.y - 12, 9, bold ? 1 : 0, amt, 'r', colAmt);
    doc.y -= 20;
    idx++;
  };

  items.forEach((l, i) => {
    drawLine(String(i + 1), `${l.name}${l.foc ? ' (FOC - Free of Cost)' : ''}`.slice(0, 50), l.foc ? 'FOC' : rs(l.price), l.qty, l.foc ? 'FOC' : rs(l.qty * l.price), l.foc ? PAL.GREEN : PAL.DARK);
  });
  if (r.other > 0) drawLine(String(items.length + 1), 'Service / Inspection Charge', rs(r.other), '1', rs(r.other));
  if (!items.length && !r.other) drawLine('1', 'General Service / Inspection', rs(0), '1', rs(0));
  if (r.discount > 0) {
    drawLine('', `Discount (${r.dstatus || 'none'})`, '', '', `- ${rs(r.discount)}`, PAL.AMBER);
  }
  drawLine('', `TOTAL PAID (${r.payMode || 'Cash'})`, '', '', rs(totalPay), PAL.NAVY, true, PAL.LIGHT);

  need(28);
  Box(40, doc.y - 18, 515, 20, PAL.ZEBRA, PAL.LINE, 0.5);
  T(48, doc.y - 12, 8.2, 1, `In Words: Rupees ${inWords(totalPay)} Only`, 0, PAL.NAVY);
  doc.y -= 28;

  if (r.notes) {
    need(20);
    T(40, doc.y, 8.5, 0, `Technician Remarks: ${r.notes.slice(0, 95)}`, 0, PAL.GREY);
    doc.y -= 14;
  }
  if (r.serial) {
    need(20);
    T(40, doc.y, 8.5, 0, `Machine Serial No: ${r.serial.no}${r.serial.code ? '  |  Product Code: ' + r.serial.code : ''}`, 0, PAL.GREY);
    doc.y -= 14;
  }
  if (r.geo) {
    need(18);
    T(40, doc.y, 7.8, 0, `GPS Verified: ${r.geo.lat}, ${r.geo.lng}`, 0, PAL.GREEN);
    doc.y -= 12;
  }

  doc.drawSignatures('Customer Signature', 'Technician / Authorised Signatory');
  doc.finish(`Bill-${(r.caseId || r.id).replace(/[^a-z0-9_-]/gi, '_')}-${r.date}.pdf`);
}

// ---------- 4. DAY-END STOCK & PAYMENT SETTLEMENT PDF ----------
export function downloadDayEndPdf({ tech, date, stockRows, periodData, attendance }) {
  const doc = createDoc('DAY-END SETTLEMENT', `${tech.name} ${date}`);
  const { T, Box, need } = doc;
  doc.drawKentHeader('DAY-END STOCK & PAYMENT SETTLEMENT', 'DATE', date);

  Box(40, doc.y - 38, 515, 38, PAL.WHITE, PAL.LINE, 0.8);
  T(50, doc.y - 14, 10.5, 1, `Technician: ${tech.name} (${tech.id})`, 0, PAL.NAVY);
  T(50, doc.y - 29, 8.8, 0, `Attendance: ${attendance === 'working' ? 'Working' : attendance === 'leave' ? 'On Leave' : 'Not Marked'}   \u00B7   Cases: ${periodData.rows.length}`, 0, PAL.GREY);
  T(545, doc.y - 14, 10, 1, `Cash: ${rs(periodData.cash)}  |  PhonePe: ${rs(periodData.pp)}`, 'r', PAL.NAVY);
  T(545, doc.y - 29, 9.2, 1, `Day Total: ${rs(periodData.total)}`, 'r', PAL.TEAL);
  doc.y -= 52;

  // Section 1: Stock Ledger
  T(40, doc.y, 10, 1, '1. SPARE PARTS STOCK LEDGER', 0, PAL.NAVY);
  doc.y -= 10;
  const drawHead = () => {
    Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
    T(48, doc.y - 12, 8, 1, 'SPARE / ITEM', 0, PAL.WHITE);
    T(335, doc.y - 12, 8, 1, 'OPEN', 'r', PAL.WHITE);
    T(390, doc.y - 12, 8, 1, 'GIVEN', 'r', PAL.WHITE);
    T(445, doc.y - 12, 8, 1, 'SOLD', 'r', PAL.WHITE);
    T(547, doc.y - 12, 8, 1, 'CLOSING LEFT', 'r', PAL.WHITE);
    doc.y -= 20;
  };
  drawHead();

  const activeRows = (stockRows || []).filter((r) => r.open || r.given || r.sold);
  if (!activeRows.length) {
    Box(40, doc.y - 18, 515, 20, PAL.WHITE, PAL.LINE, 0.5);
    T(48, doc.y - 12, 8.8, 0, 'No stock movement for this date.', 0, PAL.GREY);
    doc.y -= 20;
  } else {
    activeRows.forEach((r, idx) => {
      need(20, drawHead);
      const left = r.open + r.given - r.sold;
      Box(40, doc.y - 18, 515, 20, idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE, PAL.LINE, 0.5);
      T(48, doc.y - 12, 8.8, 1, r.n.slice(0, 44), 0, PAL.DARK);
      T(335, doc.y - 12, 8.8, 0, String(r.open), 'r', PAL.GREY);
      T(390, doc.y - 12, 8.8, 1, r.given ? `+${r.given}` : '0', 'r', PAL.GREEN);
      T(445, doc.y - 12, 8.8, 0, String(r.sold), 'r', PAL.DARK);
      T(547, doc.y - 12, 9, 1, String(left), 'r', left <= 2 ? PAL.RED : PAL.NAVY);
      doc.y -= 20;
    });
  }

  // Section 2: Cash & PhonePe Handover
  doc.y -= 16;
  need(95);
  T(40, doc.y, 10, 1, '2. CASH & PHONEPE HANDOVER SUMMARY', 0, PAL.NAVY);
  doc.y -= 10;
  const kY = doc.y - 48;
  Box(40, kY, 165, 48, PAL.GREEN_BG, PAL.LINE, 0.8);
  T(50, kY + 30, 8, 1, 'CASH TO HANDOVER', 0, PAL.GREEN);
  T(50, kY + 11, 13, 1, rs(periodData.cash), 0, PAL.GREEN);
  T(196, kY + 13, 8, 0, `${periodData.cc} case(s)`, 'r', PAL.GREY);

  Box(215, kY, 165, 48, PAL.BLUE_BG, PAL.LINE, 0.8);
  T(225, kY + 30, 8, 1, 'PHONEPE RECEIVED', 0, PAL.BLUE);
  T(225, kY + 11, 13, 1, rs(periodData.pp), 0, PAL.BLUE);
  T(371, kY + 13, 8, 0, `${periodData.pc} case(s)`, 'r', PAL.GREY);

  Box(390, kY, 165, 48, PAL.LIGHT, PAL.NAVY, 1);
  T(400, kY + 30, 8, 1, 'TOTAL DAY COLLECTION', 0, PAL.NAVY);
  T(400, kY + 11, 13.5, 1, rs(periodData.total), 0, PAL.NAVY);
  doc.y = kY - 12;

  doc.drawSignatures(`Technician Signature (${tech.name})`, 'Admin Verification Signature');
  doc.finish(`DayEnd-${tech.id}-${date}.pdf`);
}

// ---------- 5. MONTHLY PAYROLL STATEMENT PDF ----------
export function downloadPayrollPdf({ month, rows, grandTotal }) {
  const doc = createDoc('PAYROLL STATEMENT', month);
  const { T, Box, need } = doc;
  doc.drawKentHeader('MONTHLY SALARY & COMMISSION STATEMENT', 'MONTH', month);

  Box(40, doc.y - 34, 515, 34, PAL.WHITE, PAL.LINE, 0.8);
  T(50, doc.y - 14, 9.5, 1, `Payroll Period: ${month}   \u00B7   Technicians: ${rows.length}`, 0, PAL.NAVY);
  T(50, doc.y - 26, 8, 0, `Formula: Base + (Worked x Per-Day) + (Cases x Per-Case) + (Revenue x Commission %)`, 0, PAL.GREY);
  T(545, doc.y - 20, 12, 1, `Total Payout: ${rs(grandTotal)}`, 'r', PAL.GREEN);
  doc.y -= 48;

  const drawHead = () => {
    Box(40, doc.y - 18, 515, 20, PAL.NAVY, PAL.NAVY, 0.8);
    T(48, doc.y - 12, 7.8, 1, 'TECHNICIAN', 0, PAL.WHITE);
    T(205, doc.y - 12, 7.8, 1, 'WORK/LV', 'r', PAL.WHITE);
    T(255, doc.y - 12, 7.8, 1, 'CASES', 'r', PAL.WHITE);
    T(335, doc.y - 12, 7.8, 1, 'REVENUE', 'r', PAL.WHITE);
    T(445, doc.y - 12, 7.8, 1, 'RATE BREAKDOWN', 'r', PAL.WHITE);
    T(547, doc.y - 12, 7.8, 1, 'PAYABLE', 'r', PAL.WHITE);
    doc.y -= 20;
  };
  drawHead();

  rows.forEach((x, idx) => {
    need(24, drawHead);
    Box(40, doc.y - 22, 515, 24, idx % 2 === 1 ? PAL.ZEBRA : PAL.WHITE, PAL.LINE, 0.5);
    const ty = doc.y - 13;
    T(48, ty, 8.8, 1, `${x.t.name} (${x.t.id})`.slice(0, 24), 0, PAL.DARK);
    T(205, ty, 8.4, 0, `${x.worked}d / ${x.leave}L`, 'r', PAL.DARK);
    T(255, ty, 8.4, 0, String(x.cases), 'r', PAL.DARK);
    T(335, ty, 8.4, 0, rs(x.rev), 'r', PAL.DARK);
    const br = `B:${num(x.pr.base)} D:${num(x.pr.perDay)} C:${num(x.pr.perCase)} ${num(x.pr.pct)}%`;
    T(445, ty, 7.4, 0, br, 'r', PAL.GREY);
    T(547, ty, 9.2, 1, rs(x.total), 'r', PAL.NAVY);
    doc.y -= 24;
  });

  need(28);
  Box(40, doc.y - 22, 515, 24, PAL.LIGHT, PAL.NAVY, 1);
  T(48, doc.y - 13, 10, 1, `GRAND TOTAL PAYROLL (${month})`, 0, PAL.NAVY);
  T(547, doc.y - 13, 11, 1, rs(grandTotal), 'r', PAL.NAVY);
  doc.y -= 30;
  T(40, doc.y, 8.2, 1, `In Words: Rupees ${inWords(grandTotal)} Only`, 0, PAL.NAVY);

  doc.drawSignatures('Prepared By', 'Authorised Signatory');
  doc.finish(`Kent-Payroll-${month}.pdf`);
}
