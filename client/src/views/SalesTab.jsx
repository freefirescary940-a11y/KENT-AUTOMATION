import React, { useState } from 'react';
import {
  IndianRupee, Users, Trash2, Bell, Eye, CheckCircle2, XCircle, MapPin, FileImage, FileDown
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Pagination } from '@/components/ui';
import { pay, R, linesTxt, repData, pad, today } from '@/lib/utils';
import { fileUrl } from '@/lib/api';
import { downloadPeriodPdf, downloadCaseReceiptPdf } from '@/lib/pdf';

export default function SalesTab({ state, date, setDate, adminOn, token, api, reload, toast, onPreview, confirmDialog, openPhoto }) {
  const { technicians: techs, reports: reps } = state;
  const [selTech, setSelTech] = useState('');
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(date);
  const [pendPg, setPendPg] = useState(1);
  const [dayPg, setDayPg] = useState(1);

  const matchTech = (r) => !selTech || r.techId === selTech;
  const isNeed = (r) => !r.seen || r.dstatus === 'pending';
  const needCount = (tid) => reps.filter((r) => isNeed(r) && (!tid || r.techId === tid)).length;

  const pendingList = reps.filter((r) => isNeed(r) && matchTech(r)).sort((a, b) => b.ts - a.ts);
  const dayList = reps.filter((r) => r.date === date && matchTech(r)).sort((a, b) => b.ts - a.ts);

  // Day totals by tech
  const byTech = {};
  dayList.forEach((r) => {
    const b = byTech[r.techId] || (byTech[r.techId] = { n: r.techName, c: 0, cash: 0, pp: 0 });
    b.c++;
    if (r.payMode === 'PhonePe') b.pp += pay(r);
    else b.cash += pay(r);
  });
  const sumRows = Object.values(byTech);
  const totalCash = sumRows.reduce((s, b) => s + b.cash, 0);
  const totalPP = sumRows.reduce((s, b) => s + b.pp, 0);

  const periodData = repData(reps, selTech || '', from, to);
  const selTechName = techs.find((t) => t.id === selTech)?.name || '';

  const handleDownloadPeriodPdf = () => {
    try {
      downloadPeriodPdf({
        techName: selTechName || 'All Technicians',
        techId: selTech || '',
        from,
        to,
        data: periodData
      });
      toast('Period report PDF downloaded', 'success');
    } catch (e) {
      toast('PDF failed: ' + e.message, 'error');
    }
  };

  const handleReset = async () => {
    const who = selTech ? `${selTechName}'s` : "ALL technicians'";
    const ok = await confirmDialog({
      title: 'Reset Notifications & Photos?',
      message: `Delete ${who} bill & PhonePe photos and clear notifications?\n\nStock and sales totals will NOT change. Pending discounts stay.`,
      danger: true,
      confirmLabel: 'Reset & Delete Photos'
    });
    if (!ok) return;
    try {
      const r = await api('POST', '/api/notifications/reset', { techId: selTech || '' });
      toast(`Cleared ${r.count} report(s)`, 'success');
      await reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const handleDiscount = async (id, approve) => {
    try {
      await api('POST', `/api/reports/${id}/discount`, { approve });
      toast(approve ? 'Discount approved' : 'Discount rejected', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const handleSeen = async (id) => {
    try {
      await api('POST', `/api/reports/${id}/seen`);
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const ReportRow = ({ r }) => (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 py-3.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-900 dark:text-white">{r.techName}</span>
          <span className="text-slate-400">→</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200">{r.customer}</span>
          <Badge variant="primary">{r.type}</Badge>
          {r.caseId && <Badge>Case {r.caseId}</Badge>}
          {!r.seen && <Badge variant="solidDanger">NEW</Badge>}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{r.date} {r.phone && `· ${r.phone}`} {r.address && `· ${r.address}`}</div>
        <div className="text-sm text-slate-700 dark:text-slate-300">{linesTxt(r)}</div>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <Badge variant={r.payMode === 'PhonePe' ? 'primary' : 'success'}>{r.payMode || 'Cash'}</Badge>
          {r.dstatus && r.dstatus !== 'none' && (
            <Badge variant={r.dstatus === 'approved' ? 'success' : r.dstatus === 'rejected' ? 'danger' : 'warning'}>
              Discount {R(r.discount)} · {r.dstatus}
            </Badge>
          )}
          {r.billFile && (
            <button type="button" onClick={() => openPhoto(fileUrl(r.billFile, token), `Bill – ${r.customer} (${r.caseId})`)} className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              <FileImage className="h-3.5 w-3.5" /> Bill
            </button>
          )}
          {r.payFile && (
            <button type="button" onClick={() => openPhoto(fileUrl(r.payFile, token), `PhonePe – ${r.customer} (${r.caseId})`)} className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              <FileImage className="h-3.5 w-3.5" /> PhonePe
            </button>
          )}
          {r.geo && (
            <a href={`https://maps.google.com/?q=${r.geo.lat},${r.geo.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline">
              <MapPin className="h-3.5 w-3.5" /> GPS Map
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={() => onPreview(r.id)}><Eye className="h-3.5 w-3.5" /> Preview</Button>
          <Button size="sm" variant="secondary" onClick={() => { downloadCaseReceiptPdf(r); toast(`Downloaded Bill-${r.caseId || 'case'}.pdf`, 'success'); }}><FileDown className="h-3.5 w-3.5" /> PDF</Button>
          {adminOn && r.dstatus === 'pending' && (
            <>
              <Button size="sm" variant="success" onClick={() => handleDiscount(r.id, true)}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</Button>
              <Button size="sm" variant="danger" onClick={() => handleDiscount(r.id, false)}><XCircle className="h-3.5 w-3.5" /> Reject</Button>
            </>
          )}
          {adminOn && !r.seen && (
            <Button size="sm" variant="secondary" onClick={() => handleSeen(r.id)}>Mark Seen</Button>
          )}
        </div>
      </div>
      <div className="text-lg font-extrabold text-slate-900 dark:text-white shrink-0">{R(pay(r))}</div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Technician Filter & Reset */}
      <Card>
        <CardHeader
          icon={Users}
          title="Filter by Technician & Date"
          subtitle="Badge shows unseen reports or pending discounts"
          action={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-medium text-slate-900 dark:text-white" />}
        />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSelTech('')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all cursor-pointer border ${
                !selTech
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white border-transparent shadow-md shadow-blue-600/20'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
            >
              <span>All Technicians</span>
              {needCount('') > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{needCount('')}</span>}
            </button>
            {techs.map((t) => {
              const active = selTech === t.id;
              const c = needCount(t.id);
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
                  {c > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{c}</span>}
                </button>
              );
            })}
          </div>
          {adminOn && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="sm" variant="danger" onClick={handleReset}>
                <Trash2 className="h-3.5 w-3.5" /> Reset Notifications &amp; Photos
              </Button>
              <span className="text-xs text-slate-500 dark:text-slate-400">Clears notification list &amp; deletes old bill/PhonePe photos. Sales &amp; stock totals stay safe.</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending / Unseen Notifications */}
      {pendingList.length > 0 && (() => {
        const pTot = Math.max(1, Math.ceil(pendingList.length / 10));
        const pSafe = Math.min(pendPg, pTot);
        const pSlice = pendingList.slice((pSafe - 1) * 10, pSafe * 10);
        return (
          <Card className="border-amber-200 dark:border-amber-900/60">
            <CardHeader icon={Bell} title={`Needs Attention (${pendingList.length})`} subtitle="Unreviewed field reports or discount requests awaiting approval" />
            <CardContent className="py-1 space-y-2">
              {pSlice.map((r) => <ReportRow key={r.id} r={r} />)}
              {pendingList.length > 10 && (
                <div className="py-3"><Pagination page={pSafe} totalPages={pTot} total={pendingList.length} limit={10} onPage={setPendPg} /></div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      {/* Day Summary */}
      <Card>
        <CardHeader icon={IndianRupee} title={`Day Total – ${date}${selTechName ? ` (${selTechName})` : ''}`} subtitle={`${dayList.length} case(s)`} />
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-bold uppercase text-slate-500">
                <th className="px-5 py-3 text-left">Technician</th>
                <th className="px-4 py-3 text-right">Cash</th>
                <th className="px-4 py-3 text-right">PhonePe</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sumRows.length ? sumRows.map((b) => (
                <tr key={b.n}>
                  <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">{b.n} <span className="text-xs text-slate-400">({b.c})</span></td>
                  <td className="px-4 py-3 text-right">{R(b.cash)}</td>
                  <td className="px-4 py-3 text-right">{R(b.pp)}</td>
                  <td className="px-5 py-3 text-right font-bold">{R(b.cash + b.pp)}</td>
                </tr>
              )) : (
                <tr><td colSpan={4} className="px-5 py-6 text-center text-slate-500">No sales on {date}.</td></tr>
              )}
              <tr className="bg-slate-50 dark:bg-slate-800/50 font-extrabold">
                <td className="px-5 py-3">FINAL TOTAL ({dayList.length} cases)</td>
                <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400">{R(totalCash)}</td>
                <td className="px-4 py-3 text-right text-blue-600 dark:text-blue-400">{R(totalPP)}</td>
                <td className="px-5 py-3 text-right text-slate-900 dark:text-white">{R(totalCash + totalPP)}</td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Technician / All Period Report + PDF Export */}
      <Card>
        <CardHeader
          icon={IndianRupee}
          title={`${selTechName || 'All Technicians'} – Period Report`}
          subtitle={`${periodData.rows.length} case(s) · Cash ${R(periodData.cash)} · PhonePe ${R(periodData.pp)} · Total ${R(periodData.total)}`}
          action={
            <Button size="sm" variant="primary" onClick={handleDownloadPeriodPdf}>
              <FileDown className="h-3.5 w-3.5" /> Download PDF
            </Button>
          }
        />
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="grid grid-cols-2 gap-2.5 w-full sm:max-w-sm">
              <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                ['Today', () => { const t = today(); setFrom(t); setTo(t); }],
                ['Yesterday', () => { const d = new Date(Date.now() - 864e5); const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; setFrom(s); setTo(s); }],
                ['Last 7d', () => { const d = new Date(Date.now() - 6 * 864e5); setFrom(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`); setTo(today()); }],
                ['This Month', () => { const t = today(); setFrom(t.slice(0, 7) + '-01'); setTo(t); }]
              ].map(([lbl, fn]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={fn}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Cash ({periodData.cc})</div>
              <div className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">{R(periodData.cash)}</div>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">PhonePe ({periodData.pc})</div>
              <div className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-blue-700 dark:text-blue-300">{R(periodData.pp)}</div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total ({periodData.rows.length})</div>
              <div className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">{R(periodData.total)}</div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 text-xs uppercase text-slate-500">
                  <th className="px-4 py-2.5 text-left">Spare / Item Used</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {periodData.items.length ? periodData.items.map((b) => (
                  <tr key={b.n}><td className="px-4 py-2 font-medium">{b.n}</td><td className="px-4 py-2 text-right tabular-nums">{b.q}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{R(b.a)}</td></tr>
                )) : !periodData.other && (
                  <tr><td colSpan={3} className="px-4 py-4 text-center text-slate-500">No spares sold in this date range.</td></tr>
                )}
                {periodData.other > 0 && <tr><td colSpan={2} className="px-4 py-2 font-medium">Service / Other Charge</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{R(periodData.other)}</td></tr>}
                {periodData.disc > 0 && <tr><td colSpan={2} className="px-4 py-2 text-amber-600 font-medium">Approved Discounts</td><td className="px-4 py-2 text-right text-amber-600 font-semibold tabular-nums">- {R(periodData.disc)}</td></tr>}
                <tr className="bg-slate-50 dark:bg-slate-800/50 font-extrabold">
                  <td colSpan={2} className="px-4 py-2.5">
                    Cash: {R(periodData.cash)} ({periodData.cc}) + PhonePe: {R(periodData.pp)} ({periodData.pc})
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{R(periodData.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {periodData.foc && periodData.foc.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-900/40">
              <div className="text-xs font-bold uppercase text-slate-500 mb-1.5">FOC Spares Used (Free of Cost)</div>
              <div className="flex flex-wrap gap-2">
                {periodData.foc.map((b) => (
                  <Badge key={b.n} variant="primary">{b.n} × {b.q}</Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Day's Cases */}
      {(() => {
        const dTot = Math.max(1, Math.ceil(dayList.length / 10));
        const dSafe = Math.min(dayPg, dTot);
        const dSlice = dayList.slice((dSafe - 1) * 10, dSafe * 10);
        return (
          <Card>
            <CardHeader icon={IndianRupee} title={`Cases on ${date} (${dayList.length})`} subtitle={`${dayList.length} ${dayList.length === 1 ? 'case' : 'cases'} logged for selected date`} />
            <CardContent className="py-1 space-y-2">
              {dSlice.length ? dSlice.map((r) => <ReportRow key={r.id} r={r} />) : <p className="py-5 text-center text-sm text-slate-500">No cases uploaded on {date}.</p>}
              {dayList.length > 10 && (
                <div className="py-3"><Pagination page={dSafe} totalPages={dTot} total={dayList.length} limit={10} onPage={setDayPg} /></div>
              )}
            </CardContent>
          </Card>
        );
      })()}
    </div>
  );
}
