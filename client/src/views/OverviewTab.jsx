import React from 'react';
import { motion } from 'framer-motion';
import {
  TrendingUp, IndianRupee, Bell, AlertTriangle, ArrowUpRight,
  ShieldCheck, Database, HardDrive, Zap, Mail, Plus, FileText,
  BarChart3, Activity, Eye, CheckCircle2, Sparkles, Users
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Progress } from '@/components/ui';
import { pay, R, pad, today, rbAgo } from '@/lib/utils';

export default function OverviewTab({ state, adminOn, onNavigate, onPreview }) {
  const { reports: reps, technicians: techs, items, lowStock, audit, storage: usage, mailQuota } = state;
  const td = today();
  const mo = td.slice(0, 7);

  const todayReps = reps.filter((r) => r.date === td);
  const todayRev = todayReps.reduce((s, r) => s + pay(r), 0);
  const moReps = reps.filter((r) => (r.date || '').startsWith(mo));
  const moRev = moReps.reduce((s, r) => s + pay(r), 0);
  const moCash = moReps.filter((r) => r.payMode !== 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const moPP = moReps.filter((r) => r.payMode === 'PhonePe').reduce((s, r) => s + pay(r), 0);
  const pending = reps.filter((r) => !r.seen || r.dstatus === 'pending').sort((a, b) => b.ts - a.ts);

  // Last 7 days revenue
  const days7 = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(Date.now() - (6 - i) * 864e5);
    const ds = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const lbl = d.toLocaleDateString('en-US', { weekday: 'short' });
    const rev = reps.filter((r) => r.date === ds).reduce((s, r) => s + pay(r), 0);
    const cnt = reps.filter((r) => r.date === ds).length;
    return { ds, lbl, rev, cnt };
  });
  const max7 = Math.max(1, ...days7.map((d) => d.rev));
  const obj = usage?.objectStorage;

  const sevDot = (sev) =>
    sev === 'critical' ? 'bg-rose-500 ring-rose-500/25' : sev === 'warn' ? 'bg-amber-500 ring-amber-500/25' : 'bg-blue-500 ring-blue-500/25';

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-6 sm:p-7 text-white shadow-xl">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 -bottom-16 h-56 w-56 rounded-full bg-blue-600/25 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              All Systems Operational · Singapore (sin1)
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Operations Command Center
            </h2>
            <p className="text-sm text-slate-300 max-w-xl">
              Real-time visibility across {techs.length} technician{techs.length === 1 ? '' : 's'}, {items.length} spare item{items.length === 1 ? '' : 's'}, {reps.length} logged cases &amp; full security telemetry.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {adminOn && (
              <>
                <Button size="sm" onClick={() => onNavigate('stock')} className="bg-white text-slate-900 hover:bg-slate-100 from-white to-white shadow-none">
                  <Plus className="h-3.5 w-3.5" /> Give Stock
                </Button>
                <Button size="sm" onClick={() => onNavigate('est')} className="bg-white/15 hover:bg-white/25 text-white border border-white/20 from-transparent to-transparent shadow-none">
                  <FileText className="h-3.5 w-3.5" /> New Estimate
                </Button>
              </>
            )}
            <Button size="sm" onClick={() => onNavigate('insights')} className="bg-white/15 hover:bg-white/25 text-white border border-white/20 from-transparent to-transparent shadow-none">
              <BarChart3 className="h-3.5 w-3.5" /> Analytics
            </Button>
            <Button size="sm" onClick={() => onNavigate('audit')} className="bg-white/15 hover:bg-white/25 text-white border border-white/20 from-transparent to-transparent shadow-none">
              <ShieldCheck className="h-3.5 w-3.5" /> Security Audit
            </Button>
          </div>
        </div>
      </div>

      {/* 4 Premium KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: "Today's Revenue",
            val: R(todayRev),
            sub: `${todayReps.length} case${todayReps.length === 1 ? '' : 's'} today (${td})`,
            icon: IndianRupee,
            ring: 'from-blue-600/15 to-cyan-500/5 border-blue-200/80 dark:border-blue-900/60',
            icBg: 'bg-blue-600 text-white',
            go: 'sales'
          },
          {
            label: `Month (${mo})`,
            val: R(moRev),
            sub: `Cash ${R(moCash)} · PhonePe ${R(moPP)}`,
            icon: TrendingUp,
            ring: 'from-emerald-600/15 to-teal-500/5 border-emerald-200/80 dark:border-emerald-900/60',
            icBg: 'bg-emerald-600 text-white',
            go: 'insights'
          },
          {
            label: 'Pending Attention',
            val: String(pending.length),
            sub: pending.length ? 'Unseen reports / discounts' : 'All caught up',
            icon: Bell,
            ring: pending.length ? 'from-amber-500/15 to-orange-500/5 border-amber-300/80 dark:border-amber-900/60' : 'from-slate-500/10 to-transparent border-slate-200 dark:border-slate-800',
            icBg: pending.length ? 'bg-amber-500 text-white' : 'bg-slate-600 text-white',
            go: 'sales'
          },
          {
            label: 'Low Stock Alerts',
            val: String(lowStock.length),
            sub: lowStock.length ? 'Restock recommended' : 'All inventory healthy',
            icon: AlertTriangle,
            ring: lowStock.length ? 'from-rose-600/15 to-red-500/5 border-rose-300/80 dark:border-rose-900/60' : 'from-slate-500/10 to-transparent border-slate-200 dark:border-slate-800',
            icBg: lowStock.length ? 'bg-rose-600 text-white' : 'bg-slate-600 text-white',
            go: 'stock'
          }
        ].map((k, idx) => (
          <motion.button
            key={k.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            whileHover={{ y: -3 }}
            onClick={() => onNavigate(k.go)}
            className={`group text-left rounded-2xl border bg-gradient-to-br p-4 sm:p-5 shadow-sm hover:shadow-lg transition-all cursor-pointer ${k.ring}`}
          >
            <div className="flex items-center justify-between">
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl shadow-sm ${k.icBg}`}>
                <k.icon className="h-4.5 w-4.5" />
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-800 dark:group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </div>
            <div className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">{k.val}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{k.sub}</div>
          </motion.button>
        ))}
      </div>

      {/* Main 12-Col Bento Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left 7 cols: 7-Day Revenue + Recent Cases */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader
              icon={TrendingUp}
              title="7-Day Revenue Pulse"
              subtitle="Daily collection trend across all technicians"
              action={<Button size="sm" variant="ghost" onClick={() => onNavigate('insights')}>Full Analytics →</Button>}
            />
            <CardContent>
              <div className="grid grid-cols-7 gap-2 items-end h-44 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 pt-6">
                {days7.map((d, i) => {
                  const pct = Math.round((d.rev / max7) * 100);
                  return (
                    <div key={d.ds} className="flex flex-col items-center justify-end h-full group" title={`${d.ds}: ${R(d.rev)} (${d.cnt} cases)`}>
                      <span className="mb-1 text-[10px] font-bold tabular-nums text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                        {d.rev ? R(d.rev) : '₹0'}
                      </span>
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.max(d.rev ? 10 : 4, pct)}%` }}
                        transition={{ duration: 0.45, delay: i * 0.04 }}
                        className={`w-full max-w-[36px] rounded-t-xl ${
                          d.rev
                            ? 'bg-gradient-to-t from-blue-600 via-blue-500 to-cyan-400 shadow-sm shadow-blue-500/25 group-hover:brightness-110'
                            : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                      <span className="mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">{d.lbl}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              icon={Bell}
              title={pending.length ? `Pending Review (${pending.length})` : 'Recent Service Cases'}
              subtitle={pending.length ? 'Cases awaiting your review or discount approval' : 'Latest completed field reports'}
              action={<Button size="sm" variant="ghost" onClick={() => onNavigate('sales')}>View All →</Button>}
            />
            <CardContent className="py-1">
              {(pending.length ? pending : reps.slice().sort((a, b) => b.ts - a.ts)).slice(0, 5).map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{r.customer}</span>
                      <Badge variant="primary">{r.caseId}</Badge>
                      {!r.seen && <Badge variant="solidDanger">NEW</Badge>}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">{r.techName} · {r.date} · {r.payMode || 'Cash'}</div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-extrabold tabular-nums text-sm text-slate-900 dark:text-white">{R(pay(r))}</span>
                    <Button size="sm" variant="outline" onClick={() => onPreview(r.id)}><Eye className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              ))}
              {!reps.length && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-200">Ready for your first service case</div>
                  <p className="mt-1 text-xs text-slate-500 max-w-xs">Add items &amp; technicians in Setup, then technicians can submit cases with bill photos &amp; GPS.</p>
                  {adminOn && <Button size="sm" className="mt-3" onClick={() => onNavigate('setup')}><Users className="h-3.5 w-3.5" /> Open Setup</Button>}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right 5 cols: Live Audit Feed + Cloud Health Strip */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader
              icon={Activity}
              title="Live Security & Audit Feed"
              subtitle="Real-time logins, edits & security alerts"
              action={<Button size="sm" variant="ghost" onClick={() => onNavigate('audit')}>Full Console →</Button>}
            />
            <CardContent className="space-y-3">
              {audit.length ? audit.slice(0, 7).map((a) => (
                <div key={a.id} className="flex items-start gap-3">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ${sevDot(a.sev)}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{a.actor} <span className="font-normal text-slate-400">({a.role})</span></span>
                      <span className="text-[11px] text-slate-400 shrink-0">{rbAgo(a.ts)}</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">{a.detail || a.action}</div>
                  </div>
                </div>
              )) : (
                <div className="py-6 text-center text-xs text-slate-500">Audit telemetry is active — events appear here automatically.</div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              icon={ShieldCheck}
              title="Cloud Stack Health"
              subtitle="Live usage across your $0/mo production stack"
              action={<Button size="sm" variant="ghost" onClick={() => onNavigate('setup')}>Manage →</Button>}
            />
            <CardContent className="space-y-3.5 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300"><Database className="h-3.5 w-3.5 text-emerald-500" /> {usage?.dbProvider || 'Supabase DB'}</span>
                  <span className="tabular-nums text-slate-500">{usage ? `${usage.usedMB} / ${usage.limitMB} MB` : '-'}</span>
                </div>
                <Progress value={usage?.percent || 0} color="bg-emerald-500" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300"><HardDrive className="h-3.5 w-3.5 text-blue-500" /> {obj?.provider || 'Backblaze B2'}</span>
                  <span className="tabular-nums text-slate-500">{obj ? `${obj.usedMB} MB / 10 GB (${obj.photoCount} files)` : '-'}</span>
                </div>
                <Progress value={obj?.percent || 0} color="bg-blue-500" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300"><Mail className="h-3.5 w-3.5 text-amber-500" /> Brevo Daily Mail Quota</span>
                  <span className="tabular-nums text-slate-500">{mailQuota ? `${mailQuota.used} / ${mailQuota.limit}` : '0 / 300'}</span>
                </div>
                <Progress value={mailQuota ? (mailQuota.used / mailQuota.limit) * 100 : 0} color="bg-amber-500" />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300"><Zap className="h-3.5 w-3.5 text-violet-500" /> Upstash Redis (sin1)</span>
                <Badge variant={usage?.redis ? 'success' : 'default'}>{usage?.redis ? '● Connected' : 'Local'}</Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
