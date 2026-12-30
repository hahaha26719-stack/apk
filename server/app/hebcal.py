"""Hebrew calendar and Chabad Yomim Tovim for the app's welcome screen.

Pure Python, no dependencies. The calendar math follows Reingold & Dershowitz,
"Calendrical Calculations". Dates use the civil day (the school runs in daytime),
so a Yom Tov shows on its daytime date, not from the evening before.
Holidays use the diaspora schedule (two days of Yom Tov).
"""
from datetime import date
from typing import Optional

_EPOCH = -1373427  # fixed (R.D.) date of 1 Tishrei, year 1

NISAN, IYAR, SIVAN, TAMMUZ, AV, ELUL = 1, 2, 3, 4, 5, 6
TISHREI, CHESHVAN, KISLEV, TEVES, SHVAT, ADAR, ADAR2 = 7, 8, 9, 10, 11, 12, 13


def is_leap(y: int) -> bool:
    return (7 * y + 1) % 19 < 7


def _last_month(y: int) -> int:
    return 13 if is_leap(y) else 12


def _elapsed_days(y: int) -> int:
    months = (235 * y - 234) // 19
    parts = 12084 + 13753 * months
    day = months * 29 + parts // 25920
    if (3 * (day + 1)) % 7 < 3:
        day += 1
    return day


def _year_correction(y: int) -> int:
    ny0, ny1, ny2 = _elapsed_days(y - 1), _elapsed_days(y), _elapsed_days(y + 1)
    if ny2 - ny1 == 356:
        return 2
    if ny1 - ny0 == 382:
        return 1
    return 0


def _new_year(y: int) -> int:
    return _EPOCH + _elapsed_days(y) + _year_correction(y)


def _days_in_year(y: int) -> int:
    return _new_year(y + 1) - _new_year(y)


def _month_length(m: int, y: int) -> int:
    if m in (IYAR, TAMMUZ, ELUL, TEVES, ADAR2):
        return 29
    if m == ADAR and not is_leap(y):
        return 29
    if m == CHESHVAN and _days_in_year(y) not in (355, 385):
        return 29
    if m == KISLEV and _days_in_year(y) in (353, 383):
        return 29
    return 30


def to_fixed(y: int, m: int, d: int) -> int:
    r = _new_year(y) + d - 1
    if m < TISHREI:
        for mm in range(TISHREI, _last_month(y) + 1):
            r += _month_length(mm, y)
        for mm in range(NISAN, m):
            r += _month_length(mm, y)
    else:
        for mm in range(TISHREI, m):
            r += _month_length(mm, y)
    return r


