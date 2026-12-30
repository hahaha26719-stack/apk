"""Signs out every student still present at the end of the school day.

Cutoffs are local server time (the Pi's timezone): AUTO_SIGNOUT_TIME every day,
AUTO_SIGNOUT_FRIDAY on Fridays. A student is signed out when their last sign-in
happened before the most recent cutoff. That rule also catches up after the
server was off at cutoff time, and never touches someone who signed in after it.
"""
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from . import crud, models
from .config import settings
from .database import SessionLocal

log = logging.getLogger("ohr.autosignout")
FRIDAY = 4


def _parse(hhmm: str):
    hhmm = (hhmm or "").strip()
    if not hhmm:
        return None
    h, m = hhmm.split(":")
    return int(h), int(m)


def cutoff_for(day) -> Optional[datetime]:
    """Local naive datetime of the cutoff on this date, or None if disabled."""
    t = _parse(settings.AUTO_SIGNOUT_FRIDAY if day.weekday() == FRIDAY else settings.AUTO_SIGNOUT_TIME)
    if t is None:
        return None
    return datetime(day.year, day.month, day.day, t[0], t[1])


def last_cutoff(now_local: datetime) -> Optional[datetime]:
    for back in range(0, 8):
        c = cutoff_for((now_local - timedelta(days=back)).date())
        if c is not None and c <= now_local:
            return c
    return None


def _to_utc_naive(local_naive: datetime) -> datetime:
    # Attendance timestamps are stored as naive UTC (datetime.utcnow()).
    return local_naive.astimezone(timezone.utc).replace(tzinfo=None)


def run_once(now_local: Optional[datetime] = None) -> int:
    now_local = now_local or datetime.now()
    cutoff = last_cutoff(now_local)
    if cutoff is None:
        return 0
    cutoff_utc = _to_utc_naive(cutoff)
    db = SessionLocal()
    try:
        signed_out = []
        for s in db.query(models.Student).filter(models.Student.is_present == True).all():  # noqa: E712
            last = crud.last_action(db, s)
            if last is None or last.timestamp < cutoff_utc:
                crud.record_check(db, s, "out", source="auto", note="Automatic end-of-day sign-out")
                signed_out.append(s.student_id)
        if signed_out:
            crud.log_action(
                db, None, "auto_signout",
                f"{len(signed_out)} student(s) at cutoff {cutoff:%a %H:%M}: {', '.join(signed_out)}",
            )
            log.info("Auto sign-out: %d student(s)", len(signed_out))
        return len(signed_out)
    finally:
        db.close()


def start_background(interval_seconds: int = 30) -> None:
    def loop():
        while True:
            try:
                run_once()
            except Exception:  # keep the loop alive
                log.exception("Auto sign-out failed")
            time.sleep(interval_seconds)

    threading.Thread(target=loop, name="auto-signout", daemon=True).start()
