"""Conservative place classification for linked Research Desk subjects."""
import math
import re
import unicodedata

PLACE_TYPES = {'Q6256': 'country', 'Q3624078': 'country', 'Q515': 'city',
               'Q486972': 'city', 'Q56061': 'region', 'Q82794': 'region',
               'Q5107': 'region', 'Q4022': 'feature', 'Q15324': 'feature'}
ZOOMS = {'country': 4, 'region': 5, 'city': 9, 'feature': 6}


def normalized(value):
    return ' '.join(re.findall(r'[^\W_]+', unicodedata.normalize('NFKC', value).casefold()))


def claims(entity, prop):
    return {c.get('mainsnak', {}).get('datavalue', {}).get('value', {}).get('id')
            for c in entity.get('claims', {}).get(prop, []) if c.get('rank') != 'deprecated'} - {None}


def coordinate(entry):
    value = entry.get('coordinates') or {}
    lat, lon = value.get('lat'), value.get('lon')
    return isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and math.isfinite(lat) and math.isfinite(lon) and abs(lat) <= 90 and abs(lon) <= 180


def classify(entries, load_entities):
    candidates = [e for e in entries if coordinate(e) and not e.get('disambiguation') and re.fullmatch(r'Q\d+', e.get('wikidata') or '')][:12]
    if not candidates:
        return []
    entities = load_entities({e['wikidata'] for e in candidates})
    classes = {e['pageid']: claims(entities.get(e['wikidata'], {}), 'P31') for e in candidates}
    graph, visited, types = {}, set(), {}
    for _ in range(5):
        frontier = set()
        for entry in candidates:
            pageid = entry['pageid']
            if pageid in types or 'Q5' in classes[pageid]:
                continue
            pending, seen = set(classes[pageid]), set()
            while pending:
                item = pending.pop()
                if item in seen:
                    continue
                seen.add(item)
                if item in PLACE_TYPES:
                    types[pageid] = PLACE_TYPES[item]
                    break
                if item in graph:
                    pending.update(graph[item] - seen)
                elif item not in visited:
                    frontier.add(item)
        if not frontier:
            break
        chosen = set(sorted(frontier)[:40])
        visited.update(chosen)
        graph.update({qid: claims(entity, 'P279') for qid, entity in load_entities(chosen).items()})
    result = []
    for entry in candidates:
        kind = types.get(entry['pageid'])
        if kind:
            result.append(dict(pageid=entry['pageid'], title=entry['title'], description=entry.get('description', ''),
                               wikidata=entry['wikidata'], lat=entry['coordinates']['lat'], lon=entry['coordinates']['lon'],
                               placeType=kind, zoom=ZOOMS[kind]))
    return result


def resolve(query, entries, direct, load_entities):
    """Only an unambiguous canonical place can move the map automatically."""
    exact = [e for e in entries if normalized(e['title']) == normalized(query)]
    # Wikipedia redirects resolve aliases such as USA without guessing at the first result.
    primary = exact[0] if len(exact) == 1 else direct
    ambiguous = bool(primary and primary.get('disambiguation'))
    qualified = bool(primary and primary.get('pageid') == (direct or {}).get('pageid') and '(' in primary['title'] and normalized(primary['title']) != normalized(query))
    if primary and not ambiguous and not qualified:
        if not coordinate(primary):
            return dict(entries=entries, places=[], place=None, locationStatus='not-place')
        places = classify([primary], load_entities)
        return dict(entries=entries, places=places, place=places[0] if places else None, locationStatus='confirmed' if places else 'not-place')
    query_words = set(normalized(query).split())
    matching = [entry for entry in entries if query_words <= set(normalized(entry['title']).split())]
    places = classify(matching, load_entities)
    return dict(entries=entries, places=places, place=None, locationStatus='ambiguous' if places else 'not-place')
