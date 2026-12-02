import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Droplets, LayoutDashboard, Package, IndianRupee, BarChart3, ShieldAlert,
  Bot, FileText, Settings, Sun, Moon, LogOut, Eye, MapPin, CheckCircle2,
  XCircle, AlertCircle, Search, PanelLeftClose, PanelLeftOpen, RefreshCw,
  LayoutGrid, ArrowUp, X, Bell, AlertTriangle, Plus, ZoomIn, FileDown, FolderArchive
} from 'lucide-react';
import { apiCall, fileUrl } from '@/lib/api';
import { today, pay, R } from '@/lib/utils';
import { downloadCaseReceiptPdf } from '@/lib/pdf';
import { Button, Badge, Modal } from '@/components/ui';
import { ActionDialog, PhotoLightbox } from '@/components/Dialogs';
import CommandPalette from '@/components/CommandPalette';
import LoginView from '@/views/LoginView';
import OverviewTab from '@/views/OverviewTab';
import StockTab from '@/views/StockTab';
import SalesTab from '@/views/SalesTab';
import ArchiveTab from '@/views/ArchiveTab';
import InsightsTab from '@/views/InsightsTab';
import AuditTab from '@/views/AuditTab';
import SendingTab from '@/views/SendingTab';
import EstimateTab from '@/views/EstimateTab';
import SetupTab from '@/views/SetupTab';
import TechView from '@/views/TechView';
import EditorApp from '@/views/EditorApp';

function loadSavedAuth() {
  try {
    const raw = JSON.parse(localStorage.getItem('kentRemember') || sessionStorage.getItem('kentRemember') || 'null');
    if (raw?.token) return raw;
  } catch (e) {}
  return { token: '', sess: '', role: '', name: '' };
}

