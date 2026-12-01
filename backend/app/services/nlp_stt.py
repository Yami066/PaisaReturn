import json
import re
from typing import Optional

import httpx

from app.core.config import settings

# Multilingual deterministic lexicons (English, Hindi/Hinglish, Marathi, Tamil, Telugu, Kannada, Bengali, Gujarati)
POSITIVE_KEYWORDS = [
    "will pay", "promise", "pay on", "tomorrow", "friday", "monday", "salary",
    "settled", "upi", "ready to pay", "arrange", "kal", "parso", "de dunga",
    "bhar dunga", "paisa", "payment kar", "taarikh", "haath", "agree", "sure",
    "kattidaren", "katturen", "chestanu", "pay chestanu", "dena hai", "bhariye",
]
NEGATIVE_KEYWORDS = [
    "cannot pay", "can't pay", "lost job", "no money", "medical", "hospital",
    "refuse", "dispute", "harass", "don't call", "fraud", "wrong", "bankrupt",
    "nahi", "paise nahi", "naukri", "bimar", "mushkil", "band", "court", "police",
    "illa", "mudiyathu", "ledu", "kashtam", "samasya",
]
REASON_PATTERNS = {
    "medical_emergency": ["medical", "hospital", "surgery", "doctor", "bimar", "illness", "health"],
    "job_loss_income_drop": ["job", "laid off", "salary delayed", "business down", "naukri", "income", "loss"],
    "cashflow_timing": ["salary", "next week", "month end", "friday", "monday", "date", "kal", "tarikh"],
    "billing_dispute": ["dispute", "wrong amount", "already paid", "double", "interest", "error"],
    "hard_refusal": ["won't pay", "refuse", "stop calling", "harass", "court", "nahi dunga"],
}


def analyze_borrower_statement(text: str, language: str = "en-IN") -> dict:
    """
    Extract sentiment (-1.0 to +1.0), label (positive|neutral|negative),
    repayment reason category, and suggested promised date if present.
    Uses Gemini when configured, with deterministic multilingual fallback.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return {
            "sentiment_label": "neutral",
            "sentiment_score": 0.0,
            "extracted_reason": "unspecified",
            "source": "rule_based",
        }

    gemini_key = settings.GEMINI_API_KEY.split(",")[0].strip() if settings.GEMINI_API_KEY else ""
    if gemini_key:
        try:
            prompt = (
                "Analyze this NBFC borrower statement from a collections interaction. "
                "Return ONLY valid JSON with keys: "
                "sentiment_label ('positive'|'neutral'|'negative'), "
                "sentiment_score (float -1.0 to 1.0), "
                "extracted_reason (short snake_case tag like 'cashflow_timing','medical_emergency','job_loss_income_drop','billing_dispute','cooperative_ptp','hard_refusal'). "
                f"Language hint: {language}. Statement: {cleaned}"
            )
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.GEMINI_MODEL}:generateContent?key={gemini_key}"
            )
            resp = httpx.post(
                url,
                json={"contents": [{"parts": [{"text": prompt}]}]},
                timeout=8.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                raw = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                match = re.search(r"\{.*\}", raw, re.DOTALL)
                if match:
                    parsed = json.loads(match.group(0))
                    label = str(parsed.get("sentiment_label", "neutral")).lower()
                    if label not in ("positive", "neutral", "negative"):
                        label = "neutral"
                    score = max(-1.0, min(1.0, float(parsed.get("sentiment_score", 0.0))))
                    reason = str(parsed.get("extracted_reason", "general_statement"))[:100]
                    return {
                        "sentiment_label": label,
                        "sentiment_score": round(score, 2),
                        "extracted_reason": reason,
                        "source": "gemini",
                    }
        except Exception:
            pass

    lower = cleaned.lower()
    pos_hits = sum(1 for kw in POSITIVE_KEYWORDS if kw in lower)
    neg_hits = sum(1 for kw in NEGATIVE_KEYWORDS if kw in lower)

    raw_score = (pos_hits - neg_hits) / max(1, pos_hits + neg_hits)
    score = round(max(-1.0, min(1.0, raw_score)), 2)
    if score >= 0.2:
        label = "positive"
    elif score <= -0.2:
        label = "negative"
    else:
        label = "neutral"

    extracted_reason = "general_statement"
    for reason_key, kws in REASON_PATTERNS.items():
        if any(kw in lower for kw in kws):
            extracted_reason = reason_key
            break

    return {
        "sentiment_label": label,
        "sentiment_score": score,
        "extracted_reason": extracted_reason,
        "source": "multilingual_lexicon",
    }


def transcribe_audio_multilingual(
    audio_bytes: bytes,
    filename: str,
    language_code: str = "hi-IN",
) -> dict:
    """
    Transcribe borrower voice note audio in local Indian languages via Groq Whisper
    when GROQ_API_KEY is available. Returns transcript + detected language.
    """
    lang_short = (language_code or "en").split("-")[0].lower()
    if not settings.GROQ_API_KEY:
        return {
            "ok": False,
            "error": "GROQ_API_KEY not configured for server audio transcription; use browser dictation or typed entry.",
            "transcript": "",
            "provider": "unavailable",
        }

    try:
        files = {"file": (filename or "note.webm", audio_bytes, "audio/webm")}
        data = {
            "model": settings.GROQ_WHISPER_MODEL,
            "language": lang_short,
            "response_format": "json",
        }
        headers = {"Authorization": f"Bearer {settings.GROQ_API_KEY}"}
        resp = httpx.post(
            "https://api.groq.com/openai/v1/audio/transcriptions",
            headers=headers,
            data=data,
            files=files,
            timeout=25.0,
        )
        if resp.status_code == 200:
            body = resp.json()
            return {
                "ok": True,
                "transcript": body.get("text", "").strip(),
                "language": language_code,
                "provider": f"groq:{settings.GROQ_WHISPER_MODEL}",
            }
        return {
            "ok": False,
            "error": f"Groq STT HTTP {resp.status_code}: {resp.text[:200]}",
            "transcript": "",
            "provider": "groq_error",
        }
    except Exception as exc:
        return {
            "ok": False,
            "error": str(exc),
            "transcript": "",
            "provider": "groq_exception",
        }
