import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-200/85 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_20px_-8px_rgba(15,23,42,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.25),0_10px_28px_-12px_rgba(0,0,0,0.45)] transition-all duration-200',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, title, subtitle, icon: Icon, action }) {
  return (
    <div className={cn('flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3.5 border-b border-slate-100 dark:border-slate-800/80', className)}>
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm shadow-blue-500/25">
            <Icon className="h-4.5 w-4.5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] sm:text-base font-bold tracking-tight text-slate-900 dark:text-white leading-snug">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 sm:shrink-0 pl-12 sm:pl-0">{action}</div>}
    </div>
  );
}

export function CardContent({ className, children }) {
  return <div className={cn('p-4 sm:p-5', className)}>{children}</div>;
}

const BTN_VARIANTS = {
  primary: 'bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 text-white shadow-sm shadow-blue-600/20',
  secondary: 'bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700',
  outline: 'bg-white hover:bg-slate-50 text-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
  success: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20',
  danger: 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-600/20',
  ghost: 'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
};

const BTN_SIZES = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-12 px-5 text-sm rounded-xl gap-2'
};

export function Button({ className, variant = 'primary', size = 'md', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap',
        BTN_VARIANTS[variant] || BTN_VARIANTS.primary,
        BTN_SIZES[size] || BTN_SIZES.md,
        className
      )}
      {...props}
    />
  );
}

const BADGE_VARIANTS = {
  default: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  primary: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  warning: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  danger: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  solidDanger: 'bg-rose-600 text-white border-transparent'
};

export function Badge({ className, variant = 'default', children }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold', BADGE_VARIANTS[variant], className)}>
      {children}
    </span>
  );
}

export function Input({ className, label, ...props }) {
  return (
    <div className="space-y-1.5 min-w-0">
      {label && <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</label>}
      <input
        className={cn(
          'flex h-11 sm:h-10 w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors',
          className
        )}
        {...props}
      />
    </div>
  );
}

export function Select({ className, label, children, ...props }) {
  return (
    <div className="space-y-1.5 min-w-0 w-full">
      {label && <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</label>}
      <select
        className={cn(
          'flex h-11 sm:h-10 w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors',
          className
        )}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function Textarea({ className, label, ...props }) {
  return (
    <div className="space-y-1.5 min-w-0">
      {label && <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</label>}
      <textarea
        className={cn(
          'flex w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors',
          className
        )}
        {...props}
      />
    </div>
  );
}

export function Progress({ value = 0, color = 'bg-blue-600', className }) {
  const pct = Math.min(100, Math.max(value > 0 ? 2 : 0, Math.round(value)));
  return (
    <div className={cn('h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70', className)}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className={cn('h-full rounded-full', color)}
      />
    </div>
  );
}

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-xl' }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 backdrop-blur-sm p-4 pt-10"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', duration: 0.32, bounce: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden', maxWidth)}
          >
            <div className="h-1 w-full bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 no-print" />
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 no-print">
              <h3 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h3>
              <button onClick={onClose} aria-label="Close modal" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function StatCard({ label, value, sub, icon: Icon, accent = 'blue' }) {
  const tones = {
    blue: 'from-blue-600/10 to-cyan-500/5 border-blue-200/70 dark:border-blue-900/60 text-blue-600 dark:text-blue-400',
    emerald: 'from-emerald-600/10 to-teal-500/5 border-emerald-200/70 dark:border-emerald-900/60 text-emerald-600 dark:text-emerald-400',
    violet: 'from-violet-600/10 to-purple-500/5 border-violet-200/70 dark:border-violet-900/60 text-violet-600 dark:text-violet-400',
    amber: 'from-amber-500/10 to-orange-500/5 border-amber-200/70 dark:border-amber-900/60 text-amber-600 dark:text-amber-400',
    rose: 'from-rose-600/10 to-red-500/5 border-rose-200/70 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
  };
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18 }}
      className={cn('rounded-2xl border bg-gradient-to-br p-4 shadow-sm', tones[accent] || tones.blue)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</span>
        {Icon && <Icon className="h-4 w-4 shrink-0 opacity-85" />}
      </div>
      <div className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
    </motion.div>
  );
}

export function Pagination({ page = 1, totalPages = 1, total = 0, limit = 20, onPage, onLimit, limits = [10, 20, 50], loading = false }) {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  const pageNums = () => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const set = new Set([1, totalPages, page, Math.max(1, page - 1), Math.min(totalPages, page + 1)]);
    const arr = [...set].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      if (i > 0 && arr[i] - arr[i - 1] > 1) out.push('…');
      out.push(arr[i]);
    }
    return out;
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3 sm:px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5 text-slate-600 dark:text-slate-400">
        <span className="tabular-nums">
          Showing <b className="text-slate-900 dark:text-white">{from}–{to}</b> of <b className="text-slate-900 dark:text-white">{total}</b>
        </span>
        {onLimit && (
          <select
            value={limit}
            onChange={(e) => onLimit(Number(e.target.value))}
            className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {limits.map((l) => <option key={l} value={l}>{l} / page</option>)}
          </select>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          disabled={loading || page <= 1}
          onClick={() => onPage(1)}
          title="First page"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
        </button>
        <button
          disabled={loading || page <= 1}
          onClick={() => onPage(page - 1)}
          title="Previous page"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        {pageNums().map((n, idx) =>
          n === '…' ? (
            <span key={'d' + idx} className="px-1.5 text-slate-400">…</span>
          ) : (
            <button
              key={n}
              disabled={loading}
              onClick={() => onPage(n)}
              className={`h-8 min-w-[32px] px-2 rounded-lg text-xs font-bold tabular-nums transition cursor-pointer border ${
                n === page
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white border-transparent shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
              }`}
            >
              {n}
            </button>
          )
        )}

        <button
          disabled={loading || page >= totalPages}
          onClick={() => onPage(page + 1)}
          title="Next page"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          disabled={loading || page >= totalPages}
          onClick={() => onPage(totalPages)}
          title="Last page"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronsRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
