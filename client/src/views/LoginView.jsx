import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Droplets, ShieldCheck, Wrench, Mail, Lock, User, Eye, EyeOff,
  KeyRound, ArrowRight, RotateCcw, Sun, Moon, MapPin, Phone, CheckCircle2, Sparkles
} from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { sid } from '@/lib/utils';

export default function LoginView({ adminOtp, dark, onToggleTheme, api, onLoginSuccess, toast }) {
  const [mode, setMode] = useState('tech'); // 'tech' | 'admin'
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [email, setEmail] = useState('');
  const [otpStep, setOtpStep] = useState('email'); // 'email' | 'code'
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    if (!sid(id) || !pw) return toast('Enter your ID and password', 'error');
    setBusy(true);
    try {
      const res = await api('POST', '/api/login', { id: sid(id), password: pw });
      onLoginSuccess(res, remember);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return toast('Enter a valid email address', 'error');
    setBusy(true);
    try {
      await api('POST', '/api/admin/otp/request', { email: em });
      setEmail(em);
      setOtpStep('code');
      setCode('');
      toast('If this email is registered, a 6-digit code was sent', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return toast('Enter the 6-digit code', 'error');
    setBusy(true);
    try {
      const res = await api('POST', '/api/admin/otp/verify', { email, code: code.trim() });
      onLoginSuccess(res, remember);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center p-4 overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-cyan-950">
      {/* Ambient glows */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-blue-600/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-cyan-500/25 blur-3xl" />

      <button
        onClick={onToggleTheme}
        title="Toggle light / dark mode"
        className="fixed top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md hover:bg-white/20 transition cursor-pointer"
      >
        {dark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative z-10 grid w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-white/5 shadow-2xl backdrop-blur-xl md:grid-cols-12"
      >
        {/* Left Hero */}
        <div className="flex flex-col justify-between gap-6 p-7 text-white md:col-span-6 md:p-10 bg-gradient-to-br from-blue-600/25 via-cyan-600/15 to-transparent">
          <div className="space-y-5">
            <motion.div
              animate={{ y: [0, -6, 0] }}
              transition={{ repeat: Infinity, duration: 3.6, ease: 'easeInOut' }}
              className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg shadow-sky-500/30 ring-4 ring-white/15"
            >
              <Droplets className="h-9 w-9 text-white" />
            </motion.div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/30 bg-cyan-400/15 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-cyan-200">
                <Sparkles className="h-3 w-3" /> Kent Authorized Service Center
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl bg-gradient-to-r from-white to-cyan-200 bg-clip-text text-transparent">
                Sri Rajammathalli Services
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-200/85">
                Modern technician stock, sales billing, discount approvals, GPS tracking &amp; analytics in one secure platform.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {['Sales & Service', 'Genuine Spares', 'Live Sync'].map((f) => (
                <span key={f} className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-300" /> {f}
                </span>
              ))}
            </div>
          </div>

          <div className="hidden space-y-2 text-xs text-slate-200/80 md:block border-t border-white/10 pt-5">
            <div className="flex items-start gap-2"><MapPin className="h-4 w-4 shrink-0 text-cyan-300 mt-0.5" /> Medicover Hospital Back Side, Bhyrivani Peta, Srikakulam – 532410</div>
            <div className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0 text-cyan-300" /> 9440756347</div>
            <div className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-cyan-300" /> rajammathalliservices@gmail.com</div>
          </div>
        </div>

        {/* Right Form */}
        <div className="flex flex-col justify-center bg-white dark:bg-slate-900 p-7 sm:p-10 md:col-span-6">
          <div className="mb-6">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">Welcome back</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sign in to your workspace</p>
          </div>

          {/* Role switcher */}
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950 p-1.5">
            <button
              type="button"
              onClick={() => { setMode('tech'); setOtpStep('email'); }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all cursor-pointer ${
                mode === 'tech'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" /> Staff / Manager
            </button>
            <button
              type="button"
              onClick={() => { setMode('admin'); setOtpStep('email'); }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all cursor-pointer ${
                mode === 'admin'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Admin / Editor
            </button>
          </div>

          <AnimatePresence mode="wait">
            {mode === 'admin' && adminOtp ? (
              otpStep === 'email' ? (
                <motion.form key="otp-em" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} onSubmit={handleRequestOtp} className="space-y-4">
                  <div className="relative">
                    <Input
                      label="Admin or Editor Email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your registered email"
                      autoComplete="email"
                      className="pl-9"
                    />
                    <Mail className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    {busy ? 'Sending OTP…' : 'Send 6-Digit OTP'} <ArrowRight className="h-4 w-4" />
                  </Button>
                </motion.form>
              ) : (
                <motion.form key="otp-cd" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} onSubmit={handleVerifyOtp} className="space-y-4">
                  <p className="rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-3 py-2 text-xs text-blue-800 dark:text-blue-200">
                    Code sent to <b>{email}</b> (valid 10 min).
                  </p>
                  <div className="relative">
                    <Input
                      label="6-Digit Verification Code"
                      inputMode="numeric"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="pl-9 text-center text-xl font-extrabold tracking-[0.45em]"
                    />
                    <KeyRound className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded accent-blue-600" />
                    Remember me on this device
                  </label>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    {busy ? 'Verifying…' : 'Verify & Login'} <ArrowRight className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <button type="button" onClick={handleRequestOtp} className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                      <RotateCcw className="h-3.5 w-3.5" /> Resend code
                    </button>
                    <button type="button" onClick={() => setOtpStep('email')} className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer">
                      Change email
                    </button>
                  </div>
                </motion.form>
              )
            ) : (
              <motion.form key="pw-form" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} onSubmit={handlePasswordLogin} className="space-y-4">
                <div className="relative">
                  <Input
                    label="Login ID"
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    placeholder={mode === 'admin' ? 'Enter admin ID' : 'Enter technician or manager ID'}
                    autoCapitalize="none"
                    autoComplete="username"
                    className="pl-9"
                  />
                  <User className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
                </div>
                <div className="relative">
                  <Input
                    label="Password"
                    type={showPw ? 'text' : 'password'}
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="pl-9 pr-10"
                  />
                  <Lock className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-[30px] rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded accent-blue-600" />
                  Remember me on this device
                </label>
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign In'} <ArrowRight className="h-4 w-4" />
                </Button>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="mt-6 flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> End-to-end hardened · Rate-limited &amp; encrypted
          </div>
        </div>
      </motion.div>
    </div>
  );
}
