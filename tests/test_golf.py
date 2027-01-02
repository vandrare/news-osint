import datetime as dt
import unittest
from daily_services import DailyServices
from golf_services import GolfServices, leaderboard_rows, tournament

NOW=dt.datetime(2027,1,1,tzinfo=dt.timezone.utc)


def player(n,rank=None,score=None,status='F'):
    return dict(id=str(n),sortOrder=n,athlete={'displayName':'Golfer '+str(n)},score={'displayValue':score if score is not None else '-'+str(20-n)},status={'position':{'displayName':rank or str(n)},'displayThru':'7','type':{'name':'STATUS_FINISH' if status=='F' else 'STATUS_IN_PROGRESS','shortDetail':status}})


def event(id='1',state='post',start='2026-12-10',end='2026-12-13',players=None):
    return dict(id=id,name='Tournament '+id,date=start+'T05:00Z',endDate=end+'T05:00Z',status={'type':{'state':state,'completed':state=='post','description':'Final' if state=='post' else 'In progress' if state=='in' else 'Scheduled'}},competitions=[{'status':{'period':4 if state=='post' else 2},'competitors':players if players is not None else [player(i) for i in range(1,15)]}],courses=[{'name':'Other Course','host':False},{'name':'Host Course','host':True,'address':{'city':'La Quinta','state':'CA'}}])


def schedule(*events):
    return dict(events=[],leagues=[{'calendar':[{'id':e['id'],'label':e['name'],'startDate':e['date'],'endDate':e['endDate']} for e in events]}])


class GolfTests(unittest.TestCase):
    def service(self,loader,stale=False):
        return GolfServices(loader,lambda key,ttl,fn,**kw:(fn(),stale),lambda url:url if url.startswith('https://') else '')

    def test_full_leaderboard_sorts_ranks_preserves_ties_and_includes_withdrawals(self):
        players=[player(i) for i in range(1,15)]
        players[1]=player(2,'T2','0');players[2]=player(3,'T2','3');players[8]=player(9,'9','-1','WD')
        rows=leaderboard_rows(event(players=list(reversed(players))))
        self.assertEqual(rows[0]['name'],'Golfer 1');self.assertEqual(rows[1]['rank'],'T2');self.assertEqual(rows[1]['score'],'E');self.assertEqual(rows[2]['score'],'+3')
        self.assertEqual(len(rows),14);self.assertEqual(rows[-1]['name'],'Golfer 9');self.assertEqual(rows[-1]['thru'],'WD');self.assertIn('Golfer 14',[p['name'] for p in rows])
        self.assertEqual(rows[0]['thru'],'F')

    def test_full_field_retains_unscored_and_cut_entries(self):
        unscored=player(20,rank='—');unscored['score']={}
        cut=player(21,rank='—',status='CUT')
        rows=leaderboard_rows(event(players=[unscored,cut,player(1)]))
        self.assertEqual(rows[0]['rank'],'1');self.assertEqual(rows[1]['score'],'—');self.assertEqual(rows[2]['rank'],'CUT')

    def test_live_round_holes_and_host_course(self):
        value=tournament(event(state='in',players=[player(1,'1','-7','IN')]))
        self.assertEqual(value['leaders'][0]['thru'],'7');self.assertEqual(value['round'],2);self.assertIn('Host Course, La Quinta, CA',value['location'])
        self.assertEqual(value['startDay'],'2026-12-10');self.assertTrue(value['timeTBD'])

    def test_last_tournament_and_upcoming_new_year_dates(self):
        previous=event();upcoming=event('2','pre','2027-01-21','2027-01-24',[])
        def load(url):
            if 'news?' in url:return {'articles':[{'headline':'Golf news','links':{'web':{'href':'https://example.org/golf'}}}]}
            if 'scoreboard' in url:return schedule(upcoming)
            return {'events':[upcoming if '&event=2' in url else previous]}
        result=self.service(load).sports(NOW)
        self.assertEqual(result['current']['id'],'1');self.assertEqual(len(result['current']['leaders']),14)
        self.assertEqual(result['next']['startDay'],'2027-01-21');self.assertEqual(result['next']['endDay'],'2027-01-24');self.assertIn('Host Course',result['next']['location'])
        self.assertEqual(result['headlines'][0]['title'],'Golf news');self.assertFalse(result['stale'])

    def test_previous_year_calendar_when_default_board_is_only_upcoming(self):
        previous=event();upcoming=event('2','pre','2027-01-21','2027-01-24',[]);urls=[]
        def load(url):
            urls.append(url)
            if 'news?' in url:return {'articles':[]}
            if 'scoreboard' in url:return schedule(previous if 'dates=20260601' in url else upcoming)
            return {'events':[previous if '&event=1' in url else upcoming]}
        result=self.service(load).sports(NOW)
        self.assertEqual(result['current']['id'],'1');self.assertTrue(any('dates=20260601' in u for u in urls))

    def test_live_featured_tournament_preferred_over_completed_or_alternate(self):
        live=event('3','in','2027-01-01','2027-01-04');live['primary']=True
        alternate=event('4','in','2027-01-01','2027-01-04');upcoming=event('2','pre','2027-01-08','2027-01-11',[])
        def load(url):
            if 'news?' in url:return {'articles':[]}
            if 'scoreboard' in url:return schedule(upcoming)
            return {'events':[upcoming] if '&event=2' in url else [event(),alternate,live]}
        self.assertEqual(self.service(load).sports(NOW)['current']['id'],'3')

    def test_cancelled_tournament_is_not_selected_as_next(self):
        cancelled=event('2','pre','2027-01-08','2027-01-11',[]);cancelled['status']['type']['description']='Canceled'
        upcoming=event('3','pre','2027-01-21','2027-01-24',[])
        def load(url):
            if 'news?' in url:return {'articles':[]}
            if 'scoreboard' in url:
                data=schedule(cancelled,upcoming);data['events']=[cancelled];return data
            return {'events':[upcoming if '&event=3' in url else event()]}
        self.assertEqual(self.service(load).sports(NOW)['next']['id'],'3')

    def test_cached_data_and_news_failure_are_labeled(self):
        upcoming=event('2','pre','2027-01-21','2027-01-24',[])
        def load(url):
            if 'news?' in url:raise OSError('offline')
            if 'scoreboard' in url:return schedule(upcoming)
            return {'events':[upcoming if '&event=2' in url else event()]}
        result=self.service(load,True).sports(NOW)
        self.assertTrue(result['stale']);self.assertTrue(result['newsStale']);self.assertEqual(len(result['current']['leaders']),14)

    def test_outage_is_distinct_from_empty_results(self):
        def offline(url):raise OSError('offline')
        with self.assertRaises(ValueError):self.service(offline).sports(NOW)
        empty=self.service(lambda url:{'events':[],'leagues':[],'articles':[]}).sports(NOW)
        self.assertIsNone(empty['current']);self.assertIsNone(empty['next'])
        with self.assertRaises(ValueError):self.service(offline).board('../invalid')

    def test_existing_sports_endpoint_routes_pga_to_golf(self):
        from unittest.mock import patch
        with patch.object(GolfServices,'sports',return_value={'league':'pga','label':'PGA Tour'}):
            self.assertEqual(DailyServices(lambda u:b'',lambda *a:None).sports({'league':'pga'})['label'],'PGA Tour')

if __name__=='__main__':unittest.main()
