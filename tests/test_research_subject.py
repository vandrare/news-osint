import unittest
from unittest.mock import patch
import research_subject as subject
import server


def entity(**properties):
    return {'claims':{prop:[{'mainsnak':{'datavalue':{'value':{'id':value}}}} for value in values] for prop,values in properties.items()}}


def entry(title,pageid=1,qid='Q801',coordinates=True,**extra):
    return dict(title=title,pageid=pageid,wikidata=qid,description='Example',coordinates={'lat':31.5,'lon':34.8} if coordinates else None,**extra)


class ResearchSubjectTests(unittest.TestCase):
    def test_exact_country_and_alias_are_confirmed(self):
        country=entry('Israel');load=lambda ids:{'Q801':entity(P31=['Q6256'])}
        result=subject.resolve('Israel',[country],country,load)
        self.assertEqual(result['place']['placeType'],'country');self.assertEqual(result['place']['zoom'],4)
        alias=subject.resolve('ISR',[country],country,load)
        self.assertEqual(alias['place']['title'],'Israel')

    def test_city_subclass_and_region_class(self):
        city=entry('Tel Aviv',2,'Q33935');data={'Q33935':entity(P31=['Qcity']), 'Qcity':entity(P279=['Q515'])}
        result=subject.resolve('Tel Aviv',[city],city,lambda ids:{qid:data[qid] for qid in ids if qid in data})
        self.assertEqual(result['place']['placeType'],'city')
        region=entry('Middle East',3,'Q7204')
        self.assertEqual(subject.resolve('Middle East',[region],region,lambda ids:{'Q7204':entity(P31=['Q82794'])})['place']['placeType'],'region')

    def test_ambiguous_and_qualified_names_offer_choices(self):
        dc=entry('Washington, D.C.',1,'Q61');state=entry('Washington (state)',2,'Q1223');disambig=entry('Washington',3,coordinates=False,disambiguation=True)
        data={'Q61':entity(P31=['Q515']),'Q1223':entity(P31=['Q56061'])}
        load=lambda ids:{qid:data[qid] for qid in ids if qid in data}
        result=subject.resolve('Washington',[disambig,dc,state],disambig,load)
        self.assertIsNone(result['place']);self.assertEqual(len(result['places']),2)
        result=subject.resolve('Washington',[state,dc],state,load)
        self.assertIsNone(result['place']);self.assertEqual(result['locationStatus'],'ambiguous')

    def test_unrelated_geographic_search_hits_are_not_ambiguity_choices(self):
        country=entry('Georgia (country)',1,'Q230');unrelated=entry('Historic park',2,'Q999');disambig=entry('Georgia',3,coordinates=False,disambiguation=True)
        data={'Q230':entity(P31=['Q6256']),'Q999':entity(P31=['Q82794'])}
        result=subject.resolve('Georgia',[disambig,country,unrelated],disambig,lambda ids:{qid:data[qid] for qid in ids if qid in data})
        self.assertEqual([p['title'] for p in result['places']],['Georgia (country)'])

    def test_people_organizations_and_events_do_not_become_places(self):
        person=entry('Donald Trump',1,'Q22686')
        self.assertIsNone(subject.resolve('Donald Trump',[person],person,lambda ids:{'Q22686':entity(P31=['Q5'])})['place'])
        for title,kind in [('Apple','Q43229'),('Aviation accident','Qaccident')]:
            item=entry(title,2,'Q2')
            self.assertIsNone(subject.resolve(title,[item],item,lambda ids:{'Q2':entity(P31=[kind])})['place'])
        plain=entry('Quantum computing',coordinates=False)
        def unexpected(ids):self.fail('Non-geolocated subjects must not trigger place classification')
        self.assertEqual(subject.resolve('Quantum computing',[plain],plain,unexpected)['locationStatus'],'not-place')

    def test_invalid_coordinates_and_cycles_are_not_confirmed(self):
        bad=entry('City');bad['coordinates']['lat']=float('nan')
        self.assertEqual(subject.classify([bad],lambda ids:{}),[])
        city=entry('Example');calls=[]
        data={'Q801':entity(P31=['Qone']),'Qone':entity(P279=['Qtwo']),'Qtwo':entity(P279=['Qone'])}
        def load(ids):calls.append(ids);return {qid:data[qid] for qid in ids if qid in data}
        self.assertIsNone(subject.resolve('Example',[city],city,load)['place']);self.assertLessEqual(len(calls),4)

    def test_resolution_failure_preserves_wikipedia_results(self):
        item=entry('Israel')
        direct={'query':{'pages':[{'pageid':1,'title':'Israel','coordinates':[item['coordinates']],'pageprops':{'wikibase_item':'Q801'}}]}}
        with patch.object(server,'cached',side_effect=lambda key,ttl,fn,**kw:(fn(),False)),patch.object(server,'wikipedia_search',return_value=[item]),patch.object(server,'wiki',return_value=direct),patch.object(server,'entities',side_effect=OSError('offline')):
            result=server.research_subject('Israel')
        self.assertEqual(result['entries'],[item]);self.assertIsNone(result['place']);self.assertEqual(result['locationStatus'],'unavailable')

    def test_transient_verification_failure_is_retried(self):
        item=entry('Israel');cache={}
        def cached(key,ttl,fn,**kw):
            if key not in cache:cache[key]=fn()
            return cache[key],False
        with patch.object(server,'cached',side_effect=cached),patch.object(server,'wikipedia_search',return_value=[item]),patch.object(server,'entities',side_effect=[OSError('offline'),{'Q801':entity(P31=['Q6256'])}]):
            self.assertEqual(server.research_subject('Israel')['locationStatus'],'unavailable')
            self.assertEqual(server.research_subject('Israel')['locationStatus'],'confirmed')

    def test_reference_profiles_expose_only_verified_place_coordinates(self):
        for title,qid,kind,expected in [('Iran','Q794','Q6256','country'),('Tehran','Q3616','Q515','city'),('Donald Trump','Q22686','Q5',None)]:
            page={'pageid':1,'title':title,'coordinates':[{'lat':35.7,'lon':51.4}],'pageprops':{'wikibase_item':qid},'fullurl':'https://en.wikipedia.org/wiki/'+title,'extract':'Reference text'}
            with patch.object(server,'cached',side_effect=lambda key,ttl,fn,**kw:(fn(),False)),patch.object(server,'wiki',return_value={'query':{'pages':[page]}}),patch.object(server,'article_details',return_value={}),patch.object(server,'entities',return_value={qid:entity(P31=[kind])}):
                data=server.profile('1')
            self.assertEqual(data['title'],title)
            self.assertEqual((data['place'] or {}).get('placeType'),expected)
            self.assertFalse(data['placeVerificationUnavailable'])

    def test_reference_still_loads_when_place_verification_fails(self):
        page={'pageid':1,'title':'Iran','coordinates':[{'lat':32,'lon':53}],'pageprops':{'wikibase_item':'Q794'},'extract':'Reference text'}
        with patch.object(server,'cached',side_effect=lambda key,ttl,fn,**kw:(fn(),False)),patch.object(server,'wiki',return_value={'query':{'pages':[page]}}),patch.object(server,'article_details',return_value={}),patch.object(server,'entities',side_effect=OSError('offline')):
            data=server.profile('1')
        self.assertEqual(data['extract'],'Reference text');self.assertIsNone(data['place']);self.assertTrue(data['placeVerificationUnavailable'])

if __name__=='__main__':unittest.main()
