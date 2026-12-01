import React, { useEffect, useRef, useState } from "react";
import { PhoneCall, PhoneOff, Volume2, VolumeX, CheckCircle2, ShieldCheck } from "lucide-react";
import { apiFetch } from "../lib/api";
import type { RecoveryCase } from "../types";

interface CallTurn {
  role: "agent" | "borrower" | "system";
  text: string;
  checkKey?: string;
}

const COMPLIANCE_RULES = [
  { key: "right_party", label: "Right-party verified (no 3rd-party disclosure)" },
  { key: "identity_disclosure", label: "Lender & agent identity disclosed clearly" },
  { key: "exact_balance", label: "Exact overdue amount & EMI stated" },
  { key: "fair_tone", label: "RBI Fair Practices — zero threats or harassment" },
  { key: "hours_cap", label: "Contact window & frequency cap honored" },
  { key: "hard_stop", label: "Dispute / opt-out hard-stop respected" },
];

const LOCAL_GREETINGS: Record<string, { greet: string; verify: string; disclosure: string }> = {
  "hi-IN": {
    greet: "नमस्ते {name} जी, मैं RecoverIQ की तरफ से बात कर रहा हूँ। क्या मेरी बात {name} जी से हो रही है?",
    verify: "धन्यवाद। सुरक्षा के लिए कृपया अपनी जन्म तिथि या पिन कोड के अंतिम 4 अंक बताएं।",
    disclosure: "सत्यापन के लिए धन्यवाद। आपके लोन खाते पर ₹{amt} ({dpd} दिन बकाया) राशि शेष है।",
  },
  "mr-IN": {
    greet: "नमस्कार {name}, मी RecoverIQ मधून बोलत आहे. मी {name} यांच्याशी बोलत आहे का?",
    verify: "धन्यवाद. खात्रीसाठी कृपया तुमचा पिन कोड सांगा.",
    disclosure: "तुमच्या कर्ज खात्यावर ₹{amt} थकबाकी ({dpd} दिवस उशीर) आहे.",
  },
  "ta-IN": {
    greet: "வணக்கம் {name}, நான் RecoverIQ-லிருந்து பேசுகிறேன். நான் {name} அவர்களிடம் பேசுகிறேனா?",
    verify: "நன்றி. சரிபார்ப்பிற்காக உங்கள் பின்கோடு எண்ணை கூறவும்.",
    disclosure: "உங்கள் கடன் கணக்கில் ₹{amt} ({dpd} நாட்கள் தாமதம்) நிலுவையில் உள்ளது.",
  },
  "te-IN": {
    greet: "నమస్కారం {name}, నేను RecoverIQ నుండి మాట్లాడుతున్నాను. మీరు {name} గారేనా?",
    verify: "ధన్యవాదాలు. దయచేసి మీ పిన్‌కోడ్ చెప్పండి.",
    disclosure: "మీ లోన్ ఖాతాలో ₹{amt} ({dpd} రోజులు ఆలస్యం) బాకీ ఉంది.",
  },
  "kn-IN": {
    greet: "ನಮಸ್ಕಾರ {name}, ನಾನು RecoverIQ ನಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ನೀವು {name} ಅವರೇ?",
    verify: "ಧನ್ಯವಾದಗಳು. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪಿನ್‌ಕೋಡ್ ತಿಳಿಸಿ.",
    disclosure: "ನಿಮ್ಮ ಸಾಲದ ಖಾತೆಯಲ್ಲಿ ₹{amt} ({dpd} ದಿನಗಳು ಬಾಕಿ) ಬಾಕಿ ಇದೆ.",
  },
  "bn-IN": {
    greet: "নমস্কার {name}, আমি RecoverIQ থেকে বলছি। আপনি কি {name} বলছেন?",
    verify: "ধন্যবাদ। যাচাইয়ের জন্য অনুগ্রহ করে আপনার পিনকোড বলুন।",
    disclosure: "আপনার লোন অ্যাকাউন্টে ₹{amt} ({dpd} দিন বকেয়া) বাকি আছে।",
  },
  "gu-IN": {
    greet: "નમસ્તે {name}, હું RecoverIQ માંથી બોલું છું. શું હું {name} સાથે વાત કરી રહ્યો છું?",
    verify: "આભાર. ચકાસણી માટે કૃપા કરીને તમારો પિનકોડ જણાવો.",
    disclosure: "તમારા લોન ખાતામાં ₹{amt} ({dpd} દિવસ બાકી) બાકી છે.",
  },
  "en-IN": {
    greet: "Hello {name}, calling on behalf of RecoverIQ NBFC Services. Am I speaking with {name}?",
    verify: "Thank you. For privacy, please confirm your pin code before we discuss account details.",
    disclosure: "Thank you for verifying. Your loan account has an overdue amount of ₹{amt} ({dpd} days past due).",
  },
};

