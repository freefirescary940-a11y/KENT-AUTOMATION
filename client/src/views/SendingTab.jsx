import React, { useState } from 'react';
import {
  Bot, Play, Clock, PauseCircle, AlertOctagon, CheckCircle2, Star, RotateCcw,
  X, Check, Eye, Copy, RefreshCw, Search, Terminal, ShieldCheck, AlertTriangle
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Pagination } from '@/components/ui';
import { pay, R, rbAgo, rbIn, srNorm } from '@/lib/utils';

export default function SendingTab({ state, adminOn, api, reload, toast, onPreview, confirmDialog }) {
  const { reports: reps, robotSince = 0, robotSeen = 0, robotConfigured = false } = state;
  const [showSetup, setShowSetup] = useState(!robotSeen);
  const [sq, setSq] = useState('');
  const [sentPg, setSentPg] = useState(1);

  const rbOk = (r) => !r.kent && r.ts >= robotSince && r.dstatus !== 'pending' && r.type !== 'Installation' && !/offline/i.test(r.caseId || '');
  const q = reps.filter(rbOk).sort((a, b) => (b.kentPrio || 0) - (a.kentPrio || 0) || a.ts - b.ts);
  const bySt = (s) => reps.filter((r) => r.kent && r.kent.status === s).sort((a, b) => b.kent.ts - a.kent.ts);
  const w = bySt('working'), pd = bySt('pending'), f = bySt('failed');
  const held = reps.filter((r) => !r.kent && r.ts >= robotSince && r.dstatus === 'pending' && r.type !== 'Installation' && !/offline/i.test(r.caseId || ''));
  const sent = reps.filter((r) => r.kent && ['approval_sent', 'manual', 'cancelled'].includes(r.kent.status) && Date.now() - r.kent.ts < 48 * 3600e3).sort((a, b) => b.kent.ts - a.kent.ts);
  const online = !!(robotSeen && Date.now() - robotSeen < 3 * 60000);

  const serverUrl = typeof window !== 'undefined' ? window.location.origin : 'https://kent-automation.vercel.app';

  const copyText = (txt, label) => {
    navigator.clipboard?.writeText(txt).then(() => toast(`${label} copied`, 'success')).catch(() => toast('Copy manually', 'warning'));
  };

  const call = async (url, body, msg, confirmOpts) => {
    if (confirmOpts && confirmDialog) {
      const ok = await confirmDialog(confirmOpts);
      if (!ok) return;
    }
    try {
      await api('POST', url, body || {});
      toast(msg, 'success');
      await reload(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  // Case ID / Serial Number quick search
  const normQ = srNorm(sq);
  const searchHits = normQ
    ? reps.filter((r) => srNorm(r.caseId).includes(normQ) || (r.serial && srNorm(r.serial.no).includes(normQ))).sort((a, b) => b.ts - a.ts).slice(0, 20)
    : [];

  const CaseItem = ({ r, sub, actions }) => (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold text-slate-900 dark:text-white">{r.techName}</span>
          <span className="text-slate-400">→</span>
          <span className="font-semibold">{r.customer}</span>
          <Badge>Case {r.caseId || '-'}</Badge>
          <Badge variant="primary">{r.type}</Badge>
        </div>
        {sub && <div className="text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
        <div className="flex flex-wrap gap-2 pt-1.5">
          <Button size="sm" variant="outline" onClick={() => onPreview(r.id)}><Eye className="h-3.5 w-3.5" /> Preview</Button>
          {adminOn && actions}
        </div>
      </div>
      <div className="font-extrabold text-slate-900 dark:text-white">{R(pay(r))}</div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Robot Status & Connection Guide */}
      <Card className={online ? 'border-emerald-200 dark:border-emerald-900/60' : 'border-amber-200 dark:border-amber-900/60'}>
        <CardHeader
          icon={Bot}
          title="Kent Portal Automation Robot"
          subtitle={
            robotSeen
              ? online
                ? `Robot PC is online & polling (last checked ${rbAgo(robotSeen)})`
                : `Robot PC last checked ${rbAgo(robotSeen)} — check if the robot script is running on your PC`
              : robotConfigured
                ? 'Server is ready (ROBOT_KEY configured) — waiting for your Robot PC to connect'
                : 'ROBOT_KEY is not set on server yet'
          }
          action={
            <div className="flex items-center gap-2">
              <Badge variant={online ? 'success' : 'warning'}>{online ? '● Online' : '● Offline'}</Badge>
              <Button size="sm" variant="outline" onClick={() => reload(true)}>
                <RefreshCw className="h-3.5 w-3.5" /> Check
              </Button>
              {adminOn && (
                <Button size="sm" variant="secondary" onClick={() => setShowSetup((s) => !s)}>
                  <Terminal className="h-3.5 w-3.5" /> {showSetup ? 'Hide Setup' : 'PC Setup'}
                </Button>
              )}
            </div>
          }
        />
        {adminOn && showSetup && (
          <CardContent className="space-y-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {robotConfigured ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 font-bold">
                  <ShieldCheck className="h-3.5 w-3.5" /> Server ROBOT_KEY Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-2.5 py-1 font-bold">
                  <AlertTriangle className="h-3.5 w-3.5" /> Set ROBOT_KEY in Vercel Environment Variables
                </span>
              )}
              <span className="text-slate-500 dark:text-slate-400">
                Robot endpoints: <code className="font-mono">/api/robot/cases</code> · <code className="font-mono">/api/robot/cases/:id/status</code> · <code className="font-mono">/api/robot/files/:name</code>
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-slate-900 dark:text-white">How to connect your Robot PC to this website:</div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300">
                <li>Open your Kent Robot folder on the shop PC and edit its <code className="font-mono font-bold">.env</code> / config file.</li>
                <li>
                  Update the server URL to{' '}
                  <button
                    type="button"
                    onClick={() => copyText(serverUrl, 'Server URL')}
                    className="inline-flex items-center gap-1 rounded bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 font-mono font-bold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    {serverUrl} <Copy className="h-3 w-3" />
                  </button>
                </li>
                <li>Make sure <code className="font-mono font-bold">ROBOT_KEY</code> on your Robot PC matches the <code className="font-mono font-bold">ROBOT_KEY</code> in Vercel Environment Variables (min 20 chars).</li>
                <li>Restart the robot on your PC — this badge turns <b>● Online</b> automatically within seconds.</li>
              </ol>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Search by Case ID or Serial Number */}
      <Card>
        <CardHeader icon={Search} title="Search Case ID / Machine Serial Number" subtitle="Quickly inspect any submitted case or Draft serial / warranty card" />
        <CardContent className="space-y-3">
          <div className="relative">
            <Input placeholder="Type Case ID or Serial Number (e.g. KR2309313014)…" value={sq} onChange={(e) => setSq(e.target.value)} className="pl-9" />
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          </div>
          {normQ && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 px-3">
              {searchHits.length ? searchHits.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{r.customer} · <Badge>Case {r.caseId || '-'}</Badge></div>
                    <div className="text-xs text-slate-500">
                      {r.techName} · {r.date} · {r.serial ? `${r.serial.mode === 'warranty' ? 'Warranty card' : 'Serial'}: ${r.serial.no}` : 'No serial attached'}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onPreview(r.id)}><Eye className="h-3.5 w-3.5" /> Preview</Button>
                </div>
              )) : <p className="py-4 text-center text-xs text-slate-500">No matching case or serial number found.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader icon={Play} title={`Working Now (${w.length})`} />
        <CardContent className="py-1">
          {w.length ? w.map((r) => (
            <CaseItem
              key={r.id}
              r={r}
              sub={`Started ${rbAgo(r.kent.ts)}${r.kent.cancel ? ' · Cancel requested…' : ''}`}
              actions={
                <>
                  {!r.kent.cancel && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => call(`/api/reports/${r.id}/cancel`, {}, 'Cancel sent to robot', {
                        title: 'Cancel active robot job?',
                        message: `Tell the robot to stop Case ${r.caseId}? It will move to Failed so you can finish it in Kent by hand.`,
                        danger: true,
                        confirmLabel: 'Cancel Job'
                      })}
                    >
                      <X className="h-3.5 w-3.5" /> Cancel
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => call(`/api/reports/${r.id}/hand`, {}, 'Marked done by hand', {
                      title: 'Mark finished by hand?',
                      message: `Mark Case ${r.caseId} as manually completed in Kent Portal?`,
                      confirmLabel: 'Mark Done'
                    })}
                  >
                    <Check className="h-3.5 w-3.5" /> Done by hand
                  </Button>
                </>
              }
            />
          )) : <p className="py-4 text-sm text-slate-500">Robot is idle.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader icon={Clock} title={`In Queue (${q.length})`} />
        <CardContent className="py-1">
          {q.length ? q.map((r, i) => (
            <CaseItem
              key={r.id}
              r={r}
              sub={`#${i + 1}${r.kentPrio ? ' · Priority 1' : ''} · submitted ${rbAgo(r.ts)}`}
              actions={
                <>
                  {i > 0 && <Button size="sm" variant="secondary" onClick={() => call(`/api/reports/${r.id}/priority`, { on: true }, 'Set Priority 1')}><Star className="h-3.5 w-3.5" /> Priority 1</Button>}
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => call(`/api/reports/${r.id}/dequeue`, {}, 'Removed from queue', {
                      title: 'Remove from robot queue?',
                      message: `Remove Case ${r.caseId} from the robot queue? You will need to update it in Kent Portal manually.`,
                      danger: true,
                      confirmLabel: 'Remove'
                    })}
                  >
                    <X className="h-3.5 w-3.5" /> Dequeue
                  </Button>
                </>
              }
            />
          )) : <p className="py-4 text-sm text-slate-500">Nothing waiting in queue.</p>}
        </CardContent>
      </Card>

      {held.length > 0 && (
        <Card>
          <CardHeader icon={PauseCircle} title={`Held – Discount Waiting (${held.length})`} subtitle="Approve or reject discounts in Sales tab to release to robot" />
          <CardContent className="py-1">
            {held.map((r) => <CaseItem key={r.id} r={r} sub={`Discount asked: ${R(r.discount)}`} />)}
          </CardContent>
        </Card>
      )}

      {pd.length > 0 && (
        <Card>
          <CardHeader icon={Clock} title={`Pending (${pd.length})`} subtitle="Waiting for Kent status, serial number, or warranty card" />
          <CardContent className="py-1">
            {pd.map((r) => (
              <CaseItem
                key={r.id}
                r={r}
                sub={`${r.kent.note || r.kent.kind} · checked ${rbAgo(r.kent.ts)} · next ${rbIn(r.kent.next)}`}
                actions={
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => call(`/api/reports/${r.id}/gonext`, {}, 'Scheduled next as Priority 1', {
                        title: 'Run Case Next?',
                        message: `Make Case ${r.caseId} Priority 1 so the robot works it right after the current case?`,
                        confirmLabel: 'Go Next'
                      })}
                    >
                      Go Next
                    </Button>
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => call(`/api/reports/${r.id}/hand`, {}, 'Marked done by hand', {
                        title: 'Mark finished by hand?',
                        message: `Mark Case ${r.caseId} as manually completed in Kent Portal?`,
                        confirmLabel: 'Mark Done'
                      })}
                    >
                      Done by hand
                    </Button>
                  </>
                }
              />
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader icon={AlertOctagon} title={`Failed (${f.length})`} />
        <CardContent className="py-1">
          {f.length ? f.map((r) => (
            <CaseItem
              key={r.id}
              r={r}
              sub={`${r.kent.note || 'Failed'} · ${rbAgo(r.kent.ts)}`}
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => call(`/api/reports/${r.id}/retry`, {}, 'Added back to queue as Priority 1', {
                      title: 'Retry Failed Case?',
                      message: `Put Case ${r.caseId} back at the top of the robot queue? First confirm nothing was already added in Kent Portal.`,
                      confirmLabel: 'Retry Now'
                    })}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Retry
                  </Button>
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => call(`/api/reports/${r.id}/hand`, {}, 'Marked done by hand', {
                      title: 'Mark finished by hand?',
                      message: `Mark Case ${r.caseId} as manually completed in Kent Portal?`,
                      confirmLabel: 'Mark Done'
                    })}
                  >
                    <Check className="h-3.5 w-3.5" /> Done by hand
                  </Button>
                </>
              }
            />
          )) : <p className="py-4 text-sm text-slate-500">No failed cases.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader icon={CheckCircle2} title={`Completed – Last 48h (${sent.length})`} />
        <CardContent className="py-1 space-y-2">
          {(() => {
            const tot = Math.max(1, Math.ceil(sent.length / 10));
            const safe = Math.min(sentPg, tot);
            const slice = sent.slice((safe - 1) * 10, safe * 10);
            return (
              <>
                {slice.length ? slice.map((r) => (
                  <CaseItem key={r.id} r={r} sub={`${r.kent.status}${r.kent.note ? ` · ${r.kent.note}` : ''} · ${rbAgo(r.kent.ts)}`} />
                )) : <p className="py-4 text-sm text-slate-500">No approvals sent in the last 48 hours.</p>}
                {sent.length > 10 && <div className="py-3"><Pagination page={safe} totalPages={tot} total={sent.length} limit={10} onPage={setSentPg} /></div>}
              </>
            );
          })()}
        </CardContent>
      </Card>
    </div>
  );
}
