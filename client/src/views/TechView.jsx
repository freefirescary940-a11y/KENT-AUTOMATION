import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  WifiOff, Package, PlusCircle, MapPin, Camera, Image as ImageIcon,
  Trash2, Send, CheckCircle2, MessageCircle, Search, Clock, Bot, Loader2, AlertTriangle, FileCheck2, FileDown, ChevronDown
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Select, Textarea, Modal, Pagination } from '@/components/ui';
import { ledger, remOf, R, num, pay, linesTxt, shrinkImage, captureGeo } from '@/lib/utils';
import { saveDraftLocal, loadDraftLocal, clearDraftLocal } from '@/lib/api';
import { downloadCaseReceiptPdf } from '@/lib/pdf';

const fmtDmy = (s) => {
  const d = String(s || '').replace(/\D/g, '').slice(0, 8);
  let o = d.slice(0, 2);
  if (d.length > 2) o += '/' + d.slice(2, 4);
  if (d.length > 4) o += '/' + d.slice(4);
  return o;
};

const KS_META = {
  sent: { label: 'Approval Sent', variant: 'success' },
  manual: { label: 'Done by Admin', variant: 'success' },
  sending: { label: 'Robot Sending…', variant: 'primary' },
  waiting: { label: 'Queued for Robot', variant: 'primary' },
  serial: { label: 'Serial / Card Needed', variant: 'warning' },
  discount: { label: 'Discount Pending', variant: 'warning' },
  failed: { label: 'Transferred to Admin', variant: 'danger' },
  offline: { label: 'Sent to Admin (Robot Offline)', variant: 'warning' }
};