def from_fixed(fixed: int):
    approx = int((fixed - _EPOCH) // (35975351 / 98496)) + 1
    y = approx - 1
    while _new_year(y + 1) <= fixed:
        y += 1
    while _new_year(y) > fixed:
        y -= 1
    m = TISHREI if fixed < to_fixed(y, NISAN, 1) else NISAN
    while fixed > to_fixed(y, m, _month_length(m, y)):
        m += 1
    return y, m, fixed - to_fixed(y, m, 1) + 1


def from_gregorian(g: date):
    # date.toordinal() is the R.D. fixed date (1 Jan 1 CE = 1).
    return from_fixed(g.toordinal())


_MONTHS = {
    NISAN: "Nissan", IYAR: "Iyar", SIVAN: "Sivan", TAMMUZ: "Tammuz", AV: "Av", ELUL: "Elul",
    TISHREI: "Tishrei", CHESHVAN: "Cheshvan", KISLEV: "Kislev", TEVES: "Teves", SHVAT: "Shvat",
}


def month_name(m: int, y: int) -> str:
    if m == ADAR:
        return "Adar I" if is_leap(y) else "Adar"
    if m == ADAR2:
        return "Adar II"
    return _MONTHS[m]


def _hol(name, greeting, hebrew, note=""):
    return {"name": name, "greeting": greeting, "hebrew": hebrew, "note": note}


GUT_YT_19_KISLEV = "לשנה טובה בלימוד החסידות ובדרכי החסידות תכתבו ותחתמו"


def holiday(g: date) -> Optional[dict]:
    """The Chabad Yom Tov on this civil date, or None."""
    y, m, d = from_gregorian(g)
    fixed = g.toordinal()
    purim_month = ADAR2 if is_leap(y) else ADAR

    # Chanukah: 8 days from 25 Kislev (ends 2 or 3 Teves depending on Kislev's length).
    ch = fixed - to_fixed(y, KISLEV, 25)
    if 0 <= ch <= 7:
        return _hol("Chanukah", "Happy Chanukah!", "חנוכה שמח", f"Day {ch + 1} of Chanukah")

    table = {
        (TISHREI, 1): _hol("Rosh Hashanah", "Shana Tova!", "כתיבה וחתימה טובה"),
        (TISHREI, 2): _hol("Rosh Hashanah", "Shana Tova!", "כתיבה וחתימה טובה"),
        (TISHREI, 10): _hol("Yom Kippur", "Gmar Chasima Tova!", "גמר חתימה טובה"),
        (TISHREI, 22): _hol("Shemini Atzeres", "Gut Yom Tov!", "חג שמח"),
        (TISHREI, 23): _hol("Simchas Torah", "Happy Simchas Torah!", "חג שמח"),
        (KISLEV, 10): _hol("Yud Kislev", "Gut Yom Tov! Happy Yud Kislev!", "י׳ כסלו", "Geulah of the Mitteler Rebbe"),
        (KISLEV, 19): _hol("Yud Tes Kislev", "Gut Yom Tov! Happy Yud Tes Kislev!", GUT_YT_19_KISLEV, "Rosh Hashanah of Chassidus"),
        (KISLEV, 20): _hol("Chof Kislev", "Gut Yom Tov! Happy Yud Tes Kislev!", GUT_YT_19_KISLEV, "Rosh Hashanah of Chassidus"),
        (TEVES, 5): _hol("Hei Teves", "Happy Hei Teves!", "דידן נצח", "Didan Notzach"),
        (SHVAT, 10): _hol("Yud Shvat", "Happy Yud Shvat!", "י׳ שבט"),
        (SHVAT, 15): _hol("Tu B'Shvat", "Happy Tu B'Shvat!", "ט״ו בשבט"),
        (purim_month, 14): _hol("Purim", "Happy Purim!", "פורים שמח"),
        (purim_month, 15): _hol("Shushan Purim", "Happy Shushan Purim!", "פורים שמח"),
        (NISAN, 11): _hol("Yud Aleph Nissan", "Happy Yud Aleph Nissan!", "י״א ניסן", "The Rebbe's birthday"),
        (IYAR, 18): _hol("Lag BaOmer", "Happy Lag BaOmer!", "ל״ג בעומר שמח"),
        (SIVAN, 6): _hol("Shavuos", "Happy Shavuos!", "חג שמח"),
        (SIVAN, 7): _hol("Shavuos", "Happy Shavuos!", "חג שמח"),
        (TAMMUZ, 12): _hol("Yud Beis Tammuz", "Happy Yud Beis Tammuz!", "חג הגאולה", "Chag HaGeulah"),
        (TAMMUZ, 13): _hol("Yud Gimmel Tammuz", "Happy Yud Gimmel Tammuz!", "חג הגאולה", "Chag HaGeulah"),
        (ELUL, 18): _hol("Chai Elul", "Happy Chai Elul!", "ח״י אלול"),
    }
    if (m, d) in table:
        return table[(m, d)]
    if m == TISHREI and 15 <= d <= 21:
        note = "Hoshana Rabbah" if d == 21 else ("Chol Hamoed" if d >= 17 else "")
        return _hol("Sukkos", "Happy Sukkos!", "חג שמח", note)
    if m == NISAN and 15 <= d <= 22:
        return _hol("Pesach", "Happy Pesach!", "חג כשר ושמח", "Chol Hamoed" if 17 <= d <= 20 else "")
    return None


WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def today_info(g: date) -> dict:
    y, m, d = from_gregorian(g)
    wd = WEEKDAYS[g.weekday()]
    if wd == "Saturday":
        day_greeting = "Good Shabbos!"
    elif wd == "Friday":
        day_greeting = "Happy Friday! Good Shabbos!"
    else:
        day_greeting = f"Happy {wd}!"
    return {
        "date": g.isoformat(),
        "weekday": wd,
        "day_greeting": day_greeting,
        "hebrew_date": f"{d} {month_name(m, y)} {y}",
        "holiday": holiday(g),
    }
