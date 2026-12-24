import { useEffect, useState } from 'react';
import { TabId, ThemeMode } from '../types';
import { InstallAppButton } from './InstallAppButton';
import { getStudyRooms } from '../utils/communityFeedStore';
import {
  LayoutDashboard,
  Settings,
  Zap,
  Sparkles,
  Search,
  Tv,
  Map,
  Brain,
  Users,
  type LucideIcon,
} from 'lucide-react';

interface SidebarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  theme: ThemeMode;
}

interface NavGroup {
  label: string;
  items: { id: TabId; label: string; icon: LucideIcon }[];
}

const navGroups: NavGroup[] = [
  {
    label: 'Discover',
    items: [
      { id: 'channels', label: 'Channels & Studios', icon: Tv },
      { id: 'browser', label: 'Content Browser', icon: Search },
      { id: 'recommendations', label: 'AI Curations', icon: Sparkles },
      { id: 'community', label: 'Community & Rooms', icon: Users },
    ],
  },
  {
    label: 'Learning Tools',
    items: [
      { id: 'roadmaps', label: 'Curriculum Roadmaps', icon: Map },
      { id: 'flashcards', label: 'Flashcards & Readiness', icon: Brain },
      { id: 'dashboard', label: 'Dashboard & Stats', icon: LayoutDashboard },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({ activeTab, onTabChange, theme }: SidebarProps) {
  const isDark = theme !== 'light';
  const [liveRoomsCount, setLiveRoomsCount] = useState<number>(() => getStudyRooms().length);

  useEffect(() => {
    const refreshRooms = () => setLiveRoomsCount(getStudyRooms().length);
    window.addEventListener('devtube-community-updated', refreshRooms);
    return () => window.removeEventListener('devtube-community-updated', refreshRooms);
  }, []);

  return (
    <aside
      className={`w-56 lg:w-60 h-full flex flex-col border-r ${
        isDark ? 'bg-[#141417] border-white/[0.08]' : 'bg-white border-zinc-200'
      }`}
    >
      {/* Compact Brand Bar (matches h-12 topbar) */}
      <div
        className={`h-12 flex items-center px-4 border-b shrink-0 ${
          isDark ? 'border-white/[0.08]' : 'border-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-[#0D99FF] flex items-center justify-center shrink-0">
            <Zap size={13} strokeWidth={2} className="text-white" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-semibold text-[13px] tracking-tight">DevTube</span>
            <span className={`text-[11px] font-normal ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>
              Studio
            </span>
          </div>
        </div>
      </div>

      {/* Grouped Navigation (Figma Left Panel hierarchy) */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div
              className={`px-2.5 mb-1 text-[11px] font-medium ${
                isDark ? 'text-zinc-500' : 'text-zinc-400'
              }`}
            >
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => onTabChange(item.id)}
                    className={`w-full flex items-center gap-2.5 py-2 px-2.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] ${
                      isActive
                        ? isDark
                          ? 'bg-[#0D99FF]/12 text-[#0D99FF]'
                          : 'bg-[#0D99FF]/10 text-[#0B87E0]'
                        : isDark
                        ? 'text-zinc-400 hover:text-zinc-100 hover:bg-[#202026]'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                    }`}
                  >
                    <Icon
                      size={15}
                      strokeWidth={1.75}
                      className={`shrink-0 ${
                        isActive
                          ? 'text-[#0D99FF]'
                          : isDark
                          ? 'text-zinc-400'
                          : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {item.id === 'community' && liveRoomsCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#10B981]/12 text-[#10B981] text-[10px] font-mono shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                        {liveRoomsCount} live
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Mobile App & QR Scanner */}
      <div className={`p-2.5 border-t ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`}>
        <InstallAppButton variant="sidebar" />
      </div>

      {/* Minimal Privacy Footer */}
      <div className={`px-4 py-2.5 border-t ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`}>
        <div className={`text-[11px] leading-relaxed ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>
          <p>Local-first storage</p>
          <p>Zero telemetry</p>
        </div>
      </div>
    </aside>
  );
}
