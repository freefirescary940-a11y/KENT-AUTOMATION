import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const pad = (n) => String(n).padStart(2, '0');
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const R = (n) => '₹' + (Math.round(n) || 0).toLocaleString('en-IN');
export const num = (v) => parseFloat(v) || 0;
export const sid = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
export const pay = (r) => (r.dstatus === 'approved' ? r.subtotal - r.discount : r.subtotal);
export const srNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function ledger(alloc, reps, techs, items, d, techId, full) {
  const m = {};
  const g = (a, i, n, tn) => {
    const k = a + '|' + i;
    return m[k] || (m[k] = { t: a, tn, i, n, open: 0, given: 0, sold: 0 });
  };
  (alloc || []).forEach((a) => {
    if (techId && a.techId !== techId) return;
    const r = g(a.techId, a.itemId, a.itemName, a.techName);
    if (a.date < d) r.open += a.qty;
    else if (a.date === d) r.given += a.qty;
  });
  (reps || []).forEach((x) => {
    if (techId && x.techId !== techId) return;
    (x.lines || []).forEach((l) => {
      const r = g(x.techId, l.itemId, l.name, x.techName);
      if (x.date < d) r.open -= l.qty;
      else if (x.date === d) r.sold += l.qty;
    });
  });
  if (full) {
    (techId ? techs.filter((x) => x.id === techId) : techs).forEach((x) =>
      items.forEach((i) => g(x.id, i.id, i.name, x.name))
    );
  }
  return Object.values(m)
    .filter((r) => full || r.open || r.given || r.sold)
    .sort((a, b) => String(a.tn).localeCompare(String(b.tn)) || String(a.n).localeCompare(String(b.n)));
}

export function remOf(alloc, reps, techs, items, d, t, i) {
  return ledger(alloc, reps, techs, items, d, t, false)
    .filter((r) => r.i === i)
    .reduce((s, r) => s + r.open + r.given - r.sold, 0);
}

export function repData(reps, techId, from, to) {
  const rows = (reps || []).filter((r) => (!techId || r.techId === techId) && r.date >= from && r.date <= to);
  const byI = {}, byF = {};
  let other = 0, disc = 0, cash = 0, pp = 0, cc = 0, pc = 0;
  rows.forEach((r) => {
    (r.lines || []).forEach((l) => {
      if (l.foc) {
        const b = byF[l.name] || (byF[l.name] = { n: l.name, q: 0 });
        b.q += l.qty;
      } else {
        const b = byI[l.name] || (byI[l.name] = { n: l.name, q: 0, a: 0 });
        b.q += l.qty;
        b.a += l.qty * l.price;
      }
    });
    other += num(r.other);
    if (r.dstatus === 'approved') disc += num(r.discount);
    const p = pay(r);
    if (r.payMode === 'PhonePe') { pp += p; pc++; } else { cash += p; cc++; }
  });
  return {
    rows,
    items: Object.values(byI).sort((a, b) => a.n.localeCompare(b.n)),
    foc: Object.values(byF).sort((a, b) => a.n.localeCompare(b.n)),
    other, disc, cash, pp, cc, pc, total: cash + pp
  };
}

export function linesTxt(r) {
  return (r.lines || [])
    .map((l) => `${l.name} ×${l.qty} ${l.foc ? 'FOC' : '@' + R(l.price)}`)
    .concat(r.other ? ['Other ' + R(r.other)] : [])
    .join(', ') || '-';
}

export function csvBuild(rows) {
  const safe = (c) => {
    const s = String(c == null ? '' : c);
    const f = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return '"' + f.replace(/"/g, '""') + '"';
  };
  return '\ufeff' + rows.map((r) => r.map(safe).join(',')).join('\r\n');
}

export function downloadBlob(name, blob) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}

const encCanvas = (c) => {
  let q = 0.72, u = c.toDataURL('image/jpeg', q);
  while (u.length > 120000 && q > 0.41) { q -= 0.1; u = c.toDataURL('image/jpeg', q); }
  return u;
};

export function shrinkImage(file) {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, 900 / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * s);
        c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        let u = encCanvas(c);
        if (u.length > 120000) {
          const c2 = document.createElement('canvas');
          c2.width = Math.round(c.width * 0.75);
          c2.height = Math.round(c.height * 0.75);
          c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height);
          u = encCanvas(c2);
        }
        ok(u);
      };
      im.onerror = () => no(new Error('Please choose a valid photo'));
      im.src = r.result;
    };
    r.onerror = () => no(new Error('Cannot read file'));
    r.readAsDataURL(file);
  });
}

export function captureGeo() {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy || 0), ts: Date.now() }),
      () => res(null),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 120000 }
    );
  });
}

export const rbAgo = (ts) => {
  const m = Math.max(0, Math.round((Date.now() - (ts || 0)) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
};
export const rbIn = (ts) => {
  const m = Math.max(0, Math.ceil(((ts || 0) - Date.now()) / 60000));
  return m < 1 ? 'any moment' : `in ${m}m`;
};
