import datetime as dt
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from daily_agenda import Agenda, calendar_url
from daily_services import DailyServices

URL='https://calendar.google.com/calendar/ical/example%40group.calendar.google.com/private-secret/basic.ics'
NOW=dt.datetime(2027,1,1,17,tzinfo=dt.timezone.utc)

def ics(*events):
    return ('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+''.join('BEGIN:VEVENT\r\n'+e+'\r\nEND:VEVENT\r\n' for e in events)+'END:VCALENDAR\r\n').encode()

class AgendaTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.addCleanup(self.folder.cleanup)
        self.payload=ics('UID:1\r\nDTSTART;TZID=America/Phoenix:20270101T090000\r\nDTEND;TZID=America/Phoenix:20270101T100000\r\nSUMMARY:Morning planning')
        self.calls=[]
        def fetch(url):self.calls.append(url);return self.payload
        self.service=Agenda(self.folder.name,fetch)
        self.service.configure({'url':URL,'label':'Family','timezone':'America/Phoenix'})

    def test_settings_hide_private_link_and_files_are_private(self):
        settings=self.service.settings();self.assertTrue(settings['configured']);self.assertNotIn('secret',json.dumps(settings));self.assertNotIn('url',settings)
        self.assertEqual((Path(self.folder.name)/'agenda/settings.json').stat().st_mode&0o777,0o600)
        self.assertEqual(self.service.today(NOW)['events'][0]['title'],'Morning planning')
        self.assertEqual((Path(self.folder.name)/'agenda/feed.json').stat().st_mode&0o777,0o600)
        self.service.today(NOW);self.assertEqual(len(self.calls),1)
        for value in ['http://calendar.google.com/calendar/ical/a/basic.ics','https://calendar.google.com.evil.test/calendar/ical/a/basic.ics','https://calendar.google.com/calendar/u/0','https://user:password@calendar.google.com/calendar/ical/a/basic.ics']:
            with self.assertRaises(ValueError):calendar_url(value)

    def test_all_day_exclusive_end_and_local_day_boundaries(self):
        self.payload=ics('UID:all\r\nDTSTART;VALUE=DATE:20270101\r\nDTEND;VALUE=DATE:20270102\r\nSUMMARY:Holiday','UID:old\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:Yesterday','UID:late\r\nDTSTART:20270102T063000Z\r\nSUMMARY:Late local event','UID:tomorrow\r\nDTSTART:20270102T070000Z\r\nSUMMARY:Tomorrow')
        result=self.service.today(NOW)
        self.assertEqual(result['date'],'2027-01-01');self.assertEqual([e['title'] for e in result['events']],['Holiday','Late local event'])
        self.assertTrue(result['events'][0]['allDay'])

    def test_recurring_exclusion_moved_and_cancelled_occurrences(self):
        self.payload=ics('UID:weekly\r\nDTSTART;TZID=America/Phoenix:20261225T090000\r\nRRULE:FREQ=WEEKLY;BYDAY=FR\r\nSUMMARY:Weekly meeting','UID:weekly\r\nRECURRENCE-ID;TZID=America/Phoenix:20270101T090000\r\nDTSTART;TZID=America/Phoenix:20270101T110000\r\nSUMMARY:Moved meeting','UID:skip\r\nDTSTART:20261231T170000Z\r\nRRULE:FREQ=DAILY\r\nEXDATE:20270101T170000Z\r\nSUMMARY:Excluded','UID:cancel\r\nDTSTART:20261231T170000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Cancelled','UID:cancel\r\nRECURRENCE-ID:20270101T170000Z\r\nDTSTART:20270101T170000Z\r\nSTATUS:CANCELLED')
        events=self.service.today(NOW)['events'];self.assertEqual([e['title'] for e in events],['Moved meeting']);self.assertIn('T11:00',events[0]['start'])

    def test_sunday_start_biweekly_rule(self):
        self.payload=ics('UID:week\r\nDTSTART:20261220T170000Z\r\nRRULE:FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,MO\r\nSUMMARY:Biweekly meeting')
        result=self.service.today(dt.datetime(2026,12,21,17,tzinfo=dt.timezone.utc))
        self.assertEqual([e['title'] for e in result['events']],['Biweekly meeting']);self.assertFalse(result['notice'])

    def test_added_dates_and_cancellation_without_start(self):
        self.payload=ics('UID:extra\r\nDTSTART:20261230T170000Z\r\nRDATE:20270101T170000Z\r\nSUMMARY:Extra date','UID:cancel\r\nDTSTART:20261231T170000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Cancelled','UID:cancel\r\nRECURRENCE-ID:20270101T170000Z\r\nSTATUS:CANCELLED')
        self.assertEqual([e['title'] for e in self.service.today(NOW)['events']],['Extra date'])

    def test_dst_keeps_wall_clock_and_old_daily_series(self):
        self.service.configure({'timezone':'America/New_York','label':'Family'})
        self.payload=ics('UID:repeat\r\nDTSTART;TZID=America/New_York:20000101T090000\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Daily')
        result=self.service.today(dt.datetime(2027,3,14,15,tzinfo=dt.timezone.utc));self.assertEqual(len(result['events']),1);self.assertIn('T09:00:00-04:00',result['events'][0]['start'])

    def test_count_monthly_ordinal_and_unsupported_rules(self):
        self.payload=ics('UID:month\r\nDTSTART:20261204T170000Z\r\nRRULE:FREQ=MONTHLY;BYDAY=1FR\r\nSUMMARY:First Friday','UID:past\r\nDTSTART:20261230T170000Z\r\nRRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Finished','UID:complex\r\nDTSTART:20270101T170000Z\r\nRRULE:FREQ=HOURLY\r\nSUMMARY:Unsupported')
        result=self.service.today(NOW);self.assertEqual([e['title'] for e in result['events']],['First Friday']);self.assertIn('unsupported',result['notice'])

    def test_offline_cache_recomputes_today_and_disconnect_removes_cache(self):
        self.service.today(NOW)
        cache=Path(self.folder.name)/'agenda/feed.json';data=json.loads(cache.read_text());data['fetchedAt']=1;cache.write_text(json.dumps(data))
        with patch.object(self.service,'fetch',side_effect=OSError('offline')):
            result=self.service.today(NOW+dt.timedelta(days=1));self.assertTrue(result['stale']);self.assertEqual(result['events'],[])
        self.service.configure({'remove':True,'timezone':'America/Phoenix'});self.assertFalse(cache.exists());self.assertFalse(self.service.today(NOW)['configured'])

    def test_no_connection_bad_timezone_and_html_are_distinct(self):
        with self.assertRaises(ValueError):self.service.configure({'timezone':'Invalid/Zone'})
        self.payload=b'<html>Login required</html>'
        with self.assertRaisesRegex(ValueError,'Calendar unavailable'):self.service.today(NOW)
        self.service.configure({'remove':True,'timezone':'UTC'});self.assertFalse(self.service.today(NOW)['configured'])

    def test_fourteen_days_end_is_exclusive_and_sorted_by_day(self):
        self.payload=ics('UID:today\r\nDTSTART:20270101T170000Z\r\nSUMMARY:Today timed','UID:tomorrow\r\nDTSTART;VALUE=DATE:20270102\r\nSUMMARY:Tomorrow all day','UID:last\r\nDTSTART:20270115T063000Z\r\nSUMMARY:Day fourteen','UID:outside\r\nDTSTART:20270115T070000Z\r\nSUMMARY:Outside window')
        result=self.service.today(NOW,days=14)
        self.assertEqual(result['days'],14);self.assertEqual(result['throughDate'],'2027-01-14')
        self.assertEqual([e['title'] for e in result['events']],['Today timed','Tomorrow all day','Day fourteen'])
        with self.assertRaises(ValueError):self.service.today(NOW,days=100)

    def test_fourteen_days_recurring_meetings_span_dst(self):
        self.service.configure({'timezone':'America/New_York','label':'Family'})
        self.payload=ics('UID:repeat\r\nDTSTART;TZID=America/New_York:20270310T090000\r\nRRULE:FREQ=DAILY;COUNT=10\r\nSUMMARY:Daily')
        result=self.service.today(dt.datetime(2027,3,10,15,tzinfo=dt.timezone.utc),days=14)
        self.assertEqual(len(result['events']),10)
        self.assertIn('T09:00:00-05:00',result['events'][0]['start']);self.assertIn('T09:00:00-04:00',result['events'][-1]['start'])

    def test_history_extracts_attributed_links(self):
        data={'selected':[{'year':1900,'text':'Historical event','pages':[{'title':'Example','content_urls':{'desktop':{'page':'https://en.wikipedia.org/wiki/Example'}}}]}]}
        service=DailyServices(lambda u:json.dumps(data),lambda key,ttl,fn,**kw:(fn(),False))
        result=service.history({'date':'2027-01-01'});self.assertEqual(result['entries'][0]['year'],'1900');self.assertEqual(result['provider'],'Wikipedia')
        with self.assertRaises(ValueError):service.history({'date':'2027-02-30'})

if __name__=='__main__':unittest.main()
