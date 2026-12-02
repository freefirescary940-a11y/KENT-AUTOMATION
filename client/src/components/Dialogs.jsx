import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, KeyRound, Eye, EyeOff, ZoomIn, ZoomOut, Download, X } from 'lucide-react';
import { Button } from '@/components/ui';

export function ActionDialog({ dialog, onClose }) {
  const [val, setVal] = useState('');
  const [show, setShow] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (dialog) {
      setVal(dialog.defaultValue || '');
      setShow(false);
      if (dialog.mode === 'prompt') setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [dialog]);

  const submit = (e) => {
    if (e) e.preventDefault();
    if (!dialog) return;
    if (dialog.mode === 'prompt') {
      if (dialog.minLen && val.length < dialog.minLen) return;
      dialog.resolve(val);
    } else {
      dialog.resolve(true);
    }
    onClose();
  };

  const cancel = () => {
    if (dialog) dialog.resolve(dialog.mode === 'prompt' ? null : false);
    onClose();
  };

  return (
    <AnimatePresence>
      {dialog && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={cancel}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
        >
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', duration: 0.3, bounce: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3.5">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                dialog.danger
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                  : 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
              }`}>
                {dialog.mode === 'prompt' ? <KeyRound className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{dialog.title || 'Confirm Action'}</h3>
                {dialog.message && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 whitespace-pre-line leading-relaxed">{dialog.message}</p>}
              </div>
            </div>

            {dialog.mode === 'prompt' && (
              <div className="space-y-1.5">
                <div className="relative">
                  <input
                    ref={inputRef}
                    type={dialog.password && !show ? 'password' : 'text'}
                    value={val}
                    onChange={(e) => setVal(e.target.value)}
                    placeholder={dialog.placeholder || 'Enter value…'}
                    className="flex h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 pr-10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                  {dialog.password && (
                    <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  )}
                </div>
                {dialog.minLen && val.length > 0 && val.length < dialog.minLen && (
                  <p className="text-xs font-semibold text-rose-500">Minimum {dialog.minLen} characters required ({val.length}/{dialog.minLen})</p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
              <Button
                type="submit"
                variant={dialog.danger ? 'danger' : 'primary'}
                disabled={dialog.mode === 'prompt' && dialog.minLen && val.length < dialog.minLen}
              >
                {dialog.confirmLabel || (dialog.mode === 'prompt' ? 'Save' : 'Confirm')}
              </Button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PhotoLightbox({ src, title, onClose }) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    if (src) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  return (
    <AnimatePresence>
      {src && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex flex-col bg-slate-950/92 backdrop-blur-md p-4"
        >
          <div className="flex items-center justify-between text-white pb-3" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm font-bold truncate">{title || 'Photo Preview'}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setZoom((z) => (z === 1 ? 1.8 : 1))} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer">
                {zoom > 1 ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
              </button>
              <a href={src} download className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20">
                <Download className="h-4 w-4" />
              </a>
              <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-rose-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-auto" onClick={onClose}>
            <motion.img
              src={src}
              alt={title || 'Preview'}
              animate={{ scale: zoom }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              onClick={(e) => { e.stopPropagation(); setZoom((z) => (z === 1 ? 1.8 : 1)); }}
              className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl cursor-zoom-in"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
