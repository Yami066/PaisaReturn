import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  ListChecks,
  BarChart3,
  Trophy,
  Smile,
  Sliders,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Search,
  MapPin,
} from "lucide-react";
import { apiFetch, getToken, setToken } from "./lib/api";
import {
  cacheCasesLocally,
  clearOfflineQueue,
  getCachedCases,
  getOfflineQueue,
} from "./lib/offline";
import { LoginView } from "./components/LoginView";
import { CaseDetailModal } from "./components/CaseDetailModal";
import {
  GovernanceAndLearningPanel,
  LeaderboardPanel,
  OverviewAndFieldPanel,
  SentimentPanel,
} from "./components/DashboardsView";
import type { AuthUser, RecoveryCase } from "./types";

type Tab = "worklist" | "overview" | "leaderboard" | "sentiment" | "governance";

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>("worklist");
  const [cases, setCases] = useState<RecoveryCase[]>([]);
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const [offlineMode, setOfflineMode] = useState<boolean>(!navigator.onLine);
  const [queuedCount, setQueuedCount] = useState<number>(getOfflineQueue().length);
  const [syncMsg, setSyncMsg] = useState("");

  useEffect(() => {
    const onOnline = () => setOfflineMode(false);
    const onOffline = () => setOfflineMode(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    apiFetch<AuthUser>("/api/auth/me")
      .then((u) => {
        setUser(u);
        setTab(u.role === "agent" ? "worklist" : "overview");
      })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  const loadCases = async () => {
    if (!user) return;
    if (offlineMode || !navigator.onLine) {
      setCases(getCachedCases());
      setQueuedCount(getOfflineQueue().length);
      return;
    }
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (channelFilter) params.set("channel", channelFilter);
      const list = await apiFetch<RecoveryCase[]>(`/api/cases?${params.toString()}`);
      setCases(list);
      cacheCasesLocally(list);
    } catch {
      setCases(getCachedCases());
    }
    setQueuedCount(getOfflineQueue().length);
  };

  useEffect(() => {
    loadCases();
  }, [user, search, channelFilter, offlineMode]);

  const syncOfflineEvents = async () => {
    const queue = getOfflineQueue();
    if (queue.length === 0) return;
    if (offlineMode || !navigator.onLine) {
      setSyncMsg("Cannot sync while offline — reconnect first.");
      return;
    }
    try {
      const res = await apiFetch<{ synced_count: number; skipped_count: number }>("/api/cases/sync/batch", {
        method: "POST",
        body: JSON.stringify({ events: queue }),
      });
      clearOfflineQueue();
      setQueuedCount(0);
      setSyncMsg(`Safely synced ${res.synced_count} offline item(s) without duplicates.`);
      loadCases();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : "Sync failed");
    }
  };

  if (booting) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Initializing RecoverIQ...</div>;
  }

  if (!user) {
    return (
      <LoginView
        onLogin={(u) => {
          setUser(u);
          setTab(u.role === "agent" ? "worklist" : "overview");
        }}
      />
    );
  }

  const isManagerOrExec = user.role !== "agent";

  return (
    <div className="min-h-screen bg-slate-100 pb-20 sm:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <span className="font-bold tracking-tight text-base">RecoverIQ</span>
              <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-emerald-300 font-semibold uppercase">
                {user.role.replace("_", " ")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Offline Simulator / Connectivity indicator */}
            <button
              onClick={() => setOfflineMode(!offlineMode)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                offlineMode
                  ? "bg-amber-500/20 border-amber-400 text-amber-200"
                  : "bg-emerald-500/15 border-emerald-500/30 text-emerald-200"
              }`}
              title="Toggle offline simulation to test weak connectivity caching"
            >
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineMode ? "Offline Mode" : "Online"}
            </button>

            {queuedCount > 0 && (
              <button
                onClick={syncOfflineEvents}
                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync ({queuedCount})
              </button>
            )}

            <span className="hidden sm:inline text-xs text-slate-300 px-2">{user.full_name}</span>
            <button
              onClick={() => {
                setToken(null);
                setUser(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Switch Role
            </button>
          </div>
        </div>

        {/* Desktop Nav */}
        <div className="hidden sm:flex max-w-7xl mx-auto px-4 gap-1 border-t border-slate-900">
          <NavBtn active={tab === "worklist"} onClick={() => setTab("worklist")} icon={<ListChecks className="w-4 h-4" />} label="Prioritised Worklist" />
          <NavBtn active={tab === "overview"} onClick={() => setTab("overview")} icon={<BarChart3 className="w-4 h-4" />} label="Dashboards & GPS" />
          <NavBtn active={tab === "leaderboard"} onClick={() => setTab("leaderboard")} icon={<Trophy className="w-4 h-4" />} label="Leaderboard" />
          <NavBtn active={tab === "sentiment"} onClick={() => setTab("sentiment")} icon={<Smile className="w-4 h-4" />} label="City & State Sentiment" />
          {isManagerOrExec && (
            <NavBtn active={tab === "governance"} onClick={() => setTab("governance")} icon={<Sliders className="w-4 h-4" />} label="Rules, Learning & Audit" />
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 space-y-4">
        {syncMsg && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-xl px-4 py-2.5 flex justify-between">
            <span>{syncMsg}</span>
            <button onClick={() => setSyncMsg("")} className="font-semibold cursor-pointer">Dismiss</button>
          </div>
        )}

        {tab === "worklist" && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search borrower, account, city, or pin code..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="text-sm border border-slate-300 rounded-xl px-3 py-2 bg-white"
              >
                <option value="">All Channels</option>
                <option value="field_agent">Field Agent Track</option>
                <option value="telecall_digital">Telecall + Digital</option>
                <option value="digital_self_cure">Digital Self-Cure</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {cases.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCaseId(c.id)}
                  className="text-left bg-white border border-slate-200 hover:border-indigo-400 rounded-2xl p-4 shadow-2xs transition flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{c.borrower_name}</h3>
                        <p className="text-[11px] font-mono text-slate-500">{c.loan_account_number} · {c.phone_display}</p>
                      </div>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          c.risk_tier === "high"
                            ? "bg-rose-100 text-rose-800"
                            : c.risk_tier === "medium"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        Risk {c.risk_score}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-semibold">
                        {c.dpd_days}d DPD ({c.dpd_bucket})
                      </span>
                      <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-semibold">
                        {c.recommended_channel}
                      </span>
                      {c.is_default && (
                        <span className="bg-rose-600 text-white px-2 py-0.5 rounded-full font-bold">
                          DEFAULT
                        </span>
                      )}
                      <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-2 line-clamp-1">
                      {c.risk_reasons[0]}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {c.city} ({c.pin_code})
                    </span>
                    <span className="font-extrabold text-slate-900">
                      ₹{c.overdue_amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "overview" && <OverviewAndFieldPanel user={user} />}
        {tab === "leaderboard" && <LeaderboardPanel />}
        {tab === "sentiment" && <SentimentPanel onOpenCase={(id) => setSelectedCaseId(id)} />}
        {tab === "governance" && isManagerOrExec && (
          <GovernanceAndLearningPanel user={user} onRefreshCases={loadCases} />
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex justify-around py-2">
        <MobileBtn active={tab === "worklist"} onClick={() => setTab("worklist")} icon={<ListChecks className="w-5 h-5" />} label="Cases" />
        <MobileBtn active={tab === "overview"} onClick={() => setTab("overview")} icon={<BarChart3 className="w-5 h-5" />} label="Stats" />
        <MobileBtn active={tab === "leaderboard"} onClick={() => setTab("leaderboard")} icon={<Trophy className="w-5 h-5" />} label="Ranks" />
        <MobileBtn active={tab === "sentiment"} onClick={() => setTab("sentiment")} icon={<Smile className="w-5 h-5" />} label="Mood" />
        {isManagerOrExec && (
          <MobileBtn active={tab === "governance"} onClick={() => setTab("governance")} icon={<Sliders className="w-5 h-5" />} label="Rules" />
        )}
      </nav>

      {selectedCaseId && (
        <CaseDetailModal
          caseId={selectedCaseId}
          user={user}
          offlineMode={offlineMode}
          onClose={() => setSelectedCaseId(null)}
          onUpdated={() => {
            loadCases();
            setQueuedCount(getOfflineQueue().length);
          }}
        />
      )}
    </div>
  );
}

function NavBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer ${
        active ? "border-emerald-400 text-white" : "border-transparent text-slate-400 hover:text-white"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function MobileBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
        active ? "text-indigo-600" : "text-slate-500"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

export default App;
