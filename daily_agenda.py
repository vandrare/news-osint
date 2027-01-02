"""Local, read-only Google iCal connection for Today's Agenda."""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import threading
import time
import urllib.parse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from calendar_ical import parse_calendar, expand

LOCK = threading.RLock()


def calendar_url(value):
    if not isinstance(value, str) or len(value) > 4000 or any(ord(c) < 32 for c in value):
        raise ValueError('Paste a Google Calendar iCal address.')
    value = value.strip().replace('webcal://', 'https://', 1)
    try:
        url = urllib.parse.urlsplit(value)
        valid = url.scheme == 'https' and url.hostname == 'calendar.google.com' and url.port in (None, 443) and not url.username and not url.password and not url.query and not url.fragment and url.path.startswith('/calendar/ical/') and url.path.endswith('.ics')
    except ValueError:
        valid = False
    if not valid:
        raise ValueError('Use the Google Calendar HTTPS iCal address ending in .ics, rather than its sharing or embed link.')
    return value


def timezone(value):
    try:
        if not isinstance(value, str) or len(value) > 100:
            raise ValueError()
        return ZoneInfo(value)
    except (ValueError, ZoneInfoNotFoundError):
        raise ValueError('Choose a valid time zone, such as America/Phoenix.') from None


class Agenda:
    def __init__(self, state, fetch):
        self.root, self.fetch = Path(state) / 'agenda', fetch

    def read(self, name):
        try:
            value = json.loads((self.root / name).read_text())
            return value if isinstance(value, dict) else {}
        except (ValueError, OSError):
            return {}

    def write(self, name, data):
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.root.chmod(0o700)
        path = self.root / name
        temp = path.with_suffix('.tmp')
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, 'w') as file:
            json.dump(data, file)
        temp.replace(path)

    def settings(self):
        config = self.read('settings.json')
        return dict(configured=bool(config.get('url')), label=config.get('label', 'Shared calendar'), timezone=config.get('timezone', ''), revision=hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()[:16])

    def configure(self, data):
        with LOCK:
            config = self.read('settings.json')
            if not isinstance(data.get('url', ''), str):
                raise ValueError('Paste a Google Calendar iCal address.')
            if data.get('remove'):
                config.pop('url', None)
            elif data.get('url', '').strip():
                config['url'] = calendar_url(data['url'])
            label = data.get('label', 'Shared calendar')
            if not isinstance(label, str) or len(label) > 100:
                raise ValueError('Calendar name must be at most 100 characters.')
            config.update(label=label.strip() or 'Shared calendar', timezone=str(timezone(data.get('timezone', 'UTC'))))
            self.write('settings.json', config)
            # A removed or replaced connection must not retain its previous events.
            (self.root / 'feed.json').unlink(missing_ok=True)
            return self.settings()

    def today(self, now=None, days=1):
        if days not in (1, 14):
            raise ValueError("Choose a one-day or fourteen-day agenda.")
        with LOCK:
            config = self.read('settings.json')
            if not config.get('url'):
                return {**self.settings(), 'events': [], 'provider': 'Google Calendar', 'fetchedAt': time.time()}
            zone = timezone(config['timezone'])
            now = (now or dt.datetime.now(dt.timezone.utc)).astimezone(zone)
            start = dt.datetime.combine(now.date(), dt.time(), zone)
            end = dt.datetime.combine(now.date() + dt.timedelta(days=days), dt.time(), zone)
            old = self.read('feed.json')
            fingerprint = hashlib.sha256(config['url'].encode()).hexdigest()
            if old.get('key') != fingerprint:
                old = {}
            stale = False
            if time.time() - old.get('fetchedAt', 0) < 300:
                data = old
            else:
                try:
                    text = self.fetch(config['url']).decode('utf-8-sig', 'replace')
                    if 'BEGIN:VCALENDAR' not in text[:2000].upper():
                        raise ValueError('The calendar address did not return an iCal calendar.')
                    data = dict(key=fingerprint, text=text, fetchedAt=time.time())
                    self.write('feed.json', data)
                except Exception:
                    if not old:
                        raise ValueError('Calendar unavailable. Check its iCal address, access, and connection.') from None
                    data, stale = old, True
            _, records = parse_calendar(data['text'], zone)
            valid, skipped = [], 0
            allowed = {'FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'}
            for record in records[:10000]:
                rule = dict(p.split('=', 1) for p in record.get('RRULE', '').split(';') if '=' in p)
                # Unusual rules are reported, rather than showing fabricated occurrences.
                unsupported = record.get('unsupported') or set(rule) - allowed or rule.get('FREQ', 'DAILY') not in ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY') or rule.get('WKST', 'MO') not in ('MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU')
                unsupported = unsupported or ('BYMONTHDAY' in rule and (rule.get('FREQ') in ('DAILY', 'WEEKLY') or 'BYDAY' in rule)) or ('BYMONTH' in rule and rule.get('FREQ') in ('WEEKLY', 'MONTHLY'))
                unsupported = unsupported or (rule.get('FREQ') == 'YEARLY' and ('BYDAY' in rule or 'BYMONTHDAY' in rule) and 'BYMONTH' not in rule)
                if unsupported:
                    skipped += 1
                else:
                    valid.append(record)
            try:
                events = expand(valid, config['label'], start, end)
            except (ValueError, OverflowError, KeyError, IndexError):
                raise ValueError('Some calendar dates or recurrence rules could not be read. Open Google Calendar to check the full agenda.') from None
            unique = {event['id']: event for event in events}
            events = sorted(unique.values(), key=lambda e: (max(now.date().isoformat(), e['start'][:10]), not e['allDay'], e['start'], e['title']))
            if len(records) > 10000: skipped += len(records) - 10000
            return {**self.settings(), 'date': now.date().isoformat(), 'days': days, 'throughDate': (end.date()-dt.timedelta(days=1)).isoformat(), 'events': events[:100], 'total': len(events), 'stale': stale, 'fetchedAt': data['fetchedAt'], 'provider': 'Google Calendar · iCal', 'notice': f'{skipped} event series use unsupported recurrence rules; check the full calendar.' if skipped else '', 'url': 'https://calendar.google.com/calendar/u/0/r/day/' + now.strftime('%Y/%m/%d')}
