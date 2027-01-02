import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from daily_services import DailyServices, coordinates, safe_url

class DailyTests(unittest.TestCase):
    def service(self, loader):
        return DailyServices(lambda url: json.dumps(loader(url)), lambda key, ttl, fn, **kw: (fn(), False))

    def test_coordinates_and_urls(self):
        for value in ('nan', 'inf', '91'):
            with self.assertRaises(ValueError): coordinates({'lat':value,'lon':0})
        self.assertEqual(safe_url('javascript:alert(1)'), '')
        self.assertEqual(safe_url('https://user:pass@example.org'), '')
        self.assertEqual(safe_url('https://example.org'), 'https://example.org')

    def test_isobar_defaults_and_no_location(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(Path, 'home', return_value=Path(folder)):
            service=self.service(lambda u: {})
            self.assertIsNone(service.defaults()['location'])
            path=Path(folder)/'.local/state/omarchy/settings/weather.json'
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps({'name':'Phoenix','latitude':33.45,'longitude':-112.07}))
            result=service.defaults()
            self.assertEqual(result['location']['name'],'Phoenix')
            self.assertEqual(result['units'],'imperial')

    def test_weather_units_and_missing_conditions(self):
        urls=[]
        service=self.service(lambda url: urls.append(url) or {'current':{'temperature_2m':70},'timezone':'America/Phoenix'})
        result=service.weather({'lat':33,'lon':-112,'units':'imperial'})
        self.assertIn('temperature_unit=fahrenheit', urls[0])
        self.assertFalse(result['stale'])
        with self.assertRaises(ValueError): self.service(lambda u:{}).weather({'lat':0,'lon':0})

    def test_forecast_cache_allows_the_five_minute_update_interval(self):
        import server
        with tempfile.TemporaryDirectory() as folder, patch.object(server,'STATE',Path(folder)), patch('server.time.time',return_value=1000) as clock:
            with patch.object(server,'fetch',return_value=json.dumps({'current':{'temperature_2m':70}})) as fetch:
                service=DailyServices(server.fetch,server.cached)
                first=service.weather({'lat':33,'lon':-112})
                clock.return_value=1299
                self.assertEqual(service.weather({'lat':33,'lon':-112})['fetchedAt'],first['fetchedAt'])
                self.assertEqual(fetch.call_count,1)
                clock.return_value=1301
                fetch.return_value=json.dumps({'current':{'temperature_2m':72}})
                refreshed=service.weather({'lat':33,'lon':-112})
                self.assertEqual(fetch.call_count,2)
                self.assertEqual(refreshed['current']['temperature_2m'],72)
                self.assertGreater(refreshed['fetchedAt'],first['fetchedAt'])

    def test_sports_partial_failure_and_unsafe_article(self):
        def load(url):
            if '/news?' in url: raise OSError('offline')
            return {'events':[{'id':'1','competitions':[{'competitors':[{'team':{'id':'2','displayName':'Team'},'score':'3'}]}],'status':{'type':{'state':'post','shortDetail':'Final'}}}]}
        result=self.service(load).sports({'league':'nhl','date':'20270101'})
        self.assertEqual(result['games'][0]['teams'][0]['score'],'3')
        self.assertTrue(result['newsStale'])
        self.assertEqual(self.service(lambda u:{}).sports({'league':'mlb'})['games'],[])
        with self.assertRaises(ValueError): self.service(load).sports({'league':'fake'})
        with self.assertRaises(ValueError): self.service(load).sports({'date':'invalid'})

    def test_places_coordinates(self):
        result=self.service(lambda u:{}).places('33.45, -112.07')
        self.assertEqual(result['places'][0]['lat'],33.45)

    def test_team_last_and_next_scores_and_venue(self):
        def event(id, date, state, score, valid=True):
            return {'id':id,'date':date,'competitions':[{'timeValid':valid,'status':{'type':{'state':state,'shortDetail':'Final' if state=='post' else 'Scheduled'}},'venue':{'fullName':'Grand Casino Arena','address':{'city':'Saint Paul','state':'MN'}},'competitors':[{'team':{'id':'30','displayName':'Minnesota Wild'},'score':score}]}]}
        events=[event('old','2020-01-01T00:00Z','post',{'displayValue':'3'}),event('last','2021-01-01T00:00Z','post',{'value':4}),event('next','2099-01-01T00:00Z','pre',None,False),event('later','2099-02-01T00:00Z','pre',None)]
        service=self.service(lambda u:{'team':{'displayName':'Minnesota Wild'},'events':events})
        result=service.team_schedule('nhl','30')
        self.assertEqual(result['last']['id'],'last')
        self.assertEqual(result['last']['teams'][0]['score'],'4')
        self.assertEqual(result['next']['id'],'next')
        self.assertTrue(result['next']['timeTBD'])
        self.assertIn('Saint Paul',result['next']['location'])
        with self.assertRaises(ValueError): service.team_schedule('nhl','../bad')

    def test_sports_limit_and_favorites_first(self):
        def load(url):
            if '/schedule' in url: return {'team':{'displayName':'Selected Team'},'events':[]}
            if '/news?' in url:return {'articles':[]}
            return {'events':[{'id':'1','competitions':[{'competitors':[{'team':{'id':'1','displayName':'Other Team'}}]}]}]}
        service=self.service(load)
        result=service.sports({'league':'nhl','favorites':'30','limit':'1'})
        self.assertEqual(len(result['summaries']),1)
        self.assertEqual(result['summaries'][0]['id'],'30')
        self.assertTrue(result['summaries'][0]['favorite'])
        for limit in ('0','5','bad'):
            with self.assertRaises(ValueError):service.sports({'limit':limit})
        with self.assertRaises(ValueError):service.sports({'favorites':'../bad'})

    def test_nfl_box_score_keeps_correct_totals_and_overtime(self):
        teams=[{'id':'1','score':'30','linescores':[{'displayValue':str(v)} for v in [0,17,7,6,0]]}, {'id':'2','winner':True,'score':'37','linescores':[{'displayValue':str(v)} for v in [7,10,6,7,7]]}]
        box=DailyServices.box_score({'header':{'competitions':[{'competitors':teams}]}},'nfl')
        self.assertEqual(box['columns'],['1','2','3','4','OT','T'])
        self.assertEqual(box['rows'][0]['cells'],['0','17','7','6','0','30'])
        self.assertTrue(box['rows'][1]['winner'])

    def test_nhl_box_score_missing_values_and_shootout(self):
        raw={'header':{'competitions':[{'status':{'type':{'shortDetail':'Final/SO'}},'competitors':[{'id':'1','score':'4','linescores':[{'displayValue':str(v)} for v in [1,1,1,0,1]]},{'id':'2','score':'3','linescores':[{'displayValue':'1'}]}]}]}}
        box=DailyServices.box_score(raw,'nhl')
        self.assertEqual(box['columns'],['1','2','3','OT','SO','T'])
        self.assertIsNone(box['rows'][1]['cells'][1])
        self.assertEqual(box['rows'][0]['cells'][-1],'4')
        raw['header']['competitions'][0]['competitors'][0]['linescores']=[]
        self.assertEqual(DailyServices.box_score(raw,'nhl')['columns'],['1','2','3','T'])

    def test_baseball_box_score_runs_hits_errors(self):
        raw={'header':{'competitions':[{'competitors':[{'id':'1','score':'4','hits':6,'errors':0},{'id':'2','score':'6','hits':10}]}]}}
        box=DailyServices.box_score(raw,'mlb')
        self.assertEqual(box['columns'],['R','H','E'])
        self.assertEqual(box['rows'][0]['cells'],['4','6','0'])
        self.assertEqual(box['rows'][1]['cells'],['6','10',None])

    def test_box_score_failure_retains_reported_score(self):
        def fail(url):raise OSError('offline')
        result=self.service(fail).add_box_score({'id':'123','state':'post','teams':[{'score':'30'}]},'nfl')
        self.assertTrue(result['boxUnavailable'])
        self.assertEqual(result['teams'][0]['score'],'30')

    def test_alerts_filter_expired_tests_and_cancellations_and_sort_severity(self):
        def alert(event, severity='Moderate', **extra):
            return {'properties':{'event':event,'status':'Actual','severity':severity,'expires':'2099-01-01T00:00:00Z',**extra}}
        features=[alert('Advisory'),alert('Warning','Severe',instruction='Stay indoors.'),alert('Expired',expires='2000-01-01T00:00:00Z'),alert('Test',status='Test'),alert('Canceled',messageType='Cancel')]
        result=self.service(lambda u:{'features':features}).alerts({'lat':33.45,'lon':-112.07})
        self.assertEqual([a['event'] for a in result['alerts']],['Warning','Advisory'])
        self.assertEqual(result['alerts'][0]['instruction'],'Stay indoors.')
        self.assertTrue(result['supported'])

    def test_alerts_outside_coverage_and_invalid_response(self):
        def fail(url):raise AssertionError('No request outside coverage')
        self.assertFalse(self.service(fail).alerts({'lat':51.5,'lon':-.1})['supported'])
        self.assertEqual(self.service(lambda u:{'features':[]}).alerts({'lat':33,'lon':-112})['alerts'],[])
        with self.assertRaises(ValueError):self.service(lambda u:{}).alerts({'lat':33,'lon':-112})

    def test_cached_alerts_are_marked_and_expired_entries_removed(self):
        service=DailyServices(lambda u:b'',lambda key,ttl,fn,**kw:({'fetchedAt':123,'features':[{'properties':{'status':'Actual','expires':'2000-01-01T00:00:00Z'}}]},True))
        result=service.alerts({'lat':33,'lon':-112})
        self.assertTrue(result['stale'])
        self.assertEqual(result['fetchedAt'],123)
        self.assertEqual(result['alerts'],[])
