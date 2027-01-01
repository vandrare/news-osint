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

    def test_radar_station_validation(self):
        result=self.service(lambda u:{'properties':{'radarStation':'KIWA'}}).radar({'lat':33,'lon':-112})
        self.assertTrue(result['url'].endswith('KIWA_loop.gif'))
        with self.assertRaises(ValueError): self.service(lambda u:{'properties':{'radarStation':'../x'}}).radar({'lat':0,'lon':0})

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
