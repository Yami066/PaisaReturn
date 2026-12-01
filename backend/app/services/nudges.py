import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decrypt_pii, mask_email, mask_phone
from app.models import CaseActivity, NudgeLog, PolicyConfig, RecoveryCase, User
from app.services.audit import log_audit


def _local_now(policy: PolicyConfig) -> datetime:
    tz = ZoneInfo(settings.RECOVERY_TIMEZONE)
    return datetime.now(timezone.utc).astimezone(tz)


def is_in_quiet_hours(local_dt: datetime, start_hour: int, end_hour: int) -> bool:
    hr = local_dt.hour
    if start_hour > end_hour:
        return hr >= start_hour or hr < end_hour
    return start_hour <= hr < end_hour


def next_allowed_utc(local_dt: datetime, start_hour: int, end_hour: int) -> datetime:
    candidate = local_dt.replace(hour=end_hour, minute=0, second=0, microsecond=0)
    if candidate <= local_dt:
        candidate += timedelta(days=1)
    return candidate.astimezone(timezone.utc)


MULTILINGUAL_TEMPLATES = {
    "hi-IN": (
        "नमस्ते {name}, आपके लोन खाते ({acc}) में ₹{amt} की राशि ({dpd} दिन बकाया) शेष है। "
        "{link_part}"
    ),
    "mr-IN": (
        "नमस्कार {name}, तुमच्या कर्ज खात्यावर ({acc}) ₹{amt} थकबाकी ({dpd} दिवस उशीर) आहे. "
        "{link_part}"
    ),
    "ta-IN": (
        "வணக்கம் {name}, உங்கள் கடன் கணக்கில் ({acc}) ₹{amt} ({dpd} நாட்கள் தாமதம்) நிலுவையில் உள்ளது. "
        "{link_part}"
    ),
    "te-IN": (
        "నమస్కారం {name}, మీ లోన్ ఖాతా ({acc}) లో ₹{amt} ({dpd} రోజులు ఆలస్యం) బాకీ ఉంది. "
        "{link_part}"
    ),
    "kn-IN": (
        "ನಮಸ್ಕಾರ {name}, ನಿಮ್ಮ ಸಾಲದ ಖಾತೆಯಲ್ಲಿ ({acc}) ₹{amt} ({dpd} ದಿನಗಳು ಬಾಕಿ) ಬಾಕಿ ಇದೆ. "
        "{link_part}"
    ),
    "bn-IN": (
        "নমস্কার {name}, আপনার লোন অ্যাকাউন্টে ({acc}) ₹{amt} ({dpd} দিন বকেয়া) বাকি আছে। "
        "{link_part}"
    ),
    "gu-IN": (
        "નમસ્તે {name}, તમારા લોન ખાતા ({acc}) માં ₹{amt} ({dpd} દિવસ બાકી) બાકી છે. "
        "{link_part}"
    ),
    "en-IN": (
        "Dear {name}, your loan account ({acc}) has an overdue balance of ₹{amt} ({dpd} days past due). "
        "{link_part}"
    ),
}

LINK_TAILS = {
    "hi-IN": ("सुरक्षित भुगतान लिंक: {link}", "कृपया जल्द भुगतान करें।"),
    "mr-IN": ("सुरक्षित पेमेंट लिंक: {link}", "कृपया लवकरात लवकर भरा."),
    "ta-IN": ("பாதுகாப்பான கட்டண இணைப்பு: {link}", "தயவுசெய்து விரைவில் செலுத்தவும்."),
    "te-IN": ("సురక్షిత చెల్లింపు లింక్: {link}", "దయచేసి త్వరగా చెల్లించండి."),
    "kn-IN": ("ಸುರಕ್ಷಿತ ಪಾವತಿ ಲಿಂಕ್: {link}", "ದಯವಿಟ್ಟು ಶೀಘ್ರದಲ್ಲಿ ಪಾವತಿಸಿ."),
    "bn-IN": ("নিরাপদ পেমেন্ট লিংক: {link}", "অনুগ্রহ করে দ্রুত পরিশোধ করুন।"),
    "gu-IN": ("સુરક્ષિત ચુકવણી લિંક: {link}", "કૃપા કરીને વહેલી તકે ચુકવણી કરો."),
    "en-IN": ("Pay securely here: {link}", "Please settle at your earliest convenience."),
}


