"""Public, cached weather and sports adapters for The Daily."""
import concurrent.futures
import datetime as dt
import json
import math
from pathlib import Path
import re
import time
import urllib.parse

LEAGUES = {'nhl': ('hockey', 'NHL'), 'nfl': ('football', 'NFL'), 'mlb': ('baseball', 'MLB')}


def coordinates(params):
    try:
        lat, lon = float(params['lat']), float(params['lon'])
    except (KeyError, TypeError, ValueError):
        raise ValueError('Choose a weather location in Settings → Weather.') from None
    if not math.isfinite(lat) or not math.isfinite(lon) or not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise ValueError('Invalid weather coordinates.')
    return lat, lon


def safe_url(value):
    if not isinstance(value, str):
        return ''
    try:
        parsed = urllib.parse.urlsplit(value)
        return value if parsed.scheme in ('http', 'https') and parsed.hostname and not parsed.username and not parsed.password else ''
    except ValueError:
        return ''


class DailyServices:
    def __init__(self, fetch, cache):
        self.fetch, self.cache = fetch, cache

    def read_json(self, url):
        return json.loads(self.fetch(url))

    def defaults(self):
        home = Path.home()
        location = None
        # Read only the weather plugin's location; do not change its settings.
        for path in [home / '.local/state/omarchy/settings/weather.json', home / '.cache/omarchy/isobar/forecast.json']:
            try:
                value = json.loads(path.read_text())
                candidate = value.get('location', value)
                if 'latitude' in candidate and 'longitude' in candidate:
                    lat, lon = coordinates({'lat': candidate['latitude'], 'lon': candidate['longitude']})
                    location = dict(name=str(candidate.get('name') or candidate.get('place') or 'Home')[:180], lat=lat, lon=lon)
                elif value.get('key'):
                    lat, lon = coordinates(dict(zip(('lat', 'lon'), value['key'].split(','))))
                    location = dict(name=str(value.get('place') or 'Home')[:180], lat=lat, lon=lon)
                if location:
                    break
            except (OSError, ValueError, TypeError, AttributeError):
                pass
        unit = 'imperial' if location and -170 <= location['lon'] <= -60 and 18 <= location['lat'] <= 72 else 'metric'
        try:
            settings = json.loads((home / '.config/omarchy/shell.json').read_text())
            def find(value):
                if isinstance(value, dict):
                    if value.get('id') == 'atsokolas.isobar':
                        return value
                    for child in value.values():
                        result = find(child)
                        if result:
                            return result
                elif isinstance(value, list):
                    for child in value:
                        result = find(child)
                        if result:
                            return result
                return None
            configured = find(settings) or {}
            if configured.get('unit') in ('metric', 'imperial'):
                unit = configured['unit']
        except (OSError, ValueError):
            pass
        return {'location': location, 'units': unit, 'importedFrom': 'Isobar' if location else None}

    def places(self, query):
        query = query.strip()
        if not query or len(query) > 180:
            raise ValueError('Enter a city or latitude, longitude.')
        if re.fullmatch(r'[\d+.\-\s]+,[\d+.\-\s]+', query):
            lat, lon = coordinates(dict(zip(('lat', 'lon'), query.split(','))))
            return {'places': [dict(name=f'{lat:g}, {lon:g}', lat=lat, lon=lon)]}
        def lookup():
            data = self.read_json('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': query, 'count': 6, 'language': 'en', 'format': 'json'}))
            return [dict(name=', '.join(dict.fromkeys(str(v) for v in [p.get('name'), p.get('admin1'), p.get('country')] if v)), lat=p['latitude'], lon=p['longitude']) for p in data.get('results', [])[:6]]
        return {'places': self.cache('daily:places:' + query.casefold(), 86400, lookup)[0]}

    def weather(self, params):
        lat, lon = coordinates(params)
        units = params.get('units', 'metric')
        if units not in ('metric', 'imperial'):
            raise ValueError('Choose metric or imperial weather units.')
        def lookup():
            fields = dict(latitude=lat, longitude=lon, timezone='auto', forecast_days=5,
                          current='temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
                          hourly='temperature_2m,precipitation_probability,weather_code',
                          daily='weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset')
            if units == 'imperial':
                fields.update(temperature_unit='fahrenheit', wind_speed_unit='mph', precipitation_unit='inch')
            raw = self.read_json('https://api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(fields))
            if not isinstance(raw.get('current'), dict):
                raise ValueError('The forecast provider returned no current conditions.')
            return {'current': raw['current'], 'daily': raw.get('daily', {}), 'hourly': raw.get('hourly', {}),
                    'timezone': raw.get('timezone'), 'fetchedAt': time.time(), 'units': units}
        value, stale = self.cache(f'daily:weather:{lat:.4f},{lon:.4f}:{units}', 600, lookup, stale=True)
        return {**value, 'stale': stale, 'provider': 'Open-Meteo'}

    def alerts(self, params):
        lat, lon = coordinates(params)
        # Same NWS coverage regions as Isobar; forecasts still work worldwide.
        covered = any(south <= lat <= north and west <= lon <= east for south, north, west, east in
                      [(24, 50, -125, -66), (51, 72, -180, -129), (18, 23, -161, -154), (17.5, 18.6, -67.5, -65)])
        if not covered:
            return dict(supported=False, alerts=[], provider='National Weather Service', fetchedAt=time.time(), stale=False)
        def lookup():
            raw = self.read_json('https://api.weather.gov/alerts/active?' + urllib.parse.urlencode({'point': f'{lat:.4f},{lon:.4f}'}))
            if not isinstance(raw.get('features'), list):
                raise ValueError('The alert provider returned an invalid response.')
            return dict(features=raw['features'], fetchedAt=time.time())
        data, stale = self.cache(f'daily:alerts:{lat:.4f},{lon:.4f}', 300, lookup, stale=True)
        alerts = []
        for feature in data['features']:
            item = feature.get('properties') or {}
            if item.get('status') != 'Actual' or item.get('messageType') == 'Cancel':
                continue
            ends = item.get('ends') or item.get('expires')
            try:
                if ends and dt.datetime.fromisoformat(ends.replace('Z', '+00:00')).timestamp() <= time.time():
                    continue
            except (ValueError, TypeError):
                ends = None
            alerts.append(dict(event=str(item.get('event') or 'Weather alert')[:120],
                               headline=str(item.get('headline') or '')[:500], severity=str(item.get('severity') or 'Unknown')[:30],
                               description=str(item.get('description') or '')[:10000], instruction=str(item.get('instruction') or '')[:6000],
                               area=str(item.get('areaDesc') or '')[:1500], ends=ends))
        rank = {'Extreme': 0, 'Severe': 1, 'Moderate': 2, 'Minor': 3}
        alerts.sort(key=lambda a: rank.get(a['severity'], 4))
        return dict(supported=True, alerts=alerts[:20], provider='National Weather Service', fetchedAt=data['fetchedAt'], stale=stale,
                    url=f'https://forecast.weather.gov/MapClick.php?lat={lat}&lon={lon}')

    def history(self, params):
        try:
            day = dt.date.fromisoformat(params.get('date', ''))
        except (ValueError, TypeError):
            raise ValueError('Choose a valid calendar date.') from None
        def lookup():
            raw = self.read_json(f'https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/{day:%m/%d}')
            entries = []
            for record in raw.get('selected', [])[:8]:
                pages = record.get('pages') or []
                page = next((p for p in pages if safe_url(p.get('content_urls', {}).get('desktop', {}).get('page', ''))), {})
                entries.append(dict(year=str(record.get('year', '')), text=str(record.get('text', ''))[:1400], url=page.get('content_urls', {}).get('desktop', {}).get('page', ''), title=page.get('title', '')))
            return dict(entries=entries, fetchedAt=time.time())
        value, stale = self.cache(f'daily:history:{day:%m-%d}', 86400, lookup, stale=True)
        return {**value, 'date': day.isoformat(), 'stale': stale, 'provider': 'Wikipedia', 'url': 'https://en.wikipedia.org/wiki/' + day.strftime('%B_') + str(day.day)}

    def league(self, name):
        if name not in LEAGUES:
            raise ValueError('Choose NHL, NFL, or MLB.')
        return LEAGUES[name]

    @staticmethod
    def game(event, league):
        competition = (event.get('competitions') or [{}])[0]
        status = competition.get('status') or event.get('status', {})
        teams = []
        for competitor in competition.get('competitors', [])[:2]:
            team = competitor.get('team', {})
            score = competitor.get('score', '')
            if isinstance(score, dict):
                score = score.get('displayValue', score.get('value', ''))
            teams.append(dict(id=str(team.get('id', '')), name=team.get('displayName', 'Team'),
                              score=str(score), homeAway=competitor.get('homeAway', '')))
        venue = competition.get('venue', {})
        address = venue.get('address', {})
        location = ', '.join(str(x) for x in [venue.get('fullName'), address.get('city'), address.get('state')] if x)
        return dict(id=str(event.get('id', '')), date=event.get('date', ''), teams=teams,
                    state=status.get('type', {}).get('state', 'pre'),
                    status=status.get('type', {}).get('shortDetail', ''),
                    timeTBD=not competition.get('timeValid', event.get('timeValid', True)),
                    location=location, url=next((safe_url(x.get('href')) for x in event.get('links', []) if safe_url(x.get('href'))),
                                              f'https://www.espn.com/{league}/scoreboard'))

    @staticmethod
    def box_score(raw, league):
        competition = (raw.get('header', {}).get('competitions') or [{}])[0]
        competitors = competition.get('competitors', [])[:2]
        if not competitors:
            raise ValueError('Box score unavailable.')
        def value(x):
            if isinstance(x, dict):
                x = x.get('displayValue', x.get('value'))
            return None if x is None or x == '' else str(x)
        regulation = 3 if league == 'nhl' else 4
        count = max([regulation] + [len(t.get('linescores', [])) for t in competitors])
        status = competition.get('status', {}).get('type', {})
        shootout = 'shootout' in str(status).lower() or '/so' in str(status).lower()
        columns = ['R', 'H', 'E'] if league == 'mlb' else [str(i + 1) if i < regulation else ('SO' if shootout and i == count - 1 and i > regulation else 'OT' if i == regulation else str(i - regulation + 1) + 'OT') for i in range(count)] + ['T']
        rows = []
        for team in competitors:
            total = value(team.get('score'))
            if league == 'mlb':
                cells = [total, value(team.get('hits')), value(team.get('errors'))]
            else:
                lines = team.get('linescores', [])
                cells = [value(lines[i]) if i < len(lines) else None for i in range(count)] + [total]
            rows.append(dict(id=str(team.get('id', team.get('team', {}).get('id', ''))), cells=cells, winner=bool(team.get('winner'))))
        return dict(columns=columns, rows=rows, fetchedAt=time.time())

    def add_box_score(self, game, league):
        if not game or not re.fullmatch(r'\d{1,15}', game.get('id', '')):
            return game
        sport, _ = self.league(league)
        def lookup():
            raw = self.read_json(f'https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/summary?event={game["id"]}')
            return self.box_score(raw, league)
        try:
            box, stale = self.cache(f'daily:box:v1:{league}:{game["id"]}', 86400 if game['state'] == 'post' else 60, lookup, stale=True)
            return {**game, 'box': {**box, 'stale': stale}}
        except Exception:
            return {**game, 'boxUnavailable': True}

    def team_schedule(self, league, team):
        sport, _ = self.league(league)
        if not re.fullmatch(r'\d{1,8}', team):
            raise ValueError('Invalid team identifier.')
        base = f'https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/teams/{team}/schedule'
        def lookup():
            raw = self.read_json(base)
            events = raw.get('events', [])
            season = raw.get('season', {}).get('year')
            # Include playoff games, which are separate in ESPN's team schedules.
            if isinstance(season, int):
                try:
                    events += self.read_json(base + f'?season={season}&seasontype=3').get('events', [])
                except Exception:
                    pass
            # At season boundaries the default response can contain only next season.
            normalized = [self.game(e, league) for e in events]
            if isinstance(season, int):
                years = []
                if not any(g['state'] == 'post' for g in normalized):
                    event_years = [int(g['date'][:4]) for g in normalized if re.match(r'^\d{4}-', g['date'])]
                    years.append(max(season - 1, min(event_years) - 1) if event_years else season - 1)
                if not any(g['state'] == 'pre' and g['date'][:10] >= dt.date.today().isoformat() for g in normalized):
                    years.append(season + 1)
                for year in years:
                    try:
                        events += self.read_json(base + f'?season={year}&seasontype=2').get('events', [])
                    except Exception:
                        pass
            return dict(name=raw.get('team', {}).get('displayName', 'Team'),
                        games=list({str(e.get('id')): self.game(e, league) for e in events}.values()), fetchedAt=time.time())
        data, stale = self.cache(f'daily:team-schedule:v2:{league}:{team}', 300, lookup, stale=True)
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        completed = sorted((g for g in data['games'] if g['state'] == 'post'), key=lambda g: g['date'])
        upcoming = sorted((g for g in data['games'] if g['state'] == 'pre' and g['date'] >= now and not any(x in g['status'].lower() for x in ('postponed', 'canceled', 'cancelled'))), key=lambda g: g['date'])
        live = next((g for g in data['games'] if g['state'] == 'in'), None)
        return dict(id=team, name=data['name'], last=self.add_box_score(completed[-1], league) if completed else None,
                    next=upcoming[0] if upcoming else None, live=self.add_box_score(live, league), stale=stale, fetchedAt=data['fetchedAt'])

    def sports(self, params):
        league = params.get('league', 'nhl')
        if league == 'pga':
            from golf_services import GolfServices
            return GolfServices(self.read_json, self.cache, safe_url).sports()
        sport, label = self.league(league)
        try:
            limit = int(params.get('limit', 2))
        except (TypeError, ValueError):
            raise ValueError('Choose a sports limit from 1 to 4.') from None
        if not 1 <= limit <= 4:
            raise ValueError('Choose a sports limit from 1 to 4.')
        favorites = list(dict.fromkeys(filter(None, params.get('favorites', '').split(','))))
        if len(favorites) > 40 or any(not re.fullmatch(r'\d{1,8}', t) for t in favorites):
            raise ValueError('Invalid favorite teams.')
        date = params.get('date') or dt.datetime.now().astimezone().strftime('%Y%m%d')
        try:
            dt.datetime.strptime(date, '%Y%m%d')
        except (ValueError, TypeError):
            raise ValueError('Invalid scoreboard date.') from None
        base = f'https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/'
        # NFL's current week is more useful than an empty weekday scoreboard.
        query = '' if league == 'nfl' else '?' + urllib.parse.urlencode({'dates': date, 'limit': 40})
        def scores():
            raw = self.read_json(base + 'scoreboard' + query)
            games = []
            for event in raw.get('events', [])[:40]:
                competition = (event.get('competitions') or [{}])[0]
                teams = []
                for team in competition.get('competitors', [])[:2]:
                    info = team.get('team', {})
                    teams.append(dict(id=str(info.get('id', '')), name=info.get('displayName', 'Team'), abbreviation=info.get('abbreviation', ''), score=team.get('score', ''), homeAway=team.get('homeAway', '')))
                status = event.get('status', {})
                games.append(dict(id=str(event.get('id', '')), date=event.get('date', ''), name=event.get('name', ''), teams=teams,
                                  state=status.get('type', {}).get('state', 'pre'), status=status.get('type', {}).get('shortDetail', ''),
                                  url=next((safe_url(link.get('href')) for link in event.get('links', []) if safe_url(link.get('href'))), f'https://www.espn.com/{league}/scoreboard')))
            return {'games': games, 'fetchedAt': time.time()}
        board, stale = self.cache(f'daily:scores:{league}:{date}', 60, scores, stale=True)
        headlines, news_stale = [], False
        try:
            def news():
                raw = self.read_json(base + 'news?limit=5')
                return [dict(title=n.get('headline', ''), url=safe_url(n.get('links', {}).get('web', {}).get('href', '')), published=n.get('published', '')) for n in raw.get('articles', [])[:5]]
            headlines, news_stale = self.cache(f'daily:sports-news:{league}', 900, news, stale=True)
        except Exception:
            news_stale = True
        chosen = list(favorites)
        for game in board['games']:
            for team in game['teams']:
                if team['id'] and team['id'] not in chosen:
                    chosen.append(team['id'])
        if not chosen:
            try:
                chosen = [t['id'] for t in self.teams({'league': league})['teams'][:limit]]
            except Exception:
                pass
        def summary(team):
            try:
                return {**self.team_schedule(league, team), 'favorite': team in favorites}
            except Exception:
                name = next((t['name'] for g in board['games'] for t in g['teams'] if t['id'] == team), 'Team ' + team)
                return dict(id=team, name=name, favorite=team in favorites, error='Team schedule unavailable. Refresh to retry.')
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            summaries = list(pool.map(summary, chosen[:limit]))
        return {**board, 'league': league, 'label': label, 'date': date, 'summaries': summaries, 'stale': stale, 'headlines': headlines, 'newsStale': news_stale, 'provider': 'ESPN'}

    def teams(self, params):
        league = params.get('league', 'nhl')
        sport, _ = self.league(league)
        def lookup():
            data = self.read_json(f'https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/teams?limit=100')
            values = data.get('sports', [{}])[0].get('leagues', [{}])[0].get('teams', [])
            return sorted([dict(id=str(x['team']['id']), name=x['team']['displayName']) for x in values[:40]], key=lambda x: x['name'])
        teams, stale = self.cache(f'daily:teams:{league}', 604800, lookup, stale=True)
        return {'teams': teams, 'stale': stale}
