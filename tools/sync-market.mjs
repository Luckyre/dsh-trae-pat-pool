#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'Luckyre/dsh-trae-pat-pool';
const CATALOG = 'awesome-dsh-plugin/awesome-dsh-plugin';
const ENTRY = 'data/plugins/Luckyre__dsh-trae-pat-pool.yml';
const assetURL = (version) => `https://github.com/${SOURCE}/releases/download/v${version}/dsh-trae-pat-pool-${version}.tgz`;
const decode = (file) => Buffer.from(file.content, 'base64').toString('utf8');
function versionParts(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw new Error('Expected a stable version such as 0.16.2');
  return version.split('.').map(BigInt);
}

export function updateEntry(text, version) {
  const next = versionParts(version);
  const repositories = [...text.matchAll(/^url: (\S+)[ \t]*\r?$/gm)];
  if (repositories.length !== 1 || repositories[0][1] !== `https://github.com/${SOURCE}`) throw new Error('Unexpected catalog repository');
  const fields = [...text.matchAll(/^tarball: (\S+)([ \t]*)\r?$/gm)];
  if (fields.length !== 1 || (text.match(/^tarball:/gm) ?? []).length !== 1) throw new Error('Expected one unique tarball field');
  const old = fields[0][1];
  const match = old.match(/^https:\/\/github\.com\/Luckyre\/dsh-trae-pat-pool\/releases\/download\/v([^/]+)\/dsh-trae-pat-pool-([^/]+)\.tgz$/);
  if (!match || match[1] !== match[2]) throw new Error('Unexpected catalog asset URL');
  const previous = versionParts(match[1]);
  for (let i = 0; i < 3; i++) {
    if (next[i] < previous[i]) throw new Error('Refusing catalog downgrade');
    if (next[i] > previous[i]) break;
  }
  const offset = fields[0].index + 'tarball: '.length;
  return text.slice(0, offset) + assetURL(version) + text.slice(offset + old.length);
}

