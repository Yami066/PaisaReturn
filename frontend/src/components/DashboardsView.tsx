import React, { useEffect, useState } from "react";
import {
  TrendingUp,
  IndianRupee,
  MapPin,
  Trophy,
  Smile,
  AlertOctagon,
  Sliders,
  Brain,
  Upload,
  Check,
  X,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import type { AuthUser } from "../types";

interface OverviewData {
  viewer_role: string;
  total_cases: number;
  active_cases: number;
  paid_cases: number;
  default_cases: number;
  total_overdue: number;
  total_recovered: number;
  collection_rate: number;
  total_ops_cost_inr: number;
  cost_per_recovery_inr: number;
  confirmed_recoveries: number;
  broken_ptps: number;
  open_disputes: number;
  ageing_buckets: { bucket: string; count: number; amount: number }[];
  channel_mix: Record<string, number>;
  live_field_activity: {
    id: string;
    actor_name: string;
    location_label: string;
    latitude: number | null;
    longitude: number | null;
    note_text: string;
    created_at: string;
  }[];
}

interface LeaderboardRow {
  rank: number;
  agent_id: string;
  full_name: string;
  agent_type: string;
  city: string;
  state: string;
  assigned_count: number;
  max_capacity: number;
  confirmed_recoveries: number;
  recovered_amount: number;
  gps_verified_visits: number;
  ptp_kept_rate: number;
  score: number;
}

interface SentimentData {
  states: {
    state: string;
    case_count: number;
    avg_score: number;
    mood: string;
    positive: number;
    neutral: number;
    negative: number;
    total_overdue: number;
  }[];
  cities: {
    city: string;
    state: string;
    case_count: number;
    avg_score: number;
    mood: string;
    positive: number;
    neutral: number;
    negative: number;
  }[];
  individuals: {
    case_id: string;
    borrower_name: string;
    city: string;
    state: string;
    preferred_language: string;
    sentiment_label: string;
    sentiment_score: number;
    dpd_days: number;
  }[];
}

interface LearningProposal {
  id: string;
  title: string;
  rationale: string;
  evidence_summary: string;
  current_weights: Record<string, number>;
  proposed_weights: Record<string, number>;
  status: string;
}

interface PolicyConfig {
  default_missed_emis_threshold: number;
  high_risk_threshold: number;
  medium_risk_threshold: number;
  quiet_hours_start: number;
  quiet_hours_end: number;
  max_nudges_per_day: number;
  max_nudges_per_week: number;
  data_retention_days: number;
}

interface AuditEntry {
  id: number;
  actor_role: string;
  action: string;
  detail: string;
  created_at: string;
}

export function OverviewAndFieldPanel({ user }: { user: AuthUser }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiFetch<OverviewData>("/api/dashboard/overview")
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  if (loading && !data) return <div className="text-sm text-slate-500 p-4">Loading portfolio metrics...</div>;
  if (!data) return null;

  const maxBucketAmt = Math.max(1, ...data.ageing_buckets.map((b) => b.amount));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Kpi title="Collection Rate" value={`${data.collection_rate}%`} sub={`${data.paid_cases} paid cases`} icon={<TrendingUp className="w-4 h-4 text-emerald-600" />} />
        <Kpi title="Total Recovered" value={`₹${data.total_recovered.toLocaleString("en-IN")}`} sub={`${data.confirmed_recoveries} gateway confirmed`} icon={<IndianRupee className="w-4 h-4 text-emerald-600" />} />
        <Kpi title="Total Overdue" value={`₹${data.total_overdue.toLocaleString("en-IN")}`} sub={`${data.active_cases} active · ${data.default_cases} defaults`} icon={<AlertOctagon className="w-4 h-4 text-rose-600" />} />
        <Kpi title="Cost / Recovery" value={`₹${data.cost_per_recovery_inr.toLocaleString("en-IN")}`} sub={`Total ops ₹${data.total_ops_cost_inr.toLocaleString("en-IN")}`} icon={<Sliders className="w-4 h-4 text-indigo-600" />} />
        <Kpi title="Open Escalations" value={`${data.broken_ptps + data.open_disputes}`} sub={`${data.broken_ptps} broken PTP · ${data.open_disputes} disputes`} icon={<AlertOctagon className="w-4 h-4 text-amber-600" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Portfolio Ageing */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">DPD Portfolio Ageing</h3>
          <div className="space-y-3">
            {data.ageing_buckets.map((b) => (
              <div key={b.bucket}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">{b.bucket} Days Past Due ({b.count} accts)</span>
                  <span className="font-bold text-slate-900">₹{b.amount.toLocaleString("en-IN")}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      b.bucket === "90+" ? "bg-rose-600" : b.bucket === "61-90" ? "bg-amber-500" : b.bucket === "31-60" ? "bg-sky-500" : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.max(4, (b.amount / maxBucketAmt) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2 text-xs">
            {Object.entries(data.channel_mix).map(([ch, cnt]) => (
              <span key={ch} className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full font-medium">
                {ch}: <strong>{cnt}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Live Field GPS Activity */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-rose-600" /> Live Field Activity &amp; GPS Check-ins
            </h3>
            <button onClick={load} className="text-xs text-indigo-600 font-semibold inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {data.live_field_activity.map((v) => (
              <div key={v.id} className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>{v.actor_name}</span>
                  <span className="text-slate-400 font-normal">{new Date(v.created_at).toLocaleString()}</span>
                </div>
                <p className="text-slate-600 mt-0.5 line-clamp-2">{v.note_text}</p>
                {v.latitude != null && v.longitude != null && (
                  <p className="text-[11px] text-rose-700 mt-1">
                    GPS: {v.latitude}, {v.longitude} · {v.location_label}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LeaderboardPanel() {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    apiFetch<LeaderboardRow[]>("/api/dashboard/leaderboard").then(setRows).catch(() => {});
  }, []);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" /> Agent Motivation Leaderboard
          </h3>
          <p className="text-xs text-slate-500">
            Rankings computed directly from gateway-confirmed recoveries, GPS-verified visits, and kept PTPs (no fabricated scores).
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
              <th className="py-2 pr-3">Rank</th>
              <th className="py-2 pr-3">Agent</th>
              <th className="py-2 pr-3">Type / City</th>
              <th className="py-2 pr-3">Workload</th>
              <th className="py-2 pr-3">Confirmed ₹</th>
              <th className="py-2 pr-3">GPS Visits</th>
              <th className="py-2 pr-3">PTP Kept</th>
              <th className="py-2 text-right">Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.agent_id} className="hover:bg-slate-50">
                <td className="py-2.5 pr-3 font-bold">#{r.rank}</td>
                <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.full_name}</td>
                <td className="py-2.5 pr-3 text-slate-600">{r.agent_type} · {r.city}</td>
                <td className="py-2.5 pr-3">{r.assigned_count}/{r.max_capacity}</td>
                <td className="py-2.5 pr-3 font-bold text-emerald-700">₹{r.recovered_amount.toLocaleString("en-IN")}</td>
                <td className="py-2.5 pr-3">{r.gps_verified_visits}</td>
                <td className="py-2.5 pr-3">{r.ptp_kept_rate}%</td>
                <td className="py-2.5 text-right font-bold text-indigo-700">{r.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SentimentPanel({ onOpenCase }: { onOpenCase: (id: string) => void }) {
  const [data, setData] = useState<SentimentData | null>(null);

  useEffect(() => {
    apiFetch<SentimentData>("/api/dashboard/sentiment").then(setData).catch(() => {});
  }, []);

  if (!data) return <div className="text-sm text-slate-500 p-4">Loading city &amp; state sentiment...</div>;

  const moodPill = (mood: string) =>
    mood === "positive"
      ? "bg-emerald-100 text-emerald-800"
      : mood === "negative"
        ? "bg-rose-100 text-rose-800"
        : "bg-slate-100 text-slate-700";

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 mb-1">
          <Smile className="w-4 h-4 text-indigo-600" /> State Repayment Mood Overview
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Aggregated borrower statement sentiment by State — positive vs negative regional repayment mood.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.states.map((s) => (
            <div key={s.state} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">{s.state}</span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${moodPill(s.mood)}`}>
                  {s.mood} ({s.avg_score >= 0 ? `+${s.avg_score}` : s.avg_score})
                </span>
              </div>
              <div className="text-[11px] text-slate-600 mt-2 flex justify-between">
                <span>{s.case_count} cases</span>
                <span>+{s.positive} / ~{s.neutral} / -{s.negative}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">City-Level Sentiment Breakdown</h3>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-2">City</th>
                  <th className="py-2">State</th>
                  <th className="py-2">Mood</th>
                  <th className="py-2 text-right">Avg Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.cities.map((c) => (
                  <tr key={`${c.city}-${c.state}`}>
                    <td className="py-2 font-semibold">{c.city}</td>
                    <td className="py-2 text-slate-500">{c.state}</td>
                    <td className="py-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${moodPill(c.mood)}`}>
                        {c.mood}
                      </span>
                    </td>
                    <td className="py-2 text-right font-mono">{c.avg_score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Individual Borrower Sentiment</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {data.individuals.map((ind) => (
              <button
                key={ind.case_id}
                onClick={() => onOpenCase(ind.case_id)}
                className="w-full text-left flex items-center justify-between text-xs p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-slate-900">{ind.borrower_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {ind.city}, {ind.state} · {ind.preferred_language} · {ind.dpd_days} DPD
                  </div>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${moodPill(ind.sentiment_label)}`}>
                  {ind.sentiment_label} ({ind.sentiment_score})
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GovernanceAndLearningPanel({ user, onRefreshCases }: { user: AuthUser; onRefreshCases: () => void }) {
  const [proposals, setProposals] = useState<LearningProposal[]>([]);
  const [policy, setPolicy] = useState<PolicyConfig | null>(null);
  const [audits, setAudits] = useState<AuditEntry[]>([]);
  const [escalations, setEscalations] = useState<{ broken_promises: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>> } | null>(null);
  const [msg, setMsg] = useState("");

  const loadAll = () => {
    apiFetch<LearningProposal[]>("/api/learning/proposals").then(setProposals).catch(() => {});
    apiFetch<PolicyConfig>("/api/policy").then(setPolicy).catch(() => {});
    apiFetch<AuditEntry[]>("/api/audit-logs?limit=40").then(setAudits).catch(() => {});
    apiFetch<{ broken_promises: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>> }>("/api/escalations")
      .then(setEscalations)
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await apiFetch<{ created: number; updated: number; skipped: number }>("/api/cases/import", {
        method: "POST",
        body: form,
      });
      setMsg(`CSV Intake: ${res.created} created, ${res.updated} updated, ${res.skipped} duplicate rows prevented.`);
      onRefreshCases();
      loadAll();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "CSV upload failed");
    }
  };

  const reviewProposal = async (id: string, decision: "approved" | "rejected") => {
    try {
      const res = await apiFetch<{ rescored_cases: number }>(`/api/learning/proposals/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, review_note: `Reviewed by ${user.full_name}` }),
      });
      setMsg(`Learning proposal ${decision}. Rescored ${res.rescored_cases} cases.`);
      loadAll();
      onRefreshCases();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Review failed");
    }
  };

  const savePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    try {
      const updated = await apiFetch<PolicyConfig>("/api/policy", {
        method: "PUT",
        body: JSON.stringify(policy),
      });
      setPolicy(updated);
      setMsg("Policy & default classification threshold saved. Active cases re-scored.");
      onRefreshCases();
      loadAll();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Policy update failed");
    }
  };

  const runEscalationCheck = async () => {
    const res = await apiFetch<{ escalated_count: number }>("/api/jobs/run-escalations", { method: "POST" });
    setMsg(`Escalation check complete: ${res.escalated_count} broken promise(s) auto-flagged.`);
    loadAll();
    onRefreshCases();
  };

  const resolveDispute = async (id: string) => {
    await apiFetch(`/api/cases/disputes/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ status: "resolved", resolution_notes: "Verified and resolved by manager" }),
    });
    setMsg("Dispute resolved.");
    loadAll();
    onRefreshCases();
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs rounded-xl px-4 py-2.5 flex justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg("")} className="font-semibold cursor-pointer">Close</button>
        </div>
      )}

      {/* Case Intake + Auto Allocation + Escalations trigger */}
      {(user.role === "l1_manager" || user.role === "l2_manager") && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Intake, Allocation &amp; Escalation Controls</h3>
            <p className="text-xs text-slate-500">
              Upload CSV (strict deduplication), auto-allocate by pin code &amp; DPD, or scan broken PTPs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-900 text-white cursor-pointer hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" /> Import Overdue CSV
              <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            </label>
            <button
              onClick={async () => {
                const res = await apiFetch<{ allocated_count: number }>("/api/cases/auto-allocate", { method: "POST" });
                setMsg(`Auto-allocated ${res.allocated_count} cases by pin code, DPD & workload.`);
                onRefreshCases();
              }}
              className="text-xs font-semibold px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              Run Pin-Code Auto-Allocation
            </button>
            <button
              onClick={runEscalationCheck}
              className="text-xs font-semibold px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
            >
              Scan Broken Promises
            </button>
          </div>
        </div>
      )}

      {/* Learning Loop & Policy Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-purple-600" /> Explainable Learning Loop (Manager Gate)
            </h3>
            {(user.role === "l1_manager" || user.role === "l2_manager") && (
              <button
                onClick={async () => {
                  await apiFetch("/api/learning/generate", { method: "POST" });
                  loadAll();
                }}
                className="text-xs font-semibold text-indigo-600 cursor-pointer"
              >
                + Generate Calibration
              </button>
            )}
          </div>
          {proposals.map((p) => (
            <div key={p.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-1.5 bg-slate-50">
              <div className="flex justify-between font-bold">
                <span>{p.title}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase ${
                  p.status === "approved" ? "bg-emerald-100 text-emerald-800" : p.status === "rejected" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                }`}>
                  {p.status}
                </span>
              </div>
              <p className="text-slate-600">{p.rationale}</p>
              <p className="text-[11px] text-slate-500">Evidence: {p.evidence_summary}</p>
              {p.status === "pending_review" && (user.role === "l1_manager" || user.role === "l2_manager") && (
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => reviewProposal(p.id, "approved")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    <Check className="w-3 h-3" /> Approve &amp; Re-score
                  </button>
                  <button
                    onClick={() => reviewProposal(p.id, "rejected")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Configurable Default Rule, Quiet Hours, Caps & Retention */}
        {policy && (
          <form onSubmit={savePolicy} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-slate-700" /> Default Classification &amp; Compliance Rules
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Default Missed EMIs Rule</label>
                <input
                  type="number"
                  value={policy.default_missed_emis_threshold}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, default_missed_emis_threshold: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Data Retention (Days)</label>
                <input
                  type="number"
                  value={policy.data_retention_days}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, data_retention_days: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Quiet Hours Start (24h IST)</label>
                <input
                  type="number"
                  value={policy.quiet_hours_start}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, quiet_hours_start: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Quiet Hours End (24h IST)</label>
                <input
                  type="number"
                  value={policy.quiet_hours_end}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, quiet_hours_end: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Daily Nudge Cap</label>
                <input
                  type="number"
                  value={policy.max_nudges_per_day}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, max_nudges_per_day: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Weekly Nudge Cap</label>
                <input
                  type="number"
                  value={policy.max_nudges_per_week}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, max_nudges_per_week: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
            </div>
            {(user.role === "l2_manager" || user.role === "executive") && (
              <div className="flex gap-2 pt-1">
                <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                  Save &amp; Re-evaluate Defaults
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await apiFetch<{ archived_cases: number; retention_days: number }>("/api/policy/retention/run", { method: "POST" });
                    setMsg(`Retention policy ran (${r.retention_days}d): ${r.archived_cases} closed cases anonymized/archived.`);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Run Retention Purge
                </button>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Escalations & Disputes */}
      {escalations && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-2">Broken Promises ({escalations.broken_promises.length})</h3>
            <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
              {escalations.broken_promises.map((b) => (
                <div key={String(b.id)} className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="flex justify-between font-bold text-rose-900">
                    <span>{String(b.borrower_name)} ({String(b.loan_account_number)})</span>
                    <span>→ {String(b.escalated_to_role)}</span>
                  </div>
                  <p className="text-rose-800 mt-0.5">{String(b.escalation_reason)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-2">Disputes Queue ({escalations.disputes.length})</h3>
            <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
              {escalations.disputes.map((d) => (
                <div key={String(d.id)} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex justify-between items-start gap-2">
                  <div>
                    <div className="font-bold text-amber-900">
                      {String(d.borrower_name)} · {String(d.category)} ({String(d.owner_role)})
                    </div>
                    <p className="text-amber-800 mt-0.5">{String(d.description)}</p>
                  </div>
                  {d.status !== "resolved" && (user.role === "l1_manager" || user.role === "l2_manager") && (
                    <button
                      onClick={() => resolveDispute(String(d.id))}
                      className="px-2 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Immutable Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Compliance &amp; Action Audit Trail</h3>
        <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
          {audits.map((a) => (
            <div key={a.id} className="py-2 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-indigo-700 mr-2">{a.action}</span>
                <span className="text-slate-700">{a.detail}</span>
              </div>
              <span className="text-[11px] text-slate-400">
                {a.actor_role} · {new Date(a.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Kpi({ title, value, sub, icon }: { title: string; value: string; sub: string; icon: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4">
      <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
        <span>{title}</span>
        {icon}
      </div>
      <div className="text-xl font-extrabold text-slate-900 mt-1">{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
