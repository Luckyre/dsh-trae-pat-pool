#!/usr/bin/env python3
"""Offline secret and package-content checks. Use from the repository root."""
import argparse
import codecs
import hashlib
import re
import subprocess
import sys
import tarfile

# Review changes here independently of package.json's npm pack configuration.
PACKAGE_FILES = frozenset('package/' + name for name in (
    'lib/index.js', 'lib/client.js', 'lib/magpie.mjs', 'package.json', 'cordis.patch.yml', 'icon.svg',
    'README.md', 'CHANGELOG.md', 'LICENSE', 'docs/tool-image-observation-2026-11-27.md'))
MAX_SIZE = 16 * 1024 * 1024  # Fail closed on unexpected large files.
RULES = {
    'JWT': rb'\beyJ[\w-]{3,}\.[\w-]{3,}\.[\w-]+',
    'private key': rb'-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----',
    'provider credential': rb'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[\w-]{16,}|npm_[A-Za-z0-9]{24,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})',
    'authorization header': rb'(?i)\b(?:Bearer|Basic|Cloud-IDE-JWT)[ \t]+[A-Za-z0-9._+/=~-]{12,}',
    'Trae PAT': rb'(?i)\b(?:trae[-_]pat[-_]|pat_)[A-Za-z0-9]{16,}',
    'session cookie': rb'(?i)\bX-Cloudide-Tob-Session[\'"]?[ \t]*[:=][ \t]*[\'"]?[A-Za-z0-9._+/=~-]{8,}',
    'cookie header': rb'(?i)\b(?:set-cookie|cookie)[\'"]?[ \t]*:[ \t]*[\'"]?[\w-]+=[A-Za-z0-9._+/=~-]{8,}',
}
RULES = {name: re.compile(pattern) for name, pattern in RULES.items()}
ENV_KEY = rb'(?:TRAE(?:CLI_PERSONAL_ACCESS_TOKEN|_(?:PAT|JWT|CONSOLE_PASSWORD|CONSOLE_EMAIL|ENTERPRISE_APP_SECRET)(?:_\d+)?)|app_?secret|NPM_TOKEN|NODE_AUTH_TOKEN|GH_TOKEN|GITHUB_TOKEN|_authToken)'
# Unquoted env/YAML literals occupy the whole value. Source expressions such as jwtFor(...) do not.
ENV_VALUE = re.compile(rb'(?im)^[ \t]*(?:export[ \t]+|-\s+)?' + ENV_KEY + rb'[ \t]*[:=][ \t]*[\'"]?([^\s\'"`$<>(){},;]{6,})[\'"]?[ \t]*(?:#[^\r\n]*)?\r?$')
QUOTED = re.compile(rb'(?i)\b(?:pat|jwt|refresh_?token|access_?token|api_?key|password|client_?secret|app_?secret|token|'+ ENV_KEY + rb')[\'"]?[ \t]*[:=][ \t]*([\'"`])([^\s\'"`][^\'"`\r\n]{7,})\1')
# Reviewed source literals only. No test file, directory or source line is skipped.
REFERENCES = {b'TRAE_PAT_B', b'TRAE_PAT_GOOD', b'TRAE_PAT_BAD', b'PASSWORD_A', b'PASSWORD_B', b'PASSWORD_SHARED',
              b'Trae Personal Access Token (PAT)', 'Trae 个人访问令牌（PAT）'.encode(),
              b'opaque-server-token-with-no-expiry'}
FIXTURE_JWT_SHA256 = 'c5e29ce7966d512e7baee8610b4385258c755b97cd3d1c7a1e8a3fa36b6ccbc9'
REFERENCE = re.compile(rb'TRAE_(?:PAT|JWT|CONSOLE_PASSWORD|CONSOLE_EMAIL|ENTERPRISE_APP_SECRET)(?:_\d+)?\Z')


class Blocked(Exception):
    """Messages must only contain known labels, safe object IDs or line numbers."""


def scan(data, location):
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        data = data.decode('utf-16', errors='replace').encode('utf-8')
    for rule, pattern in RULES.items():
        for match in pattern.finditer(data):
            if rule == 'JWT' and hashlib.sha256(match.group()).hexdigest() == FIXTURE_JWT_SHA256:
                continue  # Reviewed historical mock; HS256 signature contains only the bytes 'sig'.
            raise Blocked('%s line %d (%s)' % (location, data.count(b'\n', 0, match.start()) + 1, rule))
    for pattern in (ENV_VALUE, QUOTED):
        for match in pattern.finditer(data):
            value = match.groups()[-1]
            if (value in REFERENCES or REFERENCE.fullmatch(value)
                    or re.fullmatch(rb'\$\{[A-Z0-9_]+\}|<[A-Za-z_]+>', value)):
                continue
            raise Blocked('%s line %d (credential assignment)' % (location, data.count(b'\n', 0, match.start()) + 1))


