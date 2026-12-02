import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert, ShieldCheck, Activity, AlertOctagon, KeyRound,
  Download, Search, Monitor, Globe, List, LayoutList
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, StatCard, Pagination } from '@/components/ui';
import { rbAgo, today, downloadBlob } from '@/lib/utils';

export default function AuditTab({ token, api, toast }) {
  const [cat, setCat] = useState('all');
  const [sev, setSev] = useState('all');
  const [q, setQ] = useState('');
  const [debQ, setDebQ] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [mode, setMode] = useState('table');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1, stats: { total: 0, alerts: 0, logins24h: 0, admin24h: 0 } });

  useEffect(() => {
    const t = setTimeout(() => { setDebQ(q); setPage(1); }, 260);
    return () => clearTimeout(t);
  }, [q]);

  const fetchPage = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit), cat, sev, q: debQ });
      const res = await api('GET', '/api/audit/page?' + qs.toString());
      setData(res);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [api, page, limit, cat, sev, debQ, toast]);

  useEffect(() => { fetchPage(); }, [fetchPage]);

  const exportCsv = async () => {
    try {
      const r = await fetch('/api/export/audit.csv', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Export failed');
      downloadBlob(`kent-audit-log-${today()}.csv`, await r.blob());
      toast('Audit Log CSV downloaded', 'success');
    } catch (e) { toast(e.message, 'error'); }
  };

  const sevBadge = (a) => {
    const s = a.sev || (/fail|locked|delete|logout|restore/.test(a.action) ? 'critical' : /low_stock|reset/.test(a.action) ? 'warn' : 'info');
    if (s === 'critical') return <Badge variant="danger">{a.action}</Badge>;
    if (s === 'warn') return <Badge variant="warning">{a.action}</Badge>;
    return <Badge variant="primary">{a.action}</Badge>;
  };

  const sevDot = (a) => {
    const s = a.sev || (/fail|locked|delete|logout|restore/.test(a.action) ? 'critical' : /low_stock|reset/.test(a.action) ? 'warn' : 'info');
    return s === 'critical' ? 'bg-rose-500 ring-rose-500/20' : s === 'warn' ? 'bg-amber-500 ring-amber-500/20' : 'bg-blue-500 ring-blue-500/20';
  };

  const cats = [
    { id: 'all', label: `All (${data.stats.total})` },
    { id: 'security', label: 'Security & Alerts' },
    { id: 'auth', label: 'Auth & Logins' },
    { id: 'sales', label: 'Sales & Discounts' },
    { id: 'stock', label: 'Stock & Spares' },
    { id: 'admin', label: 'Admin & Config' }
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total Events" value={data.stats.total} sub="Server-paginated trail" icon={Activity} accent="blue" />
        <StatCard label="Security Alerts" value={data.stats.alerts} sub="Failed logins, lockouts, deletes" icon={AlertOctagon} accent={data.stats.alerts ? 'rose' : 'emerald'} />
        <StatCard label="Logins (24h)" value={data.stats.logins24h} sub="Verified OTP & password" icon={KeyRound} accent="emerald" />
        <StatCard label="Admin Ops (24h)" value={data.stats.admin24h} sub="High-privilege actions" icon={ShieldCheck} accent="violet" />
      </div>

      <Card>
        <CardHeader
          icon={ShieldAlert}
          title="Security & Compliance Audit Console"
          subtitle="Server-paginated activity log · Zero DB overload via Redis cache"
          action={
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-800">
                <button onClick={() => setMode('table')} className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${mode === 'table' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}`}><List className="h-3.5 w-3.5" /></button>
                <button onClick={() => setMode('timeline')} className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${mode === 'timeline' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}`}><LayoutList className="h-3.5 w-3.5" /></button>
              </div>
              <Button size="sm" variant="success" onClick={exportCsv}><Download className="h-3.5 w-3.5" /> Export CSV</Button>
            </div>
          }
        />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {cats.map((c) => (
              <button
                key={c.id}
                onClick={() => { setCat(c.id); setPage(1); }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer border ${
                  cat === c.id
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white border-transparent shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Input placeholder="Search actor, action, case ID, IP or device…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            </div>
            <div className="flex gap-1.5">
              {['all', 'critical', 'warn', 'info'].map((sv) => (
                <button
                  key={sv}
                  onClick={() => { setSev(sv); setPage(1); }}
                  className={`rounded-xl px-3 py-2 text-xs font-bold capitalize border cursor-pointer transition ${
                    sev === sv
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {sv}
                </button>
              ))}
            </div>
          </div>

          {mode === 'table' ? (
            <div className={`overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 transition-opacity ${loading ? 'opacity-60' : ''}`}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3 text-left">Time</th>
                    <th className="px-4 py-3 text-left">Actor</th>
                    <th className="px-4 py-3 text-left">Action</th>
                    <th className="px-4 py-3 text-left">Details</th>
                    <th className="px-4 py-3 text-left">IP &amp; Device</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.length ? data.items.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{rbAgo(a.ts)}</div>
                        <div className="text-[11px] tabular-nums text-slate-400">{new Date(a.ts).toLocaleString()}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ring-4 ${sevDot(a)}`} />
                          <span className="font-bold text-slate-900 dark:text-white">{a.actor}</span>
                          <Badge>{a.role}</Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{sevBadge(a)}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-md">{a.detail}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        <div className="inline-flex items-center gap-1 font-mono"><Globe className="h-3 w-3" /> {a.ip || '-'}</div>
                        {a.ua && <div className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5"><Monitor className="h-3 w-3" /> {a.ua}</div>}
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No audit entries match your filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={`space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
              {data.items.length ? data.items.map((a) => (
                <div key={a.id} className="flex items-start gap-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4">
                  <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ring-4 ${sevDot(a)}`} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{a.actor}</span>
                        <Badge>{a.role}</Badge>
                        {sevBadge(a)}
                      </div>
                      <span className="text-xs text-slate-400 tabular-nums">{new Date(a.ts).toLocaleString()}</span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{a.detail}</p>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-400 pt-0.5">
                      <span className="inline-flex items-center gap-1 font-mono"><Globe className="h-3 w-3" /> {a.ip || '-'}</span>
                      {a.ua && <span className="inline-flex items-center gap-1"><Monitor className="h-3 w-3" /> {a.ua}</span>}
                    </div>
                  </div>
                </div>
              )) : <p className="py-10 text-center text-sm text-slate-500">No audit entries match your filters.</p>}
            </div>
          )}

          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            limit={limit}
            loading={loading}
            onPage={(p) => setPage(p)}
            onLimit={(l) => { setLimit(l); setPage(1); }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
