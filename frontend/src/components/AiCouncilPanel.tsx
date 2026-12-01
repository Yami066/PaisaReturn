import React, { useEffect, useState } from "react";
import { Bot, ShieldAlert, ArrowRight, Sparkles, Lock } from "lucide-react";
import { apiFetch } from "../lib/api";

interface CouncilMessage {
  agent: string;
  provider: string;
  to: string;
  message: string;
}

interface CouncilResponse {
  case_id: string;
  final_disposition: "APPROVED" | "OVERRIDDEN" | "BLOCKED";
  final_action: string;
  final_channel: string;
  final_reason: string;
  proposed_offer_amount: number;
  script_tip: string;
  messages: CouncilMessage[];
}

interface OfferOption {
  id: string;
  label: string;
  amount_today: number;
  installments: number;
  requires_manager_approval: boolean;
  description: string;
}

interface OffersPayload {
  overdue_amount: number;
  settlement_floor_amount: number;
  max_discount_pct: number;
  options: OfferOption[];
}

export function AiCouncilPanel({
  caseId,
  onSelectOfferAmount,
}: {
  caseId: string;
  onSelectOfferAmount: (amt: number) => void;
}) {
  const [council, setCouncil] = useState<CouncilResponse | null>(null);
  const [offers, setOffers] = useState<OffersPayload | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    apiFetch<OffersPayload>(`/api/cases/${caseId}/offers`)
      .then(setOffers)
      .catch(() => {});
  }, [caseId]);

  const runCouncil = async () => {
    setRunning(true);
    setErr("");
    try {
      const res = await apiFetch<CouncilResponse>(`/api/cases/${caseId}/ai-council`, {
        method: "POST",
      });
      setCouncil(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Council failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* LangGraph 4-Agent Recovery Council */}
      <div className="nb-card p-4 bg-[#fffdf7] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-950 flex items-center gap-1.5">
              <Bot className="w-4 h-4 text-violet-700" />
              LangGraph Multi-Agent Recovery Council (Groq + Gemini + Policy Guard)
            </h4>
            <p className="text-[11px] font-medium text-slate-600">
              4 specialized agents collaborate on shared state; deterministic policy guard authorizes the final action.
            </p>
          </div>
          <button
            type="button"
            onClick={runCouncil}
            disabled={running}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 nb-btn bg-violet-300 text-slate-950 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {running ? "Agents Deliberating..." : "Convene AI Council"}
          </button>
        </div>

        {err && <div className="text-xs font-bold text-rose-700">{err}</div>}

        {council && (
          <div className="space-y-2.5 pt-1">
            <div className="space-y-2">
              {council.messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border-2 border-slate-950 text-xs ${
                    m.agent.includes("Guard")
                      ? council.final_disposition === "APPROVED"
                        ? "bg-emerald-200"
                        : council.final_disposition === "OVERRIDDEN"
                          ? "bg-amber-200"
                          : "bg-rose-200"
                      : m.agent.includes("Empathy")
                        ? "bg-sky-100"
                        : m.agent.includes("Strategist")
                          ? "bg-violet-100"
                          : "bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-black text-slate-950 flex items-center gap-1">
                      {m.agent}
                      <ArrowRight className="w-3 h-3 text-slate-600" />
                      <span className="font-bold text-slate-700">{m.to}</span>
                    </span>
                    <span className="text-[10px] font-mono font-bold bg-white border border-slate-950 px-1.5 py-0.5 rounded">
                      {m.provider}
                    </span>
                  </div>
                  <p className="text-slate-800 font-medium leading-relaxed">{m.message}</p>
                </div>
              ))}
            </div>
            <div className="p-2.5 rounded-xl bg-lime-200 border-2 border-slate-950 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-black">
                Outcome: {council.final_action} ({council.final_channel})
              </span>
              <span className="font-bold text-slate-800">Tip: {council.script_tip}</span>
            </div>
          </div>
        )}
      </div>

      {/* Bounded Settlement & Installment Offers (SettleWise Engine) */}
      {offers && offers.options.length > 0 && (
        <div className="nb-card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-950 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-950" />
              Bounded Settlement &amp; Installment Options (Hard Policy Floor)
            </h4>
            <span className="text-[11px] font-bold bg-amber-200 nb-pill px-2.5 py-0.5">
              Floor: ₹{offers.settlement_floor_amount.toLocaleString("en-IN")} (Max {offers.max_discount_pct}% waiver)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {offers.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectOfferAmount(opt.amount_today)}
                className="text-left p-3 nb-card-interactive cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-xs text-slate-950">{opt.label}</span>
                  <span className="font-black text-sm text-emerald-700">
                    ₹{opt.amount_today.toLocaleString("en-IN")}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-600 mt-1">{opt.description}</p>
                {opt.requires_manager_approval && (
                  <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-bold bg-rose-200 border border-slate-950 px-1.5 py-0.5 rounded">
                    <ShieldAlert className="w-3 h-3" /> Manager Approval Required
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
