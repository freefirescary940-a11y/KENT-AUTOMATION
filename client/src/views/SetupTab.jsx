import React, { useState, useRef } from 'react';
import {
  Cloud, Database, HardDrive, Zap, Mail, Bell, Download, Upload, Shield,
  Package, Wrench, Eye, KeyRound, LogOut, Trash2, Plus, Save, Search, ChevronDown, FolderArchive
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge, Input, Progress, Pagination } from '@/components/ui';
import { num, sid, today, downloadBlob, pay, csvBuild, R } from '@/lib/utils';
import { buildZip, readZip, bytesToDataUrl } from '@/lib/zip';

export default function SetupTab({ state, adminOn, token, api, reload, toast, onTokenUpdate, confirmDialog, promptDialog }) {
  const { storage: usage, saveError, mailQuota, settings, items, technicians: techs, managers, adminId, adminDefault, adminEmails = [], editors = [] } = state;

  const [thr, setThr] = useState(String(settings?.lowStockThreshold ?? 2));
  const [amc, setAmc] = useState(String(settings?.amcDays ?? 180));
  const [lowEmail, setLowEmail] = useState(settings?.lowStockEmail !== false);
  const [newAdm, setNewAdm] = useState({ name: '', email: '' });
  const [newEd, setNewEd] = useState({ name: '', email: '' });

  const [newItem, setNewItem] = useState({ name: '', price: '', hsn: '', partCode: '' });
  const [editItems, setEditItems] = useState({});
  const [itemsOpen, setItemsOpen] = useState(false);
  const [itemFilter, setItemFilter] = useState('');
  const [itemPg, setItemPg] = useState(1);
  const [itemLim, setItemLim] = useState(10);
  const [newTech, setNewTech] = useState({ id: '', name: '', password: '' });
  const [newMgr, setNewMgr] = useState({ id: '', name: '', password: '' });
  const [importing, setImporting] = useState(false);
  const [zipStatus, setZipStatus] = useState('');
  const importRef = useRef(null);
  const importModeRef = useRef('merge');

  const dlDataZip = async () => {
    setZipStatus('Fetching database snapshot…');
    try {
      const r = await fetch('/api/export/full.json', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Could not fetch full backup');
      const full = await r.json();
      const photos = Array.isArray(full.photos) ? full.photos : [];
      const reps = Array.isArray(full.data?.reports) ? full.data.reports : [];

      // Build Excel-ready All Customer Cases CSV (with photo filenames & GPS & serial)
      const casesCsv = csvBuild([
        ['Date', 'Case ID', 'Type', 'Technician', 'Customer Name', 'Phone', 'Address', 'Spares Used', 'Subtotal', 'Discount', 'Discount Status', 'Total Payable', 'Payment Mode', 'GPS', 'Serial No', 'Bill Photo', 'PhonePe Photo', 'Serial Photo', 'Notes']
      ].concat(
        reps.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).map((x) => [
          x.date || '', x.caseId || '', x.type || 'Service', x.techName || x.techId || '',
          x.customer || '', x.phone || '', x.address || '',
          (x.lines || []).map((l) => `${l.name} x${l.qty} ${l.foc ? 'FOC' : '@' + l.price}`).concat(x.other ? ['Service ' + x.other] : []).join('; ') || (x.serviceOnly ? 'Service only' : '-'),
          x.subtotal || 0, x.discount || 0, x.dstatus || 'none', pay(x), x.payMode || 'Cash',
          x.geo ? `${x.geo.lat},${x.geo.lng}` : '', x.serial?.no || '',
          x.billFile ? `data/uploads/${x.billFile}` : '',
          x.payFile ? `data/uploads/${x.payFile}` : '',
          x.serial?.file ? `data/uploads/${x.serial.file}` : '',
          x.notes || ''
        ])
      ));

      // Build Deduplicated Customer Directory CSV
      const cMap = {};
      reps.forEach((x) => {
        const ph = String(x.phone || '').replace(/\D/g, '');
        const k = ph || ('n:' + String(x.customer || '').toLowerCase().trim());
        if (!k || k === 'n:') return;
        const c = cMap[k] || (cMap[k] = { name: x.customer || '', phone: x.phone || '', address: x.address || '', visits: 0, lastDate: '', spent: 0 });
        c.visits++;
        c.spent += pay(x);
        if ((x.date || '') >= c.lastDate) { c.lastDate = x.date || ''; if (x.customer) c.name = x.customer; if (x.phone) c.phone = x.phone; if (x.address) c.address = x.address; }
      });
      const dirRows = Object.values(cMap).sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)));
      const dirCsv = csvBuild([['Customer Name', 'Phone', 'Address', 'Total Visits', 'Last Visit Date', 'Total Spent (Rs)']].concat(
        dirRows.map((c) => [c.name, c.phone, c.address, c.visits, c.lastDate, Math.round(c.spent)])
      ));

      // Build Offline Standalone Customer & Photos Viewer HTML (double-click after unzip to browse customers + photos offline!)
      const escH = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
      const cardsHtml = reps.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).map((x) => {
        const spares = (x.lines || []).map((l) => `${l.name} x${l.qty}${l.foc ? ' (FOC)' : ' (' + R(l.qty * l.price) + ')'}`).concat(x.other ? ['Service ' + R(x.other)] : []).join(', ') || 'Service only';
        const imgs = [
          x.billFile ? `<a href="../data/uploads/${escH(x.billFile)}" target="_blank"><img src="../data/uploads/${escH(x.billFile)}" alt="Bill"/><span>Bill Photo</span></a>` : '',
          x.payFile ? `<a href="../data/uploads/${escH(x.payFile)}" target="_blank"><img src="../data/uploads/${escH(x.payFile)}" alt="PhonePe"/><span>PhonePe</span></a>` : '',
          x.serial?.file ? `<a href="../data/uploads/${escH(x.serial.file)}" target="_blank"><img src="../data/uploads/${escH(x.serial.file)}" alt="Serial"/><span>Serial/Card</span></a>` : ''
        ].filter(Boolean).join('');
        const searchKey = escH(`${x.customer} ${x.phone} ${x.caseId} ${x.address} ${x.techName} ${x.date} ${x.serial?.no || ''}`.toLowerCase());
        return `<div class="card" data-q="${searchKey}"><div class="top"><div><b>${escH(x.customer)}</b> <span class="badge">Case ${escH(x.caseId || '-')}</span> <span class="badge b2">${escH(x.payMode || 'Cash')}</span></div><div class="amt">${escH(R(pay(x)))}</div></div><div class="meta">${escH(x.date)} · Tech: ${escH(x.techName)} · Ph: ${escH(x.phone || '-')} · ${escH(x.address || '-')}</div><div class="sp">${escH(spares)}</div>${x.serial ? `<div class="meta">Serial: <b>${escH(x.serial.no)}</b></div>` : ''}${x.notes ? `<div class="meta">Notes: ${escH(x.notes)}</div>` : ''}${imgs ? `<div class="imgs">${imgs}</div>` : ''}</div>`;
      }).join('');
      const offlineHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kent Service Offline Customer Backup (${today()})</title><style>body{font-family:system-ui,Segoe UI,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:18px}h1{margin:0 0 4px;font-size:20px;color:#fff}.sub{color:#94a3b8;font-size:13px;margin-bottom:14px}input{width:100%;max-width:460px;padding:10px 14px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:14px;margin-bottom:16px}.card{background:#1e293b;border:1px solid #334155;border-radius:14px;padding:14px;margin-bottom:12px}.top{display:flex;justify-content:space-between;gap:10px;align-items:center}.amt{font-weight:800;font-size:16px;color:#38bdf8}.badge{background:#0ea5e933;color:#7dd3fc;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700}.b2{background:#10b98133;color:#6ee7b7}.meta{font-size:12px;color:#94a3b8;margin-top:4px}.sp{font-size:13px;margin-top:6px;color:#f1f5f9}.imgs{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}.imgs a{text-decoration:none;color:#94a3b8;font-size:11px;display:flex;flex-direction:column;align-items:center;gap:4px}.imgs img{height:110px;border-radius:8px;border:1px solid #475569;object-fit:cover}</style></head><body><h1>Sri Rajammathalli Services — Offline Customer &amp; Photo Backup</h1><div class="sub">Exported ${escH(today())} · ${reps.length} Cases · ${dirRows.length} Customers · ${photos.length} Photos</div><input id="q" placeholder="Search customer name, phone, Case ID, address, date, serial…" oninput="const v=this.value.toLowerCase();document.querySelectorAll('.card').forEach(c=>c.style.display=c.dataset.q.includes(v)?'':'none')">${cardsHtml || '<p>No customer cases in this backup.</p>'}</body></html>`;

      const entries = [
        { name: 'data/db.json', data: JSON.stringify(full.data, null, 2) },
        { name: 'customers/All-Customer-Cases.csv', data: casesCsv },
        { name: 'customers/Customer-Directory.csv', data: dirCsv },
        { name: 'customers/OPEN-CUSTOMER-BACKUP.html', data: offlineHtml },
        { name: 'data/README.txt', data: `Kent Service Full Data & Customer Backup\nExported: ${full.saved}\nRecords: ${(full.data?.items || []).length} items, ${reps.length} customer cases, ${dirRows.length} unique customers, ${(full.data?.estimates || []).length} estimates\nPhotos: ${photos.length}\n\nWhat is inside:\n- data/db.json + data/uploads/*  -> Full server backup (import into any Kent Service website)\n- customers/All-Customer-Cases.csv -> Open in Excel (all customer cases, spares, totals & photo links)\n- customers/Customer-Directory.csv -> Open in Excel (deduplicated customer phonebook)\n- customers/OPEN-CUSTOMER-BACKUP.html -> Double-click in Chrome/Edge to search customers & view all photos offline!` }
      ];
      let got = 0;
      for (let i = 0; i < photos.length; i += 4) {
        const batch = photos.slice(i, i + 4);
        await Promise.all(batch.map(async (name) => {
          try {
            const pr = await fetch(`/api/files/${encodeURIComponent(name)}`, { headers: { Authorization: 'Bearer ' + token } });
            if (pr.ok) {
              const buf = new Uint8Array(await pr.arrayBuffer());
              entries.push({ name: `data/uploads/${name}`, data: buf });
              got++;
            }
          } catch (e) {}
        }));
        setZipStatus(`Packing customer photos (${Math.min(i + batch.length, photos.length)}/${photos.length})…`);
      }
      setZipStatus('Building full ZIP archive…');
      const zipBlob = buildZip(entries);
      downloadBlob(`kent-full-backup-${today()}.zip`, zipBlob);
      toast(`Downloaded full backup ZIP (${reps.length} cases, ${dirRows.length} customers, ${got} photos)`, 'success');
      await reload();
    } catch (e) {
      toast('ZIP export failed: ' + e.message, 'error');
    } finally {
      setZipStatus('');
    }
  };

  const obj = usage?.objectStorage;
  const mq = mailQuota;

  const dlBackup = async (kind) => {
    try {
      const map = {
        sales: ['/api/export/sales.csv', `kent-sales-${today()}.csv`],
        stock: ['/api/export/stock.csv', `kent-stock-${today()}.csv`],
        audit: ['/api/export/audit.csv', `kent-audit-${today()}.csv`],
        full: ['/api/export/full.json', `kent-full-portable-backup-${today()}.json`]
      };
      const [url, fname] = map[kind] || map.full;
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Download failed');
      downloadBlob(fname, await r.blob());
      toast(`Downloaded ${fname}`, 'success');
      if (kind === 'full') await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const triggerImport = (mode) => {
    importModeRef.current = mode;
    if (importRef.current) {
      importRef.current.value = '';
      importRef.current.click();
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mode = importModeRef.current;
    try {
      let data = null;
      let zipPhotos = [];
      if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
        setZipStatus('Reading ZIP archive…');
        const entries = await readZip(await file.arrayBuffer());
        const dbEntry = entries.find((x) => /(^|\/)db\.json$/i.test(x.name) || /\.json$/i.test(x.name));
        if (!dbEntry) throw new Error('No db.json found inside ZIP');
        const raw = JSON.parse(new TextDecoder().decode(dbEntry.data));
        data = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
        zipPhotos = entries.filter((x) => /uploads\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(x.name));
        setZipStatus('');
      } else {
        const raw = JSON.parse(await file.text());
        data = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
      }
      if (!data || (!Array.isArray(data.items) && !Array.isArray(data.reports))) {
        return toast('Invalid backup file (expected db.json or data/ .zip)', 'error');
      }
      const word = mode === 'merge' ? 'IMPORT' : 'RESTORE';
      const summary = `${(data.items || []).length} items, ${(data.technicians || []).length} techs, ${(data.reports || []).length} reports, ${(data.estimates || []).length} estimates${zipPhotos.length ? `, ${zipPhotos.length} photos` : ''}`;
      const typed = await promptDialog({
        title: mode === 'merge' ? 'Merge Import Backup?' : 'Full Replace Restore?',
        message: mode === 'merge'
          ? `This will safely MERGE (${summary}) into your live database without deleting existing records.\n\nType IMPORT to confirm:`
          : `WARNING: This will REPLACE all live records with (${summary}). Your admin login stays safe.\n\nType RESTORE to confirm:`,
        placeholder: word,
        confirmLabel: mode === 'merge' ? 'Merge Data' : 'Replace & Restore'
      });
      if (!typed) return;
      if (typed.trim() !== word) return toast(`Cancelled — you must type ${word} exactly`, 'error');
      setImporting(true);
      setZipStatus('Restoring database records…');
      const res = await api('POST', '/api/restore', { mode, confirm: word, data });
      let phOk = 0;
      for (let i = 0; i < zipPhotos.length; i++) {
        const zf = zipPhotos[i];
        const fname = zf.name.split('/').pop();
        setZipStatus(`Uploading photo ${i + 1}/${zipPhotos.length} to cloud storage…`);
        try {
          await api('POST', '/api/restore/photo', { name: fname, data: bytesToDataUrl(zf.data, fname) });
          phOk++;
        } catch (err) {}
      }
      toast(`${mode === 'merge' ? 'Imported & merged' : 'Restored'} (${res.counts?.items || 0} items, ${res.counts?.reports || 0} reports${phOk ? `, ${phOk} photos` : ''})`, 'success');
      await reload(true);
    } catch (err) {
      toast('Import failed: ' + err.message, 'error');
    } finally {
      setImporting(false);
      setZipStatus('');
    }
  };

  const saveSettings = async () => {
    try {
      await api('POST', '/api/settings', { lowStockThreshold: num(thr), amcDays: num(amc), lowStockEmail: lowEmail });
      toast('Alert & AMC settings saved', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const changeAdminPw = async () => {
    const p = await promptDialog({ title: 'Change Admin Password', message: 'Enter a strong password (minimum 8 characters). All old sessions will be logged out.', password: true, minLen: 8, placeholder: 'New admin password…', confirmLabel: 'Update Password' });
    if (!p) return;
    try {
      const r = await api('POST', '/api/admin/password', { password: p });
      if (r.token) onTokenUpdate(r.token);
      toast('Admin password updated (old sessions revoked)', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const logoutAllAdmin = async () => {
    const ok = await confirmDialog({ title: 'Logout All Other Admin Devices?', message: 'Every other browser or phone signed in as Admin will be immediately signed out.', danger: true, confirmLabel: 'Revoke Other Sessions' });
    if (!ok) return;
    try {
      const r = await api('POST', '/api/admin/logout-all');
      if (r.token) onTokenUpdate(r.token);
      toast('All other admin sessions revoked', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const changePrimaryAdminEmail = async () => {
    const cur = adminEmails.find((a) => a.primary)?.email || '';
    const em = await promptDialog({
      title: 'Change Primary Admin Email',
      message: `Current primary email: ${cur || '-'}\n\nEnter the new primary admin email (used for Admin OTP login & Low Stock Alerts):`,
      placeholder: 'new-admin@gmail.com',
      confirmLabel: 'Update Primary Email'
    });
    if (!em) return;
    try {
      await api('PUT', '/api/admin/emails/primary', { email: em.trim() });
      toast('Primary admin email updated!', 'success');
      await reload(true);
    } catch (e) { toast(e.message, 'error'); }
  };

  const addAdminEmail = async () => {
    const email = newAdm.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('Enter a valid email address', 'error');
    try {
      await api('POST', '/api/admin/emails', { name: newAdm.name.trim() || 'Admin', email });
      setNewAdm({ name: '', email: '' });
      toast(`Admin added: ${email}`, 'success');
      await reload(true);
    } catch (e) { toast(e.message, 'error'); }
  };

  const makePrimaryAdmin = async (email) => {
    const ok = await confirmDialog({
      title: 'Set as Primary Admin Email?',
      message: `Make ${email} the Primary Admin email? Low stock email alerts will be sent to this address.`,
      confirmLabel: 'Set Primary'
    });
    if (!ok) return;
    try {
      await api('PUT', '/api/admin/emails/primary', { email });
      toast(`${email} is now Primary Admin`, 'success');
      await reload(true);
    } catch (e) { toast(e.message, 'error'); }
  };

  const removeAdminEmail = async (email) => {
    const ok = await confirmDialog({
      title: `Remove Admin "${email}"?`,
      message: `Immediately revoke Admin OTP access and active sessions for ${email}?`,
      danger: true,
      confirmLabel: 'Remove Admin'
    });
    if (!ok) return;
    try {
      await api('DELETE', `/api/admin/emails/${encodeURIComponent(email)}`);
      toast(`Removed admin ${email}`, 'success');
      await reload(true);
    } catch (e) { toast(e.message, 'error'); }
  };

  const addEditor = async () => {
    const email = newEd.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('Enter a valid email address', 'error');
    try {
      await api('POST', '/api/editors', { name: newEd.name.trim() || 'Editor', email });
      setNewEd({ name: '', email: '' });
      toast(`Editor added: ${email}`, 'success');
      await reload(true);
    } catch (e) { toast(e.message, 'error'); }
  };
  const logoutEditor = async (email) => {
    const ok = await confirmDialog({ title: `Force logout "${email}"?`, message: 'Every device signed in as this editor is signed out immediately.', danger: true, confirmLabel: 'Force Logout' });
    if (!ok) return;
    try { await api('POST', `/api/editors/${encodeURIComponent(email)}/logout`); toast('Editor logged out', 'success'); } catch (e) { toast(e.message, 'error'); }
  };
  const removeEditor = async (email) => {
    const ok = await confirmDialog({ title: `Remove editor "${email}"?`, message: 'Access stops immediately. Their saved bills are kept safely and come back if you add the same email again.', danger: true, confirmLabel: 'Remove Editor' });
    if (!ok) return;
    try { await api('DELETE', `/api/editors/${encodeURIComponent(email)}`); toast(`Removed editor ${email}`, 'success'); await reload(true); } catch (e) { toast(e.message, 'error'); }
  };

  const addItem = async () => {
    if (!newItem.name.trim() || !num(newItem.price) || !newItem.hsn.trim() || !newItem.partCode.trim()) {
      return toast('Enter name, price, HSN and Part code', 'error');
    }
    try {
      await api('POST', '/api/items', { name: newItem.name.trim(), price: num(newItem.price), hsn: newItem.hsn.trim(), partCode: newItem.partCode.trim() });
      setNewItem({ name: '', price: '', hsn: '', partCode: '' });
      toast('Item added', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const saveItem = async (i) => {
    const ed = editItems[i.id] || i;
    try {
      await api('PUT', `/api/items/${i.id}`, { price: num(ed.price), hsn: String(ed.hsn || '').trim(), partCode: String(ed.partCode || '').trim() });
      toast(`Saved ${i.name}`, 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const delItem = async (i) => {
    const ok = await confirmDialog({ title: `Delete "${i.name}"?`, message: 'This spare item will be removed from the active price list.', danger: true, confirmLabel: 'Delete Item' });
    if (!ok) return;
    try { await api('DELETE', `/api/items/${i.id}`); toast('Item deleted', 'success'); await reload(); } catch (e) { toast(e.message, 'error'); }
  };

  const addTech = async () => {
    const id = sid(newTech.id);
    if (!id || !newTech.name.trim() || newTech.password.length < 6) return toast('Enter ID, name and password (min 6 chars)', 'error');
    try {
      await api('POST', '/api/technicians', { id, name: newTech.name.trim(), password: newTech.password });
      setNewTech({ id: '', name: '', password: '' });
      toast('Technician created', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const resetTechPw = async (id) => {
    const p = await promptDialog({ title: `Reset Password – ${id}`, message: 'Enter a new password (minimum 6 characters). Old sessions will be signed out.', password: true, minLen: 6, placeholder: 'New technician password…', confirmLabel: 'Reset Password' });
    if (!p) return;
    try { await api('POST', `/api/technicians/${id}/password`, { password: p }); toast('Password updated & old sessions revoked', 'success'); } catch (e) { toast(e.message, 'error'); }
  };

  const forceLogoutTech = async (id) => {
    const ok = await confirmDialog({ title: `Force Logout "${id}"?`, message: 'Immediately revoke all active login tokens on this technician’s phone.', danger: true, confirmLabel: 'Force Logout' });
    if (!ok) return;
    try { await api('POST', `/api/technicians/${id}/logout`); toast('Technician logged out', 'success'); await reload(); } catch (e) { toast(e.message, 'error'); }
  };

  const delTech = async (id) => {
    const ok = await confirmDialog({ title: `Delete Technician "${id}"?`, message: 'This technician account will be removed and logged out immediately.', danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try { await api('DELETE', `/api/technicians/${id}`); toast('Technician deleted', 'success'); await reload(); } catch (e) { toast(e.message, 'error'); }
  };

  const addMgr = async () => {
    const id = sid(newMgr.id);
    if (!id || !newMgr.name.trim() || newMgr.password.length < 6) return toast('Enter ID, name and password (min 6 chars)', 'error');
    try {
      await api('POST', '/api/managers', { id, name: newMgr.name.trim(), password: newMgr.password });
      setNewMgr({ id: '', name: '', password: '' });
      toast('View-only manager created', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const resetMgrPw = async (id) => {
    const p = await promptDialog({ title: `Reset Manager Password – ${id}`, message: 'Enter a new password (minimum 6 characters).', password: true, minLen: 6, placeholder: 'New manager password…', confirmLabel: 'Reset Password' });
    if (!p) return;
    try { await api('POST', `/api/managers/${id}/password`, { password: p }); toast('Manager password updated', 'success'); } catch (e) { toast(e.message, 'error'); }
  };

  const forceLogoutMgr = async (id) => {
    const ok = await confirmDialog({ title: `Force Logout Manager "${id}"?`, message: 'Immediately revoke all active sessions for this manager.', danger: true, confirmLabel: 'Force Logout' });
    if (!ok) return;
    try { await api('POST', `/api/managers/${id}/logout`); toast('Manager logged out', 'success'); await reload(); } catch (e) { toast(e.message, 'error'); }
  };

  const delMgr = async (id) => {
    const ok = await confirmDialog({ title: `Delete Manager "${id}"?`, message: 'This view-only manager account will be removed.', danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try { await api('DELETE', `/api/managers/${id}`); toast('Manager deleted', 'success'); await reload(); } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      {/* 4-Card Cloud Storage & Services Dashboard */}
      <Card>
        <CardHeader icon={Cloud} title="Cloud Storage & Infrastructure" subtitle="Live status across Supabase, Backblaze B2, Upstash Redis & Brevo" />
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Supabase */}
            <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/60 bg-gradient-to-br from-emerald-500/10 to-transparent p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                <span>{usage?.dbProvider || 'Supabase DB'}</span>
                <Database className="h-4 w-4" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                {usage ? `${usage.usedMB} MB` : '-'} <span className="text-xs font-semibold text-slate-500">/ {usage?.limitMB || 500} MB</span>
              </div>
              <Progress value={usage?.percent || 0} color={(usage?.percent || 0) >= 80 ? 'bg-rose-600' : 'bg-emerald-600'} />
              <div className="text-xs text-slate-500">{usage?.percent || 0}% used · Records &amp; audit logs</div>
            </div>

            {/* Backblaze B2 */}
            <div className="rounded-2xl border border-blue-200/70 dark:border-blue-900/60 bg-gradient-to-br from-blue-500/10 to-transparent p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-blue-700 dark:text-blue-400">
                <span>{obj?.provider || 'Photo Storage'}</span>
                <HardDrive className="h-4 w-4" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                {obj ? `${obj.usedMB} MB` : `${usage?.photosMB || 0} MB`} <span className="text-xs font-semibold text-slate-500">/ {obj ? `${(obj.limitMB / 1024).toFixed(0)} GB` : 'DB'}</span>
              </div>
              <Progress value={obj?.percent || 0} color="bg-blue-600" />
              <div className="text-xs text-slate-500">{obj ? `${obj.photoCount} photo(s) · Bucket ${obj.bucket}` : `${usage?.photoCount || 0} photo(s)`}</div>
            </div>

            {/* Upstash Redis */}
            <div className="rounded-2xl border border-violet-200/70 dark:border-violet-900/60 bg-gradient-to-br from-violet-500/10 to-transparent p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-violet-700 dark:text-violet-400">
                <span>Upstash Redis</span>
                <Zap className="h-4 w-4" />
              </div>
              <div className={`text-lg font-extrabold ${usage?.redis ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                {usage?.redis ? '● Online' : 'Offline'}
              </div>
              <div className="text-xs text-slate-500 leading-relaxed">
                {usage?.redis ? 'Sub-20ms read cache, live sync & global brute-force rate limit (sin1)' : 'Using local memory fallback'}
              </div>
            </div>

            {/* Brevo Mail */}
            <div className="rounded-2xl border border-amber-200/70 dark:border-amber-900/60 bg-gradient-to-br from-amber-500/10 to-transparent p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-amber-700 dark:text-amber-400">
                <span>Mail ({(usage?.mailProvider || 'none').toUpperCase()})</span>
                <Mail className="h-4 w-4" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                {mq ? `${mq.used}` : '0'} <span className="text-xs font-semibold text-slate-500">/ {mq?.limit || 300} today</span>
              </div>
              <Progress value={mq ? (mq.used / mq.limit) * 100 : 0} color="bg-amber-500" />
              <div className="text-xs text-slate-500">Alerts cap: {mq?.alertCap || 220} · 80 reserved for OTP</div>
            </div>
          </div>
          {saveError && <p className="mt-3 text-sm font-bold text-rose-600">⚠ Database save error: {saveError}</p>}
        </CardContent>
      </Card>

      {/* Alerts & AMC Settings + Backups */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon={Bell} title="Alerts, Brevo Quota & AMC Settings" />
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Input label="Low Stock Threshold (≤ qty)" type="number" min={0} max={50} value={thr} onChange={(e) => setThr(e.target.value)} disabled={!adminOn} />
              <Input label="AMC Filter Reminder (days)" type="number" min={30} max={730} value={amc} onChange={(e) => setAmc(e.target.value)} disabled={!adminOn} />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={lowEmail} onChange={(e) => setLowEmail(e.target.checked)} disabled={!adminOn} className="h-4 w-4 accent-blue-600" />
              Send Low Stock Email Alerts via Brevo (24h cooldown, capped at 220/day)
            </label>
            {adminOn && <Button size="sm" onClick={saveSettings}><Save className="h-3.5 w-3.5" /> Save Alert Settings</Button>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader icon={Download} title="Data Portability – Export & Import" subtitle="Download exact data/ folder (db.json + uploads/) or migrate to any server" />
          <CardContent className="space-y-4">
            <input ref={importRef} type="file" accept=".zip,.json,application/zip,application/json" onChange={handleImportFile} className="hidden" />
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-500">Export Data</div>
              <div className="flex flex-wrap gap-2">
                {adminOn && (
                  <Button size="sm" variant="primary" disabled={!!zipStatus} onClick={dlDataZip}>
                    <FolderArchive className="h-3.5 w-3.5" /> Full data/ Folder (.zip)
                  </Button>
                )}
                {adminOn && <Button size="sm" variant="secondary" disabled={!!zipStatus} onClick={() => dlBackup('full')}><Download className="h-3.5 w-3.5" /> db.json Only</Button>}
                <Button size="sm" variant="outline" onClick={() => dlBackup('sales')}><Download className="h-3.5 w-3.5" /> Sales CSV</Button>
                <Button size="sm" variant="outline" onClick={() => dlBackup('stock')}><Download className="h-3.5 w-3.5" /> Stock CSV</Button>
                <Button size="sm" variant="outline" onClick={() => dlBackup('audit')}><Download className="h-3.5 w-3.5" /> Audit CSV</Button>
              </div>
              {zipStatus && <div className="text-xs font-bold text-blue-600 dark:text-blue-400 animate-pulse">{zipStatus}</div>}
              <p className="text-[11px] text-slate-500">
                <b>Full data/ Folder (.zip)</b> downloads everything: <code className="font-mono">data/db.json</code>, every customer Bill/PhonePe/Serial photo in <code className="font-mono">data/uploads/</code>, Excel CSVs (<code className="font-mono">customers/All-Customer-Cases.csv</code> &amp; <code className="font-mono">Customer-Directory.csv</code>), plus an offline clickable viewer (<code className="font-mono">OPEN-CUSTOMER-BACKUP.html</code>)!
              </p>
            </div>
            {adminOn && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Import / Restore (.zip or .json)</div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="success" disabled={importing || !!zipStatus} onClick={() => triggerImport('merge')}><Upload className="h-3.5 w-3.5" /> Safe Merge Import</Button>
                  <Button size="sm" variant="danger" disabled={importing || !!zipStatus} onClick={() => triggerImport('replace')}><Upload className="h-3.5 w-3.5" /> Full Replace Restore</Button>
                </div>
              </div>
            )}
            {adminOn && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Admin Security ({adminId})</div>
                {adminDefault && <Badge variant="danger">Still using default password – please change it</Badge>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="secondary" onClick={changeAdminPw}><KeyRound className="h-3.5 w-3.5" /> Change Admin Password</Button>
                  <Button size="sm" variant="danger" onClick={logoutAllAdmin}><LogOut className="h-3.5 w-3.5" /> Logout All Other Devices</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {adminOn && (
        <>
          {/* Admin Accounts & Email OTP Access */}
          <Card>
            <CardHeader
              icon={Shield}
              title={`Admin Emails & OTP Access (${adminEmails.length})`}
              subtitle="Change primary admin email or add extra full-access admins (login via Email OTP)"
              action={
                <Button size="sm" variant="primary" onClick={changePrimaryAdminEmail}>
                  <Mail className="h-3.5 w-3.5" /> Change Primary Email
                </Button>
              }
            />
            <CardContent className="space-y-4">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 px-3">
                {adminEmails.map((a) => (
                  <div key={a.email} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{a.name}</span>
                        {a.primary ? <Badge variant="success">Primary · Alerts + OTP</Badge> : <Badge variant="primary">Admin · OTP</Badge>}
                      </div>
                      <div className="text-xs font-mono text-slate-500 break-all mt-0.5">{a.email}</div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!a.primary && (
                        <Button size="sm" variant="outline" onClick={() => makePrimaryAdmin(a.email)}>Make Primary</Button>
                      )}
                      {adminEmails.length > 1 && (
                        <Button size="sm" variant="danger" onClick={() => removeAdminEmail(a.email)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2.5">
                <div className="text-xs font-bold uppercase text-slate-500">Add Another Admin (Full Access via Email OTP)</div>
                <div className="grid gap-2.5 sm:grid-cols-3 sm:items-end">
                  <Input label="Admin Name" placeholder="e.g. Partner / Co-Owner" value={newAdm.name} onChange={(e) => setNewAdm((p) => ({ ...p, name: e.target.value }))} />
                  <Input label="Admin Email *" type="email" placeholder="partner@gmail.com" value={newAdm.email} onChange={(e) => setNewAdm((p) => ({ ...p, email: e.target.value }))} />
                  <Button onClick={addAdminEmail}><Plus className="h-4 w-4" /> Add Admin Email</Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Editors: separate billing & estimation workspace (cannot see any owner data) */}
          <Card>
            <CardHeader
              icon={Eye}
              title={`Editors (${editors.length})`}
              subtitle="Give a friend a separate Billing + Estimation workspace. They log in with Email OTP and can NOT see your stock, sales or customers."
            />
            <CardContent className="space-y-4">
              {editors.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 px-3">
                  {editors.map((e) => (
                    <div key={e.email} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{e.name}</span>
                          <Badge variant="primary">Editor · OTP</Badge>
                        </div>
                        <div className="text-xs font-mono text-slate-500 break-all mt-0.5">{e.email}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => logoutEditor(e.email)}><LogOut className="h-3.5 w-3.5" /> Logout</Button>
                        <Button size="sm" variant="danger" onClick={() => removeEditor(e.email)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2.5">
                <div className="text-xs font-bold uppercase text-slate-500">Add Editor</div>
                <div className="grid gap-2.5 sm:grid-cols-3 sm:items-end">
                  <Input label="Name" placeholder="e.g. Friend's name" value={newEd.name} onChange={(e) => setNewEd((p) => ({ ...p, name: e.target.value }))} />
                  <Input label="Email *" type="email" placeholder="friend@gmail.com" value={newEd.email} onChange={(e) => setNewEd((p) => ({ ...p, email: e.target.value }))} />
                  <Button onClick={addEditor}><Plus className="h-4 w-4" /> Add Editor</Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Items & Prices (Collapsible) */}
          <Card className="overflow-hidden">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setItemsOpen((o) => !o)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setItemsOpen((o) => !o)}
              className="cursor-pointer select-none hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
            >
              <CardHeader
                icon={Package}
                title={`Spares / Items Price List (${items.length})`}
                subtitle={`Server-enforced prices including 18% GST · Click to ${itemsOpen ? 'hide' : 'manage items'}`}
                action={
                  <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    {itemsOpen ? 'Hide' : 'Show'}
                    <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${itemsOpen ? 'rotate-180' : ''}`} />
                  </span>
                }
              />
            </div>
            {itemsOpen && (
            <CardContent className="space-y-4 border-t border-slate-100 dark:border-slate-800">
              {items.length > 0 && (() => {
                const matched = items.filter((i) => !itemFilter.trim() || `${i.name} ${i.hsn || ''} ${i.partCode || ''}`.toLowerCase().includes(itemFilter.toLowerCase()));
                const totP = Math.max(1, Math.ceil(matched.length / itemLim));
                const safeP = Math.min(itemPg, totP);
                const visible = matched.slice((safeP - 1) * itemLim, safeP * itemLim);
                return (
                <div className="space-y-3">
                  <div className="relative max-w-xs">
                    <Input placeholder="Search item, HSN or part code…" value={itemFilter} onChange={(e) => { setItemFilter(e.target.value); setItemPg(1); }} className="pl-9" />
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  </div>
                  {visible.map((i) => {
                    const ed = editItems[i.id] || i;
                    return (
                      <div key={i.id} className="grid gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 sm:grid-cols-12 sm:items-end">
                        <div className="sm:col-span-3 font-bold text-slate-900 dark:text-white text-sm">{i.name}</div>
                        <div className="sm:col-span-2"><Input label="Price (₹)" type="number" value={ed.price} onChange={(e) => setEditItems((m) => ({ ...m, [i.id]: { ...ed, price: e.target.value } }))} /></div>
                        <div className="sm:col-span-2"><Input label="HSN" value={ed.hsn || ''} onChange={(e) => setEditItems((m) => ({ ...m, [i.id]: { ...ed, hsn: e.target.value } }))} /></div>
                        <div className="sm:col-span-3"><Input label="Part Code" value={ed.partCode || ''} onChange={(e) => setEditItems((m) => ({ ...m, [i.id]: { ...ed, partCode: e.target.value } }))} /></div>
                        <div className="sm:col-span-2 flex gap-1.5">
                          <Button size="sm" variant="primary" onClick={() => saveItem(i)}><Save className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="danger" onClick={() => delItem(i)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                    );
                  })}
                  {matched.length > itemLim && (
                    <Pagination page={safeP} totalPages={totP} total={matched.length} limit={itemLim} limits={[10, 20, 50]} onPage={setItemPg} onLimit={(l) => { setItemLim(l); setItemPg(1); }} />
                  )}
                </div>
                );
              })()}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="text-xs font-bold uppercase text-slate-500 mb-3">Add New Spare / Item</div>
                <div className="grid gap-3 sm:grid-cols-5 sm:items-end">
                  <Input label="Item Name *" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
                  <Input label="Price incl. GST (₹) *" type="number" value={newItem.price} onChange={(e) => setNewItem({ ...newItem, price: e.target.value })} />
                  <Input label="HSN Code *" value={newItem.hsn} onChange={(e) => setNewItem({ ...newItem, hsn: e.target.value })} />
                  <Input label="Part Code *" value={newItem.partCode} onChange={(e) => setNewItem({ ...newItem, partCode: e.target.value })} />
                  <Button onClick={addItem}><Plus className="h-4 w-4" /> Add Item</Button>
                </div>
              </div>
            </CardContent>
            )}
          </Card>

          {/* Technicians + View-Only Managers */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader icon={Wrench} title={`Technicians (${techs.length})`} subtitle="One-click password reset & instant force logout" />
              <CardContent className="space-y-4">
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {techs.length ? techs.map((t) => (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-sm">{t.name}</div>
                        <div className="text-xs text-slate-500">ID: {t.id}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => resetTechPw(t.id)}><KeyRound className="h-3.5 w-3.5" /> Reset PW</Button>
                        <Button size="sm" variant="secondary" onClick={() => forceLogoutTech(t.id)}><LogOut className="h-3.5 w-3.5" /> Force Logout</Button>
                        <Button size="sm" variant="danger" onClick={() => delTech(t.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  )) : <p className="text-sm text-slate-500">No technicians yet.</p>}
                </div>
                <div className="grid gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4 sm:grid-cols-3">
                  <Input label="Login ID" value={newTech.id} onChange={(e) => setNewTech({ ...newTech, id: e.target.value })} />
                  <Input label="Name" value={newTech.name} onChange={(e) => setNewTech({ ...newTech, name: e.target.value })} />
                  <Input label="Password (min 6)" value={newTech.password} onChange={(e) => setNewTech({ ...newTech, password: e.target.value })} />
                </div>
                <Button className="w-full" onClick={addTech}><Plus className="h-4 w-4" /> Create Technician</Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader icon={Eye} title={`Managers / Accountants (${managers.length})`} subtitle="View-only role: can inspect reports, analytics & CSVs, cannot edit or delete" />
              <CardContent className="space-y-4">
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {managers.length ? managers.map((m) => (
                    <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-sm">{m.name}</div>
                        <div className="text-xs text-slate-500">ID: {m.id} · <Badge variant="primary">View-Only</Badge></div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => resetMgrPw(m.id)}><KeyRound className="h-3.5 w-3.5" /> Reset PW</Button>
                        <Button size="sm" variant="secondary" onClick={() => forceLogoutMgr(m.id)}><LogOut className="h-3.5 w-3.5" /> Force Logout</Button>
                        <Button size="sm" variant="danger" onClick={() => delMgr(m.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  )) : <p className="text-sm text-slate-500">No view-only managers yet.</p>}
                </div>
                <div className="grid gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4 sm:grid-cols-3">
                  <Input label="Manager ID" value={newMgr.id} onChange={(e) => setNewMgr({ ...newMgr, id: e.target.value })} />
                  <Input label="Name" value={newMgr.name} onChange={(e) => setNewMgr({ ...newMgr, name: e.target.value })} />
                  <Input label="Password (min 6)" value={newMgr.password} onChange={(e) => setNewMgr({ ...newMgr, password: e.target.value })} />
                </div>
                <Button className="w-full" variant="secondary" onClick={addMgr}><Plus className="h-4 w-4" /> Create View-Only Manager</Button>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