def check_name(name, location):
    name = name.lower()
    if (name == b'.env' or (name.startswith(b'.env.') and name != b'.env.example')
            or name in {b'auth.json', b'credentials.json', b'.npmrc', b'.netrc', b'.pypirc', b'id_rsa', b'id_ed25519'}
            or name.endswith((b'.pem', b'.key', b'.p12', b'.pfx', b'.har', b'.tgz'))):
        raise Blocked('%s (credential or private artifact filename)' % location)


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], stderr=subprocess.DEVNULL)


def check_tree(data, location, raw_hash_size):
    # Check *every* tree entry. A blob can live at several names over its history.
    pos = 0
    while pos < len(data):
        end = data.index(b'\0', pos)
        mode, name = data[pos:end].split(b' ', 1)
        check_name(name, location)
        if mode in (b'160000', b'120000'):
            raise Blocked('%s (unscannable link)' % location)
        pos = end + 1 + raw_hash_size


def check_objects(oids):
    with subprocess.Popen(['git', '--no-replace-objects', 'cat-file', '--batch'], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as batch:
        try:
            for oid in sorted(oids):
                if not re.fullmatch(rb'(?:[a-f0-9]{40}|[a-f0-9]{64})', oid):
                    raise Blocked('invalid object id')
                batch.stdin.write(oid + b'\n')
                batch.stdin.flush()
                echoed, kind, size = batch.stdout.readline().split()
                location = 'Git object ' + oid[:12].decode('ascii')
                if echoed != oid or int(size) > MAX_SIZE:
                    raise Blocked('%s (invalid or oversized object)' % location)
                data = batch.stdout.read(int(size))
                if len(data) != int(size) or batch.stdout.read(1) != b'\n':
                    raise Blocked('incomplete Git object')
                if kind == b'tree':
                    check_tree(data, location, len(oid) // 2)
                else:
                    scan(data, location)
        finally:
            batch.stdin.close()
            batch.stdout.close()
        if batch.wait() != 0:
            raise Blocked('Git object reader failed')
    return len(oids)


def staged():
    oids = set()
    for entry in git('ls-files', '--stage', '--full-name', '-z', '--', ':/').split(b'\0'):
        if entry:
            header, path = entry.split(b'\t', 1)
            mode, oid, stage = header.split()
            if stage != b'0' or mode not in (b'100644', b'100755'):
                raise Blocked('unmerged or unscannable staged entry')
            for name in path.split(b'/'):
                check_name(name, 'Git index')
            oids.add(oid)
    return check_objects(oids)


def history(push_refs):
    if git('rev-parse', '--is-shallow-repository').strip() != b'false':
        raise Blocked('history incomplete (fetch full history)')
    tips = ['HEAD']
    if push_refs:
        for line in sys.stdin.buffer:
            _, oid, _, _ = line.split()
            if not re.fullmatch(rb'(?:[a-f0-9]{40}|[a-f0-9]{64})', oid):
                raise Blocked('invalid pre-push object id')
            if oid.strip(b'0'):
                tips.append(oid.decode('ascii'))
    oids = git('rev-list', '--objects', '--no-object-names', '--all', *tips).splitlines()
    return check_objects(set(oids))


def tarball(path):
    seen = set()
    with tarfile.open(path, 'r:gz') as archive:
        for member in archive:
            if member.name not in PACKAGE_FILES or member.name in seen:
                raise Blocked('unexpected or duplicate package member')
            if member.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or member.size > MAX_SIZE:
                raise Blocked('package member is not a bounded regular file')
            seen.add(member.name)
            with archive.extractfile(member) as stream:
                scan(stream.read(), member.name)
    if seen != PACKAGE_FILES:
        raise Blocked('missing package member')
    return len(seen)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--staged', action='store_true', help='check all blobs and filenames in the Git index')
    mode.add_argument('--history', action='store_true', help='check objects reachable from HEAD and all local refs')
    mode.add_argument('--tarball', metavar='FILE.tgz', help='verify exact npm package contents')
    parser.add_argument('--push-refs', action='store_true', help='include outbound object IDs from Git pre-push stdin')
    args = parser.parse_args()
    if args.push_refs and not args.history:
        parser.error('--push-refs requires --history')
    try:
        if args.staged:
            count = staged()
        elif args.history:
            count = history(args.push_refs)
        else:
            count = tarball(args.tarball)
    except Blocked as error:
        print('audit blocked:', error, file=sys.stderr)
        return 1
    except (OSError, EOFError, ValueError, subprocess.SubprocessError, tarfile.TarError):
        # File paths, git errors and malformed input can contain credentials themselves.
        print('audit blocked: unable to read complete input', file=sys.stderr)
        return 1
    print('audit passed (%d checked)' % count)
    return 0


if __name__ == '__main__':
    sys.exit(main())
