import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3, Users, Wallet, ShieldAlert, TrendingUp, Banknote, Smartphone,
  Tag, Phone, MessageCircle, Download, Save, Search, Award, FileDown
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, StatCard, Pagination } from '@/components/ui';
import { pay, R, pad, num, linesTxt, csvBuild, downloadBlob, repData } from '@/lib/utils';
import { downloadPayrollPdf, downloadPeriodPdf } from '@/lib/pdf';

export default function InsightsTab({ state, date, adminOn, api, reload, toast, onPreview, onNavigate }) {
  const { technicians: techs, reports: reps, attendance: att, audit: auditLog, payroll, settings } = state;
  const [sub, setSub] = useState(() => {
    try {
      const s = localStorage.getItem('kentInsightsSub');
      if (['ana', 'cust', 'pay'].includes(s)) return s;
    } catch (e) {}
    return 'ana';
  });
  const changeSub = (id) => {
    setSub(id);
    try { localStorage.setItem('kentInsightsSub', id); } catch (e) {}
  };
  const [mo, setMo] = useState(date.slice(0, 7));
  const [custQ, setCustQ] = useState('');
  const [custPg, setCustPg] = useState(1);
  const [custLim, setCustLim] = useState(10);
  const [amcPg, setAmcPg] = useState(1);
  const [auditQ, setAuditQ] = useState('');
  const [rates, setRates] = useState({});

  const getRate = (tid) => rates[tid] || payroll[tid] || { base: 0, perDay: 0, perCase: 0, pct: 0 };
  const setRateField = (tid, field, val) => {
    setRates((prev) => ({ ...prev, [tid]: { ...getRate(tid), [field]: num(val) } }));
  };

  const savePayroll = async (tid) => {
    try {
      await api('POST', '/api/payroll', { techId: tid, ...getRate(tid) });
      toast('Salary & commission rates saved', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  // Monthly Analytics data
  const mReps = reps.filter((r) => (r.date || '').startsWith(mo));
  const rev = mReps.reduce((s, r) => s + pay(r), 0);
  const cash = mReps.filter((r) => r.payMode !== 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const pp = mReps.filter((r) => r.payMode === 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const discOk = mReps.filter((r) => r.dstatus === 'approved').reduce((s, r) => s + num(r.discount), 0);
  const discPen = mReps.filter((r) => r.dstatus === 'pending').reduce((s, r) => s + num(r.discount), 0);

  const byDay = {};
  mReps.forEach((r) => { const d = (r.date || '').slice(8, 10); if (d) byDay[d] = (byDay[d] || 0) + pay(r); });
  const [Y, M] = mo.split('-').map(Number);
  const daysInMo = new Date(Y, M, 0).getDate();
  const maxDay = Math.max(1, ...Object.values(byDay));

  const byT = {};
  mReps.forEach((r) => {
    const o = byT[r.techId] || (byT[r.techId] = { n: r.techName, c: 0, rev: 0, cash: 0, pp: 0 });
    o.c++;
    const p = pay(r);
    o.rev += p;
    if (r.payMode === 'PhonePe') o.pp += p; else o.cash += p;
  });
  const leaderboard = Object.values(byT).sort((a, b) => b.rev - a.rev);
  const maxT = Math.max(1, ...leaderboard.map((x) => x.rev));

  // Customers & AMC data
  const amcDays = settings?.amcDays || 180;
  const nowMs = Date.now();
  const custMap = {};
  reps.forEach((r) => {
    const ph = String(r.phone || '').replace(/\D/g, '');
    const k = ph || ('n:' + String(r.customer || '').toLowerCase().trim());
    if (!k || k === 'n:') return;
    const c = custMap[k] || (custMap[k] = { key: k, name: r.customer, phone: r.phone || '', address: r.address || '', cases: [], total: 0, lastDate: '', lastTs: 0 });
    c.cases.push(r);
    c.total += pay(r);
    if ((r.date || '') >= c.lastDate) {
      c.lastDate = r.date || '';
      c.name = r.customer || c.name;
      c.phone = r.phone || c.phone;
      c.address = r.address || c.address;
    }
    c.lastTs = Math.max(c.lastTs, r.ts || 0);
  });
  const allCustomers = Object.values(custMap).sort((a, b) => b.lastTs - a.lastTs);
  const dueAMC = allCustomers.filter((c) => c.lastDate && (nowMs - new Date(c.lastDate + 'T00:00:00').getTime()) >= amcDays * 864e5);
  const matchedCustomers = custQ.trim()
    ? allCustomers.filter((c) => (c.name + ' ' + c.phone + ' ' + c.address).toLowerCase().includes(custQ.toLowerCase()))
    : allCustomers;
  const custTotalPages = Math.max(1, Math.ceil(matchedCustomers.length / custLim));
  const safeCustPg = Math.min(custPg, custTotalPages);
  const filteredCustomers = matchedCustomers.slice((safeCustPg - 1) * custLim, safeCustPg * custLim);

  // Payroll data
  const payRows = techs.map((t) => {
    const worked = att.filter((a) => a.techId === t.id && a.date.startsWith(mo) && a.status === 'working').length;
    const leave = att.filter((a) => a.techId === t.id && a.date.startsWith(mo) && a.status === 'leave').length;
    const mR = reps.filter((r) => r.techId === t.id && (r.date || '').startsWith(mo));
    const tRev = mR.reduce((s, r) => s + pay(r), 0);
    const pr = getRate(t.id);
    const total = num(pr.base) + worked * num(pr.perDay) + mR.length * num(pr.perCase) + Math.round(tRev * num(pr.pct) / 100);
    return { t, worked, leave, cases: mR.length, rev: tRev, pr, total };
  });
  const grandPayroll = payRows.reduce((s, x) => s + x.total, 0);

  const exportPayrollCsv = () => {
    const data = [['Month', 'Technician', 'Tech ID', 'Worked Days', 'Leave Days', 'Cases', 'Revenue', 'Base', 'Per Day', 'Per Case', 'Commission %', 'Total Payable']]
      .concat(payRows.map((x) => [mo, x.t.name, x.t.id, x.worked, x.leave, x.cases, x.rev, x.pr.base || 0, x.pr.perDay || 0, x.pr.perCase || 0, x.pr.pct || 0, x.total]));
    downloadBlob(`kent-payroll-${mo}.csv`, new Blob([csvBuild(data)], { type: 'text/csv;charset=utf-8' }));
    toast('Payroll CSV downloaded', 'success');
  };

  // Audit Log filter
  const filteredAudit = auditQ.trim()
    ? auditLog.filter((a) => (a.actor + ' ' + a.role + ' ' + a.action + ' ' + a.detail + ' ' + a.ip).toLowerCase().includes(auditQ.toLowerCase()))
    : auditLog;

  const subTabs = [
    { id: 'ana', label: 'Monthly Analytics', icon: BarChart3 },
    { id: 'cust', label: `Customers & AMC (${dueAMC.length})`, icon: Users },
    { id: 'pay', label: 'Salary & Commission', icon: Wallet }
  ];

  return (
    <div className="space-y-5">
      {/* Sub-tab bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {subTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => changeSub(id)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all cursor-pointer border ${
                sub === id
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white border-transparent shadow-md shadow-blue-600/20'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
        {onNavigate && (
          <Button size="sm" variant="outline" onClick={() => onNavigate('audit')}>
            <ShieldAlert className="h-3.5 w-3.5 text-rose-500" /> Open Audit Console →
          </Button>
        )}
      </div>

      {/* 1. ANALYTICS */}
      {sub === 'ana' && (
        <div className="space-y-5">
          <Card>
            <CardHeader
              icon={TrendingUp}
              title={`Monthly Revenue Overview – ${mo}`}
              subtitle={`${mReps.length} completed cases`}
              action={
                <div className="flex items-center gap-2">
                  <input type="month" value={mo} onChange={(e) => setMo(e.target.value)} className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-medium text-slate-900 dark:text-white" />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const f = `${mo}-01`;
                      const t = `${mo}-${pad(daysInMo)}`;
                      downloadPeriodPdf({ techName: 'All Technicians', techId: '', from: f, to: t, data: repData(reps, '', f, t) });
                      toast(`Monthly Report PDF (${mo}) downloaded`, 'success');
                    }}
                  >
                    <FileDown className="h-3.5 w-3.5" /> Monthly PDF
                  </Button>
                </div>
              }
            />
            <CardContent>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Total Revenue" value={R(rev)} sub={`${mReps.length} cases`} icon={TrendingUp} accent="blue" />
                <StatCard label="Cash" value={R(cash)} sub={`${rev ? Math.round((cash / rev) * 100) : 0}% of total`} icon={Banknote} accent="emerald" />
                <StatCard label="PhonePe" value={R(pp)} sub={`${rev ? Math.round((pp / rev) * 100) : 0}% of total`} icon={Smartphone} accent="violet" />
                <StatCard label="Discounts" value={R(discOk)} sub={discPen ? `Pending: ${R(discPen)}` : 'Approved'} icon={Tag} accent="amber" />
              </div>
              {rev > 0 && (
                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
                    <span className="text-emerald-600 dark:text-emerald-400">Cash {Math.round((cash / rev) * 100)}% ({R(cash)})</span>
                    <span className="text-violet-600 dark:text-violet-400">PhonePe {Math.round((pp / rev) * 100)}% ({R(pp)})</span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${Math.round((cash / rev) * 100)}%` }} />
                    <div className="bg-violet-500 transition-all duration-500" style={{ width: `${Math.round((pp / rev) * 100)}%` }} />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader icon={BarChart3} title={`Daily Revenue Chart – ${mo}`} subtitle="Hover bars to see daily sales" />
            <CardContent>
              <div className="flex items-end gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 pt-6">
                {Array.from({ length: daysInMo }).map((_, idx) => {
                  const d = idx + 1;
                  const ds = pad(d);
                  const val = byDay[ds] || 0;
                  const h = Math.round((val / maxDay) * 100);
                  return (
                    <div key={ds} title={`${mo}-${ds}: ${R(val)}`} className="flex flex-1 min-w-[18px] flex-col items-center justify-end h-40 group">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.max(val ? 6 : 2, h)}%` }}
                        transition={{ duration: 0.45, delay: idx * 0.01 }}
                        className={`w-full max-w-[24px] rounded-t-md transition-all ${
                          val
                            ? 'bg-gradient-to-t from-blue-600 to-cyan-400 group-hover:brightness-110 shadow-sm shadow-blue-500/30'
                            : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                      <span className="mt-1.5 text-[10px] font-semibold text-slate-400">{d}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader icon={Award} title={`Technician Leaderboard – ${mo}`} />
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-bold uppercase text-slate-500">
                    <th className="px-5 py-3 text-left">Technician</th>
                    <th className="px-4 py-3 text-right">Cases</th>
                    <th className="px-4 py-3 text-right">Cash</th>
                    <th className="px-4 py-3 text-right">PhonePe</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leaderboard.length ? leaderboard.map((x) => (
                    <tr key={x.n}>
                      <td className="px-5 py-3 min-w-[180px]">
                        <div className="font-bold text-slate-900 dark:text-white">{x.n}</div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500" style={{ width: `${Math.round((x.rev / maxT) * 100)}%` }} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{x.c}</td>
                      <td className="px-4 py-3 text-right">{R(x.cash)}</td>
                      <td className="px-4 py-3 text-right">{R(x.pp)}</td>
                      <td className="px-5 py-3 text-right font-extrabold text-blue-600 dark:text-blue-400">{R(x.rev)}</td>
                    </tr>
                  )) : (
                    <tr><td colSpan={5} className="px-5 py-6 text-center text-slate-500">No sales in {mo}.</td></tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 2. CUSTOMERS & AMC */}
      {sub === 'cust' && (
        <div className="space-y-5">
          <Card className={dueAMC.length ? 'border-amber-200 dark:border-amber-900/60' : ''}>
            <CardHeader icon={Users} title={`Filter Change / AMC Follow-Up Due (${dueAMC.length})`} subtitle={`Customers whose last service was ≥ ${amcDays} days ago`} />
            <CardContent className="space-y-3">
              {(() => {
                const aTot = Math.max(1, Math.ceil(dueAMC.length / 10));
                const aSafe = Math.min(amcPg, aTot);
                const aSlice = dueAMC.slice((aSafe - 1) * 10, aSafe * 10);
                return (
                  <>
                    {aSlice.length ? aSlice.map((c) => {
                      const days = Math.floor((nowMs - new Date(c.lastDate + 'T00:00:00').getTime()) / 864e5);
                      let ph = String(c.phone || '').replace(/\D/g, '');
                      if (ph.length === 10) ph = '91' + ph;
                      const waMsg = `Hello ${c.name}, this is Sri Rajammathalli Services (Kent Service). Your last service was on ${c.lastDate}. It is time for a filter check / AMC service. Reply to book a technician visit!`;
                      return (
                        <div key={c.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{c.name} <span className="text-xs font-normal text-slate-500">{c.phone || 'No phone'}</span></div>
                            <div className="text-xs text-slate-500">{c.address} · Last visit: <b>{c.lastDate}</b> ({days} days ago) · {c.cases.length} visit(s)</div>
                          </div>
                          {ph && (
                            <div className="flex gap-2">
                              <a href={`https://wa.me/${ph}?text=${encodeURIComponent(waMsg)}`} target="_blank" rel="noreferrer">
                                <Button size="sm" variant="success"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</Button>
                              </a>
                              <a href={`tel:${c.phone}`}>
                                <Button size="sm" variant="outline"><Phone className="h-3.5 w-3.5" /> Call</Button>
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    }) : <p className="text-sm text-slate-500">No overdue AMC / filter change customers yet.</p>}
                    {dueAMC.length > 10 && (
                      <Pagination page={aSafe} totalPages={aTot} total={dueAMC.length} limit={10} onPage={setAmcPg} />
                    )}
                  </>
                );
              })()}
            </CardContent>
          </Card>

          <Card>
            <CardHeader icon={Search} title={`Customer Service History (${matchedCustomers.length})`} />
            <CardContent className="space-y-4">
              <Input placeholder="Search customer name, phone or address…" value={custQ} onChange={(e) => { setCustQ(e.target.value); setCustPg(1); }} />
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCustomers.length ? filteredCustomers.map((c) => (
                  <div key={c.key} className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{c.name} <span className="text-xs font-normal text-slate-500">{c.phone}</span></div>
                        <div className="text-xs text-slate-500">{c.address}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-extrabold tabular-nums text-slate-900 dark:text-white">{R(c.total)}</div>
                        <div className="text-xs text-slate-500">{c.cases.length} visit(s)</div>
                      </div>
                    </div>
                    <div className="space-y-1 pl-3 border-l-2 border-blue-200 dark:border-blue-900">
                      {c.cases.slice().sort((a, b) => b.ts - a.ts).slice(0, 5).map((r) => (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                          <span>{r.date} · Case <b>{r.caseId}</b> · {r.techName} · {linesTxt(r)} · <b>{R(pay(r))}</b></span>
                          <Button size="sm" variant="ghost" onClick={() => onPreview(r.id)}>View</Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )) : <p className="py-4 text-center text-sm text-slate-500">No customers found.</p>}
              </div>
              <Pagination
                page={safeCustPg}
                totalPages={custTotalPages}
                total={matchedCustomers.length}
                limit={custLim}
                onPage={(p) => setCustPg(p)}
                onLimit={(l) => { setCustLim(l); setCustPg(1); }}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* 3. PAYROLL */}
      {sub === 'pay' && (
        <div className="space-y-5">
          <Card>
            <CardHeader
              icon={Wallet}
              title={`Technician Salary & Commission – ${mo}`}
              subtitle="Base + (Worked × Per-Day) + (Cases × Per-Case) + (Revenue × Commission %)"
              action={
                <div className="flex items-center gap-2">
                  <input type="month" value={mo} onChange={(e) => setMo(e.target.value)} className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white" />
                  <Button size="sm" variant="primary" onClick={() => { downloadPayrollPdf({ month: mo, rows: payRows, grandTotal: grandPayroll }); toast(`Payroll PDF (${mo}) downloaded`, 'success'); }}><FileDown className="h-3.5 w-3.5" /> PDF</Button>
                  <Button size="sm" variant="success" onClick={exportPayrollCsv}><Download className="h-3.5 w-3.5" /> CSV</Button>
                </div>
              }
            />
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-bold uppercase text-slate-500">
                    <th className="px-5 py-3 text-left">Technician</th>
                    <th className="px-4 py-3 text-right">Worked</th>
                    <th className="px-4 py-3 text-right">Leave</th>
                    <th className="px-4 py-3 text-right">Cases</th>
                    <th className="px-4 py-3 text-right">Revenue</th>
                    <th className="px-5 py-3 text-right">Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payRows.length ? payRows.map((x) => (
                    <tr key={x.t.id}>
                      <td className="px-5 py-3 font-bold text-slate-900 dark:text-white">{x.t.name} <span className="text-xs text-slate-400">({x.t.id})</span></td>
                      <td className="px-4 py-3 text-right text-emerald-600 font-semibold">{x.worked}</td>
                      <td className="px-4 py-3 text-right text-rose-500">{x.leave}</td>
                      <td className="px-4 py-3 text-right">{x.cases}</td>
                      <td className="px-4 py-3 text-right">{R(x.rev)}</td>
                      <td className="px-5 py-3 text-right font-extrabold text-blue-600 dark:text-blue-400">{R(x.total)}</td>
                    </tr>
                  )) : (
                    <tr><td colSpan={6} className="px-5 py-6 text-center text-slate-500">No technicians configured.</td></tr>
                  )}
                  <tr className="bg-slate-50 dark:bg-slate-800/50 font-extrabold">
                    <td colSpan={5} className="px-5 py-3">TOTAL PAYROLL</td>
                    <td className="px-5 py-3 text-right text-lg">{R(grandPayroll)}</td>
                  </tr>
                </tbody>
              </table>
            </CardContent>
          </Card>

          {adminOn && techs.length > 0 && (
            <Card>
              <CardHeader icon={Wallet} title="Configure Salary & Commission Rates" />
              <CardContent className="space-y-4">
                {techs.map((t) => {
                  const pr = getRate(t.id);
                  return (
                    <div key={t.id} className="grid gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:grid-cols-6 sm:items-end">
                      <div className="sm:col-span-1">
                        <div className="font-bold text-slate-900 dark:text-white">{t.name}</div>
                        <div className="text-xs text-slate-500">{t.id}</div>
                      </div>
                      <Input label="Base (₹)" type="number" min={0} value={pr.base ?? 0} onChange={(e) => setRateField(t.id, 'base', e.target.value)} />
                      <Input label="Per Day (₹)" type="number" min={0} value={pr.perDay ?? 0} onChange={(e) => setRateField(t.id, 'perDay', e.target.value)} />
                      <Input label="Per Case (₹)" type="number" min={0} value={pr.perCase ?? 0} onChange={(e) => setRateField(t.id, 'perCase', e.target.value)} />
                      <Input label="Comm (%)" type="number" min={0} max={100} step={0.5} value={pr.pct ?? 0} onChange={(e) => setRateField(t.id, 'pct', e.target.value)} />
                      <Button onClick={() => savePayroll(t.id)}><Save className="h-4 w-4" /> Save</Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* 4. AUDIT LOG */}
      {sub === 'aud' && (
        <Card>
          <CardHeader icon={ShieldAlert} title={`Security Audit Log (${auditLog.length})`} subtitle="Live activity history including logins, failed attempts, stock, discounts & force logouts" />
          <CardContent className="space-y-4">
            <Input placeholder="Filter by user, action, case ID or IP…" value={auditQ} onChange={(e) => setAuditQ(e.target.value)} />
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 text-xs font-bold uppercase text-slate-500">
                    <th className="px-4 py-2.5 text-left">Time</th>
                    <th className="px-4 py-2.5 text-left">User</th>
                    <th className="px-4 py-2.5 text-left">Action</th>
                    <th className="px-4 py-2.5 text-left">Detail</th>
                    <th className="px-4 py-2.5 text-left">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAudit.length ? filteredAudit.slice(0, 150).map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{new Date(a.ts).toLocaleString()}</td>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{a.actor} <Badge>{a.role}</Badge></td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <Badge variant={a.action.includes('fail') || a.action.includes('lock') || a.action.includes('delete') ? 'danger' : a.action.includes('logout') ? 'warning' : 'primary'}>
                          {a.action}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{a.detail}</td>
                      <td className="px-4 py-2.5 text-xs font-mono text-slate-400">{a.ip || '-'}</td>
                    </tr>
                  )) : (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No audit events recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