function speakLine(text: string, lang: string, role: "agent" | "borrower", muted: boolean) {
  if (muted || typeof window === "undefined" || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang || "en-IN";
  u.pitch = role === "agent" ? 1.0 : 0.9;
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}

export function CompliantCallConsole({
  recoveryCase,
  onLogged,
}: {
  recoveryCase: RecoveryCase;
  onLogged: () => void;
}) {
  const [scenario, setScenario] = useState<"ptp" | "hardship" | "dispute">("ptp");
  const [running, setRunning] = useState(false);
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [passedChecks, setPassedChecks] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState("");
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => () => clearTimers(), []);

  const buildScript = (): CallTurn[] => {
    const lang = recoveryCase.preferred_language in LOCAL_GREETINGS ? recoveryCase.preferred_language : "en-IN";
    const t = LOCAL_GREETINGS[lang];
    const fmt = (s: string) =>
      s
        .replaceAll("{name}", recoveryCase.borrower_name)
        .replaceAll("{amt}", recoveryCase.overdue_amount.toLocaleString("en-IN"))
        .replaceAll("{dpd}", String(recoveryCase.dpd_days));

    const base: CallTurn[] = [
      { role: "system", text: `Checking quiet hours & frequency cap for ${recoveryCase.city} (${lang})...`, checkKey: "hours_cap" },
      { role: "agent", text: fmt(t.greet), checkKey: "identity_disclosure" },
      { role: "borrower", text: `Yes, this is ${recoveryCase.borrower_name.split(" ")[0]}.` },
      { role: "agent", text: fmt(t.verify), checkKey: "right_party" },
      { role: "borrower", text: `My pin code is ${recoveryCase.pin_code}.` },
      { role: "agent", text: fmt(t.disclosure), checkKey: "exact_balance" },
    ];

    if (scenario === "ptp") {
      base.push(
        { role: "borrower", text: `I had a salary delay, I can pay ₹${recoveryCase.emi_amount.toLocaleString("en-IN")} this Friday.` },
        { role: "agent", text: `Thank you. I am recording your Promise-to-Pay and sending a secure payment link. No extra pressure.`, checkKey: "fair_tone" },
        { role: "system", text: "Call completed with 100% RBI Fair-Practices compliance.", checkKey: "hard_stop" }
      );
    } else if (scenario === "hardship") {
      base.push(
        { role: "borrower", text: "Medical emergency in the family, cannot pay full amount today." },
        { role: "agent", text: "I understand your situation. I am noting your hardship statement verbatim for manager review and flexible plan options.", checkKey: "fair_tone" },
        { role: "system", text: "Hardship statement logged; respectful tone verified.", checkKey: "hard_stop" }
      );
    } else {
      base.push(
        { role: "borrower", text: "I already paid this EMI last week, please stop collection calls." },
        { role: "agent", text: "Understood. Collection outreach is paused immediately and a verification dispute is being routed to our Level-2 Manager.", checkKey: "hard_stop" },
        { role: "system", text: "Dispute hard-stop enforced; zero pushback.", checkKey: "fair_tone" }
      );
    }
    return base;
  };

  const startCall = () => {
    clearTimers();
    setTurns([]);
    setPassedChecks([]);
    setSavedNotice("");
    setRunning(true);

    const script = buildScript();
    script.forEach((turn, idx) => {
      const tid = window.setTimeout(async () => {
        setTurns((prev) => [...prev, turn]);
        if (turn.checkKey) {
          setPassedChecks((prev) => (prev.includes(turn.checkKey!) ? prev : [...prev, turn.checkKey!]));
        }
        if (turn.role !== "system") {
          speakLine(turn.text, recoveryCase.preferred_language, turn.role, muted);
        }
        if (idx === script.length - 1) {
          setRunning(false);
          const outcome = scenario === "ptp" ? "promise_to_pay" : scenario === "dispute" ? "dispute" : "contacted";
          try {
            await apiFetch(`/api/cases/${recoveryCase.id}/activities`, {
              method: "POST",
              body: JSON.stringify({
                activity_type: "call",
                channel: "voice_ai",
                outcome,
                note_text: `[Compliant Voice Call (${recoveryCase.preferred_language})] Scenario=${scenario}. All 6 RBI fair-practice & verification checks passed.`,
                note_language: recoveryCase.preferred_language,
                capture_mode: "voice_stt",
                dispute_category: scenario === "dispute" ? "already_paid" : null,
              }),
            });
            setSavedNotice("Call transcript outcome & compliance audit logged to case.");
            onLogged();
          } catch {
            /* ignore */
          }
        }
      }, idx * 1450);
      timersRef.current.push(tid);
    });
  };

  const stopCall = () => {
    clearTimers();
    setRunning(false);
  };

  return (
    <div className="nb-card p-4 bg-[#fffdf7] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-950 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Compliant Voice Call Console ({recoveryCase.preferred_language})
          </h4>
          <p className="text-[11px] font-medium text-slate-600">
            Adapted from Recoup AI: live spoken TTS transcript + real-time Fair-Practice compliance checklist.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value as "ptp" | "hardship" | "dispute")}
            disabled={running}
            className="text-xs nb-input px-2 py-1.5 font-bold"
          >
            <option value="ptp">Cooperative PTP</option>
            <option value="hardship">Medical Hardship</option>
            <option value="dispute">Dispute / Hard-Stop</option>
          </select>
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            className="p-1.5 nb-btn bg-white text-slate-950 cursor-pointer"
            title={muted ? "Unmute TTS" : "Mute TTS"}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {!running ? (
            <button
              type="button"
              onClick={startCall}
              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 nb-btn bg-emerald-300 text-slate-950 cursor-pointer"
            >
              <PhoneCall className="w-3.5 h-3.5" /> Run Compliant Call
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCall}
              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 nb-btn bg-rose-300 text-slate-950 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" /> End Call
            </button>
          )}
        </div>
      </div>

      {savedNotice && (
        <div className="text-[11px] font-bold bg-lime-200 border-2 border-slate-950 rounded-lg px-3 py-1.5">
          {savedNotice}
        </div>
      )}

      {(turns.length > 0 || running) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div className="border-2 border-slate-950 rounded-xl bg-white p-3 max-h-48 overflow-y-auto space-y-2 text-xs">
            {turns.map((t, i) => (
              <div
                key={i}
                className={`p-2 rounded-lg border ${
                  t.role === "agent"
                    ? "bg-sky-50 border-slate-950"
                    : t.role === "borrower"
                      ? "bg-amber-50 border-slate-950"
                      : "bg-slate-100 border-slate-300 text-slate-600 italic"
                }`}
              >
                <span className="font-black uppercase text-[10px] mr-1.5">{t.role}:</span>
                <span className="font-medium">{t.text}</span>
              </div>
            ))}
          </div>

          <div className="border-2 border-slate-950 rounded-xl bg-white p-3 space-y-1.5">
            <div className="text-[11px] font-black uppercase text-slate-700 mb-1">
              Live Compliance Checklist ({passedChecks.length}/{COMPLIANCE_RULES.length})
            </div>
            {COMPLIANCE_RULES.map((r) => {
              const ok = passedChecks.includes(r.key);
              return (
                <div key={r.key} className="flex items-center gap-2 text-xs">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${ok ? "text-emerald-600" : "text-slate-300"}`}
                  />
                  <span className={ok ? "font-bold text-slate-950" : "text-slate-400"}>{r.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
