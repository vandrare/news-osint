"""Cached public ESPN PGA leaderboard and upcoming-tournament adapter."""
import datetime as dt
import re
import time

SITE = 'https://site.api.espn.com/apis/site/v2/sports/golf/'


def date_only(value):
    try:
        return dt.date.fromisoformat(str(value)[:10]).isoformat()
    except ValueError:
        return ''


def event_state(event):
    competition = (event.get('competitions') or [{}])[0]
    status = event.get('status') or competition.get('status', {})
    kind = status.get('type', {})
    if any(word in str(kind).lower() for word in ('cancel', 'postpon')):
        return 'unavailable'
    return 'post' if kind.get('completed') else kind.get('state', 'pre')


def score_text(value):
    if isinstance(value, dict):
        value = value.get('displayValue')
    if value is None or value == '':
        return None
    text = str(value)
    return 'E' if text == '0' else '+' + text if re.fullmatch(r'[1-9]\d*', text) else text


def leaderboard_rows(event):
    competition = (event.get('competitions') or [{}])[0]
    rows = []
    for player in competition.get('competitors', [])[:500]:
        status = player.get('status') or {}
        kind = status.get('type', {})
        abbreviation = kind.get('shortDetail') or status.get('displayValue', '')
        inactive = abbreviation.upper() in ('CUT', 'MC', 'MDF', 'WD', 'DQ', 'RET', 'DNS', 'DSQ')
        position = status.get('position') or player.get('position') or {}
        rank = str(position.get('displayName') or position.get('displayValue') or '')
        rank_number = re.match(r'^T?(\d+)$', rank)
        rank_number = int(rank_number[1]) if rank_number else None
        try:
            order = int(player.get('sortOrder', player.get('order', 9999)))
        except (TypeError, ValueError):
            order = 9999
        score = score_text(player.get('score'))
        if inactive:
            rank, rank_number = abbreviation.upper(), None
        athlete = player.get('athlete') or player.get('team') or {}
        if not athlete.get('displayName') and not athlete.get('fullName'):
            continue
        finished = kind.get('name') in ('STATUS_FINISH', 'STATUS_FINISHED') or event_state(event) == 'post'
        thru = abbreviation.upper() if inactive else 'F' if finished else status.get('displayThru', status.get('thru'))
        rows.append(dict(id=str(player.get('id', '')), name=athlete.get('displayName') or athlete['fullName'],
                         rank=rank or '—', score=score or '—', thru=str(thru) if thru is not None else '—',
                         order=order, rankNumber=rank_number))
    rows.sort(key=lambda p: (p['rankNumber'] is None, p['rankNumber'] if p['rankNumber'] is not None else p['order'], p['order']))
    return [{k: v for k, v in row.items() if k not in ('order', 'rankNumber')} for row in rows]


def tournament(event):
    competition = (event.get('competitions') or [{}])[0]
    kind = (competition.get('status') or event.get('status', {})).get('type', {})
    courses = event.get('courses') or []
    host = next((c for c in courses if c.get('host')), courses[0] if courses else competition.get('venue') or {})
    address = host.get('address') or {}
    location = ', '.join(str(x) for x in [host.get('name') or host.get('fullName'), address.get('city'), address.get('state'), address.get('country')] if x)
    identifier = str(event.get('id', ''))
    return dict(id=identifier, name=event.get('name') or event.get('label') or 'PGA Tour tournament',
                startDay=date_only(event.get('date') or event.get('startDate')),
                endDay=date_only(event.get('endDate') or event.get('date') or event.get('startDate')),
                state=event_state(event), status=kind.get('shortDetail') or kind.get('description') or '',
                round=competition.get('status', {}).get('period'), primary=bool(event.get('primary')),
                location=location, timeTBD=not bool(event.get('timeValid')), startAt=event.get('date'),
                leaders=leaderboard_rows(event), leaderboardComplete=len(competition.get('competitors', []))<=500, url='https://www.espn.com/golf/leaderboard?tournamentId='+identifier)


