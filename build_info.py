"""Identify the checked-out build once, when the backend starts."""
from pathlib import Path
import subprocess

RELEASE = '0.2.0'


def build_info(root):
    root = Path(root).resolve()
    result = {'release': RELEASE, 'version': RELEASE + '+unversioned',
              'build': None, 'revision': None, 'revisionDate': None, 'modified': False}

    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args],
                                       stderr=subprocess.DEVNULL, timeout=2, text=True).strip()

    try:
        # An exported source folder must not inherit a parent repository's build.
        if Path(git('rev-parse', '--show-toplevel')).resolve() != root:
            return result
        revision = git('rev-parse', '--short=7', 'HEAD')
        result.update(revision=revision, revisionDate=git('show', '-s', '--format=%cI', 'HEAD'))
        if git('rev-parse', '--is-shallow-repository') == 'false':
            result['build'] = int(git('rev-list', '--count', 'HEAD'))
        result['modified'] = bool(git('status', '--porcelain', '--untracked-files=normal'))
        result['version'] = RELEASE + (f"+build.{result['build']}" if result['build'] is not None else f'+revision.{revision}')
        if result['modified']:
            result['version'] += '.modified'
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return result
