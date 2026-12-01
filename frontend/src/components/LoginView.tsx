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
    badge: "bg-sky-100 text-sky-800",
    desc: "Prioritised assigned worklist, GPS visit check-in, multi-language voice notes, offline queue.",
  },
  l1_manager: {
    title: "Level-1 Manager",
    badge: "bg-amber-100 text-amber-800",
    desc: "Team allocation, broken PTP escalations, L1 disputes, live field activity, learning review.",
  },
  l2_manager: {
    title: "Level-2 Manager",
    badge: "bg-purple-100 text-purple-800",
    desc: "Full escalations, L2 fraud/already-paid disputes, default EMI rules, PII audit & retention.",
  },
  executive: {
    title: "Executive",
    badge: "bg-emerald-100 text-emerald-800",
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-4">
              <ShieldCheck className="w-4 h-4" />
              One Case · One Trail · Full Visibility
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              RecoverIQ
            </h1>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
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
              <label className="block text-xs font-medium text-slate-300 mb-1">Work Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
            {error && (
              <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in to RecoverIQ"}
            </button>
          </form>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200 mb-1">
            <UserCheck className="w-4 h-4 text-emerald-400" />
            Quick Role Switch (Demo Seeded Accounts)
          </div>
          <p className="text-xs text-slate-400 mb-4">
            Click any role below to sign in with least-privilege RBAC &amp; masked customer data
            (password: <code className="text-slate-200">Recover@123</code>).
          </p>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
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
                  className="w-full text-left p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/40 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-white flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {d.full_name}
                      {d.city && <span className="text-xs font-normal text-slate-400">({d.city})</span>}
                    </span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.badge}`}>
                      {meta.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">{meta.desc}</p>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="w-3.5 h-3.5" />
            Shared PostgreSQL/SQLite session state · PII encrypted at rest
          </div>
        </div>
      </div>
    </div>
  );
}