const VALID_TABS = ['overview', 'stock', 'sales', 'archive', 'est', 'insights', 'send', 'audit', 'setup'];
function loadSavedTab() {
  try {
    const h = (window.location.hash || '').replace(/^#/, '').trim();
    if (VALID_TABS.includes(h)) return h;
    const saved = localStorage.getItem('kentTab') || sessionStorage.getItem('kentTab') || '';
    if (VALID_TABS.includes(saved)) return saved;
  } catch (e) {}
  return 'overview';
}

export default function App() {
  const [auth, setAuth] = useState(loadSavedAuth);
  const [adminOtp, setAdminOtp] = useState(false);
  const [dark, setDark] = useState(() => {
    try {
      const t = localStorage.getItem('kentTheme');
      if (t) return t === 'dark';
    } catch (e) {}
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
  });
  const [tab, setTab] = useState(loadSavedTab);
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1100);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [date, setDate] = useState(today);
  const [state, setState] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [previewId, setPreviewId] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [lightbox, setLightbox] = useState({ src: '', title: '' });

  const confirmDialog = useCallback(
    (opts) => new Promise((resolve) => setDialog({ mode: 'confirm', ...opts, resolve })),
    []
  );
  const promptDialog = useCallback(
    (opts) => new Promise((resolve) => setDialog({ mode: 'prompt', ...opts, resolve })),
    []
  );
  const openPhoto = useCallback((src, title) => setLightbox({ src, title }), []);

  const revRef = useRef(-1);
  const etagRef = useRef('');
  const toastTimer = useRef(null);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 280);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const adminOn = auth.role === 'admin';
  const mgrOn = auth.role === 'manager';
  const canViewAll = adminOn || mgrOn;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('kentTheme', dark ? 'dark' : 'light'); } catch (e) {}
  }, [dark]);

  useEffect(() => {
    if (!VALID_TABS.includes(tab)) return;
    try {
      localStorage.setItem('kentTab', tab);
      sessionStorage.setItem('kentTab', tab);
      if (window.location.hash !== '#' + tab) {
        window.history.replaceState(null, '', '#' + tab);
      }
    } catch (e) {}
  }, [tab]);

  useEffect(() => {
    const onHash = () => {
      const h = (window.location.hash || '').replace(/^#/, '').trim();
      if (VALID_TABS.includes(h)) setTab(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const toast = useCallback((text, tone = 'info') => {
    setToastMsg({ text, tone });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 5000);
  }, []);

  const logout = useCallback(() => {
    setAuth({ token: '', sess: '', role: '', name: '' });
    setState(null);
    revRef.current = -1;
    try {
      localStorage.removeItem('kentRemember');
      sessionStorage.removeItem('kentRemember');
    } catch (e) {}
  }, []);

  const api = useCallback(
    (m, u, b) => apiCall(m, u, b, auth.token, () => { logout(); toast('Session expired. Please sign in again.', 'error'); }),
    [auth.token, logout, toast]
  );

  const reload = useCallback(async (force = false) => {
    if (!auth.token) return;
    if (force) setSyncing(true);
    try {
      const r = await fetch('/api/state' + (force ? '?force=1' : ''), {
        headers: {
          Authorization: 'Bearer ' + auth.token,
          ...(etagRef.current && !force ? { 'If-None-Match': etagRef.current } : {})
        }
      });
      if (r.status === 304) return;
      if (r.status === 401) { logout(); toast('Session expired. Please sign in again.', 'error'); return; }
      if (!r.ok) return;
      const et = r.headers.get('etag');
      if (et) etagRef.current = et;
      const s = await r.json();
      setState(s);
    } catch (e) {} finally {
      if (force) setTimeout(() => setSyncing(false), 300);
    }
  }, [auth.token, logout, toast]);

  useEffect(() => {
    fetch('/api/login-mode').then((r) => r.json()).then((j) => setAdminOtp(!!j?.adminOtp)).catch(() => {});
  }, []);

  useEffect(() => {
    if (auth.token) reload(true);
  }, [auth.token, reload]);

  useEffect(() => {
    if (!auth.token) return;
    const iv = setInterval(async () => {
      if (document.hidden) return;
      try {
        const j = await api('GET', '/api/rev');
        if (j.rev !== revRef.current) {
          revRef.current = j.rev;
          reload(false);
        }
      } catch (e) {}
    }, 5000);
    const vis = () => { if (!document.hidden) reload(false); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [auth.token, api, reload]);

  const onLoginSuccess = (res, remember) => {
    const next = { token: res.token, sess: res.id, role: res.role, name: res.name || res.id };
    setAuth(next);
    setTab(res.role === 'editor' ? 'billing' : 'overview');
    try {
      localStorage.removeItem('kentRemember');
      sessionStorage.removeItem('kentRemember');
      (remember ? localStorage : sessionStorage).setItem('kentRemember', JSON.stringify(next));
    } catch (e) {}
    toast(`Welcome back, ${next.name}!`, 'success');
  };

  const onTokenUpdate = (newToken) => {
    setAuth((prev) => {
      const next = { ...prev, token: newToken };
      try {
        if (localStorage.getItem('kentRemember')) localStorage.setItem('kentRemember', JSON.stringify(next));
        else sessionStorage.setItem('kentRemember', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  if (!auth.token) {
    return (
      <>
        <LoginView adminOtp={adminOtp} dark={dark} onToggleTheme={() => setDark((d) => !d)} api={api} onLoginSuccess={onLoginSuccess} toast={toast} />
        <ToastBanner toastMsg={toastMsg} />
      </>
    );
  }

  // Editors get a completely separate workspace: no owner data is ever loaded or shown to them.
  if (auth.role === 'editor') {
    return (
      <>
        <EditorApp auth={auth} dark={dark} setDark={setDark} logout={logout} toast={toast} confirmDialog={confirmDialog} />
        <ActionDialog dialog={dialog} onClose={() => setDialog(null)} />
        <ToastBanner toastMsg={toastMsg} />
      </>
    );
  }

  const pendingCount = (state?.reports || []).filter((r) => !r.seen || r.dstatus === 'pending').length;
  const lowCount = (state?.lowStock || []).length;
  const secAlerts = (state?.audit || []).filter((a) => a.sev === 'critical').length;
  const robotOnline = !!(state?.robotSeen && Date.now() - state.robotSeen < 3 * 60000);
  const previewRec = (state?.reports || []).find((r) => r.id === previewId) || null;

  const navGroups = [
    {
      title: 'Operations',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'stock', label: 'Stock', icon: Package, badge: lowCount },
        { id: 'sales', label: 'Sales', icon: IndianRupee, badge: pendingCount },
        { id: 'archive', label: 'Cases Archive', icon: FolderArchive },
        { id: 'est', label: 'Estimates', icon: FileText }
      ]
    },
    {
      title: 'Intelligence',
      items: [
        { id: 'insights', label: 'Analytics & Payroll', icon: BarChart3 },
        { id: 'send', label: 'Robot Queue', icon: Bot }
      ]
    },
    {
      title: 'Security & Cloud',
      items: [
        { id: 'audit', label: 'Security & Audit', icon: ShieldAlert, badge: secAlerts },
        { id: 'setup', label: 'Setup & Stack', icon: Settings }
      ]
    }
  ];

  const mobileTabs = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    { id: 'stock', label: 'Stock', icon: Package, badge: lowCount },
    { id: 'sales', label: 'Sales', icon: IndianRupee, badge: pendingCount },
    { id: 'insights', label: 'Insights', icon: BarChart3 },
    { id: '__more__', label: 'More', icon: LayoutGrid, badge: secAlerts }
  ];

  const pageTitle = navGroups.flatMap((g) => g.items).find((x) => x.id === tab)?.label || 'Workspace';

  const handleNavigate = (target) => {
    if (target === '__open_cmd__') return setCmdOpen(true);
    setTab(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePreviewOpen = (id) => {
    setPreviewId(id);
    const rec = (state?.reports || []).find((r) => r.id === id);
    if (adminOn && rec && !rec.seen) {
      api('POST', `/api/reports/${id}/seen`).then(() => reload()).catch(() => {});
    }
  };

  const handleModalDiscount = async (id, approve) => {
    try {
      await api('POST', `/api/reports/${id}/discount`, { approve });
      setPreviewId(null);
      toast(approve ? 'Discount approved' : 'Discount rejected', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="min-h-[100dvh] flex bg-slate-50/70 dark:bg-slate-950">
      {/* DESKTOP SIDEBAR (Admin & Manager) */}
      {canViewAll && (
        <aside className={`hidden md:flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl transition-all duration-200 sticky top-0 h-[100dvh] no-print ${collapsed ? 'w-[76px]' : 'w-64'}`}>
          {/* Brand */}
          <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-600/25">
                <Droplets className="h-5 w-5" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">Kent Service</div>
                  <div className="text-[11px] text-slate-500 truncate">Sri Rajammathalli</div>
                </div>
              )}
            </div>
            <button onClick={() => setCollapsed((c) => !c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          {/* Nav Groups */}
          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {navGroups.map((grp) => (
              <div key={grp.title} className="space-y-1">
                {!collapsed && <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">{grp.title}</div>}
                {grp.items.map(({ id, label, icon: Icon, badge }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      onClick={() => handleNavigate(id)}
                      title={collapsed ? label : undefined}
                      className={`relative flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.div
                          layoutId="sidebarActive"
                          transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }}
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 shadow-sm shadow-blue-600/25"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-3 min-w-0">
                        <Icon className="h-4.5 w-4.5 shrink-0" />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </span>
                      {!collapsed && badge > 0 && (
                        <span className={`relative z-10 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${active ? 'bg-white text-blue-700' : 'bg-rose-600 text-white'}`}>
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Bottom User Card */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 p-3">
            <div className={`flex items-center gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 p-2.5 ${collapsed ? 'justify-center' : ''}`}>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-extrabold text-white uppercase">
                {(auth.name || auth.sess || 'A').slice(0, 2)}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{auth.name || auth.sess}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{auth.role}</div>
                </div>
              )}
              {!collapsed && (
                <button onClick={logout} title="Logout" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer">
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* MAIN CONTENT COLUMN */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-10">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl no-print">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              {(!canViewAll || true) && (
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm ${canViewAll ? 'md:hidden' : ''}`}>
                  <Droplets className="h-4.5 w-4.5" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                  {canViewAll ? pageTitle : 'Kent Field App'}
                </h1>
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                  <span className="hidden sm:inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live Cloud
                  </span>
                  {canViewAll && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('send')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold border transition cursor-pointer ${
                        robotOnline
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${robotOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                      Robot {robotOnline ? 'Online' : 'Offline'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canViewAll && (
                <>
                  <button
                    onClick={() => setCmdOpen(true)}
                    title="Quick search (Ctrl+K)"
                    className="sm:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setCmdOpen(true)}
                    className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-500 hover:border-blue-400 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Quick search…</span>
                    <kbd className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold">Ctrl K</kbd>
                  </button>
                </>
              )}
              {canViewAll && (
                <div className="relative">
                  <button
                    onClick={() => setNotifOpen((o) => !o)}
                    title="Notifications"
                    className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <Bell className="h-4 w-4" />
                    {(pendingCount + lowCount) > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                        {pendingCount + lowCount}
                      </span>
                    )}
                  </button>
                  <AnimatePresence>
                    {notifOpen && (
                      <>
                        <div onClick={() => setNotifOpen(false)} className="fixed inset-0 z-40" />
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 8, scale: 0.96 }}
                          className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden z-50"
                        >
                          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Notifications</span>
                            <button onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                          </div>
                          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                            {(state?.reports || []).filter((r) => !r.seen || r.dstatus === 'pending').slice(0, 4).map((r) => (
                              <button key={r.id} onClick={() => { setNotifOpen(false); handlePreviewOpen(r.id); }} className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">{r.techName} → {r.customer}</div>
                                  <div className="text-slate-500 truncate">{r.dstatus === 'pending' ? `Discount ${R(r.discount)} waiting` : `New case ${r.caseId} · ${R(pay(r))}`}</div>
                                </div>
                              </button>
                            ))}
                            {(state?.lowStock || []).slice(0, 3).map((x) => (
                              <button key={x.techId + x.itemId} onClick={() => { setNotifOpen(false); handleNavigate('stock'); }} className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">Low stock: {x.itemName}</div>
                                  <div className="text-slate-500">{x.techName} has only {x.remaining} left</div>
                                </div>
                              </button>
                            ))}
                            {pendingCount === 0 && lowCount === 0 && (
                              <div className="px-4 py-8 text-center text-slate-400">All caught up! No pending alerts.</div>
                            )}
                          </div>
                          <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                            <button onClick={() => { setNotifOpen(false); handleNavigate('sales'); }} className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">Open Sales</button>
                            <button onClick={() => { setNotifOpen(false); handleNavigate('audit'); }} className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">Audit Console →</button>
                          </div>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              )}
              <button
                onClick={() => reload(true)}
                title="Refresh live data"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin text-blue-600' : ''}`} />
              </button>
              <button
                onClick={() => setDark((d) => !d)}
                title="Toggle light / dark mode"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <Button size="sm" variant="outline" onClick={logout} title="Logout" className={`px-2.5 sm:px-3 ${canViewAll ? 'md:hidden' : ''}`}>
                <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pt-5 space-y-5">
          {mgrOn && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/80 dark:bg-blue-950/40 px-4 py-3 text-sm text-blue-900 dark:text-blue-200">
              <Eye className="h-4 w-4 shrink-0" />
              <span><b>View-Only Manager Mode</b> ({auth.name}) — inspect reports, analytics, audit logs &amp; export CSVs.</span>
            </div>
          )}

          {!state ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-36 rounded-3xl bg-slate-200/80 dark:bg-slate-800/80" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />)}
              </div>
              <div className="h-64 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60" />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={canViewAll ? tab : 'tech'}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                {canViewAll ? (
                  <>
                    {tab === 'overview' && <OverviewTab state={state} adminOn={adminOn} onNavigate={handleNavigate} onPreview={handlePreviewOpen} />}
                    {tab === 'stock' && <StockTab state={state} date={date} setDate={setDate} adminOn={adminOn} api={api} reload={reload} toast={toast} />}
                    {tab === 'archive' && <ArchiveTab state={state} adminOn={adminOn} token={auth.token} api={api} reload={reload} toast={toast} onPreview={handlePreviewOpen} openPhoto={openPhoto} />}
                    {tab === 'sales' && <SalesTab state={state} date={date} setDate={setDate} adminOn={adminOn} token={auth.token} api={api} reload={reload} toast={toast} onPreview={handlePreviewOpen} confirmDialog={confirmDialog} openPhoto={openPhoto} />}
                    {tab === 'insights' && <InsightsTab state={state} date={date} adminOn={adminOn} api={api} reload={reload} toast={toast} onPreview={handlePreviewOpen} onNavigate={handleNavigate} />}
                    {tab === 'audit' && <AuditTab token={auth.token} api={api} toast={toast} />}
                    {tab === 'send' && <SendingTab state={state} adminOn={adminOn} api={api} reload={reload} toast={toast} onPreview={handlePreviewOpen} confirmDialog={confirmDialog} />}
                    {tab === 'est' && <EstimateTab state={state} adminOn={adminOn} api={api} reload={reload} toast={toast} confirmDialog={confirmDialog} />}
                    {tab === 'setup' && <SetupTab state={state} adminOn={adminOn} token={auth.token} api={api} reload={reload} toast={toast} onTokenUpdate={onTokenUpdate} confirmDialog={confirmDialog} promptDialog={promptDialog} />}
                  </>
                ) : (
                  <TechView state={state} date={date} setDate={setDate} sess={auth.sess} api={api} reload={reload} toast={toast} />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION DOCK (Easy thumb access to ALL screens) */}
      {canViewAll && (
        <nav className="fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl px-1 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] md:hidden no-print shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.12)]">
          {mobileTabs.map(({ id, label, icon: Icon, badge }) => {
            const active = id === '__more__' ? ['archive', 'audit', 'send', 'est', 'setup'].includes(tab) || moreOpen : tab === id;
            return (
              <button
                key={id}
                onClick={() => (id === '__more__' ? setMoreOpen((m) => !m) : (setMoreOpen(false), handleNavigate(id)))}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-bold transition cursor-pointer ${
                  active ? 'text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && <span className="absolute -top-1.5 h-0.5 w-6 rounded-full bg-gradient-to-r from-blue-600 to-cyan-500" />}
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {badge > 0 && <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">{badge}</span>}
                </div>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* MOBILE BOTTOM "ALL TOOLS" SHEET */}
      <AnimatePresence>
        {canViewAll && moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-sm md:hidden no-print"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-t-3xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-7 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">Quick Access – All Modules</span>
                <button onClick={() => setMoreOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="h-4 w-4" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'audit', label: 'Security & Audit', icon: ShieldAlert, badge: secAlerts },
                  { id: 'archive', label: 'Cases Archive', icon: FolderArchive },
                  { id: 'est', label: 'GST Estimates', icon: FileText },
                  { id: 'send', label: 'Robot Queue', icon: Bot },
                  { id: 'setup', label: 'Setup & Cloud', icon: Settings },
                  { id: '__open_cmd__', label: 'Quick Search', icon: Search },
                  { id: '__theme__', label: dark ? 'Light Mode' : 'Dark Mode', icon: dark ? Sun : Moon }
                ].map(({ id, label, icon: Icon, badge }) => (
                  <button
                    key={id}
                    onClick={() => {
                      setMoreOpen(false);
                      if (id === '__theme__') setDark((d) => !d);
                      else handleNavigate(id);
                    }}
                    className={`flex items-center gap-2.5 rounded-2xl border p-3.5 text-left text-xs font-bold transition cursor-pointer ${
                      tab === id
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="truncate flex-1">{label}</span>
                    {badge > 0 && <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] text-white">{badge}</span>}
                  </button>
                ))}
              </div>
              <Button variant="danger" className="w-full" onClick={() => { setMoreOpen(false); logout(); }}>
                <LogOut className="h-4 w-4" /> Logout ({auth.name || auth.sess})
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FLOATING SCROLL-TO-TOP BUTTON (Bottom-right easy thumb reach) */}
      <AnimatePresence>
        {showTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            title="Back to top"
            className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-lg shadow-blue-600/30 hover:brightness-110 transition cursor-pointer no-print"
          >
            <ArrowUp className="h-5 w-5" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Command Palette (Ctrl+K) */}
      {canViewAll && <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} state={state} onNavigate={handleNavigate} onPreview={handlePreviewOpen} />}

      {/* Report Preview Modal */}
      <Modal open={!!previewRec} onClose={() => setPreviewId(null)} title="Case / Sale Report Preview">
        {previewRec && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-1 text-slate-700 dark:text-slate-300">
              <div><b>Technician:</b> {previewRec.techName} ({previewRec.techId}) · {previewRec.date}</div>
              <div><b>Customer:</b> {previewRec.customer} {previewRec.phone && `· ${previewRec.phone}`}</div>
              <div><b>Case ID:</b> {previewRec.caseId || '-'} · <Badge variant="primary">{previewRec.type}</Badge></div>
              <div><b>Address:</b> {previewRec.address || '-'}</div>
              {previewRec.geo && (
                <div>
                  <b>Location:</b>{' '}
                  <a href={`https://maps.google.com/?q=${previewRec.geo.lat},${previewRec.geo.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline">
                    <MapPin className="h-3.5 w-3.5" /> Open in Google Maps ({previewRec.geo.lat}, {previewRec.geo.lng})
                  </a>
                </div>
              )}
            </div>

            <table className="w-full border border-slate-200 dark:border-slate-700 text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 text-xs">
                  <th className="p-2 text-left">Item</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {(previewRec.lines || []).map((l, i) => (
                  <tr key={i}><td className="p-2">{l.name}{l.foc ? ' (FOC)' : ''}</td><td className="p-2 text-right tabular-nums">{l.qty}</td><td className="p-2 text-right tabular-nums">{l.foc ? 'FOC' : R(l.qty * l.price)}</td></tr>
                ))}
                {previewRec.other > 0 && <tr><td colSpan={2} className="p-2">Service Charge</td><td className="p-2 text-right tabular-nums">{R(previewRec.other)}</td></tr>}
                {previewRec.discount > 0 && <tr><td colSpan={2} className="p-2">Discount ({previewRec.dstatus})</td><td className="p-2 text-right tabular-nums">- {R(previewRec.discount)}</td></tr>}
                <tr className="font-extrabold bg-slate-50 dark:bg-slate-800"><td colSpan={2} className="p-2">TOTAL ({previewRec.payMode || 'Cash'})</td><td className="p-2 text-right tabular-nums">{R(pay(previewRec))}</td></tr>
              </tbody>
            </table>

            {previewRec.notes && <p className="text-xs text-slate-500">Notes: {previewRec.notes}</p>}
            {previewRec.kent && (
              <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs space-y-0.5">
                <div className="font-bold text-blue-700 dark:text-blue-300">Kent Portal Robot Status: {previewRec.kent.status}</div>
                {previewRec.kent.note && <div className="text-slate-600 dark:text-slate-400">{previewRec.kent.note}</div>}
              </div>
            )}
            {previewRec.serial && (
              <div className="rounded-xl border border-cyan-200 dark:border-cyan-900/60 bg-cyan-50/60 dark:bg-cyan-950/30 p-3 text-xs space-y-1.5">
                <div className="font-bold text-cyan-800 dark:text-cyan-300">
                  {previewRec.serial.mode === 'warranty' ? 'Warranty Card Submitted' : 'Machine Serial Number'}
                </div>
                <div>Serial No: <b className="font-mono">{previewRec.serial.no}</b></div>
                {previewRec.serial.mode === 'warranty' && (
                  <div>
                    Install Date: <b>{previewRec.serial.inst}</b> · Purchase Date: <b>{previewRec.serial.pur}</b> · Product Code: <b className="font-mono">{previewRec.serial.code}</b>
                  </div>
                )}
                {previewRec.serial.file && (
                  <img
                    src={fileUrl(previewRec.serial.file, auth.token)}
                    alt="Serial / Warranty"
                    onClick={() => openPhoto(fileUrl(previewRec.serial.file, auth.token), `Serial/Warranty – ${previewRec.customer} (${previewRec.caseId})`)}
                    className="mt-1 w-full max-h-56 object-contain rounded-lg border border-slate-200 dark:border-slate-700 cursor-zoom-in"
                  />
                )}
              </div>
            )}
            {previewRec.billFile && (
              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-1 text-slate-500">
                  <span>Bill Photo</span>
                  <span className="inline-flex items-center gap-1 text-blue-600"><ZoomIn className="h-3 w-3" /> Tap to zoom</span>
                </div>
                <img
                  src={fileUrl(previewRec.billFile, auth.token)}
                  alt="Bill"
                  onClick={() => openPhoto(fileUrl(previewRec.billFile, auth.token), `Bill – ${previewRec.customer} (${previewRec.caseId})`)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 cursor-zoom-in hover:opacity-95 transition"
                />
              </div>
            )}
            {previewRec.payFile && (
              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-1 text-slate-500">
                  <span>PhonePe Payment Photo</span>
                  <span className="inline-flex items-center gap-1 text-blue-600"><ZoomIn className="h-3 w-3" /> Tap to zoom</span>
                </div>
                <img
                  src={fileUrl(previewRec.payFile, auth.token)}
                  alt="PhonePe"
                  onClick={() => openPhoto(fileUrl(previewRec.payFile, auth.token), `PhonePe – ${previewRec.customer} (${previewRec.caseId})`)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 cursor-zoom-in hover:opacity-95 transition"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <Button size="sm" variant="primary" onClick={() => { downloadCaseReceiptPdf(previewRec); toast('Customer receipt PDF downloaded', 'success'); }}>
                <FileDown className="h-3.5 w-3.5" /> Download Receipt PDF
              </Button>
              {adminOn && previewRec.dstatus === 'pending' && (
                <>
                  <Button size="sm" variant="success" onClick={() => handleModalDiscount(previewRec.id, true)}><CheckCircle2 className="h-3.5 w-3.5" /> Approve Discount</Button>
                  <Button size="sm" variant="danger" onClick={() => handleModalDiscount(previewRec.id, false)}><XCircle className="h-3.5 w-3.5" /> Reject</Button>
                </>
              )}
              <Button size="sm" variant="outline" onClick={() => setPreviewId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <ActionDialog dialog={dialog} onClose={() => setDialog(null)} />
      <PhotoLightbox src={lightbox.src} title={lightbox.title} onClose={() => setLightbox({ src: '', title: '' })} />
      <ToastBanner toastMsg={toastMsg} />
    </div>
  );
}

function ToastBanner({ toastMsg }) {
  return (
    <AnimatePresence>
      {toastMsg && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          className={`fixed bottom-20 md:bottom-5 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl ${
            toastMsg.tone === 'error' ? 'bg-rose-600' : toastMsg.tone === 'success' ? 'bg-emerald-600' : toastMsg.tone === 'warning' ? 'bg-amber-600' : 'bg-slate-900 dark:bg-slate-800'
          }`}
        >
          {toastMsg.tone === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{toastMsg.text}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
