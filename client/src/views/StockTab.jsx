import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle, Users, Package, CalendarDays, Plus, Trash2, Check, Palmtree, X, Search, Printer, FileDown, ChevronDown
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Select, Pagination } from '@/components/ui';
import { ledger, remOf, R, num, pad, repData } from '@/lib/utils';
import { downloadDayEndPdf } from '@/lib/pdf';

export default function StockTab({ state, date, setDate, adminOn, api, reload, toast }) {
  const { items, technicians: techs, allocations: alloc, reports: reps, attendance: att, lowStock, mailQuota, settings } = state;
  const [selTech, setSelTech] = useState(techs[0]?.id || '');
  const [lowOpen, setLowOpen] = useState(false);
  const [lowPg, setLowPg] = useState(1);
  const [stockOpen, setStockOpen] = useState(false);
  const [stockPg, setStockPg] = useState(1);
  const [stockLim, setStockLim] = useState(15);
  const [ledgerQ, setLedgerQ] = useState('');
  const [giveSearch, setGiveSearch] = useState('');
  const [pickItem, setPickItem] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [giveMap, setGiveMap] = useState({});
  const [busy, setBusy] = useState(false);

  const g = techs.find((t) => t.id === selTech) || null;
  const totalRem = (t) => ledger(alloc, reps, techs, items, date, t.id, true).reduce((s, r) => s + r.open + r.given - r.sold, 0);
  const allRows = g ? ledger(alloc, reps, techs, items, date, g.id, true) : [];
  const rows = ledgerQ.trim() ? allRows.filter((r) => r.n.toLowerCase().includes(ledgerQ.toLowerCase())) : allRows;
  const stockTotalPages = Math.max(1, Math.ceil(rows.length / stockLim));
  const safeStockPg = Math.min(stockPg, stockTotalPages);
  const pagedRows = rows.slice((safeStockPg - 1) * stockLim, safeStockPg * stockLim);
  const lowTotalPages = Math.max(1, Math.ceil(lowStock.length / 10));
  const safeLowPg = Math.min(lowPg, lowTotalPages);
  const pagedLow = lowStock.slice((safeLowPg - 1) * 10, safeLowPg * 10);

  const filteredItems = items.filter((i) => {
    if (giveMap[i.id] > 0) return false;
    const q = giveSearch.trim().toLowerCase();
    if (!q) return true;
    return (i.name + ' ' + (i.partCode || '')).toLowerCase().includes(q);
  });

  const addGiveItem = (id, q) => {
    const qty = Math.max(1, Math.floor(num(q)));
    if (!id) return toast('Select an item first', 'error');
    setGiveMap((m) => ({ ...m, [id]: (m[id] || 0) + qty }));
    setPickItem('');
    setPickQty('1');
    setGiveSearch('');
  };

  const submitGive = async () => {
    if (!g) return;
    const entries = Object.entries(giveMap).filter(([, q]) => q > 0);
    if (!entries.length) return toast('Add at least one item to give', 'error');
    setBusy(true);
    try {
      for (const [itemId, qty] of entries) {
        await api('POST', '/api/allocations', { techId: g.id, itemId, qty, date });
      }
      setGiveMap({});
      toast(`Stock given to ${g.name}`, 'success');
      await reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const markAttendance = async (status) => {
    if (!g) return;
    try {
      await api('POST', '/api/attendance', { techId: g.id, date, status });
      toast(status === 'working' ? `Marked Working (${date})` : status === 'leave' ? `Marked Leave (${date})` : `Cleared (${date})`, 'success');
      await reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  // Attendance calendar data
  const mo = date.slice(0, 7);
  const [Y, M] = mo.split('-').map(Number);
  const daysInMo = new Date(Y, M, 0).getDate();
  const firstDow = new Date(Y, M - 1, 1).getDay();
  const techAtt = g ? att.filter((a) => a.techId === g.id) : [];
  const attMap = Object.fromEntries(techAtt.map((a) => [a.date, a.status]));
  const onDay = attMap[date] || '';
  const workedMo = techAtt.filter((a) => a.date.startsWith(mo) && a.status === 'working').length;
  const leaveMo = techAtt.filter((a) => a.date.startsWith(mo) && a.status === 'leave').length;

  const resetOpening = async () => {
    const typed = window.prompt('Set OPENING stock to 0 from ' + date + ' for every technician and spare.\nToday\'s gives and sales are kept. No cases or bills are deleted.\n\nType RESET to continue:', '');
    if (typed === null) return;
    try {
      const res = await api('POST', '/api/stock/reset-opening', { date, confirm: typed.trim() });
      toast('Opening set to 0 (' + res.corrected + ' item(s) corrected)', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const clearAllGives = async () => {
    const typed = window.prompt('This deletes ALL stock-given records for every technician.\nCases, customers and spare items are NOT deleted.\n\nType CLEAR to continue:', '');
    if (typed === null) return;
    try {
      const res = await api('POST', '/api/allocations/clear', { confirm: typed.trim() });
      toast('Cleared ' + res.cleared + ' stock-given record(s)', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      {adminOn && (
        <div className="flex justify-end gap-2 flex-wrap">
          <Button size="sm" variant="outline" onClick={resetOpening}>Set opening to 0 for {date}</Button>
          <Button size="sm" variant="danger" onClick={clearAllGives}>Clear all stock-given records</Button>
        </div>
      )}
      {/* Low Stock Alert Card (Collapsible) */}
      {lowStock.length > 0 && (
        <Card className="border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 overflow-hidden">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setLowOpen((o) => !o)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setLowOpen((o) => !o)}
            className="cursor-pointer select-none hover:bg-rose-100/40 dark:hover:bg-rose-950/40 transition-colors"
          >
            <CardHeader
              icon={AlertTriangle}
              title={`Low Stock Alert (${lowStock.length})`}
              subtitle={`Items at or below ≤ ${settings?.lowStockThreshold ?? 2}${mailQuota ? ` · Brevo today: ${mailQuota.used}/${mailQuota.limit}` : ''} · Click to ${lowOpen ? 'hide' : 'view all'}`}
              action={
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white/80 dark:bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {lowOpen ? 'Hide' : 'Show'}
                  <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${lowOpen ? 'rotate-180' : ''}`} />
                </span>
              }
            />
          </div>
          <AnimatePresence initial={false}>
            {lowOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22 }}
                className="overflow-hidden"
              >
                <CardContent className="p-0 overflow-x-auto border-t border-rose-200/60 dark:border-rose-900/40">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-rose-200/60 dark:border-rose-900/50 text-left text-xs uppercase tracking-wider text-rose-700 dark:text-rose-300">
                        <th className="px-5 py-2.5">Technician</th>
                        <th className="px-5 py-2.5">Spare / Item</th>
                        <th className="px-5 py-2.5 text-right">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100 dark:divide-rose-900/30">
                      {pagedLow.map((x) => (
                        <tr key={x.techId + x.itemId}>
                          <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-white">{x.techName}</td>
                          <td className="px-5 py-2.5 text-slate-700 dark:text-slate-300">{x.itemName}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums"><Badge variant="solidDanger">{x.remaining}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {lowStock.length > 10 && (
                    <div className="p-3 border-t border-rose-200/60 dark:border-rose-900/40">
                      <Pagination page={safeLowPg} totalPages={lowTotalPages} total={lowStock.length} limit={10} onPage={setLowPg} />
                    </div>
                  )}
                </CardContent>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      )}

      {/* Date & Technician Selector */}
      <Card>
        <CardHeader
          icon={Users}
          title="Technicians & Stock Date"
          subtitle="Select a technician to inspect stock, attendance, or issue spares"
          action={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-medium text-slate-900 dark:text-white" />}
        />
        <CardContent>
          {techs.length ? (
            <div className="flex flex-wrap gap-2">
              {techs.map((t) => {
                const active = selTech === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSelTech(t.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all cursor-pointer border ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white border-transparent shadow-md shadow-blue-600/20'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    <span>{t.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                      {totalRem(t)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500">Create technicians in the Setup tab first.</p>
          )}
        </CardContent>
      </Card>

      {g && (
        <>
          {/* Stock Ledger (Collapsible) */}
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
                title={`${g.name} (${g.id}) – Stock Ledger`}
                subtitle={`Snapshot for ${date} · ${allRows.length} item(s) · Total remaining: ${totalRem(g)} · Click to ${stockOpen ? 'hide' : 'view all'}`}
                action={
                  <div className="flex items-center gap-2 no-print" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        downloadDayEndPdf({ tech: g, date, stockRows: allRows, periodData: repData(reps, g.id, date, date), attendance: onDay });
                        toast(`Day-End PDF downloaded for ${g.name}`, 'success');
                      }}
                    >
                      <FileDown className="h-3.5 w-3.5" /> Day-End PDF
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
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
                  <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 no-print">
                    <div className="relative max-w-xs">
                      <input
                        placeholder="Filter spare name…"
                        value={ledgerQ}
                        onChange={(e) => { setLedgerQ(e.target.value); setStockPg(1); }}
                        className="h-9 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 text-xs"
                      />
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-bold uppercase tracking-wider text-slate-500">
                          <th className="px-5 py-3 text-left">Spare / Item</th>
                          <th className="px-4 py-3 text-right">Opening</th>
                          <th className="px-4 py-3 text-right">Given</th>
                          <th className="px-4 py-3 text-right">Sold</th>
                          <th className="px-5 py-3 text-right">Remaining</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {pagedRows.length ? pagedRows.map((r) => {
                          const left = r.open + r.given - r.sold;
                          return (
                            <tr key={r.i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                              <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{r.n}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">{r.open}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">{r.given ? `+${r.given}` : 0}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">{r.sold}</td>
                              <td className="px-5 py-3 text-right tabular-nums">
                                <span className={`font-extrabold ${left <= (settings?.lowStockThreshold ?? 2) ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                                  {left}
                                </span>
                              </td>
                            </tr>
                          );
                        }) : (
                          <tr><td colSpan={5} className="px-5 py-6 text-center text-slate-500">No items match your filter.</td></tr>
                        )}
                      </tbody>
                    </table>
                    {rows.length > stockLim && (
                      <div className="p-3 border-t border-slate-100 dark:border-slate-800 no-print">
                        <Pagination page={safeStockPg} totalPages={stockTotalPages} total={rows.length} limit={stockLim} limits={[10, 15, 30, 50]} onPage={setStockPg} onLimit={(l) => { setStockLim(l); setStockPg(1); }} />
                      </div>
                    )}
                  </CardContent>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Give Stock Card (Admin Only) */}
            {adminOn && (
              <Card>
                <CardHeader icon={Plus} title={`Give Stock to ${g.name}`} subtitle={`Will record for ${date}`} />
                <CardContent className="space-y-4">
                  <div className="relative">
                    <Input
                      placeholder="Search spare name or part code…"
                      value={giveSearch}
                      onChange={(e) => setGiveSearch(e.target.value)}
                      className="pl-9"
                    />
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  </div>
                  {giveSearch.trim() && (
                    <div className="flex flex-wrap gap-1.5">
                      {filteredItems.slice(0, 6).map((i) => (
                        <button
                          key={i.id}
                          onClick={() => addGiveItem(i.id, 1)}
                          className="rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                        >
                          + {i.name} ({R(i.price)})
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="w-full sm:flex-1 min-w-0">
                      <Select value={pickItem} onChange={(e) => setPickItem(e.target.value)}>
                        <option value="">▼ Select spare item…</option>
                        {items.filter((i) => !giveMap[i.id]).map((i) => (
                          <option key={i.id} value={i.id}>{i.name} {i.partCode ? `(${i.partCode})` : ''} – {R(i.price)}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        value={pickQty}
                        onChange={(e) => setPickQty(e.target.value)}
                        className="h-11 sm:h-10 w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-base sm:text-sm text-slate-900 dark:text-white"
                      />
                      <Button variant="secondary" className="flex-1 sm:flex-none h-11 sm:h-10" onClick={() => addGiveItem(pickItem, pickQty)}>+ Add</Button>
                    </div>
                  </div>

                  {Object.keys(giveMap).length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {Object.entries(giveMap).map(([id, qty]) => {
                        const it = items.find((x) => x.id === id);
                        if (!it) return null;
                        return (
                          <div key={id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">{it.name}</div>
                              <div className="text-xs text-slate-500">Current stock: {remOf(alloc, reps, techs, items, date, g.id, it.id)}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                value={qty}
                                onChange={(e) => setGiveMap((m) => ({ ...m, [id]: Math.max(1, Math.floor(num(e.target.value))) }))}
                                className="h-8 w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-center text-sm"
                              />
                              <Button size="sm" variant="danger" onClick={() => setGiveMap((m) => { const n = { ...m }; delete n[id]; return n; })}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <Button className="w-full" onClick={submitGive} disabled={busy || !Object.keys(giveMap).length}>
                    {busy ? 'Saving…' : 'Give Stock to Technician'}
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Attendance Calendar */}
            <Card>
              <CardHeader
                icon={CalendarDays}
                title={`Attendance – ${g.name}`}
                subtitle={`${mo}: ${workedMo} working · ${leaveMo} leave`}
              />
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 px-3 py-2.5 text-sm">
                  <span>
                    <b>{date}</b>:{' '}
                    {onDay === 'working' ? <Badge variant="success">Working</Badge> : onDay === 'leave' ? <Badge variant="danger">Leave</Badge> : <Badge>Not marked</Badge>}
                  </span>
                  {adminOn && (
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="success" onClick={() => markAttendance('working')}><Check className="h-3.5 w-3.5" /> Working</Button>
                      <Button size="sm" variant="danger" onClick={() => markAttendance('leave')}><Palmtree className="h-3.5 w-3.5" /> Leave</Button>
                      <Button size="sm" variant="outline" onClick={() => markAttendance('')}><X className="h-3.5 w-3.5" /></Button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
                    <div key={idx} className="text-[11px] font-bold text-slate-400 pb-1">{d}</div>
                  ))}
                  {Array.from({ length: firstDow }).map((_, idx) => <div key={'e' + idx} />)}
                  {Array.from({ length: daysInMo }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const ds = `${mo}-${pad(dayNum)}`;
                    const st = attMap[ds];
                    const isSel = ds === date;
                    return (
                      <button
                        key={ds}
                        onClick={() => setDate(ds)}
                        className={`h-9 rounded-lg text-xs font-bold transition cursor-pointer border ${
                          st === 'working'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : st === 'leave'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-blue-400'
                        } ${isSel ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
