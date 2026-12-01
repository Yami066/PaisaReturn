import React, { useEffect, useRef, useState } from "react";
import {
  X,
  MapPin,
  Mic,
  Square,
  Send,
  CreditCard,
  AlertTriangle,
  Eye,
  Clock,
  CheckCircle2,
  WifiOff,
  ExternalLink,
  FileText,
  Navigation,
  Copy,
  Link2,
} from "lucide-react";
import { apiFetch, getToken } from "../lib/api";
import { enqueueOfflineEvent } from "../lib/offline";
import { AiCouncilPanel } from "./AiCouncilPanel";
import { CompliantCallConsole } from "./CompliantCallConsole";
import type { AuthUser, CaseDetailPayload, RecoveryCase } from "../types";

const LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "mr-IN", label: "Marathi (मराठी)" },
  { code: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "te-IN", label: "Telugu (తెలుగు)" },
  { code: "kn-IN", label: "Kannada (ಕನ್ನಡ)" },
  { code: "bn-IN", label: "Bengali (বাংলা)" },
  { code: "gu-IN", label: "Gujarati (ગુજરાતી)" },
];

interface AgentOption {
  id: string;
  full_name: string;
  agent_type: string;
  city: string;
  active_cases: number;
  max_capacity: number;
}

interface Props {
  caseId: string;
  initialCase?: RecoveryCase;
  user: AuthUser;
  offlineMode: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export function CaseDetailModal({ caseId, initialCase, user, offlineMode, onClose, onUpdated }: Props) {
  const [detail, setDetail] = useState<CaseDetailPayload | null>(
    initialCase
      ? {
          case: initialCase,
          activities: [],
          promises: [],
          payments: [],
          disputes: [],
          nudges: [],
        }
      : null
  );
  const [loading, setLoading] = useState(!initialCase);
  const visitFormRef = useRef<HTMLFormElement>(null);
  const [revealPii, setRevealPii] = useState(false);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [assignAgentId, setAssignAgentId] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [activityType, setActivityType] = useState<"visit" | "call" | "note">("visit");
  const [outcome, setOutcome] = useState("contacted");
  const [noteText, setNoteText] = useState("");
  const [noteLang, setNoteLang] = useState("hi-IN");
  const [captureMode, setCaptureMode] = useState<"typed" | "voice_stt">("typed");
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [ptpAmount, setPtpAmount] = useState("");
  const [ptpDate, setPtpDate] = useState("");

  const [recording, setRecording] = useState(false);
  const [listeningLive, setListeningLive] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [nudgeChannel, setNudgeChannel] = useState<"whatsapp" | "sms" | "email" | "discord">("whatsapp");
  const [replyText, setReplyText] = useState("");
  const [payMode, setPayMode] = useState<"payment_link" | "field_upi" | "field_cash">("payment_link");
  const [payAmount, setPayAmount] = useState("");
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState("");

  const [disputeCategory, setDisputeCategory] = useState("billing_mismatch");
  const [disputeDesc, setDisputeDesc] = useState("");

  const loadDetail = async (reveal = false) => {
    if (offlineMode || !navigator.onLine) {
      if (initialCase) {
        setDetail((prev) =>
          prev || {
            case: initialCase,
            activities: [],
            promises: [],
            payments: [],
            disputes: [],
            nudges: [],
          }
        );
        setNoteLang(initialCase.preferred_language || "hi-IN");
        setPayAmount(String(initialCase.overdue_amount || initialCase.emi_amount));
      }
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<CaseDetailPayload>(
        `/api/cases/${caseId}?reveal_pii=${reveal ? "true" : "false"}`
      );
      setDetail(data);
      setNoteLang(data.case.preferred_language || "hi-IN");
      setPayAmount(String(data.case.overdue_amount || data.case.emi_amount));
      setAssignAgentId(data.case.assigned_agent_id || "");
    } catch (e) {
      if (!detail && initialCase) {
        setDetail({
          case: initialCase,
          activities: [],
          promises: [],
          payments: [],
          disputes: [],
          nudges: [],
        });
      }
      setStatusMsg(e instanceof Error ? e.message : "Failed to load case");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail(false);
    if (user.role === "l1_manager" || user.role === "l2_manager") {
      apiFetch<AgentOption[]>("/api/agents").then(setAgents).catch(() => {});
    }
  }, [caseId]);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setStatusMsg("Geolocation unavailable in this browser.");
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        });
        setGpsBusy(false);
        setStatusMsg("GPS coordinates stamped.");
      },
      () => {
        setGpsBusy(false);
        setStatusMsg("Location permission denied — enable browser GPS or log note without GPS.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const startLiveDictation = () => {
    const SpeechRec = (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusMsg("Live browser SpeechRecognition unsupported here — use Audio Record (Groq Whisper) or type.");
      return;
    }
    const rec = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    })();
    rec.lang = noteLang;
    rec.interimResults = false;
    setListeningLive(true);
    rec.onresult = (e) => {
      const txt = e.results[0]?.[0]?.transcript || "";
      if (txt) {
        setNoteText((prev) => (prev ? `${prev} ${txt}` : txt));
        setCaptureMode("voice_stt");
      }
    };
    rec.onerror = () => setListeningLive(false);
    rec.onend = () => setListeningLive(false);
    rec.start();
  };

  const toggleAudioRecord = async () => {
    if (recording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const form = new FormData();
        form.append("file", blob, "borrower_note.webm");
        form.append("language", noteLang);
        setStatusMsg("Transcribing voice note with multi-language STT...");
        try {
          const res = await apiFetch<{ ok: boolean; transcript: string; error?: string; provider: string }>(
            "/api/notes/transcribe",
            { method: "POST", body: form }
          );
          if (res.ok && res.transcript) {
            setNoteText((prev) => (prev ? `${prev} ${res.transcript}` : res.transcript));
            setCaptureMode("voice_stt");
            setStatusMsg(`Transcribed (${res.provider}). Review & save.`);
          } else {
            setStatusMsg(res.error || "Transcription failed");
          }
        } catch (err) {
          setStatusMsg(err instanceof Error ? err.message : "STT upload failed");
        }
      };
      mediaRecRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setStatusMsg("Microphone access denied.");
    }
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || !detail) return;
    const clientEventId = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    if (offlineMode || !navigator.onLine) {
      enqueueOfflineEvent({
        client_event_id: clientEventId,
        case_id: detail.case.id,
        borrower_name: detail.case.borrower_name,
        activity_type: activityType,
        outcome,
        note_text: noteText.trim(),
        note_language: noteLang,
        capture_mode: captureMode,
        latitude: gps?.lat,
        longitude: gps?.lng,
        gps_accuracy_m: gps?.acc,
        location_label: gps ? `${detail.case.city} GPS Check-in` : undefined,
        ptp_amount: ptpAmount ? Number(ptpAmount) : undefined,
        ptp_date: ptpDate || undefined,
        captured_at: new Date().toISOString(),
      });
      setNoteText("");
      setPtpAmount("");
      setPtpDate("");
      setStatusMsg("Saved offline! Will sync safely when connectivity returns.");
      onUpdated();
      return;
    }

    try {
      await apiFetch(`/api/cases/${caseId}/activities`, {
        method: "POST",
        body: JSON.stringify({
          activity_type: activityType,
          outcome,
          note_text: noteText.trim(),
          note_language: noteLang,
          capture_mode: captureMode,
          latitude: gps?.lat ?? null,
          longitude: gps?.lng ?? null,
          gps_accuracy_m: gps?.acc ?? null,
          location_label: gps ? `${detail.case.city} GPS Check-in` : null,
          ptp_amount: ptpAmount ? Number(ptpAmount) : null,
          ptp_date: ptpDate || null,
          client_event_id: clientEventId,
        }),
      });
      setNoteText("");
      setPtpAmount("");
      setPtpDate("");
      setStatusMsg("Activity & borrower statement saved with timestamp.");
      await loadDetail(revealPii);
      onUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Save failed");
    }
  };

  const handleSendNudge = async (bypassQuiet: boolean) => {
    try {
      const nudge = await apiFetch<{ status: string; block_reason?: string; payment_link?: string }>(
        `/api/cases/${caseId}/nudge`,
        {
          method: "POST",
          body: JSON.stringify({
            channel: nudgeChannel,
            include_payment_link: true,
            bypass_quiet_hours_for_test: bypassQuiet,
          }),
        }
      );
      if (nudge.payment_link) setLastCheckoutUrl(nudge.payment_link);
      setStatusMsg(`Nudge status: ${nudge.status} (${nudge.block_reason || "ok"})`);
      await loadDetail(revealPii);
      onUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Nudge failed");
    }
  };

  const handleInitiatePayment = async () => {
    try {
      const res = await apiFetch<{ checkout_url: string; note: string }>(
        `/api/cases/${caseId}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: payMode,
            amount: Number(payAmount),
          }),
        }
      );
      setLastCheckoutUrl(res.checkout_url);
      setStatusMsg(res.note);
      await loadDetail(revealPii);
      onUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Payment initiation failed");
    }
  };

  const handleRaiseDispute = async () => {
    if (!disputeDesc.trim()) return;
    try {
      await apiFetch(`/api/cases/${caseId}/disputes`, {
        method: "POST",
        body: JSON.stringify({ category: disputeCategory, description: disputeDesc.trim() }),
      });
      setDisputeDesc("");
      setStatusMsg("Dispute logged & routed to appropriate manager.");
      await loadDetail(revealPii);
      onUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Dispute creation failed");
    }
  };

  const handleReassign = async () => {
    if (!assignAgentId) return;
    try {
      await apiFetch(`/api/cases/${caseId}/assign`, {
        method: "POST",
        body: JSON.stringify({ agent_id: assignAgentId, reason: `Assigned by ${user.full_name}` }),
      });
      setStatusMsg("Case reassigned.");
      await loadDetail(revealPii);
      onUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Reassignment failed");
    }
  };

  if (loading && !detail) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
        <div className="nb-card p-6 text-sm font-bold text-slate-900">Loading case record...</div>
      </div>
    );
  }
  if (!detail) return null;

  const c = detail.case;
  const lastVisitPin = detail.activities.find((a) => a.latitude != null && a.longitude != null);
  const mapsDestination = lastVisitPin
    ? `${lastVisitPin.latitude},${lastVisitPin.longitude}`
    : encodeURIComponent(
        `${c.address_display.replace("(masked)", "").trim()}, ${c.city}, ${c.state} ${c.pin_code}`
      );
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${mapsDestination}`;

  const copyCheckoutLink = async (relUrl: string) => {
    const full = `${window.location.origin}${relUrl}`;
    try {
      await navigator.clipboard.writeText(full);
      setStatusMsg(`Payment link copied: ${full}`);
    } catch {
      setStatusMsg(`Payment link ready: ${full}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-[#f6f4ee] border-2 border-slate-950 shadow-[8px_8px_0px_#0f172a] w-full max-w-4xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b-2 border-slate-950 flex items-start justify-between gap-4 bg-[#fffdf7]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-slate-950">{c.borrower_name}</h2>
              <span className="text-xs font-mono font-bold bg-slate-200 border border-slate-950 px-2 py-0.5 rounded">
                {c.loan_account_number}
              </span>
              {c.is_default && (
                <span className="text-[11px] bg-rose-400 text-slate-950 px-2.5 py-0.5 nb-pill">
                  DEFAULT ({c.missed_emis} missed EMIs)
                </span>
              )}
              <span className="text-[11px] bg-sky-200 text-slate-950 px-2.5 py-0.5 nb-pill">
                {c.status}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-600 mt-1">
              {c.city}, {c.state} · PIN {c.pin_code} · {c.dpd_days} DPD ({c.dpd_bucket}) · Channel:{" "}
              <strong className="text-slate-950">{c.recommended_channel}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const token = getToken();
                const resp = await fetch(`/api/cases/${caseId}/dossier`, {
                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                });
                const html = await resp.text();
                const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
                window.open(url, "_blank");
              }}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 nb-btn bg-amber-200 text-slate-950 cursor-pointer"
              title="Open printable Case Audit & Recovery Dossier"
            >
              <FileText className="w-3.5 h-3.5" /> Audit Dossier
            </button>
            <button
              onClick={onClose}
              className="p-1.5 nb-btn bg-white text-slate-950 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {/* Field Agent Mobile Quick-Action Strip */}
          {user.role !== "executive" && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="nb-btn bg-sky-300 text-slate-950 text-xs py-2.5 px-3 flex items-center justify-center gap-1.5"
              >
                <Navigation className="w-4 h-4" /> Navigate
              </a>
              <button
                type="button"
                onClick={captureGps}
                disabled={gpsBusy}
                className="nb-btn bg-rose-200 text-slate-950 text-xs py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-4 h-4" /> {gps ? "GPS Stamped" : "GPS Check-in"}
              </button>
              <button
                type="button"
                disabled={offlineMode}
                onClick={async () => {
                  setPayMode("payment_link");
                  await handleInitiatePayment();
                }}
                className="nb-btn bg-emerald-300 text-slate-950 text-xs py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Link2 className="w-4 h-4" /> Generate Pay Link
              </button>
              <button
                type="button"
                onClick={() => visitFormRef.current?.scrollIntoView({ behavior: "smooth" })}
                className="nb-btn bg-lime-300 text-slate-950 text-xs py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-4 h-4" /> Visit / Voice / PTP
              </button>
            </div>
          )}

          {statusMsg && (
            <div className="text-xs font-bold bg-lime-200 border-2 border-slate-950 text-slate-950 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button onClick={() => setStatusMsg("")} className="underline ml-2 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {/* Top metrics & PII + Explainable Risk */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="nb-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Contact &amp; Financials (PII Guarded)
                </span>
                {user.role !== "executive" && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !revealPii;
                      setRevealPii(next);
                      loadDetail(next);
                    }}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 nb-btn bg-amber-200 text-slate-950 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {revealPii ? "Mask PII" : "Reveal (Audit Logged)"}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div><span className="text-slate-500 font-medium">Phone:</span> <strong>{c.phone_display}</strong></div>
                <div><span className="text-slate-500 font-medium">Email:</span> <strong>{c.email_display}</strong></div>
                <div><span className="text-slate-500 font-medium">EMI Amount:</span> <strong>₹{c.emi_amount.toLocaleString("en-IN")}</strong></div>
                <div><span className="text-slate-500 font-medium">Principal:</span> <strong>₹{c.principal_outstanding.toLocaleString("en-IN")}</strong></div>
                <div><span className="text-slate-500 font-medium">Overdue:</span> <strong className="text-rose-700 font-black">₹{c.overdue_amount.toLocaleString("en-IN")}</strong></div>
                <div><span className="text-slate-500 font-medium">Total Paid:</span> <strong className="text-emerald-700 font-black">₹{c.total_paid.toLocaleString("en-IN")}</strong></div>
                <div><span className="text-slate-500 font-medium">Missed EMIs:</span> <strong>{c.missed_emis}</strong></div>
                <div><span className="text-slate-500 font-medium">Due Date:</span> <strong>{c.due_date || "—"}</strong></div>
                <div className="col-span-2 font-medium flex flex-wrap items-center justify-between gap-2">
                  <span><span className="text-slate-500">Address:</span> {c.address_display}</span>
                  <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-indigo-700 font-black underline inline-flex items-center gap-1">
                    <Navigation className="w-3 h-3" /> Open Maps
                  </a>
                </div>
              </div>
              {(user.role === "l1_manager" || user.role === "l2_manager") && (
                <div className="pt-2 border-t-2 border-slate-950 flex items-center gap-2">
                  <select
                    value={assignAgentId}
                    onChange={(e) => setAssignAgentId(e.target.value)}
                    className="flex-1 text-xs nb-input px-2 py-1.5 font-bold"
                  >
                    <option value="">Unassigned</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.full_name} ({ag.agent_type} · {ag.city} · {ag.active_cases}/{ag.max_capacity})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleReassign}
                    className="text-xs px-3 py-1.5 nb-btn bg-amber-300 text-slate-950 cursor-pointer"
                  >
                    Reassign
                  </button>
                </div>
              )}
            </div>

            <div className="nb-card p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Explainable Risk Score
                </span>
                <span
                  className={`text-xs px-2.5 py-0.5 nb-pill ${
                    c.risk_tier === "high"
                      ? "bg-rose-300 text-slate-950"
                      : c.risk_tier === "medium"
                        ? "bg-amber-300 text-slate-950"
                        : "bg-emerald-300 text-slate-950"
                  }`}
                >
                  {c.risk_score}/100 ({c.risk_tier.toUpperCase()})
                </span>
              </div>
              <ul className="space-y-1 text-xs text-slate-700 font-medium">
                {c.risk_reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="font-black text-slate-950">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] font-bold text-slate-500 mt-2">
                Allocation: {c.allocation_reason || "Digital self-cure track"}
              </p>
            </div>
          </div>

          {/* Field Visit GPS Check-in & Multilingual Borrower Note Capture */}
          {user.role !== "executive" && (
            <form ref={visitFormRef} onSubmit={handleSaveActivity} className="nb-card p-4 space-y-3 bg-[#fffdf7]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 flex items-center gap-1.5">
                  {offlineMode && <WifiOff className="w-4 h-4 text-amber-600" />}
                  Log Visit / Call &amp; Capture Borrower Statement
                </h3>
                <button
                  type="button"
                  onClick={captureGps}
                  disabled={gpsBusy}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 nb-btn bg-rose-200 text-slate-950 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {gps ? `${gps.lat}, ${gps.lng} (±${gps.acc}m)` : gpsBusy ? "Locating..." : "Stamp GPS Check-in"}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as "visit" | "call" | "note")}
                  className="text-xs nb-input px-2.5 py-2 font-bold"
                >
                  <option value="visit">Field Visit</option>
                  <option value="call">Phone Call</option>
                  <option value="note">Borrower Note</option>
                </select>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="text-xs nb-input px-2.5 py-2 font-bold"
                >
                  <option value="contacted">Contacted</option>
                  <option value="promise_to_pay">Promise to Pay (PTP)</option>
                  <option value="not_reachable">Not Reachable</option>
                  <option value="refused">Refused / Hardship</option>
                  <option value="dispute">Dispute Raised</option>
                </select>
                <select
                  value={noteLang}
                  onChange={(e) => setNoteLang(e.target.value)}
                  className="text-xs nb-input px-2.5 py-2 font-bold col-span-2 sm:col-span-1"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Borrower&rsquo;s own words (reason, promised date, circumstances)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={startLiveDictation}
                      className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 nb-btn cursor-pointer ${
                        listeningLive ? "bg-rose-400 text-slate-950" : "bg-sky-200 text-slate-950"
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      {listeningLive ? "Listening..." : "Live Dictate"}
                    </button>
                    <button
                      type="button"
                      onClick={toggleAudioRecord}
                      className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 nb-btn cursor-pointer ${
                        recording ? "bg-rose-400 text-slate-950" : "bg-violet-200 text-slate-950"
                      }`}
                    >
                      {recording ? <Square className="w-3 h-3" /> : <Mic className="w-3.5 h-3.5" />}
                      {recording ? "Stop & Transcribe" : "Record Audio (STT)"}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  required
                  value={noteText}
                  onChange={(e) => {
                    setNoteText(e.target.value);
                    if (captureMode !== "voice_stt") setCaptureMode("typed");
                  }}
                  placeholder="Type or speak in Hindi / Marathi / Tamil / Telugu / Kannada / Bengali / Gujarati / English..."
                  className="w-full nb-input p-2.5 text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Optional PTP Amount (₹)</label>
                  <input
                    type="number"
                    value={ptpAmount}
                    onChange={(e) => setPtpAmount(e.target.value)}
                    placeholder="e.g. 8500"
                    className="w-full text-xs nb-input px-2.5 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Optional Promised Date</label>
                  <input
                    type="date"
                    value={ptpDate}
                    onChange={(e) => setPtpDate(e.target.value)}
                    className="w-full text-xs nb-input px-2.5 py-2 font-bold"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 px-4 nb-btn bg-lime-300 text-slate-950 text-xs cursor-pointer"
                >
                  {offlineMode ? "Queue Offline" : "Save Timestamped Note & Log"}
                </button>
              </div>
            </form>
          )}

          {/* Multi-Agent LangGraph Council + Bounded Offer Engine */}
          {user.role !== "executive" && !offlineMode && (
            <AiCouncilPanel
              caseId={c.id}
              onSelectOfferAmount={(amt) => {
                setPayAmount(String(amt));
                setStatusMsg(`Selected bounded plan amount ₹${amt.toLocaleString("en-IN")} in Gateway Payment.`);
              }}
            />
          )}

          {/* Compliant Voice Call Console (adapted from Recoup AI) */}
          {user.role !== "executive" && !offlineMode && (
            <CompliantCallConsole
              recoveryCase={c}
              onLogged={() => {
                loadDetail(revealPii);
                onUpdated();
              }}
            />
          )}

          {/* Nudges, Payments & Disputes */}
          {user.role !== "executive" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="nb-card p-3.5 space-y-2.5">
                <div className="text-xs font-black uppercase text-slate-950 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-sky-600" /> Digital Nudges
                </div>
                <select
                  value={nudgeChannel}
                  onChange={(e) => setNudgeChannel(e.target.value as "whatsapp" | "sms" | "email" | "discord")}
                  className="w-full text-xs nb-input px-2.5 py-1.5 font-bold"
                >
                  <option value="whatsapp">WhatsApp + Payment Link</option>
                  <option value="sms">SMS + Payment Link</option>
                  <option value="email">Email (Gmail SMTP) + Link</option>
                  <option value="discord">Discord Webhook Alert</option>
                </select>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendNudge(false)}
                    className="flex-1 py-1.5 nb-btn bg-sky-300 text-slate-950 text-xs cursor-pointer"
                  >
                    Send Nudge
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendNudge(true)}
                    title="Test dispatch outside quiet hours"
                    className="px-2.5 py-1.5 nb-btn bg-white text-slate-950 text-[11px] cursor-pointer"
                  >
                    Test
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-300 flex gap-1.5">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Test borrower reply (Hindi/EN)..."
                    className="flex-1 text-[11px] nb-input px-2 py-1 font-medium"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!replyText.trim()) return;
                      await apiFetch(`/api/cases/${caseId}/activities`, {
                        method: "POST",
                        body: JSON.stringify({
                          activity_type: "note",
                          channel: nudgeChannel,
                          outcome: replyText.toLowerCase().includes("already paid") ? "dispute" : "contacted",
                          note_text: `[Inbound ${nudgeChannel.toUpperCase()} Reply] ${replyText.trim()}`,
                          note_language: c.preferred_language,
                          capture_mode: "typed",
                        }),
                      });
                      setReplyText("");
                      setStatusMsg("Borrower reply logged; sentiment & risk re-scored.");
                      await loadDetail(revealPii);
                      onUpdated();
                    }}
                    className="px-2 py-1 nb-btn bg-lime-200 text-slate-950 text-[11px] cursor-pointer"
                  >
                    Reply
                  </button>
                </div>
              </div>

              <div className="nb-card p-3.5 space-y-2.5">
                <div className="text-xs font-black uppercase text-slate-950 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-700" /> Gateway Payment
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as "payment_link" | "field_upi" | "field_cash")}
                    className="flex-1 text-xs nb-input px-2 py-1.5 font-bold"
                  >
                    <option value="payment_link">Payment Link</option>
                    <option value="field_upi">On-Spot UPI</option>
                    <option value="field_cash">On-Spot Cash</option>
                  </select>
                  <input
                    type="number"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-24 text-xs nb-input px-2 py-1.5 font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleInitiatePayment}
                  className="w-full py-1.5 nb-btn bg-emerald-300 text-slate-950 text-xs cursor-pointer"
                >
                  Create Link / Capture
                </button>
                {lastCheckoutUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={lastCheckoutUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-black text-indigo-700 underline"
                    >
                      Open Gateway Checkout <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => copyCheckoutLink(lastCheckoutUrl)}
                      className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 nb-btn bg-white text-slate-950 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy Link
                    </button>
                  </div>
                )}
              </div>

              <div className="nb-card p-3.5 space-y-2.5">
                <div className="text-xs font-black uppercase text-slate-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Route Dispute
                </div>
                <select
                  value={disputeCategory}
                  onChange={(e) => setDisputeCategory(e.target.value)}
                  className="w-full text-xs nb-input px-2 py-1.5 font-bold"
                >
                  <option value="billing_mismatch">Billing Mismatch (L1)</option>
                  <option value="already_paid">Already Paid (L2)</option>
                  <option value="harassment">Harassment Claim (L2)</option>
                  <option value="fraud">Fraud Claim (L2)</option>
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={disputeDesc}
                    onChange={(e) => setDisputeDesc(e.target.value)}
                    placeholder="Reason..."
                    className="flex-1 text-xs nb-input px-2 py-1.5 font-medium"
                  />
                  <button
                    type="button"
                    onClick={handleRaiseDispute}
                    className="px-3 py-1.5 nb-btn bg-amber-300 text-slate-950 text-xs cursor-pointer"
                  >
                    Route
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Promises to Pay (PTP) History */}
          {detail.promises.length > 0 && (
            <div className="nb-card p-4">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                Promises-to-Pay (PTP) Tracked ({detail.promises.length})
              </h4>
              <div className="space-y-2">
                {detail.promises.map((ptp) => (
                  <div key={ptp.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#fffdf7] border-2 border-slate-950 px-3 py-2 rounded-xl">
                    <div>
                      <strong>₹{ptp.promised_amount.toLocaleString("en-IN")}</strong> promised for{" "}
                      <strong>{ptp.promised_date}</strong>
                      {ptp.escalation_reason && (
                        <p className="text-[11px] text-rose-700 font-medium mt-0.5">{ptp.escalation_reason}</p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 nb-pill text-[10px] uppercase ${
                        ptp.status === "kept"
                          ? "bg-emerald-300 text-slate-950"
                          : ptp.status === "broken"
                            ? "bg-rose-300 text-slate-950"
                            : "bg-amber-300 text-slate-950"
                      }`}
                    >
                      {ptp.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payments & Receipts */}
          {detail.payments.length > 0 && (
            <div className="nb-card p-4">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                Payments &amp; Digital Receipts
              </h4>
              <div className="space-y-2">
                {detail.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#fffdf7] border-2 border-slate-950 px-3 py-2 rounded-xl">
                    <div>
                      <strong>₹{p.amount.toLocaleString("en-IN")}</strong> ({p.mode}) ·{" "}
                      <span className={p.status === "gateway_confirmed" ? "text-emerald-700 font-black" : "text-amber-700 font-black"}>
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {p.status === "pending_gateway" && (
                        <a href={`/pay/${p.payment_token}`} target="_blank" rel="noreferrer" className="text-indigo-700 font-black underline">
                          Open Checkout
                        </a>
                      )}
                      {p.receipt_number && (
                        <a href={`/receipts/${p.receipt_number}`} target="_blank" rel="noreferrer" className="text-emerald-700 font-black underline inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Receipt {p.receipt_number}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Shared Activity Timeline */}
          <div className="nb-card p-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 mb-3 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Shared Audit &amp; Activity History ({detail.activities.length})
            </h4>
            <div className="space-y-2.5">
              {detail.activities.map((a) => (
                <div key={a.id} className="text-xs border-l-4 border-slate-950 pl-3 py-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-slate-950 uppercase">{a.activity_type}</span>
                    <span className="text-slate-600 font-medium">by {a.actor_name}</span>
                    {a.note_language && (
                      <span className="bg-slate-200 border border-slate-950 px-1.5 py-0.5 rounded text-[10px] font-bold">
                        {a.note_language} · {a.capture_mode}
                      </span>
                    )}
                    {a.sentiment_label && (
                      <span
                        className={`px-2 py-0.5 nb-pill text-[10px] ${
                          a.sentiment_label === "positive"
                            ? "bg-emerald-300 text-slate-950"
                            : a.sentiment_label === "negative"
                              ? "bg-rose-300 text-slate-950"
                              : "bg-slate-200 text-slate-950"
                        }`}
                      >
                        {a.sentiment_label} ({a.sentiment_score})
                      </span>
                    )}
                    {a.is_offline_captured && (
                      <span className="bg-amber-300 nb-pill text-slate-950 px-2 py-0.5 text-[10px]">
                        Offline Synced
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-slate-500 ml-auto">
                      {new Date(a.created_at).toLocaleString()}
                    </span>
                  </div>
                  {a.note_text && <p className="text-slate-800 font-medium mt-1">{a.note_text}</p>}
                  {a.latitude != null && a.longitude != null && (
                    <p className="text-[11px] font-bold text-rose-700 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      GPS Check-in: {a.latitude}, {a.longitude} ({a.location_label || "Verified"})
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
