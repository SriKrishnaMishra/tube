import React, { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  getCloudUser,
  isSupabaseConfigured,
  onCloudAuthStateChange,
  pullCloudProfileSnapshot,
  signInWithGoogleOAuth,
  signInWithMagicLink,
  signOutCloudUser,
  type CloudProfileSnapshot,
} from '../utils/supabaseClient';

export interface AuthSyncPanelProps {
  onSyncComplete?: (snapshot: CloudProfileSnapshot) => void;
  compact?: boolean;
}

const SETUP_CHECKLIST = [
  {
    step: '1. Apply Database Schema & RLS',
    detail: 'Run supabase/schema.sql inside your Supabase project SQL Editor to provision profiles, channel_follows, video_comments, watch_progress, and flashcards.',
  },
  {
    step: '2. Enable Auth Providers',
    detail: 'In Supabase Authentication → Providers, enable Email (Magic Link / OTP) and Google OAuth, and add your app origin to Redirect URLs.',
  },
  {
    step: '3. Configure Vite Environment Keys',
    detail: 'Copy .env.example to .env and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with your project URL and anon public key.',
  },
  {
    step: '4. Restart Dev Server',
    detail: 'Restart Vite so import.meta.env picks up the new keys. DevTube automatically switches from localStorage fallback to live Cloud Sync.',
  },
];

