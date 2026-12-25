import React from 'react';
import {
  Activity,
  Bell,
  Box,
  BrainCircuit,
  Clock,
  Database,
  Globe2,
  LayoutDashboard,
  Navigation,
  Satellite,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import type { PageId } from '../types';

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  unreadAlerts: number;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', icon: Activity },
  { id: 'prediction', label: 'AI Prediction', icon: BrainCircuit },
  { id: 'digital-twin', label: '3D Digital Twin', icon: Box },
  { id: 'time-machine', label: 'Disaster Time Machine', icon: Clock },
  { id: 'satellite', label: 'Satellite Imagery', icon: Satellite },
  { id: 'risk', label: 'Risk Assessment', icon: ShieldAlert },
  { id: 'routes', label: 'Route Planning', icon: Navigation },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'historical', label: 'Historical Data', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ activePage, onSelectPage, unreadAlerts }) => {
  return (
    <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-cyan-500/20 bg-navy-950/75 px-3 py-4 backdrop-blur-xl">
      <nav className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectPage(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? 'nav-active-pill text-white'
                  : 'text-slate-300 hover:bg-white/5 hover:text-cyan-200 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'alerts' && unreadAlerts > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(244,63,94,0.6)]">
                  {unreadAlerts}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Futuristic Hologram Globe Card */}
      <div className="mt-4 rounded-2xl border border-cyan-400/20 bg-gradient-to-b from-blue-950/40 to-navy-950/80 p-3 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-cyan-500/10 border border-cyan-400/35 shadow-[0_0_24px_rgba(34,211,238,0.28)]">
          <Globe2 className="h-8 w-8 text-cyan-300" />
        </div>
        <p className="mt-2 text-xs font-medium text-cyan-200">A Smarter, Safer Tomorrow</p>
        <p className="mt-0.5 text-[10px] text-slate-400">EventHorizon × Twin AI v1.0</p>
      </div>
    </aside>
  );
};
