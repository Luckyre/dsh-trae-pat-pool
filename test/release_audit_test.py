"""Offline acceptance tests for the release gates. All credential-shaped data is synthetic."""
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import shutil
import uuid
import unittest

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / 'tools/release-audit.py'
NAMES = ('package/package.json', 'package/README.md', 'package/CHANGELOG.md', 'package/LICENSE',
         'package/icon.svg', 'package/cordis.patch.yml', 'package/lib/index.js', 'package/lib/client.js', 'package/lib/magpie.mjs',
         'package/docs/tool-image-observation-2026-11-27.md')
CANARY = b'OnlyFor' + b'OfflineGate123456'


class Gates(unittest.TestCase):
    def setUp(self):
        # Inherit the workspace ACL (Python 3.13's mode 0700 excludes some Windows sandbox tokens).
        self.dir = ROOT / ('audit-test-' + uuid.uuid4().hex)
        self.dir.mkdir()
        self.addCleanup(self.cleanup_repo)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
        self.env.update(GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull,
                        GIT_AUTHOR_NAME='Test', GIT_COMMITTER_NAME='Test',
                        GIT_AUTHOR_EMAIL='test@example.invalid', GIT_COMMITTER_EMAIL='test@example.invalid')

    def cleanup_repo(self):
        # Git marks loose object files read-only on Windows. Remove that attribute for cleanup.
        if os.name == 'nt':
            for path in (self.dir / '.git/objects').glob('*/*'):
                if path.is_file():
                    path.chmod(0o600)
        shutil.rmtree(self.dir)

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.dir, env=self.env, stderr=subprocess.DEVNULL)

    def audit(self, allowed, *args, stdin=b''):
        result = subprocess.run([sys.executable, '-I', str(AUDIT), *args], cwd=self.dir, input=stdin,
                                env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.assertNotIn(CANARY, result.stdout)
        self.assertEqual(result.returncode, 0 if allowed else 1, result.stdout)
        self.assertIn(b'audit passed' if allowed else b'audit blocked', result.stdout)

    def tarball(self, payload=b'clean', names=NAMES, special=None):
        with tarfile.open(self.dir / 'release.tgz', 'w:gz') as archive:
            for name in names:
                member = tarfile.TarInfo(name)
                if name == NAMES[1] and special:
                    member.type = special
                    member.linkname = NAMES[0]
                    archive.addfile(member)
                else:
                    data = payload if name == NAMES[1] else b'clean'
                    member.size = len(data)
                    archive.addfile(member, io.BytesIO(data))

    def test_exact_ten_files_and_safe_examples(self):
        self.tarball(b'pat: TRAE_PAT_2\npassword: TRAE_CONSOLE_PASSWORD\nAuthorization: Bearer ${TOKEN}\n')
        self.audit(True, '--tarball', 'release.tgz')

    def test_rejects_sensitive_content_in_allowed_member(self):
        jwt = b'ey' + b'JhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmaXh0dXJlIn0.' + CANARY
        cases = [jwt, b'TRAE_PAT_2=' + CANARY, json.dumps({'RefreshToken': CANARY.decode()}).encode(),
                 b'Authorization: Bearer ' + CANARY, b'Authorization: Cloud-IDE-JWT ' + CANARY,
                 b'X-Cloudide-Tob-Session=' + CANARY, b'TRAE_CONSOLE_PASSWORD=' + CANARY,
                 b'appSecret: ' + CANARY, b'app_secret=' + CANARY, b'TRAE_ENTERPRISE_APP_SECRET=' + CANARY,
                 json.dumps({'app_secret': CANARY.decode()}).encode(),
                 b'-----BEGIN ' + b'PRIVATE KEY-----', b'ghp_' + b'X' * 36,
                 ('TRAE_PAT=' + CANARY.decode()).encode('utf-16')]
        for i, payload in enumerate(cases):
            with self.subTest(rule=i):
                self.tarball(payload)
                self.audit(False, '--tarball', 'release.tgz')

    def test_rejects_extra_missing_duplicate_unsafe_paths_and_links(self):
        for i, names in enumerate([NAMES[:-1], NAMES + ('package/test/raw.txt',), NAMES + (NAMES[0],),
                                   NAMES[:-1] + ('package/../' + NAMES[-1],)]):
            with self.subTest(case=i):
                self.tarball(names=names)
                self.audit(False, '--tarball', 'release.tgz')
        for kind in (tarfile.SYMTYPE, tarfile.LNKTYPE):
            self.tarball(special=kind)
            self.audit(False, '--tarball', 'release.tgz')

    def test_staged_reads_index_independently_of_working_tree(self):
        self.git('init', '-q')
        path = self.dir / '含 空格.md'
        path.write_bytes(b'TRAE_PAT=' + CANARY)
        self.git('add', '--', path.name)
        path.write_bytes(b'clean')
        self.audit(False, '--staged')
        self.git('add', '--', path.name)
        path.write_bytes(b'TRAE_PAT=' + CANARY)
        self.audit(True, '--staged')

    def test_forbidden_staged_file_name(self):
        self.git('init', '-q')
        for name in ('.env.local', 'auth.json', '.npmrc', 'capture.har'):
            (self.dir / name).write_bytes(b'{}')
            self.git('add', '-f', name)
            self.audit(False, '--staged')
            self.git('rm', '--cached', name)

    def test_history_reports_removed_secret(self):
        self.git('init', '-q')
        path = self.dir / 'notes.md'
        path.write_bytes(b'Authorization: Bearer ' + CANARY)
        self.git('add', '.')
        self.git('commit', '-qm', 'old')
        path.write_bytes(b'clean')
        self.git('commit', '-qam', 'new')
        self.audit(True, '--staged')
        self.audit(False, '--history')

    def test_history_checks_deleted_sensitive_path_even_if_blob_is_unchanged(self):
        self.git('init', '-q')
        (self.dir / '.env').write_bytes(b'clean')
        self.git('add', '-f', '.env')
        self.git('commit', '-qm', 'old')
        self.git('mv', '.env', 'settings.md')
        self.git('commit', '-qm', 'new')
        self.audit(False, '--history')

    def test_pre_push_checks_explicit_object_even_without_local_ref(self):
        self.git('init', '-q')
        path = self.dir / 'notes'
        path.write_bytes(b'clean')
        self.git('add', '.')
        self.git('commit', '-qm', 'base')
        path.write_bytes(b'TRAE_PAT=' + CANARY)
        self.git('commit', '-qam', 'tip')
        oid = self.git('rev-parse', 'HEAD').strip()
        self.git('reset', '--hard', 'HEAD~1')
        self.audit(True, '--history')
        self.audit(False, '--history', '--push-refs', stdin=b'HEAD ' + oid + b' refs/heads/out ' + b'0'*40 + b'\n')

    def test_clean_history(self):
        self.git('init', '-q')
        (self.dir / '.env.example').write_bytes(b'TRAE_PAT=${TRAE_PAT}')
        self.git('add', '-f', '.env.example')
        self.git('commit', '-qm', 'clean')
        self.audit(True, '--history')


if __name__ == '__main__':
    unittest.main()