export default function TechView({ state, date, setDate, sess, api, reload, toast }) {
  const { items, technicians: techs, allocations: alloc, reports: reps } = state;
  const me = techs.find((t) => t.id === sess) || { id: sess, name: sess };
  const [online, setOnline] = useState(navigator.onLine);

  const initial = loadDraftLocal() || {};
  const [cn, setCn] = useState(initial.cn || '');
  const [cp, setCp] = useState(initial.cp || '');
  const [cid, setCid] = useState(initial.cid || '');
  const [ca, setCa] = useState(initial.ca || '');
  const [ct, setCt] = useState(initial.ct || 'Service');
  const [svc, setSvc] = useState(!!initial.svc);
  const [qty, setQty] = useState(initial.qty || {});
  const [foc, setFoc] = useState(initial.foc || {});
  const [other, setOther] = useState(initial.other || '');
  const [disc, setDisc] = useState(initial.disc || '');
  const [notes, setNotes] = useState(initial.notes || '');
  const [pm, setPm] = useState(initial.pm || 'Cash');
  const [itemQ, setItemQ] = useState('');
  const [geo, setGeo] = useState(null);
  const [billImg, setBillImg] = useState('');
  const [payImg, setPayImg] = useState('');
  const [busy, setBusy] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [stockQ, setStockQ] = useState('');
  const [stockPg, setStockPg] = useState(1);
  const [casesPg, setCasesPg] = useState(1);

  // Draft machine serial / warranty state (per report id)
  const [srForm, setSrForm] = useState({});
  const [srBusy, setSrBusy] = useState('');

  // Live "Sending to Kent Portal" progress modal
  const [progress, setProgress] = useState(null); // { id, ks, rec, startedAt }
  const [elapsed, setElapsed] = useState(0);

  const camRef = useRef(null);
  const galRef = useRef(null);
  const targetRef = useRef({ kind: 'bill', id: '' });

  useEffect(() => {
    const on = () => { setOnline(true); toast('Back online', 'success'); };
    const off = () => { setOnline(false); toast('Offline – draft auto-saved on phone', 'warning'); };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [toast]);

  useEffect(() => {
    saveDraftLocal({ cn, cp, cid, ca, ct, svc, qty, foc, other, disc, notes, pm });
  }, [cn, cp, cid, ca, ct, svc, qty, foc, other, disc, notes, pm]);

  // Poll /api/reports/:id/ks while progress modal is open & active, and auto-close when done
  useEffect(() => {
    if (!progress) return;
    const active = ['waiting', 'sending'].includes(progress.ks);
    if (!active) {
      if (progress.ks === 'sent' || progress.ks === 'manual') {
        const t = setTimeout(() => setProgress(null), 1600);
        return () => clearTimeout(t);
      }
      if (progress.ks === 'failed' || progress.ks === 'serial') {
        const t = setTimeout(() => {
          setProgress(null);
          if (progress.ks === 'serial') window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 2400);
        return () => clearTimeout(t);
      }
      return;
    }

    let stop = false;
    const tick = setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - (progress.startedAt || Date.now())) / 1000)));
    }, 1000);

    const poll = async () => {
      try {
        const res = await api('GET', `/api/reports/${progress.id}/ks`);
        if (stop) return;
        const ks = res.ks || '';
        setProgress((p) => (p && p.id === progress.id ? { ...p, ks } : p));
        if (!['waiting', 'sending'].includes(ks)) {
          if (ks === 'sent' || ks === 'manual') toast('✅ Approval sent to customer!', 'success');
          else if (ks === 'serial') toast('📷 Draft machine — please upload serial number', 'warning');
          else if (ks === 'failed') toast('Transferred to Admin to finish', 'warning');
          reload(true);
        }
      } catch (e) {}
    };
    const iv = setInterval(poll, 1800);
    poll();
    return () => { stop = true; clearInterval(iv); clearInterval(tick); };
  }, [progress?.id, progress?.ks, progress?.startedAt, api, reload, toast]);

  const clearForm = () => {
    clearDraftLocal();
    setCn(''); setCp(''); setCid(''); setCa(''); setCt('Service'); setSvc(false);
    setQty({}); setFoc({}); setOther(''); setDisc(''); setNotes(''); setPm('Cash');
    setBillImg(''); setPayImg(''); setGeo(null);
  };

  const stockRows = ledger(alloc, reps, techs, items, date, me.id, true);
  const chosenLines = svc ? [] : items.filter((i) => num(qty[i.id]) > 0).map((i) => ({
    itemId: i.id, name: i.name, price: foc[i.id] ? 0 : i.price, foc: !!foc[i.id], qty: Math.floor(num(qty[i.id]))
  }));
  const spareMatches = items.filter((i) => !qty[i.id] && (!itemQ.trim() || (i.name + ' ' + (i.partCode || '')).toLowerCase().includes(itemQ.toLowerCase())));
  const subtotal = chosenLines.reduce((s, l) => s + l.qty * l.price, 0) + Math.max(0, num(other));
  const discount = Math.min(Math.max(0, num(disc)), subtotal);
  const total = subtotal - discount;
  const isFree = subtotal === 0 && (chosenLines.length > 0 || svc);

  const openPicker = (kind, mode, id = '') => {
    targetRef.current = { kind, id };
    const el = mode === 'cam' ? camRef.current : galRef.current;
    if (el) { el.value = ''; el.click(); }
  };

  const onPickFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await shrinkImage(f);
      const { kind, id } = targetRef.current;
      if (kind === 'bill') setBillImg(dataUrl);
      else if (kind === 'pay') setPayImg(dataUrl);
      else if (kind === 'sphoto' || kind === 'wphoto') {
        setSrForm((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [kind]: dataUrl } }));
      }
      toast('Photo attached & compressed', 'success');
    } catch (err) { toast(err.message, 'error'); }
  };

  const getGpsNow = async () => {
    const g = await captureGeo();
    if (g) { setGeo(g); toast(`GPS attached (±${g.acc}m)`, 'success'); }
    else toast('GPS permission denied or unavailable', 'error');
  };

  const shareCaseWa = (r) => {
    const tx = `Case ID: ${r.caseId} (${r.type})\nCustomer: ${r.customer}\nPhone: ${r.phone || '-'}\nAddress: ${r.address || '-'}\nItems: ${linesTxt(r)}\nTotal: ${R(pay(r))} (${r.payMode || 'Cash'})`;
    window.open(`https://wa.me/?text=${encodeURIComponent(tx)}`, '_blank');
  };

  const submitCase = async () => {
    if (!online) return toast('Offline! Draft is saved — submit when internet returns.', 'error');
    if (!cn.trim()) return toast('Enter customer name', 'error');
    if (!cid.trim()) return toast('Enter Case ID', 'error');
    if (!chosenLines.length && !num(other) && !svc) return toast('Add at least one spare or service charge', 'error');
    if (!isFree && !billImg) return toast('Upload the bill photo', 'error');
    if (!isFree && pm === 'PhonePe' && !payImg) return toast('Upload the PhonePe payment photo', 'error');

    const snapshot = {
      customer: cn.trim(), phone: cp.trim(), address: ca.trim(), type: ct, caseId: cid.trim(),
      lines: chosenLines, other: Math.max(0, num(other)), subtotal, discount, dstatus: discount ? 'pending' : 'none',
      payMode: !isFree && pm === 'PhonePe' ? 'PhonePe' : 'Cash'
    };

    setBusy(true);
    try {
      const finalGeo = geo && Date.now() - geo.ts < 180000 ? geo : await captureGeo();
      const res = await api('POST', '/api/reports', {
        date, customer: snapshot.customer, phone: snapshot.phone, address: snapshot.address, type: ct, caseId: snapshot.caseId,
        lines: chosenLines.map((l) => ({ itemId: l.itemId, qty: l.qty, foc: l.foc })),
        other: snapshot.other, discount, serviceOnly: svc, notes: notes.trim(),
        payMode: snapshot.payMode,
        billPhoto: billImg, payPhoto: !isFree && pm === 'PhonePe' ? payImg : '', geo: finalGeo
      });
      clearForm();
      toast('Case submitted!', 'success');
      if (res?.id && ct !== 'Installation' && !/offline/i.test(snapshot.caseId)) {
        const initKs = res.ks || (discount > 0 ? 'discount' : 'waiting');
        setElapsed(0);
        setProgress({ id: res.id, ks: initKs, rec: snapshot, startedAt: Date.now() });
      }
      reload(true);
    } catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const sendSerial = async (r, mode) => {
    const f = srForm[r.id] || {};
    const serialNo = String(f.no || '').trim().toUpperCase();
    const photo = mode === 'warranty' ? f.wphoto : f.sphoto;
    if (!serialNo) return toast('Enter the serial number', 'error');
    if (mode === 'warranty' && (!f.inst || !f.pur || !f.code)) {
      return toast('Enter installation date, purchase date, and product code', 'error');
    }
    if (!photo) return toast(`Attach the ${mode === 'warranty' ? 'warranty card' : 'serial number'} photo`, 'error');

    setSrBusy(r.id);
    try {
      await api('POST', `/api/reports/${r.id}/serial`, {
        mode,
        serialNo,
        inst: f.inst || '',
        pur: f.pur || '',
        code: String(f.code || '').trim().toUpperCase(),
        photo
      });
      setSrForm((prev) => { const n = { ...prev }; delete n[r.id]; return n; });
      toast('Sent to Kent Robot! It will verify immediately.', 'success');
      await reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSrBusy('');
    }
  };

  const myToday = reps.filter((r) => r.techId === me.id && r.date === date).sort((a, b) => b.ts - a.ts);
  const myTodayCash = myToday.filter((r) => r.payMode !== 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const myTodayPP = myToday.filter((r) => r.payMode === 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const serialWaits = reps.filter((r) => r.techId === me.id && r.serialWait);
  const hasDraft = !!(cn || cid || cp || ca || notes || other || disc || Object.keys(qty).length);

  return (
    <div className="space-y-5">
      <input ref={camRef} type="file" accept="image/*" capture="environment" onChange={onPickFile} className="hidden" />
      <input ref={galRef} type="file" accept="image/*" onChange={onPickFile} className="hidden" />

      {/* Technician Welcome & Today's Summary Hero */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-5 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              {online ? 'Connected · Auto-Sync Active' : 'Offline Mode · Drafts Saved'}
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold tracking-tight">Hello, {me.name}</h2>
            <p className="text-xs text-slate-300 mt-0.5">{date} · {myToday.length} case(s) logged today</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center w-full sm:w-auto">
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Cash</div>
              <div className="text-sm font-extrabold tabular-nums">{R(myTodayCash)}</div>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] font-bold uppercase text-sky-300">PhonePe</div>
              <div className="text-sm font-extrabold tabular-nums">{R(myTodayPP)}</div>
            </div>
            <div className="rounded-xl border border-white/20 bg-white/15 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] font-bold uppercase text-white/80">Total</div>
              <div className="text-sm font-extrabold tabular-nums">{R(myTodayCash + myTodayPP)}</div>
            </div>
          </div>
        </div>
      </div>

      {!online && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <WifiOff className="h-5 w-5 shrink-0" />
          <div><b>Offline Mode:</b> Your form draft is auto-saved on this phone. Submit when internet returns.</div>
        </div>
      )}

      {/* Draft Machines Waiting for Serial Number / Warranty Card */}
      {serialWaits.length > 0 && (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader
            icon={FileCheck2}
            title={`Draft Machine – Serial / Warranty Needed (${serialWaits.length})`}
            subtitle="Kent Portal shows Draft status. Send the serial number + photo (or warranty card) so the robot can finish approval."
          />
          <CardContent className="space-y-4">
            {serialWaits.map((r) => {
              const w = r.serialWait || {};
              const alreadySent = w.sent > w.ts;
              const needCard = w.need === 'warranty';
              const f = srForm[r.id] || {};
              const patch = (k, v) => setSrForm((p) => ({ ...p, [r.id]: { ...(p[r.id] || {}), [k]: v } }));
              return (
                <div key={r.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-slate-900 dark:text-white">{r.customer} · <Badge>Case {r.caseId}</Badge></div>
                    <Badge variant="warning">{needCard ? 'Warranty Card Required' : 'Serial Number Needed'}</Badge>
                  </div>
                  {w.note && <p className="text-xs text-slate-600 dark:text-slate-400">Robot: {w.note}</p>}

                  {alreadySent ? (
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> Sent to the robot — checking Kent Portal now.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {!needCard && (
                        <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white">Option 1 – Serial Number</div>
                          <Input label="Serial Number *" placeholder="e.g. KR2309313014" value={f.no || ''} onChange={(e) => patch('no', e.target.value)} />
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" onClick={() => openPicker('sphoto', 'cam', r.id)}><Camera className="h-3.5 w-3.5" /> Take Photo</Button>
                            <Button size="sm" variant="outline" onClick={() => openPicker('sphoto', 'gal', r.id)}><ImageIcon className="h-3.5 w-3.5" /> Gallery</Button>
                          </div>
                          {f.sphoto && <img src={f.sphoto} alt="Serial" className="h-24 rounded-lg object-cover border border-slate-200" />}
                          <Button size="sm" variant="success" disabled={srBusy === r.id} onClick={() => sendSerial(r, 'serial')}>
                            <Send className="h-3.5 w-3.5" /> {srBusy === r.id ? 'Sending…' : 'Send Serial Number'}
                          </Button>
                        </div>
                      )}

                      <div className="space-y-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-3">
                        <div className="text-xs font-extrabold text-amber-700 dark:text-amber-400">
                          {needCard ? 'Kent did not find serial — Send Warranty Card' : 'Option 2 – Warranty Card (if serial not found)'}
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Input label="Installation Date (dd/mm/yyyy) *" placeholder="dd/mm/yyyy" maxLength={10} value={f.inst || ''} onChange={(e) => patch('inst', fmtDmy(e.target.value))} />
                          <Input label="Purchase Date (dd/mm/yyyy) *" placeholder="dd/mm/yyyy" maxLength={10} value={f.pur || ''} onChange={(e) => patch('pur', fmtDmy(e.target.value))} />
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Input label="Product Code *" placeholder="e.g. 111199B" value={f.code || ''} onChange={(e) => patch('code', e.target.value)} />
                          <Input label="Serial Number (from card) *" placeholder="e.g. KR2309313014" value={f.no || ''} onChange={(e) => patch('no', e.target.value)} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="secondary" onClick={() => openPicker('wphoto', 'cam', r.id)}><Camera className="h-3.5 w-3.5" /> Photo of Card</Button>
                          <Button size="sm" variant="outline" onClick={() => openPicker('wphoto', 'gal', r.id)}><ImageIcon className="h-3.5 w-3.5" /> Gallery</Button>
                        </div>
                        {f.wphoto && <img src={f.wphoto} alt="Warranty" className="h-24 rounded-lg object-cover border border-slate-200" />}
                        <Button size="sm" variant="success" disabled={srBusy === r.id} onClick={() => sendSerial(r, 'warranty')}>
                          <Send className="h-3.5 w-3.5" /> {srBusy === r.id ? 'Sending…' : 'Send Warranty Card'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* My Stock (Collapsible) */}
      <Card className="overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setStockOpen((o) => !o)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setStockOpen((o) => !o)}
          className="cursor-pointer select-none hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
        >
          <CardHeader
            icon={Package}
            title={`My Stock (${me.name})`}
            subtitle={`${stockRows.length} item(s) · Total left: ${stockRows.reduce((s, r) => s + r.open + r.given - r.sold, 0)} · Click to ${stockOpen ? 'hide' : 'view all'}`}
            action={
              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
                <button
                  type="button"
                  onClick={() => setStockOpen((o) => !o)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {stockOpen ? 'Hide' : 'Show'}
                  <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${stockOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>
            }
          />
        </div>
        <AnimatePresence initial={false}>
          {stockOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
                <div className="relative max-w-xs">
                  <input
                    placeholder="Filter spare name…"
                    value={stockQ}
                    onChange={(e) => { setStockQ(e.target.value); setStockPg(1); }}
                    className="h-8 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 text-xs"
                  />
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                </div>
              </div>
              {(() => {
                const vis = stockQ.trim() ? stockRows.filter((r) => r.n.toLowerCase().includes(stockQ.toLowerCase())) : stockRows;
                const sTot = Math.max(1, Math.ceil(vis.length / 12));
                const sSafe = Math.min(stockPg, sTot);
                const sSlice = vis.slice((sSafe - 1) * 12, sSafe * 12);
                return (
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-bold uppercase text-slate-500">
                          <th className="px-4 py-2.5 text-left">Spare / Item</th>
                          <th className="px-3 py-2.5 text-right">Open</th>
                          <th className="px-3 py-2.5 text-right">Given</th>
                          <th className="px-3 py-2.5 text-right">Sold</th>
                          <th className="px-4 py-2.5 text-right">Left</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {sSlice.length ? sSlice.map((r) => {
                          const left = r.open + r.given - r.sold;
                          return (
                            <tr key={r.i}>
                              <td className="px-4 py-2.5 font-medium">{r.n}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{r.open}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600">{r.given}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{r.sold}</td>
                              <td className={`px-4 py-2.5 text-right tabular-nums font-extrabold ${left <= 2 ? 'text-rose-600' : ''}`}>{left}</td>
                            </tr>
                          );
                        }) : <tr><td colSpan={5} className="px-4 py-5 text-center text-slate-500">No matching stock items.</td></tr>}
                      </tbody>
                    </table>
                    {vis.length > 12 && (
                      <div className="p-3 border-t border-slate-100 dark:border-slate-800">
                        <Pagination page={sSafe} totalPages={sTot} total={vis.length} limit={12} onPage={setStockPg} />
                      </div>
                    )}
                  </CardContent>
                );
              })()}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {/* New Case / Sale Form */}
      <Card>
        <CardHeader
          icon={PlusCircle}
          title="New Service Case / Sale"
          subtitle={hasDraft ? 'Draft auto-saved locally on this device' : 'Fill details & attach bill photo'}
          action={hasDraft && <Button size="sm" variant="ghost" onClick={clearForm}>Clear Draft</Button>}
        />
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Customer Name *" value={cn} onChange={(e) => setCn(e.target.value)} placeholder="Customer full name" />
            <Input label="Phone Number" type="tel" value={cp} onChange={(e) => setCp(e.target.value)} placeholder="10-digit mobile" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Case ID * (or 'offline call')" value={cid} onChange={(e) => setCid(e.target.value)} />
            <Select label="Case Type" value={ct} onChange={(e) => setCt(e.target.value)}>
              <option value="Service">Service</option>
              <option value="Installation">Installation</option>
            </Select>
          </div>
          <Input label="Address / Area" value={ca} onChange={(e) => setCa(e.target.value)} />

          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" variant="secondary" onClick={getGpsNow}>
              <MapPin className="h-3.5 w-3.5 text-emerald-600" /> {geo ? 'Update GPS' : 'Attach GPS Location'}
            </Button>
            <span className="text-xs text-slate-500">
              {geo ? `✓ GPS ready (${geo.lat}, ${geo.lng} · ±${geo.acc}m)` : 'Will auto-attach GPS on submit'}
            </span>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input type="checkbox" checked={svc} onChange={(e) => setSvc(e.target.checked)} className="h-4 w-4 accent-blue-600" />
            Service only (no spare parts used)
          </label>

          {!svc && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="relative">
                <Input placeholder="Search spare part by name or code…" value={itemQ} onChange={(e) => setItemQ(e.target.value)} className="pl-9" />
                <Search className="pointer-events-none absolute left-3 top-3.5 sm:top-3 h-4 w-4 text-slate-400" />
              </div>

              <Select
                aria-label="Spares list"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) {
                    setQty((q) => ({ ...q, [id]: 1 }));
                    setItemQ('');
                  }
                }}
              >
                <option value="">
                  {spareMatches.length ? `Spares list (${spareMatches.length}) — tap to add` : 'No spare matches the search'}
                </option>
                {spareMatches.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}{i.partCode ? ` (${i.partCode})` : ''} – {R(i.price)} [Stock: {remOf(alloc, reps, techs, items, date, me.id, i.id)}]
                  </option>
                ))}
              </Select>

              {chosenLines.length > 0 && (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  {chosenLines.map((l) => (
                    <div key={l.itemId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                      <div>
                        <div className="font-semibold">{l.name}</div>
                        <div className="text-xs text-slate-500">In stock: {remOf(alloc, reps, techs, items, date, me.id, l.itemId)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer">
                          <input type="checkbox" checked={!!foc[l.itemId]} onChange={(e) => setFoc((f) => ({ ...f, [l.itemId]: e.target.checked }))} className="accent-blue-600" /> FOC
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={qty[l.itemId]}
                          onChange={(e) => setQty((q) => ({ ...q, [l.itemId]: Math.max(1, Math.floor(num(e.target.value))) }))}
                          className="h-8 w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-center text-sm"
                        />
                        <Button size="sm" variant="danger" onClick={() => setQty((q) => { const n = { ...q }; delete n[l.itemId]; return n; })}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Service / Other Charge (₹)" type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} />
            <Input label="Discount (₹) – Admin Approval" type="number" min={0} value={disc} onChange={(e) => setDisc(e.target.value)} />
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-sm space-y-1">
            <div className="flex justify-between text-slate-500"><span>Subtotal</span><span>{R(subtotal)}</span></div>
            {discount > 0 && <div className="flex justify-between text-amber-600"><span>Discount (pending)</span><span>- {R(discount)}</span></div>}
            <div className="flex justify-between text-base font-extrabold text-slate-900 dark:text-white pt-1 border-t border-slate-200 dark:border-slate-800">
              <span>TOTAL TO COLLECT</span><span>{R(total)}</span>
            </div>
          </div>

          <Textarea label="Remarks (optional – goes into Kent Solution Remark)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Filter changed, customer informed" />

          <Select label="Payment Mode" value={pm} onChange={(e) => setPm(e.target.value)}>
            <option value="Cash">Cash</option>
            <option value="PhonePe">PhonePe</option>
          </Select>

          {!isFree ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-400">Bill Photo *</div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openPicker('bill', 'cam')}><Camera className="h-3.5 w-3.5" /> Camera</Button>
                  <Button size="sm" variant="outline" onClick={() => openPicker('bill', 'gal')}><ImageIcon className="h-3.5 w-3.5" /> Gallery</Button>
                </div>
                {billImg && <img src={billImg} alt="Bill" className="mt-2 h-28 rounded-lg object-cover border border-slate-200" />}
              </div>

              {pm === 'PhonePe' && (
                <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-400">PhonePe Screenshot *</div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => openPicker('pay', 'cam')}><Camera className="h-3.5 w-3.5" /> Camera</Button>
                    <Button size="sm" variant="outline" onClick={() => openPicker('pay', 'gal')}><ImageIcon className="h-3.5 w-3.5" /> Gallery</Button>
                  </div>
                  {payImg && <img src={payImg} alt="PhonePe" className="mt-2 h-28 rounded-lg object-cover border border-slate-200" />}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Free / FOC service — no bill photo required.
            </div>
          )}

          <Button size="lg" className="w-full" onClick={submitCase} disabled={busy}>
            <Send className="h-4 w-4" /> {busy ? 'Uploading & Saving…' : 'Submit Case to Admin & Kent Robot'}
          </Button>
        </CardContent>
      </Card>

      {/* My Cases Today */}
      {(() => {
        const cTot = Math.max(1, Math.ceil(myToday.length / 10));
        const cSafe = Math.min(casesPg, cTot);
        const cSlice = myToday.slice((cSafe - 1) * 10, cSafe * 10);
        return (
          <Card>
            <CardHeader icon={Clock} title={`My Cases on ${date} (${myToday.length})`} subtitle={`${myToday.length} ${myToday.length === 1 ? 'case' : 'cases'} submitted`} />
            <CardContent className="py-1 divide-y divide-slate-100 dark:divide-slate-800">
              {cSlice.length ? cSlice.map((r) => {
                const km = r.ks ? KS_META[r.ks] : null;
                return (
                  <div key={r.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-bold text-sm">
                        <span>{r.customer}</span>
                        <Badge>Case {r.caseId}</Badge>
                        {km && <Badge variant={km.variant}><Bot className="h-3 w-3 mr-1 inline" />{km.label}</Badge>}
                      </div>
                      <div className="text-xs text-slate-500">{linesTxt(r)} · {r.payMode || 'Cash'}</div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="primary" onClick={() => { downloadCaseReceiptPdf(r); toast('Receipt PDF downloaded', 'success'); }}><FileDown className="h-3.5 w-3.5" /> Receipt PDF</Button>
                        <Button size="sm" variant="success" onClick={() => shareCaseWa(r)}><MessageCircle className="h-3.5 w-3.5" /> Share WhatsApp</Button>
                      </div>
                    </div>
                    <div className="font-extrabold tabular-nums">{R(pay(r))}</div>
                  </div>
                );
              }) : <p className="py-5 text-center text-sm text-slate-500">Nothing uploaded on {date}.</p>}
              {myToday.length > 10 && (
                <div className="py-3"><Pagination page={cSafe} totalPages={cTot} total={myToday.length} limit={10} onPage={setCasesPg} /></div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      {/* Live Kent Robot Progress Modal */}
      <Modal
        open={!!progress}
        onClose={() => setProgress(null)}
        title={['waiting', 'sending'].includes(progress?.ks) ? 'Sending for Approval…' : 'Kent Portal Approval Status'}
      >
        {progress && (
          <div className="text-center space-y-4 py-3">
            {['waiting', 'sending'].includes(progress.ks) ? (
              <>
                <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/60">
                  <Loader2 className="h-10 w-10 animate-spin text-blue-600 dark:text-blue-400" />
                </div>
                <div className="space-y-1">
                  <div className="font-extrabold text-base text-slate-900 dark:text-white">
                    {progress.ks === 'sending' ? 'Sending approval… please wait' : 'Waiting – sending approval… please wait'}
                  </div>
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Case {progress.rec.caseId} · {progress.rec.customer} {elapsed > 0 ? `· ${elapsed}s` : ''}
                  </div>
                </div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Robot is adding spares in Kent Portal and sending approval to the customer. This popup will close automatically once sent.
                </p>
                <div className="pt-1">
                  <Button variant="outline" size="sm" onClick={() => setProgress(null)}>← Back (runs in background)</Button>
                </div>
              </>
            ) : progress.ks === 'sent' || progress.ks === 'manual' ? (
              <>
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/60">
                  <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                </div>
                <div className="font-extrabold text-base text-emerald-700 dark:text-emerald-400">Approval Sent!</div>
                <p className="text-xs text-slate-500">
                  Customer approval sent for Case <b>{progress.rec.caseId}</b>. Closing automatically…
                </p>
              </>
            ) : progress.ks === 'discount' ? (
              <>
                <AlertTriangle className="h-11 w-11 mx-auto text-amber-500" />
                <div className="font-bold text-base text-amber-700 dark:text-amber-400">Discount Sent to Admin</div>
                <p className="text-xs text-slate-500">Waiting for admin to approve the discount. Once approved, approval will be sent automatically.</p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <Button variant="success" onClick={() => shareCaseWa(progress.rec)}>
                    <MessageCircle className="h-4 w-4" /> Share to WhatsApp
                  </Button>
                  <Button variant="outline" onClick={() => setProgress(null)}>Close</Button>
                </div>
              </>
            ) : progress.ks === 'serial' ? (
              <>
                <FileCheck2 className="h-11 w-11 mx-auto text-amber-500" />
                <div className="font-bold text-base text-amber-700 dark:text-amber-400">Draft Machine – Serial Number Needed</div>
                <p className="text-xs text-slate-500">Opening the Serial Number / Warranty Card box at the top…</p>
              </>
            ) : (
              <>
                <Bot className="h-11 w-11 mx-auto text-slate-400" />
                <div className="font-bold text-base text-slate-900 dark:text-white">
                  {progress.ks === 'failed' ? 'Transferred to Admin' : 'Sent to Admin (Robot Offline)'}
                </div>
                <p className="text-xs text-slate-500">
                  {progress.ks === 'failed'
                    ? 'Admin will finish this case in Kent Portal. Closing…'
                    : 'Robot PC is currently offline — Admin will send the approval.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <Button variant="success" onClick={() => shareCaseWa(progress.rec)}>
                    <MessageCircle className="h-4 w-4" /> Share to WhatsApp
                  </Button>
                  <Button variant="outline" onClick={() => setProgress(null)}>Close</Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
