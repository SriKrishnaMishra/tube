import { useState, useRef, type ChangeEvent } from 'react';
import { ThemeMode } from '../types';
import { THEMES } from '../themeConfig';
import { AlertTriangle, Download, Github, BookOpen, Trash2, Palette, Check, Upload, FileJson, FileArchive, ShieldCheck, HardDrive, CheckCircle2, AlertCircle } from 'lucide-react';
import { downloadExtensionZip } from '../utils/extensionZip';
import { AuthSyncPanel } from './AuthSyncPanel';
import { getVaultStats, exportVaultJson, exportVaultMarkdownZip, importVaultJson } from '../utils/vaultBackup';

interface SettingsProps {
  onClear: () => void;
  theme: ThemeMode;
  onToggleTheme: (theme?: ThemeMode) => void;
}

export function Settings({ onClear, theme, onToggleTheme }: SettingsProps) {
  const handleClear = () => {
    if (confirm('Clear all local data? This cannot be undone.')) {
      onClear();
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold">Settings</h2>
        <p className="text-sm text-gray-500 mt-1">Configure your extension preferences and cloud sync account</p>
      </div>

      {/* Cloud Authentication & Persistent DB Sync */}
      <AuthSyncPanel />

      {/* Local-First Vault Backup & Export */}
      <LocalVaultSection />

      {/* Appearance & Themes */}
      <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141417] p-5">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Palette size={15} className="text-[#0D99FF]" />
            Studio Themes
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">5 Curated Palettes</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
          Select a studio palette. Surfaces, 1px hairline borders, and charts adapt across the portal.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {(Object.keys(THEMES) as ThemeMode[]).map((themeKey) => {
            const def = THEMES[themeKey];
            const isSelected = theme === themeKey;

            const themeSwatches: Record<ThemeMode, { surface: string; dots: string[] }> = {
              dark: { surface: '#111114', dots: ['#0D99FF', '#18181C', '#0D0D0F'] },
              light: { surface: '#F5F5F7', dots: ['#0D99FF', '#E2E8F0', '#FFFFFF'] },
              cyberpunk: { surface: '#090D16', dots: ['#06B6D4', '#0D99FF', '#111827'] },
              emerald: { surface: '#081410', dots: ['#10B981', '#0D99FF', '#0D1F18'] },
              sunset: { surface: '#17100D', dots: ['#F59E0B', '#EA580C', '#1F1512'] },
            };

            const tStyle = themeSwatches[themeKey];

            return (
              <button
                key={themeKey}
                onClick={() => onToggleTheme(themeKey)}
                className={`p-3.5 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'border-[#0D99FF] bg-[#0D99FF]/[0.06]'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] hover:border-slate-300 dark:hover:border-white/[0.16]'
                }`}
              >
                <div
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-white/[0.08] px-2.5 flex items-center justify-between mb-2.5"
                  style={{ backgroundColor: tStyle.surface }}
                >
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">{themeKey}</span>
                  <div className="flex gap-1.5">
                    {tStyle.dots.map((dot, i) => (
                      <span
                        key={i}
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: dot }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between mb-0.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{def.name}</div>
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                      <Check size={10} />
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">{themeKey} mode palette</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop App Installation on Laptop */}
      <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-5">
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2 text-indigo-300">
          <Download size={16} className="text-indigo-400" />
          Install DevTube on Your Laptop
        </h3>
        <p className="text-xs text-gray-400 mb-4">
          Convert this web project into a standalone desktop application with its own icon on your taskbar and desktop.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-white/10 bg-white/[0.02]">
            <h4 className="text-xs font-bold text-white mb-1">Option A: Native Browser App (PWA)</h4>
            <p className="text-[11px] text-gray-400 mb-3 leading-relaxed">
              Click the install icon in your address bar (or click &quot;Install Laptop App&quot; in the header). Runs without browser address bars as a real Windows application.
            </p>
            <div className="text-[10px] text-emerald-400 font-mono">
              Status: Ready to install in Chrome/Edge
            </div>
          </div>

          <div className="p-4 rounded-xl border border-white/10 bg-white/[0.02]">
            <h4 className="text-xs font-bold text-white mb-1">Option B: 1-Click Desktop Launcher</h4>
            <p className="text-[11px] text-gray-400 mb-3 leading-relaxed">
              We included <code className="px-1 py-0.5 rounded bg-white/10 text-indigo-300">Launch_App.bat</code> in the project directory. Double-click it on your laptop anytime to launch both backend and frontend automatically.
            </p>
            <div className="text-[10px] text-indigo-300 font-mono">
              Shortcut generator: create_desktop_shortcut.bat
            </div>
          </div>
        </div>
      </div>

      {/* Installation Guide */}
      <div className="rounded-xl border border-white/5 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <Download size={16} className="text-indigo-400" />
          Chrome Extension Installation
        </h3>

        {/* Download button */}
        <div className="mb-4 p-4 rounded-lg bg-[#0D99FF]/[0.05] border border-[#0D99FF]/20">
          <p className="text-xs text-[#0D99FF] mb-3 font-medium">Download Extension as ZIP</p>
          <button
            onClick={downloadExtensionZip}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B85E0] text-white text-xs font-semibold transition-colors"
          >
            <Download size={14} />
            Download recommendation-tracker.zip
          </button>
          <p className="text-[11px] text-gray-500 mt-2">
            Extract the ZIP → then in Chrome, click "Load unpacked" → select the extracted folder
          </p>
        </div>

        <div className="space-y-3 text-sm text-gray-400">
          <div className="flex gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">1</span>
            <p>Download all 6 files above and place them in a single folder</p>
          </div>
          <div className="flex gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">2</span>
            <p>Open Chrome and navigate to <code className="px-1.5 py-0.5 rounded bg-white/5 text-xs">chrome://extensions/</code></p>
          </div>
          <div className="flex gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">3</span>
            <p>Enable <strong>Developer mode</strong> in the top right corner</p>
          </div>
          <div className="flex gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">4</span>
            <p>Click <strong>Load unpacked</strong> and select the folder containing the files</p>
          </div>
          <div className="flex gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">5</span>
            <p>Pin the extension and visit YouTube to start tracking!</p>
          </div>
        </div>
      </div>

      {/* Architecture */}
      <div className="rounded-xl border border-white/5 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <BookOpen size={16} className="text-emerald-400" />
          Architecture
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3 rounded-lg bg-white/[0.03] border border-white/5">
            <p className="font-medium text-xs text-indigo-400 mb-1">Frontend</p>
            <p className="text-xs text-gray-500">React + TypeScript + Tailwind CSS</p>
          </div>
          <div className="p-3 rounded-lg bg-white/[0.03] border border-white/5">
            <p className="font-medium text-xs text-indigo-400 mb-1">Extension</p>
            <p className="text-xs text-gray-500">Manifest V3 + Service Worker</p>
          </div>
          <div className="p-3 rounded-lg bg-white/[0.03] border border-white/5">
            <p className="font-medium text-xs text-indigo-400 mb-1">Storage</p>
            <p className="text-xs text-gray-500">IndexedDB + Chrome Storage API</p>
          </div>
          <div className="p-3 rounded-lg bg-white/[0.03] border border-white/5">
            <p className="font-medium text-xs text-indigo-400 mb-1">Future Backend</p>
            <p className="text-xs text-gray-500">Python + FastAPI + PostgreSQL</p>
          </div>
        </div>
      </div>

      {/* Privacy */}
      <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] p-5">
        <h3 className="text-sm font-semibold mb-2 text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
          <ShieldCheck size={15} />
          <span>Privacy First</span>
        </h3>
        <ul className="space-y-1.5 text-xs text-gray-400">
          <li>• All data stored locally in your browser</li>
          <li>• No passwords, cookies, or sensitive data collected</li>
          <li>• Minimum browser permissions requested</li>
          <li>• No data sent to external servers without consent</li>
          <li>• Open source and auditable code</li>
        </ul>
      </div>

      {/* Danger Zone */}
      <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-5">
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2 text-red-400">
          <AlertTriangle size={16} />
          Danger Zone
        </h3>
        <p className="text-xs text-gray-400 mb-4">
          Clear all tracked activity and blocking rules from this browser. This action cannot be undone.
        </p>
        <button
          onClick={handleClear}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500 hover:text-white text-sm font-medium transition-colors"
        >
          <Trash2 size={14} />
          Clear all local data
        </button>
      </div>

      {/* Links */}
      <div className="flex items-center justify-center gap-4 pt-4">
        <a href="#" className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-300 transition-colors">
          <Github size={14} />
          GitHub
        </a>
        <a href="#" className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-300 transition-colors">
          <BookOpen size={14} />
          Documentation
        </a>
      </div>
    </div>
  );
}

function LocalVaultSection() {
  const [stats, setStats] = useState(() => getVaultStats());
  const [exportingMd, setExportingMd] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshStats = () => setStats(getVaultStats());

  const handleExportJson = () => {
    try {
      exportVaultJson();
      refreshStats();
      setStatusMessage({ kind: 'success', text: 'Exported full local vault snapshot (.json).' });
    } catch (err) {
      setStatusMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to export JSON vault.' });
    }
  };

  const handleExportMarkdown = async () => {
    setExportingMd(true);
    try {
      await exportVaultMarkdownZip();
      refreshStats();
      setStatusMessage({ kind: 'success', text: 'Exported Obsidian/Git-ready Markdown bundle (.zip).' });
    } catch (err) {
      setStatusMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to export Markdown vault.' });
    } finally {
      setExportingMd(false);
    }
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = importVaultJson(text);
      refreshStats();
      setStatusMessage({
        kind: 'success',
        text: `Restored ${summary.historyCount} watch records, ${summary.notesCount} note docs, ${summary.flashcardsCount} flashcards, ${summary.roadmapsCount} roadmaps, and ${summary.videosCount} custom videos.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Invalid DevTube vault JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141417] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HardDrive size={15} className="text-[#0D99FF]" />
            <span>Local-First Vault Backup &amp; Export</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Zero telemetry: back up your watch history, streaks, timestamped Markdown notes, flashcards, and roadmaps locally or export to an Obsidian/Git folder.
          </p>
        </div>
        <span className="self-start sm:self-center text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] text-slate-600 dark:text-slate-300">
          JSON + Markdown ZIP
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] px-3 py-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Watch History</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{stats.watchHistoryCount}</div>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] px-3 py-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Note Docs</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{stats.notesCount}</div>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] px-3 py-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Flashcards</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{stats.flashcardsCount}</div>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] px-3 py-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Roadmaps</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{stats.roadmapsCount}</div>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#18181C] px-3 py-2 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Synced Videos</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{stats.customVideosCount}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          onClick={handleExportJson}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B85E0] text-white text-xs font-semibold transition-colors"
        >
          <FileJson size={14} />
          Export Vault JSON
        </button>

        <button
          onClick={handleExportMarkdown}
          disabled={exportingMd}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#18181C] hover:bg-slate-100 dark:hover:bg-[#202026] text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors disabled:opacity-50"
        >
          <FileArchive size={14} />
          {exportingMd ? 'Packaging Markdown...' : 'Export Markdown (.zip)'}
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#141417] hover:bg-slate-50 dark:hover:bg-[#18181C] text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
        >
          <Upload size={14} />
          Import Vault JSON
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportChange}
          className="hidden"
        />
      </div>

      {statusMessage && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs ${
            statusMessage.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/[0.08] text-red-700 dark:text-red-300'
          }`}
        >
          {statusMessage.kind === 'success' ? <CheckCircle2 size={14} className="shrink-0" /> : <AlertCircle size={14} className="shrink-0" />}
          <span>{statusMessage.text}</span>
        </div>
      )}
    </section>
  );
}
