import React, { useEffect, useState } from "react";
import { ShieldCheck, UserCheck, Building2, Lock } from "lucide-react";
import { apiFetch, setToken } from "../lib/api";
import type { AuthUser } from "../types";

interface DemoAccount {
  email: string;
  full_name: string;
  role: string;
  agent_type: string;
  city?: string;
}

const ROLE_LABELS: Record<string, { title: string; badge: string; desc: string }> = {
  agent: {
    title: "Field / Telecaller Agent",
    badge: "bg-sky-300 text-slate-950",
    desc: "Prioritised assigned worklist, GPS visit check-in, multi-language voice notes, offline queue.",
  },
  l1_manager: {
    title: "Level-1 Manager",
    badge: "bg-amber-300 text-slate-950",
    desc: "Team allocation, broken PTP escalations, L1 disputes, live field activity, learning review.",
  },
  l2_manager: {
    title: "Level-2 Manager",
    badge: "bg-violet-300 text-slate-950",
    desc: "Full escalations, L2 fraud/already-paid disputes, default EMI rules, PII audit & retention.",
  },
  executive: {
    title: "Executive",
    badge: "bg-emerald-300 text-slate-950",
    desc: "Collection rate, ageing, cost per recovery, leaderboard, city/state sentiment (PII masked).",
  },
};

export function LoginView({ onLogin }: { onLogin: (user: AuthUser) => void }) {
  const [email, setEmail] = useState("l1@recoveriq.in");
  const [password, setPassword] = useState("Recover@123");
  const [demos, setDemos] = useState<DemoAccount[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<DemoAccount[]>("/api/auth/demo-accounts")
      .then(setDemos)
      .catch(() => {});
  }, []);

  const submitLogin = async (loginEmail: string, loginPass: string) => {
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string; user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      setToken(res.access_token);
      onLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f4ee] text-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="nb-card p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 nb-pill bg-lime-300 text-slate-950 text-xs mb-4">
              <ShieldCheck className="w-4 h-4" />
              ONE CASE · ONE TRAIL · FULL VISIBILITY
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950 uppercase">
              RecoverIQ
            </h1>
            <p className="text-sm text-slate-700 mt-2 leading-relaxed font-medium">
              AI-powered, auditable debt recovery platform for Banks &amp; NBFCs. Role-restricted
              access across Field Agents, Level-1/Level-2 Managers, and Executives.
            </p>
          </div>

          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submitLogin(email, password);
            }}
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1">
                Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full nb-input px-3.5 py-2.5 text-sm font-medium text-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full nb-input px-3.5 py-2.5 text-sm font-medium text-slate-950"
              />
            </div>
            {error && (
              <div className="text-xs font-bold text-slate-950 bg-rose-300 border-2 border-slate-950 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 nb-btn bg-amber-300 hover:bg-amber-400 text-slate-950 text-sm cursor-pointer disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in to RecoverIQ →"}
            </button>
          </form>
        </div>

        <div className="nb-card p-6 sm:p-8 bg-[#fffdf7]">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-950 mb-1">
            <UserCheck className="w-4 h-4 text-slate-950" />
            Quick Role Switch (Demo Seeded Accounts)
          </div>
          <p className="text-xs text-slate-600 mb-4 font-medium">
            Click any role below to sign in with least-privilege RBAC &amp; masked customer data
            (password: <code className="bg-slate-200 px-1.5 py-0.5 rounded font-bold text-slate-950">Recover@123</code>).
          </p>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 pb-1">
            {demos.map((d) => {
              const meta = ROLE_LABELS[d.role] || ROLE_LABELS.agent;
              return (
                <button
                  key={d.email}
                  type="button"
                  onClick={() => {
                    setEmail(d.email);
                    setPassword("Recover@123");
                    submitLogin(d.email, "Recover@123");
                  }}
                  className="w-full text-left p-3 nb-card-interactive cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-950 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-700" />
                      {d.full_name}
                      {d.city && <span className="text-xs font-medium text-slate-600">({d.city})</span>}
                    </span>
                    <span className={`text-[11px] px-2.5 py-0.5 nb-pill ${meta.badge}`}>
                      {meta.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 font-medium">{meta.desc}</p>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <Lock className="w-3.5 h-3.5" />
            Shared DB session state · PII encrypted at rest
          </div>
        </div>
      </div>
    </div>
  );
}
