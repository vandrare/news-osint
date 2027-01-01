"""Read-only iCalendar parsing, adapted from Scott's Vandrare Media calendar reader.

No browser automation, account login, or external Python dependencies.
"""
import datetime as dt
import hashlib
import itertools
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
LOCAL = dt.timezone.utc
WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
MAX_OCCURRENCES = 50000

def unfold(text):
    return re.sub(r"\r?\n[ \t]", "", text).splitlines()


def unescape(value):
    return re.sub(r"\\([\;,nN])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), value)


def parse_line(line):
    """'DTSTART;TZID=Europe/Oslo:20260101T090000' → ('DTSTART', {'TZID': ...}, value)."""
    m = re.match(r'^([^:;]+)((?:;[^:;=]+=(?:"[^"]*"|[^:;]*))*):(.*)$', line)
    if not m:
        return None
    params = {}
    for p in re.finditer(r';([^=;]+)=("[^"]*"|[^:;]*)', m.group(2)):
        params[p.group(1).upper()] = p.group(2).strip('"')
    return m.group(1).upper(), params, m.group(3)


def zone(name):
    if not name:
        return None
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None


def parse_time(value, params, floating_zone=None):
    """A datetime (aware) or date. Floating times are taken as local."""
    value = value.strip()
    if params.get("VALUE") == "DATE" or re.fullmatch(r"\d{8}", value):
        return dt.date(int(value[:4]), int(value[4:6]), int(value[6:8]))
    m = re.fullmatch(r"(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)", value)
    if not m:
        raise ValueError("bad time " + value)
    parts = [int(x) for x in m.groups()[:6]]
    if m.group(7):
        return dt.datetime(*parts, tzinfo=dt.timezone.utc)
    specified = zone(params.get("TZID"))
    if params.get("TZID") and specified is None:
        raise ValueError("Unsupported event time zone")
    return dt.datetime(*parts, tzinfo=specified or floating_zone or LOCAL)


def parse_duration(value):
    m = re.fullmatch(r"([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", value.strip())
    if not m:
        return None
    sign = -1 if m.group(1) == "-" else 1
    w, d, h, mi, s = (int(x or 0) for x in m.groups()[1:])
    return sign * dt.timedelta(weeks=w, days=d, hours=h, minutes=mi, seconds=s)


def parse_calendar(text, floating_zone=None):
    name, events, current, depth = "", [], None, []
    for line in unfold(text):
        parsed = parse_line(line)
        if not parsed:
            continue
        key, params, value = parsed
        if key == "BEGIN":
            depth.append(value.upper())
            if value.upper() == "VEVENT":
                current = {"exdates": [], "rdates": [], "props": {}}
            continue
        if key == "END":
            if depth:
                depth.pop()
            if value.upper() == "VEVENT" and current is not None:
                events.append(current)
                current = None
            continue
        if key == "X-WR-CALNAME" and not depth[1:]:
            name = unescape(value)
        if current is None or (depth and depth[-1] != "VEVENT"):
            continue
        try:
            if key in ("DTSTART", "DTEND", "RECURRENCE-ID"):
                current[key] = parse_time(value, params, floating_zone)
                if key == "RECURRENCE-ID" and "RANGE" in params: current["unsupported"] = True
            elif key in ("EXDATE", "RDATE"):
                for v in value.split(","):
                    current["exdates" if key == "EXDATE" else "rdates"].append(parse_time(v, params, floating_zone))
            elif key == "EXRULE":
                current["unsupported"] = True
            elif key == "DURATION":
                current["DURATION"] = parse_duration(value)
            elif key in ("SUMMARY", "LOCATION", "UID", "STATUS", "RRULE"):
                current[key] = unescape(value) if key != "RRULE" else value
        except ValueError:
            current["unsupported"] = True
    return name, events


# -- repeating events ----------------------------------------------------

def add_months(d, months):
    y, m = divmod(d.month - 1 + months, 12)
    return y + d.year, m + 1


def nth_weekdays(year, month, spec):
    """Days of a month matching BYDAY items like 'MO', '2TU', '-1FR'."""
    first = dt.date(year, month, 1)
    days_in = (dt.date(*add_months(first, 1), 1) - first).days
    out = []
    for item in spec:
        m = re.fullmatch(r"([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)", item)
        if not m:
            continue
        wd = WEEKDAYS.index(m.group(2))
        matches = [d for d in range(1, days_in + 1) if dt.date(year, month, d).weekday() == wd]
        if m.group(1):
            n = int(m.group(1))
            if -len(matches) <= n <= len(matches) and n != 0:
                out.append(matches[n - 1 if n > 0 else n])
        else:
            out.extend(matches)
    return out


def occurrences(start, rule, window_end):
    """Start times of a repeating event, in order, up to window_end."""
    parts = dict(p.split("=", 1) for p in rule.split(";") if "=" in p)
    freq = parts.get("FREQ", "").upper()
    interval = max(1, min(1000, int(parts.get("INTERVAL", "1") or 1)))
    count = int(parts["COUNT"]) if parts.get("COUNT", "").isdigit() else None
    until = None
    if parts.get("UNTIL"):
        try:
            until = parse_time(parts["UNTIL"], {})
            if isinstance(until, dt.datetime) and isinstance(start, dt.datetime):
                until = until.astimezone(start.tzinfo)
            elif isinstance(until, dt.datetime):
                until = until.date()
            elif isinstance(start, dt.datetime):
                until = dt.datetime.combine(until, dt.time(23, 59, 59), start.tzinfo)
        except ValueError:
            until = None
    byday = [x for x in parts.get("BYDAY", "").upper().split(",") if x]
    bymonthday = [int(x) for x in parts.get("BYMONTHDAY", "").split(",") if re.fullmatch(r"-?\d+", x)]
    bymonth = [int(x) for x in parts.get("BYMONTH", "").split(",") if x.isdigit()]
    is_dt = isinstance(start, dt.datetime)
    day0 = start.date() if is_dt else start

    def at(day):
        return dt.datetime.combine(day, start.timetz()).replace(tzinfo=start.tzinfo) if is_dt else day

    def candidates():
        if freq == "DAILY":
            k = 0
            while True:
                day = day0 + dt.timedelta(days=k * interval)
                if day > (window_end.date() if is_dt else window_end): return
                if (not bymonth or day.month in bymonth) and (not byday or WEEKDAYS[day.weekday()] in byday):
                    yield day
                k += 1
        elif freq == "WEEKLY":
            days = [WEEKDAYS.index(d[-2:]) for d in byday if d[-2:] in WEEKDAYS] or [day0.weekday()]
            week_start = WEEKDAYS.index(parts.get("WKST", "MO"))
            week0 = day0 - dt.timedelta(days=(day0.weekday() - week_start) % 7)
            k = 0
            while True:
                week = week0 + dt.timedelta(weeks=k * interval)
                if week > (window_end.date() if is_dt else window_end): return
                for wd in sorted(days, key=lambda d: (d - week_start) % 7):
                    yield week + dt.timedelta(days=(wd - week_start) % 7)
                k += 1
        elif freq in ("MONTHLY", "YEARLY"):
            k = 0
            while True:
                if freq == "MONTHLY":
                    y, m = add_months(day0, k * interval)
                    months = [(y, m)]
                else:
                    y = day0.year + k * interval
                    months = [(y, mo) for mo in (bymonth or [day0.month])]
                for y, m in months:
                    first = dt.date(y, m, 1)
                    if first > (window_end.date() if is_dt else window_end): return
                    days_in = (dt.date(*add_months(first, 1), 1) - first).days
                    if byday:
                        days = nth_weekdays(y, m, byday)
                    elif bymonthday:
                        days = [d if d > 0 else days_in + d + 1 for d in bymonthday]
                    else:
                        days = [day0.day]
                    for d in sorted(set(days)):
                        if 1 <= d <= days_in:
                            yield dt.date(y, m, d)
                k += 1
        else:
            yield day0

    n = 0
    for day in candidates():
        if day < day0:
            continue
        when = at(day)
        if until is not None and when > until:
            return
        if when > window_end or n >= MAX_OCCURRENCES:
            return
        n += 1
        if count is not None and n > count:
            return
        yield when


# -- events --------------------------------------------------------------

def as_local(value, local=None):
    local = local or LOCAL
    if isinstance(value, dt.datetime):
        return value.astimezone(local)
    return dt.datetime.combine(value, dt.time(), local)


def key_of(value):
    return as_local(value).replace(second=0, microsecond=0).isoformat()


def expand(events, calendar, window_start, window_end):
    # Single occurrences moved or cancelled: keyed by UID + original start.
    local_time = lambda value: as_local(value, window_start.tzinfo)
    overrides = {}
    for e in events:
        if e.get("RECURRENCE-ID") is not None and e.get("UID"):
            overrides[(e["UID"], key_of(e["RECURRENCE-ID"]))] = e
    out = []

    def emit(e, start):
        if e.get("STATUS", "").upper() == "CANCELLED" or "DTSTART" not in e:
            return
        all_day = not isinstance(start, dt.datetime)
        length = None
        if e.get("DTEND") is not None:
            length = local_time(e["DTEND"]) - local_time(e["DTSTART"])
        elif e.get("DURATION") is not None:
            length = e["DURATION"]
        if length is None or length.total_seconds() < 0:
            length = dt.timedelta(days=1) if all_day else dt.timedelta(0)
        begin = local_time(start)
        end = begin + length
        if begin >= window_end or (end <= window_start and begin != end) or (begin == end and begin < window_start):
            return
        uid = e.get("UID", "")
        out.append({"id": hashlib.sha1(("%s|%s|%s" % (calendar, uid, begin.isoformat())).encode()).hexdigest()[:16],
                    "title": e.get("SUMMARY", "").strip() or "(no title)",
                    "start": begin.isoformat(), "end": end.isoformat(), "allDay": all_day,
                    "location": " ".join(e.get("LOCATION", "").split()), "calendar": calendar})

    for e in events:
        if "DTSTART" not in e or e.get("RECURRENCE-ID") is not None:
            continue
        excluded = {key_of(x) for x in e["exdates"]}
        horizon = window_end if isinstance(e["DTSTART"], dt.datetime) else window_end.date()
        starts = occurrences(e["DTSTART"], e["RRULE"], horizon) if e.get("RRULE") else [e["DTSTART"]]
        for when in itertools.chain(starts, e.get("rdates", [])):
            k = key_of(when)
            if k in excluded:
                continue
            moved = overrides.pop((e.get("UID"), k), None)
            if moved is not None:
                emit(moved, moved.get("DTSTART", moved.get("RECURRENCE-ID")))
            else:
                emit(e, when)
    # Overrides whose series wasn't matched (or moved into the window).
    for moved in overrides.values():
        emit(moved, moved.get("DTSTART", moved.get("RECURRENCE-ID")))
    return out