export function AuthSyncPanel({ onSyncComplete, compact = false }: AuthSyncPanelProps) {
  const configured = isSupabaseConfigured();

  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState<boolean>(configured);
  const [email, setEmail] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [syncBusy, setSyncBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<CloudProfileSnapshot | null>(null);

  const refreshSnapshot = useCallback(async () => {
    setSyncBusy(true);
    try {
      const next = await pullCloudProfileSnapshot();
      setSnapshot(next);
      onSyncComplete?.(next);
    } finally {
      setSyncBusy(false);
    }
  }, [onSyncComplete]);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      if (!configured) {
        setLoadingUser(false);
        const localSnap = await pullCloudProfileSnapshot();
        if (active) setSnapshot(localSnap);
        return;
      }

      const currentUser = await getCloudUser();
      if (!active) return;
      setUser(currentUser);
      setLoadingUser(false);

      const snap = await pullCloudProfileSnapshot();
      if (active) {
        setSnapshot(snap);
        onSyncComplete?.(snap);
      }
    }

    hydrate();

    const unsubscribe = onCloudAuthStateChange(async (_event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      const snap = await pullCloudProfileSnapshot();
      if (active) {
        setSnapshot(snap);
        onSyncComplete?.(snap);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [configured, onSyncComplete]);

  const handleMagicLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setAuthBusy(true);
    try {
      const res = await signInWithMagicLink(email);
      if (!res.ok) {
        setErrorMessage(res.error || 'Could not send magic link.');
      } else {
        setStatusMessage(res.message || 'Magic link sent. Check your inbox.');
        setEmail('');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setAuthBusy(true);
    try {
      const res = await signInWithGoogleOAuth();
      if (!res.ok) {
        setErrorMessage(res.error || 'Google sign-in failed.');
      } else if (res.message) {
        setStatusMessage(res.message);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setAuthBusy(true);
    try {
      const res = await signOutCloudUser();
      if (!res.ok) {
        setErrorMessage(res.error || 'Failed to sign out.');
      } else {
        setUser(null);
        setStatusMessage(res.message || 'Signed out.');
        await refreshSnapshot();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const statsRow = snapshot ? (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
      <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="text-[11px] text-slate-400">Followed Hubs</div>
        <div className="text-base font-bold text-white mt-0.5">{snapshot.followedChannelIds.length}</div>
      </div>
      <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="text-[11px] text-slate-400">Watch History</div>
        <div className="text-base font-bold text-white mt-0.5">{snapshot.watchProgress.length}</div>
      </div>
      <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="text-[11px] text-slate-400">Flashcards</div>
        <div className="text-base font-bold text-white mt-0.5">{snapshot.flashcards.length}</div>
      </div>
      <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="text-[11px] text-slate-400">Q&amp;A Comments</div>
        <div className="text-base font-bold text-white mt-0.5">{snapshot.comments.length}</div>
      </div>
    </div>
  ) : null;

  return (
    <section
      aria-label="DevTube Cloud Auth and Sync"
      className={`rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-slate-900/90 via-slate-900/80 to-emerald-950/20 shadow-xl backdrop-blur-xl ${
        compact ? 'p-4' : 'p-6'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl border ${
              configured && user
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                : configured
                  ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                  : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
            }`}
          >
            {configured ? <Cloud size={20} /> : <CloudOff size={20} />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-white">Supabase Cloud Sync &amp; Auth</h3>
              {configured && user ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck size={12} /> Cloud Connected
                </span>
              ) : configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                  <KeyRound size={12} /> Ready to Sign In
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                  <Database size={12} /> localStorage Fallback
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {configured
                ? 'Sync your followed creator hubs, community Q&A, watch progress, and spaced-repetition flashcards across devices.'
                : 'No Supabase env keys detected. DevTube runs seamlessly offline with localStorage persistence until configured.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshSnapshot}
          disabled={syncBusy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 transition disabled:opacity-50"
        >
          <RefreshCw size={13} className={syncBusy ? 'animate-spin' : ''} />
          {syncBusy ? 'Syncing...' : 'Refresh Snapshot'}
        </button>
      </div>

      {/* Feedback Banners */}
      {statusMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Body States */}
      {!configured ? (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Sparkles size={13} /> Cloud Setup Checklist
            </span>
            <span className="text-[11px] text-slate-400">
              Vars: <code className="text-slate-200">VITE_SUPABASE_URL</code>,{' '}
              <code className="text-slate-200">VITE_SUPABASE_ANON_KEY</code>
            </span>
          </div>

          <ol className="space-y-2">
            {SETUP_CHECKLIST.map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5"
              >
                <div className="text-xs font-semibold text-white">{item.step}</div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{item.detail}</p>
              </li>
            ))}
          </ol>

          {statsRow}
        </div>
      ) : loadingUser ? (
        <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/50 p-4 text-xs text-slate-300 flex items-center gap-2">
          <RefreshCw size={14} className="animate-spin text-cyan-400" />
          Checking Supabase session...
        </div>
      ) : user ? (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-slate-950/65 p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 font-bold text-sm shadow">
                {(user.email?.[0] || 'D').toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">
                    {(user.user_metadata?.full_name as string) || user.email || 'Authenticated Developer'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <UserCheck size={11} /> Verified
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {user.email || user.id}
                  {user.app_metadata?.provider ? ` • via ${String(user.app_metadata.provider)}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={refreshSnapshot}
                disabled={syncBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-200 transition disabled:opacity-50"
              >
                <RefreshCw size={13} className={syncBusy ? 'animate-spin' : ''} />
                Sync Cloud Snapshot
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 px-3 py-2 text-xs font-semibold text-rose-200 transition disabled:opacity-50"
              >
                <LogOut size={13} />
                Sign Out
              </button>
            </div>
          </div>

          {statsRow}
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Google OAuth */}
            <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-white">One-Click Google OAuth</div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Sign in instantly with your Google account to sync watch progress and decks.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white text-slate-950 hover:bg-slate-100 font-semibold text-xs py-2.5 px-4 transition shadow disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </button>
            </div>

            {/* Email Magic Link */}
            <form
              onSubmit={handleMagicLinkSubmit}
              className="rounded-xl border border-white/10 bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <label htmlFor="devtube-magic-email" className="text-xs font-semibold text-white block">
                  Passwordless Magic Link
                </label>
                <p className="text-[11px] text-slate-400 mt-1">
                  Receive a one-tap sign-in link in your developer inbox.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  id="devtube-magic-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dev@company.com"
                  className="flex-1 min-w-0 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs px-3.5 py-2 transition disabled:opacity-50 shrink-0"
                >
                  <Mail size={13} />
                  Send Link
                </button>
              </div>
            </form>
          </div>

          {statsRow}
        </div>
      )}
    </section>
  );
}

export default AuthSyncPanel;