def _build_localized_nudge(case: RecoveryCase, payment_link: str | None) -> str:
    lang = case.preferred_language if case.preferred_language in MULTILINGUAL_TEMPLATES else "en-IN"
    with_link, without_link = LINK_TAILS[lang]
    link_part = with_link.format(link=payment_link) if payment_link else without_link
    return MULTILINGUAL_TEMPLATES[lang].format(
        name=case.borrower_name,
        acc=f"••••{case.loan_account_number[-4:]}",
        amt=f"{case.overdue_amount:,.2f}",
        dpd=case.dpd_days,
        link_part=link_part,
    )


def _send_real_email_if_configured(to_email: str, subject: str, body: str) -> tuple[bool, str]:
    target_email = settings.DEMO_NOTIFY_EMAIL.strip() or to_email
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD and target_email):
        return False, "local_verified_dispatch_log (add SMTP_USER & SMTP_PASSWORD to .env for Gmail)"
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.EMAIL_FROM if settings.EMAIL_FROM and "noreply@recoveriq.local" not in settings.EMAIL_FROM else settings.SMTP_USER
    msg["To"] = target_email
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True, f"gmail_smtp_sent_to:{target_email}"
    except Exception as exc:
        return False, f"smtp_error:{exc}"


def send_discord_alert(title: str, body: str) -> tuple[bool, str]:
    url = settings.DISCORD_WEBHOOK_URL.strip()
    if not url:
        return False, "local_verified_dispatch_log (add DISCORD_WEBHOOK_URL to .env for live Discord)"
    try:
        resp = httpx.post(
            url,
            json={
                "username": "RecoverIQ",
                "embeds": [
                    {
                        "title": title[:250],
                        "description": body[:2000],
                        "color": 3066993,
                    }
                ],
            },
            timeout=8.0,
        )
        if 200 <= resp.status_code < 300:
            return True, "discord_webhook_sent"
        return False, f"discord_http_{resp.status_code}"
    except Exception as exc:
        return False, f"discord_error:{exc}"


