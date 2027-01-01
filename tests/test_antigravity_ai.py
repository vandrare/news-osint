import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import antigravity_ai as agy
import local_ai
import server
import test_local_ai as ai_tests

class AntigravityTests(unittest.TestCase):
    def example(self):
        return {**ai_tests.LocalAITests.example(self),'story_explanation':'A policy argument explained.','researched_context':'Background [1].','background_sources':[{'title':'Reference','url':'https://example.org/background','date':'2027-01-01','relevance':'Political institutions.'}]}

    def request(self):
        return dict(provider='antigravity',model='',text='They called it a disastrous policy. '*10,title='A policy debate',kind='pasted',context='Israeli politics',mode='detailed')

    def test_cli_uses_stdin_scoped_permissions_and_structured_output(self):
        envelope={'event':'result','result':{'status':'SUCCESS','structured_output':self.example()}}
        with patch.object(agy.shutil,'which',return_value='/usr/bin/agy'), patch.object(agy.subprocess,'run',return_value=subprocess.CompletedProcess([],0,json.dumps(envelope),'warning')) as run:
            result=agy.run_cli('Untrusted article text',{},'',True)
            args=run.call_args.args[0];kwargs=run.call_args.kwargs
            self.assertNotIn('Untrusted article text',args)
            self.assertIn('Untrusted article text',kwargs['input'])
            self.assertNotIn('--dangerously-skip-permissions',args)
            policy=json.loads(args[args.index('--settings')+1])['permissions']
            for rule in ('command(*)','read_file(*)','write_file(*)','mcp(*)','execute_url(*)'):
                self.assertIn(rule,policy['deny'])
            self.assertEqual(kwargs['env']['BROWSER'],'/bin/false')
            self.assertEqual(result['leaning'],'left')
            self.assertFalse(kwargs.get('shell',False))
            self.assertNotEqual(kwargs['cwd'],str(server.ROOT))

    def test_auth_quota_and_missing_cli_fail_without_auto_login(self):
        for error,expected in [('authentication expired','agy login'),('quota exhausted','quota'),('unknown failure','did not complete')]:
            with patch.object(agy.shutil,'which',return_value='/usr/bin/agy'), patch.object(agy.subprocess,'run',return_value=subprocess.CompletedProcess([],1,'',error)):
                with self.assertRaisesRegex(ValueError,expected):agy.run_cli('Test',{},'',False)
        with patch.object(agy.shutil,'which',return_value=None):
            with self.assertRaisesRegex(ValueError,'not installed'):agy.run_cli('Test',{},'',False)

    def test_provider_dispatch_cache_and_research_toggle(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(server,'STATE',Path(folder)), patch.object(agy,'run_cli',return_value=self.example()) as run, patch.object(local_ai,'models',side_effect=AssertionError('Ollama must not be contacted')):
            first=local_ai.analyze(self.request(),server.cached)
            second=local_ai.analyze(self.request(),server.cached)
            self.assertEqual(first['provider'],'antigravity')
            self.assertEqual(len(first['background_sources']),1)
            self.assertFalse(first['cached']);self.assertTrue(second['cached']);self.assertEqual(run.call_count,1)
            no_research=local_ai.analyze({**self.request(),'background_research':False},server.cached)
            self.assertEqual(no_research['background_sources'],[])
            self.assertEqual(no_research['researched_context'],'Background research disabled.')
            self.assertEqual(run.call_count,2)
            self.assertFalse(local_ai.BUSY.locked())

    def test_missing_sources_are_not_presented_as_researched_facts(self):
        output={**self.example(),'background_sources':[{'url':'javascript:alert(1)'},{'url':'http://localhost/private'}]}
        with patch.object(agy,'run_cli',return_value=output):
            value=agy.analyze(self.request(),lambda key,ttl,fn:(fn(),False))
            self.assertEqual(value['background_sources'],[])
            self.assertIn('not established',value['researched_context'])

    def test_model_listing_is_explicit_and_parsed(self):
        with patch.object(agy.shutil,'which',return_value='/usr/bin/agy'), patch.object(agy.subprocess,'run',return_value=subprocess.CompletedProcess([],0,'Fetching available models...\nexample-model\tExample Model\n','')):
            values=agy.models()['models']
            self.assertEqual(values,[{'name':'','displayName':'Account default'},{'name':'example-model','displayName':'Example Model'}])
