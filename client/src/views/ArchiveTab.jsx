import React, { useState, useEffect, useCallback } from 'react';
import { Search, Eye, CheckCircle2, XCircle, MapPin, FileImage, FileDown } from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Select, Pagination } from '@/components/ui';
import { pay, R, linesTxt } from '@/lib/utils';
import { fileUrl } from '@/lib/api';
import { downloadCaseReceiptPdf } from '@/lib/pdf';

// All Cases Archive – its own section (no longer part of the Sales page).
// Server-paginated search across every case, all dates.
export default function ArchiveTab({ state, adminOn, token, api, reload, toast, onPreview, openPhoto }) {
  const reps = state?.reports || [];
  const [searchQ, setSearchQ] = useState('');
  const [debQ, setDebQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [techId, setTechId] = useState('');
  const [pg, setPg] = useState(1);
  const [lim, setLim] = useState(10);
  const [pgLoading, setPgLoading] = useState(false);
  const [archive, setArchive] = useState({ items: [], total: 0, page: 1, totalPages: 1 });

  useEffect(() => {
    const t = setTimeout(() => { setDebQ(searchQ); setPg(1); }, 260);
    return () => clearTimeout(t);
  }, [searchQ]);

  const fetchArchive = useCallback(async () => {
    setPgLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(pg), limit: String(lim), techId, status: statusFilter, q: debQ });
      const res = await api('GET', '/api/reports/page?' + qs.toString());
      setArchive(res);
    } catch (e) {} finally { setPgLoading(false); }
  }, [api, pg, lim, techId, statusFilter, debQ]);

  useEffect(() => { fetchArchive(); }, [fetchArchive, reps.length]);

  const handleDiscount = async (id, approve) => {
    try {
      await api('POST', `/api/reports/${id}/discount`, { approve });
      toast(approve ? 'Discount approved' : 'Discount rejected', 'success');
      await reload();
      fetchArchive();
    } catch (e) { toast(e.message, 'error'); }
  };

  const handleSeen = async (id) => {
    try {
      await api('POST', `/api/reports/${id}/seen`);
      await reload();
      fetchArchive();
    } catch (e) { toast(e.message, 'error'); }
  };

  const editCaseId = async (r) => {
    const next = window.prompt('Correct Case ID for ' + (r.customer || 'this case') + '\nCurrent: ' + r.caseId + '\nFormat like: 261125-01794', r.caseId || '');
    if (next === null) return;
    try {
      await api('POST', `/api/reports/${r.id}/caseid`, { caseId: next.trim() });
      toast('Case ID updated', 'success');
      await reload();
      fetchArchive();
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
          {adminOn && <Button size="sm" variant="outline" onClick={() => editCaseId(r)}>Edit Case ID</Button>}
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
      <Card>
        <CardHeader
          icon={Search}
          title={`All Cases Archive (${archive.total})`}
          subtitle="Server-paginated search across all dates · Fast even with 10,000+ cases"
        />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Input placeholder="Search Case ID, customer, phone, serial or technician…" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} className="pl-9" />
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            </div>
            <div className="w-full sm:w-48">
              <Select value={techId} onChange={(e) => { setTechId(e.target.value); setPg(1); }}>
                <option value="">All Technicians</option>
                {(state?.technicians || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </div>
            <div className="flex gap-1.5">
              {[['', 'All'], ['pending', 'Unseen / Pending'], ['discount', 'Discount Pending']].map(([val, lbl]) => (
                <button
                  key={val}
                  onClick={() => { setStatusFilter(val); setPg(1); }}
                  className={`rounded-xl px-3 py-2 text-xs font-bold border cursor-pointer transition ${
                    statusFilter === val
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className={`divide-y divide-slate-100 dark:divide-slate-800 transition-opacity ${pgLoading ? 'opacity-60' : ''}`}>
            {archive.items.length ? archive.items.map((r) => <ReportRow key={r.id} r={r} />) : (
              <p className="py-6 text-center text-sm text-slate-500">No matching cases found.</p>
            )}
          </div>

          <Pagination
            page={archive.page}
            totalPages={archive.totalPages}
            total={archive.total}
            limit={lim}
            loading={pgLoading}
            onPage={(p) => setPg(p)}
            onLimit={(l) => { setLim(l); setPg(1); }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