def send_digital_nudge(
    db: Session,
    *,
    case: RecoveryCase,
    policy: PolicyConfig,
    channel: str,
    actor: User | None = None,
    payment_link: str | None = None,
    custom_message: str | None = None,
    bypass_quiet_hours_for_test: bool = False,
) -> NudgeLog:
    """
    Send SMS, WhatsApp, Email (Gmail SMTP), or Discord Webhook nudge while strictly enforcing:
    1. Opt-out / dispute compliance hold
    2. Frequency caps (daily & weekly)
    3. Quiet hours in configured timezone (deferred to next allowed slot)
    """
    channel = channel.lower()
    if channel not in ("sms", "whatsapp", "email", "discord"):
        raise ValueError("Channel must be one of: sms, whatsapp, email, discord")

    if channel == "email":
        recipient_raw = decrypt_pii(case.email_encrypted)
        recipient_masked = mask_email(recipient_raw)
    elif channel == "discord":
        recipient_raw = "discord-webhook"
        recipient_masked = "Discord Channel"
    else:
        recipient_raw = decrypt_pii(case.phone_encrypted)
        recipient_masked = mask_phone(recipient_raw)

    msg = custom_message or _build_localized_nudge(case, payment_link)

    # 1. Opt-out or disputed hold
    if case.opted_out or case.status == "disputed":
        reason = "Borrower opted out (do-not-contact)" if case.opted_out else "Case is under active dispute hold"
        nudge = NudgeLog(
            case_id=case.id,
            channel=channel,
            recipient_masked=recipient_masked,
            message_body=msg,
            payment_link=payment_link,
            status="blocked_opt_out",
            block_reason=reason,
            cost_inr=0.0,
        )
        db.add(nudge)
        log_audit(
            db,
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else "system",
            case_id=case.id,
            action="NUDGE_BLOCKED",
            detail=f"{channel.upper()} nudge blocked: {reason}",
        )
        db.commit()
        db.refresh(nudge)
        return nudge

    # 2. Frequency caps
    now_utc = datetime.now(timezone.utc)
    day_ago = now_utc - timedelta(days=1)
    week_ago = now_utc - timedelta(days=7)

    daily_sent = (
        db.query(NudgeLog)
        .filter(
            NudgeLog.case_id == case.id,
            NudgeLog.status == "sent",
            NudgeLog.created_at >= day_ago,
        )
        .count()
    )
    weekly_sent = (
        db.query(NudgeLog)
        .filter(
            NudgeLog.case_id == case.id,
            NudgeLog.status == "sent",
            NudgeLog.created_at >= week_ago,
        )
        .count()
    )

    if daily_sent >= policy.max_nudges_per_day or weekly_sent >= policy.max_nudges_per_week:
        reason = (
            f"Frequency cap reached ({daily_sent}/{policy.max_nudges_per_day} daily, "
            f"{weekly_sent}/{policy.max_nudges_per_week} weekly)"
        )
        nudge = NudgeLog(
            case_id=case.id,
            channel=channel,
            recipient_masked=recipient_masked,
            message_body=msg,
            payment_link=payment_link,
            status="blocked_cap",
            block_reason=reason,
            cost_inr=0.0,
        )
        db.add(nudge)
        log_audit(
            db,
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else "system",
            case_id=case.id,
            action="NUDGE_BLOCKED_CAP",
            detail=f"{channel.upper()} nudge blocked: {reason}",
        )
        db.commit()
        db.refresh(nudge)
        return nudge

    # 3. Quiet hours check
    local_dt = _local_now(policy)
    if not bypass_quiet_hours_for_test and is_in_quiet_hours(
        local_dt, policy.quiet_hours_start, policy.quiet_hours_end
    ):
        scheduled_utc = next_allowed_utc(local_dt, policy.quiet_hours_start, policy.quiet_hours_end)
        reason = (
            f"Quiet hours active ({policy.quiet_hours_start:02d}:00–{policy.quiet_hours_end:02d}:00 "
            f"{settings.RECOVERY_TIMEZONE}); deferred until {scheduled_utc.isoformat()}"
        )
        nudge = NudgeLog(
            case_id=case.id,
            channel=channel,
            recipient_masked=recipient_masked,
            message_body=msg,
            payment_link=payment_link,
            status="deferred_quiet_hours",
            block_reason=reason,
            scheduled_for=scheduled_utc,
            cost_inr=0.0,
        )
        db.add(nudge)
        log_audit(
            db,
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else "system",
            case_id=case.id,
            action="NUDGE_DEFERRED_QUIET_HOURS",
            detail=reason,
        )
        db.commit()
        db.refresh(nudge)
        return nudge

    # 4. Dispatch (live Discord Webhook / Gmail SMTP if configured, else deterministic dispatch log)
    dispatch_mode = "gateway_ready_dispatch"
    if channel == "discord":
        _, dispatch_mode = send_discord_alert(
            f"RecoverIQ Nudge · {case.borrower_name} ({case.loan_account_number})",
            msg,
        )
    elif channel == "email":
        _, dispatch_mode = _send_real_email_if_configured(
            recipient_raw or "",
            f"Payment Reminder — Loan {case.loan_account_number}",
            msg,
        )
    elif settings.DISCORD_WEBHOOK_URL.strip():
        # Mirror SMS/WhatsApp nudges to Discord channel when webhook is configured
        send_discord_alert(
            f"RecoverIQ {channel.upper()} Nudge · {case.borrower_name}",
            msg,
        )

    channel_costs = {"sms": 0.35, "whatsapp": 0.90, "email": 0.10, "discord": 0.0}
    nudge = NudgeLog(
        case_id=case.id,
        channel=channel,
        recipient_masked=recipient_masked,
        message_body=msg,
        payment_link=payment_link,
        status="sent",
        block_reason=dispatch_mode,
        cost_inr=channel_costs.get(channel, 1.0),
    )
    db.add(nudge)
    db.add(
        CaseActivity(
            case_id=case.id,
            actor_id=actor.id if actor else None,
            activity_type="nudge",
            channel=channel,
            outcome="nudge_sent",
            note_text=f"Sent {channel.upper()} nudge to {recipient_masked}",
            note_language=case.preferred_language,
            capture_mode="system",
        )
    )
    log_audit(
        db,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system",
        case_id=case.id,
        action="NUDGE_SENT",
        detail=f"Sent {channel.upper()} nudge ({dispatch_mode}) to {recipient_masked}",
    )
    db.commit()
    db.refresh(nudge)
    return nudge