// api(method, endpoint, body?) is injected for offline tests; only --apply permits writes.
export function syncMarket({ version, api, apply = false }) {
  versionParts(version);
  const tag = `v${version}`;
  const release = api('GET', `repos/${SOURCE}/releases/tags/${tag}`);
  if (release.tag_name !== tag || release.draft || release.prerelease) throw new Error('Expected a published stable release');
  const asset = release.assets?.find((a) => a.name === `dsh-trae-pat-pool-${version}.tgz`);
  if (!asset || asset.browser_download_url !== assetURL(version) || asset.size <= 0 || asset.state !== 'uploaded') throw new Error('Release asset missing or mismatched');
  const manifest = JSON.parse(decode(api('GET', `repos/${SOURCE}/contents/package.json?ref=${tag}`)));
  if (manifest.name !== 'dsh-trae-pat-pool' || manifest.version !== version || !manifest.dsh?.bundle) throw new Error('Release manifest mismatch');
  const catalog = api('GET', `repos/${CATALOG}`);
  const base = catalog.default_branch;
  const original = api('GET', `repos/${CATALOG}/contents/${ENTRY}?ref=${encodeURIComponent(base)}`);
  const before = decode(original);
  const after = updateEntry(before, version);
  if (before === after) return { status: 'current', version };
  if (!apply) return { status: 'preview', version, before, after, tarball: assetURL(version) };

  const { login } = api('GET', 'user');
  const fork = `${login}/awesome-dsh-plugin`;
  let repository;
  try { repository = api('GET', `repos/${fork}`); }
  catch (error) {
    if (error.status !== 404) throw error;
    repository = api('POST', `repos/${CATALOG}/forks`, { default_branch_only: true });
  }
  if (!repository.fork || repository.parent?.full_name !== CATALOG) throw new Error('Unexpected catalog fork; refusing writes');
  const branch = `market/dsh-trae-pat-pool-${tag}`;
  const head = `${login}:${branch}`;
  const pulls = api('GET', `repos/${CATALOG}/pulls?state=all&head=${encodeURIComponent(head)}&base=${encodeURIComponent(base)}&per_page=100`);
  const existing = pulls.find((p) => p.state === 'open' || p.state === undefined);
  if (!existing && pulls.length) throw new Error('Previous PR is closed; inspect it before retrying');
  const refs = api('GET', `repos/${fork}/git/matching-refs/heads/${branch}`);
  if (!refs.some((r) => r.ref === `refs/heads/${branch}`)) {
    const ref = api('GET', `repos/${CATALOG}/git/ref/heads/${encodeURIComponent(base)}`);
    api('POST', `repos/${fork}/git/refs`, { ref: `refs/heads/${branch}`, sha: ref.object.sha });
  }
  const comparison = api('GET', `repos/${CATALOG}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
  if (!Array.isArray(comparison.files) || comparison.files.some((f) => f.filename !== ENTRY)) throw new Error('Branch contains unrelated changes');
  const current = api('GET', `repos/${fork}/contents/${ENTRY}?ref=${encodeURIComponent(branch)}`);
  const currentText = decode(current);
  if (currentText !== before && currentText !== after) throw new Error('Branch entry changed independently; refusing overwrite');
  if (currentText !== after) {
    api('PUT', `repos/${fork}/contents/${ENTRY}`, {
      message: `chore: update dsh-trae-pat-pool to ${tag}`,
      content: Buffer.from(after).toString('base64'), sha: current.sha, branch,
    });
  }
  // Read back the actual remote file before opening or returning a PR.
  const verified = api('GET', `repos/${fork}/contents/${ENTRY}?ref=${encodeURIComponent(branch)}`);
  if (decode(verified) !== after) throw new Error('Remote entry verification failed');
  const verifyScope = () => {
    const diff = api('GET', `repos/${CATALOG}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
    if (!Array.isArray(diff.files) || diff.files.some((f) => f.filename !== ENTRY)) throw new Error('Branch contains unrelated changes');
  };
  verifyScope();
  if (existing) return { status: 'existing', version, url: existing.html_url };
  const pr = api('POST', `repos/${CATALOG}/pulls`, {
    title: `chore: update Luckyre/dsh-trae-pat-pool to ${tag}`, base, head,
    body: `Update only the versioned tarball in \`${ENTRY}\`.\n\nPublished stable release: https://github.com/${SOURCE}/releases/tag/${tag}\n\nThe release package.json declares version ${version} and dsh.bundle. The matching uploaded .tgz asset exists. Description, category and other entries are unchanged.`,
  });
  verifyScope();
  return { status: 'created', version, url: pr.html_url };
}

export function githubAPI(method, endpoint, body) {
  // File-backed stdio avoids named pipes, which confined Windows processes cannot open.
  const dir = mkdtempSync(join(tmpdir(), 'pat-pool-market-'));
  const descriptors = [];
  try {
    const args = ['api', '--hostname', 'github.com', '--method', method, endpoint];
    if (body !== undefined) {
      const input = join(dir, 'input.json');
      writeFileSync(input, JSON.stringify(body));
      args.push('--input', input);
    }
    const output = join(dir, 'output.json');
    const errors = join(dir, 'error.txt');
    descriptors.push(openSync(output, 'w'), openSync(errors, 'w'));
    const result = spawnSync('gh', args, { stdio: ['ignore', ...descriptors], windowsHide: true });
    if (result.error) throw result.error;
    const text = readFileSync(output, 'utf8');
    if (result.status !== 0) {
      let status;
      try { status = JSON.parse(text).status; } catch { /* gh may return no JSON on transport errors */ }
      const error = new Error(`GitHub API failed: ${method} ${endpoint}${status ? ` (HTTP ${status})` : ''}`);
      error.status = Number(status) || undefined;
      throw error;
    }
    return text.trim() ? JSON.parse(text) : null;
  } finally {
    for (const descriptor of descriptors) closeSync(descriptor);
    // dir is the exact unique directory created above, never derived from user input.
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--help')) {
      console.log('Usage: npm run market:sync -- [--version 0.16.2] [--apply]\nDefault: verify and preview only. Requires authenticated gh CLI.');
    } else {
      let version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
      let apply = false;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--apply') apply = true;
        else if (args[i] === '--version' && args[i + 1]) version = args[++i];
        else throw new Error(`Unknown or incomplete argument: ${args[i]}`);
      }
      console.log(JSON.stringify(syncMarket({ version, api: githubAPI, apply }), null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
