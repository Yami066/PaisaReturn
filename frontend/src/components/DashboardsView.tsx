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
import { IndiaGeoMap, type GeoBorrowerPin } from "./IndiaGeoMap";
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

export function OverviewAndFieldPanel({ user, onOpenCase }: { user: AuthUser; onOpenCase?: (id: string) => void }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [mapBorrowers, setMapBorrowers] = useState<GeoBorrowerPin[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([
      apiFetch<OverviewData>("/api/dashboard/overview").then(setData),
      apiFetch<{ borrowers: GeoBorrowerPin[] }>("/api/dashboard/map-pins")
        .then((r) => setMapBorrowers(r.borrowers))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  if (loading && !data) return <div className="text-sm font-bold text-slate-700 p-4">Loading portfolio metrics...</div>;
  if (!data) return null;

  const maxBucketAmt = Math.max(1, ...data.ageing_buckets.map((b) => b.amount));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <Kpi title="Collection Rate" value={`${data.collection_rate}%`} sub={`${data.paid_cases} paid cases`} bg="bg-lime-200" icon={<TrendingUp className="w-4 h-4 text-slate-950" />} />
        <Kpi title="Total Recovered" value={`₹${data.total_recovered.toLocaleString("en-IN")}`} sub={`${data.confirmed_recoveries} gateway confirmed`} bg="bg-emerald-200" icon={<IndianRupee className="w-4 h-4 text-slate-950" />} />
        <Kpi title="Total Overdue" value={`₹${data.total_overdue.toLocaleString("en-IN")}`} sub={`${data.active_cases} active · ${data.default_cases} defaults`} bg="bg-rose-200" icon={<AlertOctagon className="w-4 h-4 text-slate-950" />} />
        <Kpi title="Cost / Recovery" value={`₹${data.cost_per_recovery_inr.toLocaleString("en-IN")}`} sub={`Total ops ₹${data.total_ops_cost_inr.toLocaleString("en-IN")}`} bg="bg-sky-200" icon={<Sliders className="w-4 h-4 text-slate-950" />} />
        <Kpi title="Open Escalations" value={`${data.broken_ptps + data.open_disputes}`} sub={`${data.broken_ptps} broken PTP · ${data.open_disputes} disputes`} bg="bg-amber-200" icon={<AlertOctagon className="w-4 h-4 text-slate-950" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Portfolio Ageing */}
        <div className="nb-card p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-3">DPD Portfolio Ageing</h3>
          <div className="space-y-3">
            {data.ageing_buckets.map((b) => (
              <div key={b.bucket}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-bold text-slate-800">{b.bucket} Days Past Due ({b.count} accts)</span>
                  <span className="font-black text-slate-950">₹{b.amount.toLocaleString("en-IN")}</span>
                </div>
                <div className="h-3.5 bg-slate-100 border-2 border-slate-950 rounded-full overflow-hidden">
                  <div
                    className={`h-full border-r-2 border-slate-950 ${
                      b.bucket === "90+" ? "bg-rose-400" : b.bucket === "61-90" ? "bg-amber-300" : b.bucket === "31-60" ? "bg-sky-300" : "bg-emerald-300"
                    }`}
                    style={{ width: `${Math.max(5, (b.amount / maxBucketAmt) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t-2 border-slate-950 flex flex-wrap gap-2 text-xs">
            {Object.entries(data.channel_mix).map(([ch, cnt]) => (
              <span key={ch} className="bg-amber-100 nb-pill text-slate-950 px-2.5 py-0.5">
                {ch}: <strong>{cnt}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Live Field GPS Activity */}
        <div className="nb-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-rose-600" /> Live Field Activity &amp; GPS Check-ins
            </h3>
            <button onClick={load} className="text-xs px-2.5 py-1 nb-btn bg-white text-slate-950 inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {data.live_field_activity.map((v) => (
              <div key={v.id} className="text-xs bg-[#fffdf7] border-2 border-slate-950 rounded-xl p-2.5">
                <div className="flex justify-between font-bold text-slate-950">
                  <span>{v.actor_name}</span>
                  <span className="text-slate-500 font-medium">{new Date(v.created_at).toLocaleString()}</span>
                </div>
                <p className="text-slate-700 font-medium mt-0.5 line-clamp-2">{v.note_text}</p>
                {v.latitude != null && v.longitude != null && (
                  <p className="text-[11px] font-bold text-rose-700 mt-1">
                    GPS: {v.latitude}, {v.longitude} · {v.location_label}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <IndiaGeoMap borrowers={mapBorrowers} visits={data.live_field_activity} onOpenCase={onOpenCase} />
    </div>
  );
}

export function LeaderboardPanel() {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    apiFetch<LeaderboardRow[]>("/api/dashboard/leaderboard").then(setRows).catch(() => {});
  }, []);

  return (
    <div className="nb-card p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" /> Agent Motivation Leaderboard
          </h3>
          <p className="text-xs font-medium text-slate-600">
            Rankings computed directly from gateway-confirmed recoveries, GPS-verified visits, and kept PTPs (no fabricated scores).
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b-2 border-slate-950 text-slate-700 uppercase text-[11px] font-black">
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
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.agent_id} className="hover:bg-amber-50">
                <td className="py-2.5 pr-3">
                  <span className="nb-pill bg-amber-300 px-2 py-0.5 text-slate-950">#{r.rank}</span>
                </td>
                <td className="py-2.5 pr-3 font-bold text-slate-950">{r.full_name}</td>
                <td className="py-2.5 pr-3 font-medium text-slate-700">{r.agent_type} · {r.city}</td>
                <td className="py-2.5 pr-3 font-bold">{r.assigned_count}/{r.max_capacity}</td>
                <td className="py-2.5 pr-3 font-black text-emerald-700">₹{r.recovered_amount.toLocaleString("en-IN")}</td>
                <td className="py-2.5 pr-3 font-bold">{r.gps_verified_visits}</td>
                <td className="py-2.5 pr-3 font-bold">{r.ptp_kept_rate}%</td>
                <td className="py-2.5 text-right font-black text-indigo-700">{r.score}</td>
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
  const [mapBorrowers, setMapBorrowers] = useState<GeoBorrowerPin[]>([]);

  useEffect(() => {
    apiFetch<SentimentData>("/api/dashboard/sentiment").then(setData).catch(() => {});
    apiFetch<{ borrowers: GeoBorrowerPin[] }>("/api/dashboard/map-pins")
      .then((r) => setMapBorrowers(r.borrowers))
      .catch(() => {});
  }, []);

  if (!data) return <div className="text-sm font-bold text-slate-700 p-4">Loading city &amp; state sentiment...</div>;

  const moodPill = (mood: string) =>
    mood === "positive"
      ? "bg-emerald-300 text-slate-950"
      : mood === "negative"
        ? "bg-rose-300 text-slate-950"
        : "bg-slate-200 text-slate-950";

  return (
    <div className="space-y-5">
      <IndiaGeoMap borrowers={mapBorrowers} onOpenCase={onOpenCase} />

      <div className="nb-card p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5 mb-1">
          <Smile className="w-4 h-4 text-slate-950" /> State Repayment Mood Overview
        </h3>
        <p className="text-xs font-medium text-slate-600 mb-4">
          Aggregated borrower statement sentiment by State — positive vs negative regional repayment mood.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {data.states.map((s) => (
            <div key={s.state} className="nb-card-sm p-3.5 bg-[#fffdf7]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-sm text-slate-950">{s.state}</span>
                <span className={`text-[11px] px-2 py-0.5 nb-pill uppercase ${moodPill(s.mood)}`}>
                  {s.mood} ({s.avg_score >= 0 ? `+${s.avg_score}` : s.avg_score})
                </span>
              </div>
              <div className="text-[11px] font-bold text-slate-600 mt-2 flex justify-between">
                <span>{s.case_count} cases</span>
                <span>+{s.positive} / ~{s.neutral} / -{s.negative}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nb-card p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-3">City-Level Sentiment Breakdown</h3>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b-2 border-slate-950 text-slate-700 text-[11px] font-black uppercase">
                  <th className="py-2">City</th>
                  <th className="py-2">State</th>
                  <th className="py-2">Mood</th>
                  <th className="py-2 text-right">Avg Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.cities.map((c) => (
                  <tr key={`${c.city}-${c.state}`}>
                    <td className="py-2 font-bold">{c.city}</td>
                    <td className="py-2 text-slate-600 font-medium">{c.state}</td>
                    <td className="py-2">
                      <span className={`text-[10px] px-2 py-0.5 nb-pill uppercase ${moodPill(c.mood)}`}>
                        {c.mood}
                      </span>
                    </td>
                    <td className="py-2 text-right font-mono font-bold">{c.avg_score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="nb-card p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-3">Individual Borrower Sentiment</h3>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {data.individuals.map((ind) => (
              <button
                key={ind.case_id}
                onClick={() => onOpenCase(ind.case_id)}
                className="w-full text-left flex items-center justify-between text-xs p-2.5 nb-card-interactive cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-950">{ind.borrower_name}</div>
                  <div className="text-[11px] font-medium text-slate-600">
                    {ind.city}, {ind.state} · {ind.preferred_language} · {ind.dpd_days} DPD
                  </div>
                </div>
                <span className={`text-[11px] px-2 py-0.5 nb-pill ${moodPill(ind.sentiment_label)}`}>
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
  const [stressResult, setStressResult] = useState<{
    score_pct: number;
    passed: number;
    total: number;
    checks: { id: string; scenario: string; rule: string; pass: boolean; evidence: string }[];
  } | null>(null);
  const [policyLab, setPolicyLab] = useState<{
    case_count: number;
    included_in_verified_ledger: boolean;
    strategies: {
      strategy: string;
      description: string;
      field_visits: number;
      digital_nudges: number;
      projected_gross_recovery_inr: number;
      projected_ops_cost_inr: number;
      projected_net_value_inr: number;
      compliance_violations: number;
    }[];
  } | null>(null);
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
        <div className="nb-card-sm bg-lime-200 text-slate-950 text-xs font-bold px-4 py-2.5 flex justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg("")} className="underline cursor-pointer">Close</button>
        </div>
      )}

      {(user.role === "l1_manager" || user.role === "l2_manager") && (
        <div className="nb-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950">
              Intake, Allocation &amp; Escalation Controls
            </h3>
            <p className="text-xs font-medium text-slate-600">
              Upload CSV (strict deduplication), auto-allocate by pin code &amp; DPD, or scan broken PTPs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <label className="inline-flex items-center gap-1.5 text-xs px-3 py-2 nb-btn bg-lime-300 text-slate-950 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Import Overdue CSV
              <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            </label>
            <button
              onClick={async () => {
                const res = await apiFetch<{ allocated_count: number }>("/api/cases/auto-allocate", { method: "POST" });
                setMsg(`Auto-allocated ${res.allocated_count} cases by pin code, DPD & workload.`);
                onRefreshCases();
              }}
              className="text-xs px-3 py-2 nb-btn bg-sky-300 text-slate-950 cursor-pointer"
            >
              Run Pin-Code Auto-Allocation
            </button>
            <button
              onClick={runEscalationCheck}
              className="text-xs px-3 py-2 nb-btn bg-amber-300 text-slate-950 cursor-pointer"
            >
              Scan Broken Promises
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nb-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-violet-700" /> Explainable Learning Loop (Manager Gate)
            </h3>
            {(user.role === "l1_manager" || user.role === "l2_manager") && (
              <button
                onClick={async () => {
                  await apiFetch("/api/learning/generate", { method: "POST" });
                  loadAll();
                }}
                className="text-xs px-2.5 py-1 nb-btn bg-violet-200 text-slate-950 cursor-pointer"
              >
                + Generate Calibration
              </button>
            )}
          </div>
          {proposals.map((p) => (
            <div key={p.id} className="border-2 border-slate-950 rounded-xl p-3 text-xs space-y-1.5 bg-[#fffdf7]">
              <div className="flex justify-between font-bold gap-2">
                <span>{p.title}</span>
                <span className={`px-2 py-0.5 nb-pill text-[10px] uppercase ${
                  p.status === "approved" ? "bg-emerald-300 text-slate-950" : p.status === "rejected" ? "bg-rose-300 text-slate-950" : "bg-amber-300 text-slate-950"
                }`}>
                  {p.status}
                </span>
              </div>
              <p className="text-slate-700 font-medium">{p.rationale}</p>
              <p className="text-[11px] text-slate-500 font-medium">Evidence: {p.evidence_summary}</p>
              {p.status === "pending_review" && (user.role === "l1_manager" || user.role === "l2_manager") && (
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => reviewProposal(p.id, "approved")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 nb-btn bg-emerald-300 text-slate-950 cursor-pointer"
                  >
                    <Check className="w-3 h-3" /> Approve &amp; Re-score
                  </button>
                  <button
                    onClick={() => reviewProposal(p.id, "rejected")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 nb-btn bg-rose-300 text-slate-950 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {policy && (
          <form onSubmit={savePolicy} className="nb-card p-5 space-y-3">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-slate-950" /> Default Classification &amp; Compliance Rules
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Default Missed EMIs Rule</label>
                <input
                  type="number"
                  value={policy.default_missed_emis_threshold}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, default_missed_emis_threshold: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Data Retention (Days)</label>
                <input
                  type="number"
                  value={policy.data_retention_days}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, data_retention_days: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Quiet Hours Start (24h IST)</label>
                <input
                  type="number"
                  value={policy.quiet_hours_start}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, quiet_hours_start: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Quiet Hours End (24h IST)</label>
                <input
                  type="number"
                  value={policy.quiet_hours_end}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, quiet_hours_end: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Daily Nudge Cap</label>
                <input
                  type="number"
                  value={policy.max_nudges_per_day}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, max_nudges_per_day: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Weekly Nudge Cap</label>
                <input
                  type="number"
                  value={policy.max_nudges_per_week}
                  disabled={user.role !== "l2_manager" && user.role !== "executive"}
                  onChange={(e) => setPolicy({ ...policy, max_nudges_per_week: Number(e.target.value) })}
                  className="w-full nb-input px-2.5 py-1.5 font-bold"
                />
              </div>
            </div>
            {(user.role === "l2_manager" || user.role === "executive") && (
              <div className="flex gap-2.5 pt-1">
                <button type="submit" className="px-3.5 py-2 nb-btn bg-amber-300 text-slate-950 text-xs cursor-pointer">
                  Save &amp; Re-evaluate Defaults
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await apiFetch<{ archived_cases: number; retention_days: number }>("/api/policy/retention/run", { method: "POST" });
                    setMsg(`Retention policy ran (${r.retention_days}d): ${r.archived_cases} closed cases anonymized/archived.`);
                  }}
                  className="px-3 py-2 nb-btn bg-white text-slate-950 text-xs cursor-pointer"
                >
                  Run Retention Purge
                </button>
              </div>
            )}
          </form>
        )}
      </div>

      {escalations && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="nb-card p-5">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-2">
              Broken Promises ({escalations.broken_promises.length})
            </h3>
            <div className="space-y-2.5 max-h-56 overflow-y-auto text-xs">
              {escalations.broken_promises.map((b) => (
                <div key={String(b.id)} className="p-2.5 rounded-xl bg-rose-200 border-2 border-slate-950">
                  <div className="flex justify-between font-black text-slate-950">
                    <span>{String(b.borrower_name)} ({String(b.loan_account_number)})</span>
                    <span>→ {String(b.escalated_to_role)}</span>
                  </div>
                  <p className="text-slate-900 font-medium mt-0.5">{String(b.escalation_reason)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="nb-card p-5">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-2">
              Disputes Queue ({escalations.disputes.length})
            </h3>
            <div className="space-y-2.5 max-h-56 overflow-y-auto text-xs">
              {escalations.disputes.map((d) => (
                <div key={String(d.id)} className="p-2.5 rounded-xl bg-amber-200 border-2 border-slate-950 flex justify-between items-start gap-2">
                  <div>
                    <div className="font-black text-slate-950">
                      {String(d.borrower_name)} · {String(d.category)} ({String(d.owner_role)})
                    </div>
                    <p className="text-slate-900 font-medium mt-0.5">{String(d.description)}</p>
                  </div>
                  {d.status !== "resolved" && (user.role === "l1_manager" || user.role === "l2_manager") && (
                    <button
                      onClick={() => resolveDispute(String(d.id))}
                      className="px-2.5 py-1 nb-btn bg-white text-slate-950 text-[11px] shrink-0 cursor-pointer"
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

      <div className="nb-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950">
              Counterfactual Recovery Policy Lab (Vasooli AI Pattern)
            </h3>
            <p className="text-xs font-medium text-slate-600">
              Compares 3 collection routing strategies across the active portfolio on net recovery, ops cost, and compliance (never alters verified ledger).
            </p>
          </div>
          <button
            onClick={async () => {
              const res = await apiFetch<typeof policyLab>("/api/dashboard/policy-lab", { method: "POST" });
              setPolicyLab(res);
            }}
            className="px-3.5 py-2 nb-btn bg-sky-300 text-slate-950 text-xs cursor-pointer"
          >
            Simulate 3 Policies ({policy ? "Active Book" : "Run"})
          </button>
        </div>
        {policyLab && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {policyLab.strategies.map((st, idx) => (
              <div
                key={st.strategy}
                className={`p-3.5 rounded-xl border-2 border-slate-950 text-xs space-y-1.5 ${
                  idx === 2 ? "bg-lime-200" : "bg-[#fffdf7]"
                }`}
              >
                <div className="font-black text-slate-950">{st.strategy}</div>
                <p className="text-[11px] text-slate-700 font-medium">{st.description}</p>
                <div className="pt-1.5 border-t border-slate-950/30 space-y-0.5 font-bold">
                  <div className="flex justify-between"><span>Field / Digital:</span><span>{st.field_visits} / {st.digital_nudges}</span></div>
                  <div className="flex justify-between"><span>Projected Gross:</span><span>₹{st.projected_gross_recovery_inr.toLocaleString("en-IN")}</span></div>
                  <div className="flex justify-between"><span>Ops Cost:</span><span>₹{st.projected_ops_cost_inr.toLocaleString("en-IN")}</span></div>
                  <div className="flex justify-between text-emerald-800 font-black"><span>Net Value:</span><span>₹{st.projected_net_value_inr.toLocaleString("en-IN")}</span></div>
                  <div className="flex justify-between"><span>Violations:</span><span className={st.compliance_violations > 0 ? "text-rose-700 font-black" : "text-emerald-700"}>{st.compliance_violations}</span></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="nb-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-950">
              Compliance Guardrail Stress-Test Lab (Recoup AI Pattern)
            </h3>
            <p className="text-xs font-medium text-slate-600">
              Runs live checks against quiet hours, forged gateway webhooks, multilingual NLP, duplicate intake, and PII masking.
            </p>
          </div>
          <button
            onClick={async () => {
              const res = await apiFetch<{
                score_pct: number;
                passed: number;
                total: number;
                checks: { id: string; scenario: string; rule: string; pass: boolean; evidence: string }[];
              }>("/api/compliance/run-stress-test", { method: "POST" });
              setStressResult(res);
              loadAll();
            }}
            className="px-3.5 py-2 nb-btn bg-lime-300 text-slate-950 text-xs cursor-pointer"
          >
            Run Live Compliance Suite
          </button>
        </div>
        {stressResult && (
          <div className="space-y-2 pt-2">
            <div className="text-xs font-black text-slate-950">
              Result: {stressResult.passed}/{stressResult.total} Guardrails Passing ({stressResult.score_pct}%)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {stressResult.checks.map((ch) => (
                <div
                  key={ch.id}
                  className={`p-3 rounded-xl border-2 border-slate-950 text-xs ${
                    ch.pass ? "bg-emerald-200" : "bg-rose-200"
                  }`}
                >
                  <div className="flex justify-between font-black">
                    <span>{ch.scenario}</span>
                    <span>{ch.pass ? "PASS" : "FAIL"}</span>
                  </div>
                  <div className="text-[11px] font-bold text-slate-800 mt-0.5">{ch.rule}</div>
                  <div className="text-[11px] text-slate-700 mt-1">{ch.evidence}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="nb-card p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 mb-3">
          Compliance &amp; Action Audit Trail
        </h3>
        <div className="max-h-60 overflow-y-auto divide-y-2 divide-slate-200 text-xs">
          {audits.map((a) => (
            <div key={a.id} className="py-2 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-mono font-black bg-slate-200 border border-slate-950 px-1.5 py-0.5 rounded text-slate-950 mr-2">
                  {a.action}
                </span>
                <span className="text-slate-800 font-medium">{a.detail}</span>
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                {a.actor_role} · {new Date(a.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Kpi({
  title,
  value,
  sub,
  bg,
  icon,
}: {
  title: string;
  value: string;
  sub: string;
  bg: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={`nb-card p-4 ${bg}`}>
      <div className="flex items-center justify-between text-xs text-slate-900 font-bold uppercase tracking-wide">
        <span>{title}</span>
        {icon}
      </div>
      <div className="text-2xl font-black text-slate-950 mt-1">{value}</div>
      <div className="text-[11px] font-bold text-slate-800 mt-0.5">{sub}</div>
    </div>
  );
}