class GolfServices:
    def __init__(self, read_json, cache, safe_url):
        self.read_json, self.cache, self.safe_url = read_json, cache, safe_url

    def board(self, identifier=None, ttl=60):
        if identifier and not re.fullmatch(r'\d{1,15}', str(identifier)):
            raise ValueError('Invalid PGA tournament identifier.')
        def lookup():
            raw = self.read_json(SITE+'leaderboard?league=pga'+('&event='+identifier if identifier else ''))
            if not isinstance(raw.get('events'), list):
                raise ValueError('PGA leaderboard unavailable.')
            return dict(events=[tournament(e) for e in raw['events'][:12]], fetchedAt=time.time())
        return self.cache('daily:pga-board:v2:'+(identifier or 'current'), ttl, lookup, stale=True)

    def schedule(self, year=None):
        def lookup():
            raw = self.read_json(SITE+'pga/scoreboard'+(f'?dates={year}0601' if year else ''))
            if not isinstance(raw.get('events'), list):
                raise ValueError('PGA schedule unavailable.')
            calendar = [tournament({**item, 'date':item.get('startDate')}) for league in raw.get('leagues', []) for item in league.get('calendar', []) if isinstance(item, dict)]
            return dict(calendar=calendar, events=[tournament(e) for e in raw['events'][:12]], fetchedAt=time.time())
        return self.cache('daily:pga-schedule:v2:'+str(year or 'current'), 21600 if year else 300, lookup, stale=True)

    def sports(self, now=None):
        today = (now or dt.datetime.now().astimezone()).date().isoformat()
        notice, stale, times = [], False, []
        try:
            board, old = self.board();stale |= old;times.append(board['fetchedAt'])
        except Exception:
            board = {'events': []};notice.append('Live leaderboard unavailable.')
        try:
            schedule, old = self.schedule();stale |= old;times.append(schedule['fetchedAt'])
        except Exception:
            schedule = {'events': [], 'calendar': []};notice.append('Tournament schedule unavailable.')
        events = list(board['events'])
        known = {e['id'] for e in events}
        events += [e for e in schedule['events'] if e['id'] not in known]
        live = [e for e in events if e['state'] == 'in']
        completed = [e for e in events if e['state'] == 'post' and e['startDay'] <= today]
        current = sorted(live, key=lambda e: (not e['primary'], e['startDay']))[0] if live else max(completed, key=lambda e:e['endDay'], default=None)
        calendar = schedule['calendar']
        if current is None:
            past = [e for e in calendar if e['endDay'] and e['endDay'] < today]
            if not past:
                try:
                    previous, old = self.schedule(int(today[:4])-1);stale |= old;times.append(previous['fetchedAt'])
                    past = [e for e in previous['calendar'] if e['endDay'] and e['endDay'] < today]
                except Exception:
                    pass
            for candidate in sorted(past, key=lambda e:e['endDay'], reverse=True)[:3]:
                try:
                    detail, old = self.board(candidate['id'], 86400);stale |= old;times.append(detail['fetchedAt'])
                    current = next((e for e in detail['events'] if e['id'] == candidate['id'] and e['state'] in ('in','post')), None)
                    if current:break
                except Exception:
                    continue
        excluded = {e['id'] for e in events if e['state'] in ('post','in','unavailable')}
        future = [e for e in calendar+events if e['id'] not in excluded and e['startDay'] and e['startDay'] >= today and e['id'] != (current or {}).get('id') and e['state'] not in ('post','in','unavailable')]
        if not future:
            try:
                following, old = self.schedule(int(today[:4])+1);stale |= old;times.append(following['fetchedAt'])
                future = [e for e in following['calendar'] if e['startDay'] >= today]
            except Exception:
                pass
        next_event = None
        seen = set()
        for candidate in sorted(future, key=lambda e:e['startDay']):
            if candidate['id'] in seen:continue
            seen.add(candidate['id'])
            if len(seen) > 3:break
            try:
                detail, old = self.board(candidate['id'], 3600);stale |= old;times.append(detail['fetchedAt'])
                next_event = next((e for e in detail['events'] if e['id'] == candidate['id']), candidate)
                if next_event['state'] in ('post','in','unavailable'):
                    next_event = None
                    continue
            except Exception:
                next_event = {**candidate, 'detailsUnavailable': True}
            break
        headlines, news_stale = [], False
        try:
            def news():
                raw = self.read_json(SITE+'pga/news?limit=5')
                return [dict(title=n.get('headline',''), url=self.safe_url(n.get('links',{}).get('web',{}).get('href',''))) for n in raw.get('articles',[])[:5]]
            headlines, news_stale = self.cache('daily:sports-news:pga', 900, news, stale=True)
        except Exception:
            news_stale = True
        if not current and not times:
            raise ValueError('PGA Tour results and schedule are unavailable. Refresh to retry.')
        return dict(league='pga', label='PGA Tour', current=current, next=next_event, headlines=headlines,
                    newsStale=news_stale, notice=' '.join(notice), stale=stale, fetchedAt=min(times) if times else time.time(), provider='ESPN')
