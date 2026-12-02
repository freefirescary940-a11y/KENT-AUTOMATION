import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Receipt, FileText, Settings, Sun, Moon, LogOut, Plus, Trash2, FileDown, Eye, Save, Upload, X,
  PanelLeftClose, PanelLeftOpen, Search, CheckCircle2, AlertCircle
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Input, Select, Textarea, Modal } from '@/components/ui';
import { apiCall } from '@/lib/api';
import { today } from '@/lib/utils';
import { downloadDocPdf, calcTotals } from '@/lib/editorPdf';

const inr = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numv = (v) => parseFloat(v) || 0;
const blankLine = () => ({ key: Math.random().toString(36).slice(2), name: '', hsn: '', qty: '1', price: '' });
const blankDoc = () => ({ customer: '', phone: '', address: '', gstin: '', date: today(), lines: [blankLine()], other: '', otherLabel: '', discount: '', notes: '', payMode: 'cash', paid: '', validDays: '15' });

const NAV = [
  { id: 'billing', label: 'Billing', icon: Receipt },
  { id: 'estimation', label: 'Estimation', icon: FileText },
  { id: 'setup', label: 'Setup', icon: Settings }
];

// ---------- Live preview (HTML mirror of the PDF layout) ----------
function Preview({ kind, profile, doc, no }) {
  const t = calcTotals(profile, doc);
  const col = profile.color || '#0a4a9a';
  const rows = doc.lines.filter((l) => l.name && numv(l.qty) > 0);
  const isBill = kind === 'bill';
  const title = isBill ? (profile.gstMode === 'none' ? 'BILL / INVOICE' : 'TAX INVOICE') : 'ESTIMATE / QUOTATION';
  const showHsn = rows.some((l) => l.hsn);
  return (
    <div className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm overflow-hidden text-[11px] leading-snug" style={{ aspectRatio: '595 / 842', minHeight: 520 }}>
      <div style={{ background: col }} className="h-2.5" />
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {profile.logo && <img src={profile.logo} alt="" className="h-12 w-auto max-w-[90px] object-contain" />}
            <div className="min-w-0">
              <div className="text-sm font-extrabold uppercase break-words" style={{ color: col }}>{profile.business || 'Your Business Name'}</div>
              {profile.tagline && <div className="text-slate-500">{profile.tagline}</div>}
              {profile.address && <div className="text-slate-500">{profile.address}</div>}
              {(profile.phone || profile.email) && <div className="text-slate-500">{[profile.phone && 'Phone: ' + profile.phone, profile.email].filter(Boolean).join('  ')}</div>}
              {(profile.gstin || profile.pan) && <div className="font-bold">{[profile.gstin && 'GSTIN: ' + profile.gstin, profile.pan && 'PAN: ' + profile.pan].filter(Boolean).join('   ')}</div>}
            </div>
          </div>
          <div className="text-right font-extrabold shrink-0" style={{ color: col }}>{title}</div>
        </div>
        <div className="h-0.5" style={{ background: col }} />
        <div className="grid grid-cols-5 gap-2">
          <div className="col-span-3 rounded border border-slate-200 overflow-hidden">
            <div className="bg-slate-100 px-2 py-0.5 font-bold" style={{ color: col }}>{isBill ? 'BILL TO' : 'QUOTATION FOR'}</div>
            <div className="p-2 space-y-0.5">
              <div className="font-extrabold text-xs" style={{ color: col }}>{doc.customer || 'Customer name'}</div>
              <div>Phone: {doc.phone || '-'}</div>
              <div>Address: {doc.address || '-'}</div>
            </div>
          </div>
          <div className="col-span-2 rounded border border-slate-200 overflow-hidden">
            <div className="bg-slate-100 px-2 py-0.5 font-bold" style={{ color: col }}>DETAILS</div>
            <div className="p-2 space-y-0.5">
              <div className="flex justify-between gap-1"><span className="text-slate-500">No.</span><b style={{ color: col }}>{no}</b></div>
              <div className="flex justify-between gap-1"><span className="text-slate-500">Date</span><b style={{ color: col }}>{doc.date}</b></div>
              {isBill && <div className="flex justify-between gap-1"><span className="text-slate-500">Payment</span><b style={{ color: col }}>{String(doc.payMode).toUpperCase()}</b></div>}
              {!isBill && numv(doc.validDays) > 0 && <div className="flex justify-between gap-1"><span className="text-slate-500">Valid</span><b style={{ color: col }}>{doc.validDays} days</b></div>}
              {doc.gstin && <div className="flex justify-between gap-1"><span className="text-slate-500">Cust. GSTIN</span><b style={{ color: col }}>{doc.gstin}</b></div>}
            </div>
          </div>
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr style={{ background: col }} className="text-white text-[10px]">
              <th className="p-1 text-left">#</th><th className="p-1 text-left">DESCRIPTION</th>{showHsn && <th className="p-1 text-left">HSN</th>}
              <th className="p-1 text-right">QTY</th><th className="p-1 text-right">RATE</th><th className="p-1 text-right">AMOUNT</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => (
              <tr key={l.key || i} className={i % 2 ? 'bg-slate-50' : ''}>
                <td className="p-1 text-slate-500">{i + 1}</td><td className="p-1 font-bold">{l.name}</td>{showHsn && <td className="p-1">{l.hsn || '-'}</td>}
                <td className="p-1 text-right">{l.qty}</td><td className="p-1 text-right">{inr(l.price)}</td><td className="p-1 text-right font-bold" style={{ color: col }}>{inr(numv(l.qty) * numv(l.price))}</td>
              </tr>
            ))}
            {numv(doc.other) > 0 && (
              <tr><td className="p-1 text-slate-500">{rows.length + 1}</td><td className="p-1 font-bold">{doc.otherLabel || 'Service / Other Charges'}</td>{showHsn && <td className="p-1">-</td>}<td className="p-1 text-right">1</td><td className="p-1 text-right">{inr(doc.other)}</td><td className="p-1 text-right font-bold" style={{ color: col }}>{inr(doc.other)}</td></tr>
            )}
            {!rows.length && !numv(doc.other) && <tr><td colSpan={showHsn ? 6 : 5} className="p-4 text-center text-slate-400">Add items to see them here</td></tr>}
          </tbody>
        </table>
        <div className="grid grid-cols-5 gap-2">
          <div className="col-span-3 rounded border border-slate-200 bg-slate-50 p-2 space-y-1">
            <div className="font-bold" style={{ color: col }}>AMOUNT IN WORDS</div>
            <div className="text-slate-500">Total {inr(t.total)}</div>
            {doc.notes && <div className="text-slate-500">Notes: {doc.notes}</div>}
          </div>
          <div className="col-span-2 rounded border-2 overflow-hidden" style={{ borderColor: col }}>
            <div className="p-2 space-y-0.5">
              {t.mode !== 'none' ? (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">Taxable</span><b>{inr(t.taxable)}</b></div>
                  <div className="flex justify-between"><span className="text-slate-500">CGST {t.rate / 2}%</span><b>{inr(t.tax / 2)}</b></div>
                  <div className="flex justify-between"><span className="text-slate-500">SGST {t.rate / 2}%</span><b>{inr(t.tax / 2)}</b></div>
                </>
              ) : <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><b>{inr(t.gross)}</b></div>}
              {t.discount > 0 && <div className="flex justify-between"><span className="text-slate-500">Discount</span><b>- {inr(t.discount)}</b></div>}
            </div>
            <div className="flex justify-between px-2 py-1.5 text-white font-extrabold" style={{ background: col }}><span>TOTAL</span><span>{inr(t.total)}</span></div>
          </div>
        </div>
        {isBill && numv(doc.paid) > 0 && <div className="text-right text-slate-500">Paid {inr(doc.paid)} · Balance <b>{inr(Math.max(0, t.total - numv(doc.paid)))}</b></div>}
        <div className="grid grid-cols-2 gap-3 text-slate-600">
          {(profile.bankName || profile.bankAcc || profile.upi) && (
            <div><div className="font-bold" style={{ color: col }}>BANK DETAILS</div>
              {profile.bankName && <div>Bank: {profile.bankName}</div>}{profile.bankAcc && <div>A/c: {profile.bankAcc}</div>}{profile.bankIfsc && <div>IFSC: {profile.bankIfsc}</div>}{profile.upi && <div>UPI: {profile.upi}</div>}
            </div>
          )}
          {profile.terms && <div><div className="font-bold" style={{ color: col }}>TERMS</div><div>{profile.terms}</div></div>}
        </div>
        <div className="flex justify-between pt-6 text-slate-500">
          <div className="border-t border-slate-700 pt-1 w-2/5">Customer Signature</div>
          <div className="border-t border-slate-700 pt-1 w-2/5 text-center"><b style={{ color: col }}>For {profile.business || 'Your Business'}</b><div>Authorised Signatory</div></div>
        </div>
      </div>
      <div className="text-center text-white font-bold py-1.5 mt-auto" style={{ background: col }}>{profile.footer || 'Thank you for your business!'}</div>
    </div>
  );
}

