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
  Plus,
  Download,
  Navigation,
} from "lucide-react";
import { apiFetch, getToken, setToken } from "./lib/api";
import {
  cacheCasesLocally,
  clearOfflineQueue,
  getCachedCases,
  getOfflineQueue,
} from "./lib/offline";
import { LoginView } from "./components/LoginView";
import { AddCaseModal } from "./components/AddCaseModal";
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
  const [showAddModal, setShowAddModal] = useState(false);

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
    return (
      <div className="min-h-screen bg-[#f6f4ee] flex items-center justify-center text-sm font-bold text-slate-900">
        Initializing RecoverIQ...
      </div>
    );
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
    <div className="min-h-screen bg-[#f6f4ee] pb-20 sm:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#fffdf7] text-slate-950 border-b-2 border-slate-950">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-lime-300 border-2 border-slate-950 shadow-[2px_2px_0px_#0f172a] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <span className="font-black tracking-tight text-lg uppercase">RecoverIQ</span>
              <span className="ml-2 text-[11px] px-2.5 py-0.5 nb-pill bg-amber-300 text-slate-950 uppercase">
                {user.role.replace("_", " ")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOfflineMode(!offlineMode)}
              className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 nb-btn cursor-pointer ${
                offlineMode ? "bg-amber-300 text-slate-950" : "bg-emerald-300 text-slate-950"
              }`}
              title="Toggle offline simulation to test weak connectivity caching"
            >
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineMode ? "Offline Mode" : "Online"}
            </button>

            {queuedCount > 0 && (
              <button
                onClick={syncOfflineEvents}
                className="inline-flex items-center gap-1 text-xs px-3 py-1.5 nb-btn bg-orange-300 text-slate-950 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync ({queuedCount})
              </button>
            )}

            <span className="hidden sm:inline text-xs font-bold text-slate-700 px-2">{user.full_name}</span>
            <button
              onClick={() => {
                setToken(null);
                setUser(null);
              }}
              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 nb-btn bg-white text-slate-950 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Switch Role
            </button>
          </div>
        </div>

        {/* Desktop Nav */}
        <div className="hidden sm:flex max-w-7xl mx-auto px-4 py-2 gap-2 border-t-2 border-slate-950 bg-[#f6f4ee]">
          <NavBtn active={tab === "worklist"} onClick={() => setTab("worklist")} icon={<ListChecks className="w-4 h-4" />} label="Prioritised Worklist" />
          <NavBtn active={tab === "overview"} onClick={() => setTab("overview")} icon={<BarChart3 className="w-4 h-4" />} label="Dashboards & GPS" />
          <NavBtn active={tab === "leaderboard"} onClick={() => setTab("leaderboard")} icon={<Trophy className="w-4 h-4" />} label="Leaderboard" />
          <NavBtn active={tab === "sentiment"} onClick={() => setTab("sentiment")} icon={<Smile className="w-4 h-4" />} label="City & State Sentiment" />
          {isManagerOrExec && (
            <NavBtn active={tab === "governance"} onClick={() => setTab("governance")} icon={<Sliders className="w-4 h-4" />} label="Rules, Learning & Audit" />
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 space-y-5">
        {syncMsg && (
          <div className="nb-card-sm bg-amber-200 text-slate-950 text-xs font-bold px-4 py-2.5 flex justify-between">
            <span>{syncMsg}</span>
            <button onClick={() => setSyncMsg("")} className="underline cursor-pointer">Dismiss</button>
          </div>
        )}

        {tab === "worklist" && (
          <div className="space-y-4">
            <div className="nb-card p-4 flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-700 absolute left-3 top-3" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search borrower, account, city, or pin code..."
                  className="w-full nb-input pl-9 pr-3 py-2 text-sm font-medium"
                />
              </div>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="nb-input text-sm font-bold px-3 py-2"
              >
                <option value="">All Channels</option>
                <option value="field_agent">Field Agent Track</option>
                <option value="telecall_digital">Telecall + Digital</option>
                <option value="digital_self_cure">Digital Self-Cure</option>
              </select>
              {(user.role === "l1_manager" || user.role === "l2_manager") && (
                <button
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex items-center gap-1 text-xs px-3 py-2 nb-btn bg-lime-300 text-slate-950 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> New Account
                </button>
              )}
              <button
                onClick={() => {
                  const headers = ["Account", "Borrower", "City", "State", "Pin", "DPD", "MissedEMIs", "Default", "RiskScore", "Channel", "Status", "OverdueINR", "PaidINR", "Sentiment"];
                  const lines = [
                    headers.join(","),
                    ...cases.map((c) =>
                      [c.loan_account_number, `"${c.borrower_name}"`, c.city, c.state, c.pin_code, c.dpd_days, c.missed_emis, c.is_default, c.risk_score, c.recommended_channel, c.status, c.overdue_amount, c.total_paid, c.sentiment_label].join(",")
                    ),
                  ];
                  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "recoveriq_portfolio.csv";
                  a.click();
                }}
                className="inline-flex items-center gap-1 text-xs px-3 py-2 nb-btn bg-white text-slate-950 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cases.map((c) => {
                const navHref = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                  `${c.city}, ${c.state} ${c.pin_code}`
                )}`;
                return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedCaseId(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setSelectedCaseId(c.id);
                  }}
                  className="text-left nb-card-interactive p-4 flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-black text-slate-950 text-base">{c.borrower_name}</h3>
                        <p className="text-[11px] font-mono font-bold text-slate-600">
                          {c.loan_account_number} · {c.phone_display}
                        </p>
                      </div>
                      <span
                        className={`text-xs px-2.5 py-0.5 nb-pill ${
                          c.risk_tier === "high"
                            ? "bg-rose-300 text-slate-950"
                            : c.risk_tier === "medium"
                              ? "bg-amber-300 text-slate-950"
                              : "bg-emerald-300 text-slate-950"
                        }`}
                      >
                        Risk {c.risk_score}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="bg-slate-200 border border-slate-950 text-slate-950 px-2 py-0.5 rounded-full font-bold">
                        {c.dpd_days}d DPD ({c.dpd_bucket})
                      </span>
                      <span className="bg-sky-200 border border-slate-950 text-slate-950 px-2 py-0.5 rounded-full font-bold">
                        {c.recommended_channel}
                      </span>
                      {c.is_default && (
                        <span className="bg-rose-400 border border-slate-950 text-slate-950 px-2 py-0.5 rounded-full font-black">
                          DEFAULT
                        </span>
                      )}
                      <span className="bg-white border border-slate-950 text-slate-900 px-2 py-0.5 rounded-full font-bold">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 font-medium mt-2.5 line-clamp-1">
                      {c.risk_reasons[0]}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t-2 border-slate-950 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-700 font-bold flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> {c.city} ({c.pin_code})
                      </span>
                      <a
                        href={navHref}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-sky-200 border border-slate-950 text-[10px] font-black text-slate-950 hover:bg-sky-300"
                        title="Navigate to borrower location"
                      >
                        <Navigation className="w-2.5 h-2.5" /> Go
                      </a>
                    </div>
                    <span className="font-black text-base text-slate-950">
                      ₹{c.overdue_amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "overview" && <OverviewAndFieldPanel user={user} onOpenCase={(id) => setSelectedCaseId(id)} />}
        {tab === "leaderboard" && <LeaderboardPanel />}
        {tab === "sentiment" && <SentimentPanel onOpenCase={(id) => setSelectedCaseId(id)} />}
        {tab === "governance" && isManagerOrExec && (
          <GovernanceAndLearningPanel user={user} onRefreshCases={loadCases} />
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-[#fffdf7] border-t-2 border-slate-950 flex justify-around py-2">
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
          initialCase={cases.find((x) => x.id === selectedCaseId)}
          user={user}
          offlineMode={offlineMode}
          onClose={() => setSelectedCaseId(null)}
          onUpdated={() => {
            loadCases();
            setQueuedCount(getOfflineQueue().length);
          }}
        />
      )}

      {showAddModal && (
        <AddCaseModal
          onClose={() => setShowAddModal(false)}
          onCreated={loadCases}
        />
      )}
    </div>
  );
}

function NavBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded-lg border-2 border-slate-950 font-bold transition cursor-pointer ${
        active
          ? "bg-lime-300 text-slate-950 shadow-[2px_2px_0px_#0f172a]"
          : "bg-white text-slate-700 hover:bg-amber-100"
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
      className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
        active ? "bg-lime-300 border-2 border-slate-950 text-slate-950" : "text-slate-600"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

export default App;
