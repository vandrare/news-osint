from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from build_info import RELEASE, build_info


class BuildInfoTests(unittest.TestCase):
    def test_build_tracks_commits_and_marks_local_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                subprocess.run(['git', '-C', directory, '-c', 'user.name=Build Test',
                                '-c', 'user.email=build@example.org', *args],
                               check=True, capture_output=True)

            git('init')
            file = root / 'source.txt'
            file.write_text('first')
            git('add', 'source.txt')
            git('commit', '-m', 'First build')
            first = build_info(root)
            self.assertEqual(first['build'], 1)
            self.assertEqual(first['version'], RELEASE + '+build.1')
            self.assertFalse(first['modified'])
            self.assertTrue(first['revisionDate'])
            file.write_text('second')
            self.assertTrue(build_info(root)['version'].endswith('.modified'))
            git('commit', '-am', 'Second build')
            second = build_info(root)
            self.assertEqual(second['build'], 2)
            self.assertNotEqual(first['revision'], second['revision'])
            self.assertFalse(second['modified'])
            child = root / 'export'
            child.mkdir()
            self.assertIsNone(build_info(child)['build'])
            self.assertIsNone(build_info(child)['revision'])

    def test_missing_git_falls_back_without_inventing_a_build(self):
        with patch('build_info.subprocess.check_output', side_effect=FileNotFoundError):
            info = build_info('/tmp/news-osint-export')
        self.assertEqual(info['version'], RELEASE + '+unversioned')
        self.assertIsNone(info['build'])

    def test_shallow_history_identifies_revision_without_a_misleading_build_count(self):
        with patch('build_info.subprocess.check_output', side_effect=[
            '/tmp/news-osint-shallow', 'abc1234', '2027-01-02T10:00:00Z', 'true', ''
        ]):
            info = build_info('/tmp/news-osint-shallow')
        self.assertIsNone(info['build'])
        self.assertEqual(info['version'], RELEASE + '+revision.abc1234')