// ---------- Billing / Estimation form (same component, two modes) ----------
function DocWorkspace({ kind, profile, list, api, reload, toast, confirmDialog, goSetup }) {
  const isBill = kind === 'bill';
  const [doc, setDoc] = useState(blankDoc);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [view, setView] = useState(null);
  const [showPrev, setShowPrev] = useState(false);
  const profileReady = !!profile.business;
  const nextNo = useMemo(() => {
    const prefix = isBill ? (profile.billPrefix || 'INV-') : (profile.estPrefix || 'EST-');
    const last = list.reduce((m, x) => Math.max(m, parseInt(String(x.no).replace(/\D/g, ''), 10) || 0), 0);
    return prefix + String(last + 1).padStart(4, '0');
  }, [list, profile, isBill]);

  const set = (k, v) => setDoc((d) => ({ ...d, [k]: v }));
  const setLine = (key, k, v) => setDoc((d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, [k]: v } : l)) }));
  const t = calcTotals(profile, doc);

  const save = async () => {
    if (!doc.customer.trim()) return toast('Enter customer name', 'error');
    if (!doc.lines.some((l) => l.name.trim() && numv(l.qty) > 0) && !numv(doc.other)) return toast('Add at least one item or charge', 'error');
    setBusy(true);
    try {
      const body = { ...doc, lines: doc.lines.filter((l) => l.name.trim()).map(({ key, ...r }) => ({ ...r, qty: numv(r.qty), price: numv(r.price) })), other: numv(doc.other), discount: numv(doc.discount), paid: numv(doc.paid), validDays: numv(doc.validDays) };
      const res = await api('POST', isBill ? '/api/ed/bills' : '/api/ed/estimates', body);
      toast(`${res.record.no} saved`, 'success');
      setDoc(blankDoc());
      await reload();
      setView(res.record);
    } catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  const remove = async (x) => {
    const ok = await confirmDialog(`Delete ${x.no}?`, 'This cannot be undone.');
    if (!ok) return;
    try { await api('DELETE', (isBill ? '/api/ed/bills/' : '/api/ed/estimates/') + x.id); setView(null); toast('Deleted', 'success'); await reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const shown = list.filter((x) => !q || `${x.no} ${x.customer} ${x.phone}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-5">
      {!profileReady && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> Fill your business details in Setup first, so they appear on every {isBill ? 'bill' : 'estimate'}.</span>
          <Button size="sm" variant="outline" onClick={goSetup}>Open Setup</Button>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        <Card>
          <CardHeader icon={isBill ? Receipt : FileText} title={isBill ? 'New Bill / Invoice' : 'New Estimate / Quotation'} subtitle={`Next number: ${nextNo}`}
            action={<Button size="sm" variant="outline" className="lg:hidden" onClick={() => setShowPrev(true)}><Eye className="h-3.5 w-3.5" /> Preview</Button>} />
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Customer Name *" value={doc.customer} onChange={(e) => set('customer', e.target.value)} />
              <Input label="Phone" type="tel" value={doc.phone} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <Input label="Address" value={doc.address} onChange={(e) => set('address', e.target.value)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Date" type="date" value={doc.date} onChange={(e) => set('date', e.target.value)} />
              <Input label="Customer GSTIN (optional)" value={doc.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-500">Items</div>
              {doc.lines.map((l) => (
                <div key={l.key} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                  <div className="flex gap-2">
                    <div className="flex-1 min-w-0"><Input placeholder="Item / service description" value={l.name} onChange={(e) => setLine(l.key, 'name', e.target.value)} /></div>
                    <Button size="sm" variant="danger" onClick={() => setDoc((d) => ({ ...d, lines: d.lines.length > 1 ? d.lines.filter((x) => x.key !== l.key) : [blankLine()] }))}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Input placeholder="HSN/SAC" value={l.hsn} onChange={(e) => setLine(l.key, 'hsn', e.target.value)} />
                    <Input placeholder="Qty" type="number" min={0} value={l.qty} onChange={(e) => setLine(l.key, 'qty', e.target.value)} />
                    <Input placeholder="Rate ₹" type="number" min={0} value={l.price} onChange={(e) => setLine(l.key, 'price', e.target.value)} />
                  </div>
                </div>
              ))}
              <Button variant="secondary" size="sm" onClick={() => setDoc((d) => ({ ...d, lines: [...d.lines, blankLine()] }))}><Plus className="h-4 w-4" /> Add item</Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Extra charge label" placeholder="Service charge" value={doc.otherLabel} onChange={(e) => set('otherLabel', e.target.value)} />
              <Input label="Extra charge (₹)" type="number" min={0} value={doc.other} onChange={(e) => set('other', e.target.value)} />
              <Input label="Discount (₹)" type="number" min={0} value={doc.discount} onChange={(e) => set('discount', e.target.value)} />
            </div>
            {isBill ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Payment mode" value={doc.payMode} onChange={(e) => set('payMode', e.target.value)}>
                  <option value="cash">Cash</option><option value="upi">UPI / PhonePe</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="cheque">Cheque</option><option value="credit">Credit (pay later)</option>
                </Select>
                <Input label="Amount paid (₹)" type="number" min={0} value={doc.paid} onChange={(e) => set('paid', e.target.value)} />
              </div>
            ) : (
              <Input label="Valid for (days)" type="number" min={0} value={doc.validDays} onChange={(e) => set('validDays', e.target.value)} />
            )}
            <Textarea label="Notes" rows={2} value={doc.notes} onChange={(e) => set('notes', e.target.value)} />

            <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-3">
              <span className="text-sm font-bold text-slate-600 dark:text-slate-400">TOTAL</span>
              <span className="text-xl font-extrabold text-blue-600 dark:text-blue-400">{inr(t.total)}</span>
            </div>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={save} disabled={busy}><Save className="h-4 w-4" /> {busy ? 'Saving…' : `Save ${isBill ? 'Bill' : 'Estimate'}`}</Button>
              <Button variant="outline" onClick={() => setDoc(blankDoc())}>Clear</Button>
            </div>
          </CardContent>
        </Card>

        <div className="hidden lg:block sticky top-20">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Live preview</div>
          <Preview kind={kind} profile={profile} doc={doc} no={nextNo} />
        </div>
      </div>

      <Card>
        <CardHeader icon={isBill ? Receipt : FileText} title={`Saved ${isBill ? 'Bills' : 'Estimates'} (${list.length})`} />
        <CardContent className="space-y-3">
          <div className="relative">
            <Input placeholder="Search number, customer or phone…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.length ? shown.slice(0, 50).map((x) => (
              <div key={x.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white truncate">{x.no} · {x.customer}</div>
                  <div className="text-xs text-slate-500">{x.date}{x.phone ? ` · ${x.phone}` : ''}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-extrabold tabular-nums">{inr(x.total)}</span>
                  <Button size="sm" variant="outline" onClick={() => setView(x)}><Eye className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="primary" onClick={() => downloadDocPdf(kind, { ...profile, gstMode: x.gstMode || profile.gstMode }, x)}><FileDown className="h-3.5 w-3.5" /> PDF</Button>
                </div>
              </div>
            )) : <p className="py-5 text-center text-sm text-slate-500">Nothing saved yet.</p>}
          </div>
        </CardContent>
      </Card>

      <Modal open={!!view} onClose={() => setView(null)} title={view ? view.no : ''} maxWidth="max-w-2xl">
        {view && (
          <div className="space-y-3">
            <Preview kind={kind} profile={{ ...profile, gstMode: view.gstMode || profile.gstMode }} doc={{ ...blankDoc(), ...view, lines: (view.lines || []).map((l, i) => ({ ...l, key: i })) }} no={view.no} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => downloadDocPdf(kind, { ...profile, gstMode: view.gstMode || profile.gstMode }, view)}><FileDown className="h-3.5 w-3.5" /> Download PDF</Button>
              <Button size="sm" variant="danger" onClick={() => remove(view)}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
              <Button size="sm" variant="outline" onClick={() => setView(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={showPrev} onClose={() => setShowPrev(false)} title="Preview" maxWidth="max-w-2xl">
        <Preview kind={kind} profile={profile} doc={doc} no={nextNo} />
      </Modal>
    </div>
  );
}

// ---------- Setup: business profile used on every bill / estimate ----------
function EditorSetup({ profile, api, reload, toast }) {
  const [p, setP] = useState(profile);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setP(profile); }, [profile]);
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const pickLogo = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return toast('Use a JPG, PNG or WebP logo', 'error');
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const s = Math.min(1, 400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      set('logo', c.toDataURL('image/jpeg', 0.85)); URL.revokeObjectURL(url);
    };
    img.src = url; e.target.value = '';
  };
  const save = async () => {
    if (!p.business?.trim()) return toast('Enter your business name', 'error');
    setBusy(true);
    try { await api('POST', '/api/ed/profile', p); toast('Setup saved', 'success'); await reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const demo = { customer: 'Sample Customer', phone: '9999999999', address: 'Sample address', date: today(), payMode: 'cash', paid: '', validDays: '15', notes: '', other: '', discount: '', lines: [{ key: 1, name: 'Sample item', hsn: '8421', qty: '2', price: '590' }] };
  return (
    <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="space-y-5">
        <Card>
          <CardHeader icon={Settings} title="Business details" subtitle="Shown at the top of every bill and estimate" />
          <CardContent className="space-y-3">
            <Input label="Business name *" value={p.business || ''} onChange={(e) => set('business', e.target.value)} />
            <Input label="Tagline (optional)" value={p.tagline || ''} onChange={(e) => set('tagline', e.target.value)} />
            <Textarea label="Address" rows={2} value={p.address || ''} onChange={(e) => set('address', e.target.value)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Phone" type="tel" value={p.phone || ''} onChange={(e) => set('phone', e.target.value)} />
              <Input label="Email" type="email" value={p.email || ''} onChange={(e) => set('email', e.target.value)} />
              <Input label="GSTIN" value={p.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
              <Input label="PAN" value={p.pan || ''} onChange={(e) => set('pan', e.target.value.toUpperCase())} />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">Logo</label>
              <div className="flex items-center gap-3">
                {p.logo ? <img src={p.logo} alt="logo" className="h-14 w-auto max-w-[120px] rounded border border-slate-200 bg-white object-contain" /> : <div className="h-14 w-14 rounded border border-dashed border-slate-300 text-[10px] text-slate-400 flex items-center justify-center">No logo</div>}
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold">
                  <Upload className="h-3.5 w-3.5" /> Upload<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickLogo} />
                </label>
                {p.logo && <Button size="sm" variant="ghost" onClick={() => set('logo', '')}><X className="h-3.5 w-3.5" /> Remove</Button>}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">Theme colour</label>
              <input type="color" value={p.color || '#0a4a9a'} onChange={(e) => set('color', e.target.value)} className="h-10 w-20 rounded-lg border border-slate-200 cursor-pointer" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Tax & numbering" />
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="GST" value={p.gstMode || 'inclusive'} onChange={(e) => set('gstMode', e.target.value)}>
                <option value="inclusive">Prices include GST</option><option value="exclusive">Add GST on top</option><option value="none">No GST</option>
              </Select>
              <Input label="GST rate (%)" type="number" min={0} max={40} value={p.gstRate ?? 18} onChange={(e) => set('gstRate', e.target.value)} disabled={p.gstMode === 'none'} />
              <Input label="Bill number prefix" placeholder="INV-" value={p.billPrefix || ''} onChange={(e) => set('billPrefix', e.target.value.toUpperCase())} />
              <Input label="Estimate number prefix" placeholder="EST-" value={p.estPrefix || ''} onChange={(e) => set('estPrefix', e.target.value.toUpperCase())} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Bank, terms & footer" />
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Bank name" value={p.bankName || ''} onChange={(e) => set('bankName', e.target.value)} />
              <Input label="Account number" value={p.bankAcc || ''} onChange={(e) => set('bankAcc', e.target.value)} />
              <Input label="IFSC" value={p.bankIfsc || ''} onChange={(e) => set('bankIfsc', e.target.value.toUpperCase())} />
              <Input label="UPI ID" value={p.upi || ''} onChange={(e) => set('upi', e.target.value)} />
            </div>
            <Textarea label="Terms & conditions" rows={3} value={p.terms || ''} onChange={(e) => set('terms', e.target.value)} />
            <Input label="Footer message" value={p.footer || ''} onChange={(e) => set('footer', e.target.value)} placeholder="Thank you for your business!" />
            <Button className="w-full" onClick={save} disabled={busy}><Save className="h-4 w-4" /> {busy ? 'Saving…' : 'Save Setup'}</Button>
          </CardContent>
        </Card>
      </div>
      <div className="lg:sticky lg:top-20">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Preview of your bill</div>
        <Preview kind="bill" profile={p} doc={demo} no={(p.billPrefix || 'INV-') + '0001'} />
      </div>
    </div>
  );
}

// ---------- Shell: left sidebar with Billing / Estimation / Setup ----------
export default function EditorApp({ auth, dark, setDark, logout, toast, confirmDialog }) {
  const [tab, setTab] = useState(() => { const h = (window.location.hash || '').replace('#', ''); return NAV.some((n) => n.id === h) ? h : 'billing'; });
  const [collapsed, setCollapsed] = useState(false);
  const [data, setData] = useState(null);

  const api = useCallback((m, u, b) => apiCall(m, u, b, auth.token, () => { logout(); toast('Session expired. Please sign in again.', 'error'); }), [auth.token, logout, toast]);
  const reload = useCallback(async () => { try { setData(await api('GET', '/api/ed/data')); } catch (e) {} }, [api]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { try { window.history.replaceState(null, '', '#' + tab); } catch (e) {} }, [tab]);

  const confirm = useCallback((title, message) => confirmDialog({ title, message, danger: true, confirmLabel: 'Delete' }), [confirmDialog]);
  const profile = data?.profile || {};

  return (
    <div className="min-h-[100dvh] flex bg-slate-50/70 dark:bg-slate-950">
      <aside className={`hidden md:flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 sticky top-0 h-[100dvh] transition-all ${collapsed ? 'w-[76px]' : 'w-60'}`}>
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white"><Receipt className="h-5 w-5" /></div>
            {!collapsed && <div className="min-w-0"><div className="text-sm font-extrabold truncate">{profile.business || 'Billing Studio'}</div><div className="text-[11px] text-slate-500">Editor workspace</div></div>}
          </div>
          <button onClick={() => setCollapsed((c) => !c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">{collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}</button>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button key={id} onClick={() => setTab(id)} title={collapsed ? label : undefined}
                className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold cursor-pointer transition-colors ${active ? 'text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'}`}>
                {active && <motion.div layoutId="edActive" transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }} className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600" />}
                <span className="relative z-10 flex items-center gap-3"><Icon className="h-4.5 w-4.5 shrink-0" />{!collapsed && label}</span>
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 dark:border-slate-800/80 p-3 flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-extrabold text-white uppercase">{(auth.name || 'E').slice(0, 2)}</div>
          {!collapsed && <div className="min-w-0 flex-1"><div className="text-xs font-bold truncate">{auth.name}</div><div className="text-[10px] uppercase tracking-wider text-slate-400">Editor</div></div>}
          {!collapsed && <button onClick={logout} title="Logout" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"><LogOut className="h-4 w-4" /></button>}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-20 md:pb-10">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
            <h1 className="text-base font-extrabold tracking-tight truncate">{NAV.find((n) => n.id === tab)?.label}</h1>
            <div className="flex items-center gap-2">
              <button onClick={() => setDark((d) => !d)} title="Light / dark" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
              <Button size="sm" variant="outline" onClick={logout} className="md:hidden"><LogOut className="h-3.5 w-3.5" /> Logout</Button>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pt-5">
          {!data ? <div className="h-40 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" /> : (
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                {tab === 'billing' && <DocWorkspace kind="bill" profile={profile} list={data.bills} api={api} reload={reload} toast={toast} confirmDialog={confirm} goSetup={() => setTab('setup')} />}
                {tab === 'estimation' && <DocWorkspace kind="estimate" profile={profile} list={data.estimates} api={api} reload={reload} toast={toast} confirmDialog={confirm} goSetup={() => setTab('setup')} />}
                {tab === 'setup' && <EditorSetup profile={profile} api={api} reload={reload} toast={toast} />}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-3">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold cursor-pointer ${tab === id ? 'text-blue-600' : 'text-slate-500'}`}><Icon className="h-5 w-5" />{label}</button>
          ))}
        </div>
      </nav>
    </div>
  );
}
