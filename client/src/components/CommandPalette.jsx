import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, LayoutDashboard, Package, IndianRupee, BarChart3,
  ShieldAlert, Bot, FileText, Settings, ArrowRight, User, FolderArchive
} from 'lucide-react';

export default function CommandPalette({ open, onClose, state, onNavigate, onPreview }) {
  const [q, setQ] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) onClose(); else onNavigate('__open_cmd__');
      }
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, onNavigate]);

  const pages = [
    { id: 'overview', label: 'Operations Overview', sub: 'Executive KPIs, 7-day trend & live audit feed', icon: LayoutDashboard },
    { id: 'stock', label: 'Stock & Attendance', sub: 'Manage technician spares, low stock & attendance', icon: Package },
    { id: 'sales', label: 'Sales & Approvals', sub: 'Review field reports, discounts & bill photos', icon: IndianRupee },
    { id: 'archive', label: 'Cases Archive', sub: 'Search every case across all dates, with bill & PhonePe photos', icon: FolderArchive },
    { id: 'insights', label: 'Insights, AMC & Payroll', sub: 'Monthly charts, filter reminders & salaries', icon: BarChart3 },
    { id: 'audit', label: 'Security & Audit Console', sub: 'Full activity trail, failed logins & CSV export', icon: ShieldAlert },
    { id: 'send', label: 'Robot Queue (Sending)', sub: 'Kent portal automation queue', icon: Bot },
    { id: 'est', label: 'GST Estimates', sub: 'Create & share customer quotations', icon: FileText },
    { id: 'setup', label: 'Setup & Cloud Stack', sub: 'Supabase, Backblaze B2, Redis, Brevo, Staff & Managers', icon: Settings }
  ];

  const ql = q.trim().toLowerCase();
  const matchedPages = pages.filter((p) => !ql || (p.label + ' ' + p.sub).toLowerCase().includes(ql));
  const matchedReps = ql
    ? (state?.reports || []).filter((r) => (r.customer + ' ' + r.caseId + ' ' + (r.phone || '') + ' ' + r.techName).toLowerCase().includes(ql)).slice(0, 5)
    : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-sm p-4 pt-20"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-3.5">
              <Search className="h-4.5 w-4.5 text-slate-400" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Jump to page, customer, phone, or Case ID…"
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="rounded-md border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">ESC</kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Navigation</div>
              {matchedPages.map(({ id, label, sub, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => { onNavigate(id); onClose(); }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">{label}</div>
                      <div className="text-xs text-slate-500 truncate">{sub}</div>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>
              ))}

              {matchedReps.length > 0 && (
                <>
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Matching Cases</div>
                  {matchedReps.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => { onPreview(r.id); onClose(); }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <User className="h-4 w-4 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{r.customer} · {r.caseId}</div>
                          <div className="text-xs text-slate-500">{r.techName} · {r.date}</div>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  ))}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
