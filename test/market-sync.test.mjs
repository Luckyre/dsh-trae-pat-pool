import test from 'node:test';
import assert from 'node:assert/strict';
import { syncMarket, updateEntry } from '../tools/sync-market.mjs';

const source = 'Luckyre/dsh-trae-pat-pool';
const upstream = 'awesome-dsh-plugin/awesome-dsh-plugin';
const path = 'data/plugins/Luckyre__dsh-trae-pat-pool.yml';
const url = (v) => `https://github.com/${source}/releases/download/v${v}/dsh-trae-pat-pool-${v}.tgz`;
const entry = (v) => `url: https://github.com/${source}\r\nname: Luckyre/dsh-trae-pat-pool\r\ndescription:\r\n  zh: 号池。\r\ntarball: ${url(v)}\r\n`;
const encode = (text) => Buffer.from(text).toString('base64');
function fixture() {
  const state = { version: '0.16.2', catalog: entry('0.15.1'), branch: false, file: null, pr: null, mutations: [], failPR: false };
  const api = (method, endpoint, body) => {
    if (method !== 'GET') state.mutations.push({ method, endpoint, body });
    if (endpoint === `repos/${source}/releases/tags/v0.16.2`) return { tag_name: 'v0.16.2', draft: false, prerelease: false, assets: [{ name: 'dsh-trae-pat-pool-0.16.2.tgz', browser_download_url: url('0.16.2'), size: 100, state: 'uploaded' }], ...state.release };
    if (endpoint.startsWith(`repos/${source}/contents/package.json?`)) return { content: encode(JSON.stringify({ name: 'dsh-trae-pat-pool', version: state.version, dsh: { bundle: { patch: './cordis.patch.yml' } } })) };
    if (endpoint === `repos/${upstream}`) return { default_branch: 'main' };
    if (endpoint.startsWith(`repos/${upstream}/contents/${path}?`)) return { content: encode(state.catalog), sha: 'catalog-sha' };
    if (endpoint === 'user') return { login: 'Luckyre' };
    if (endpoint === 'repos/Luckyre/awesome-dsh-plugin') return { fork: true, parent: { full_name: upstream } };
    if (endpoint.startsWith(`repos/${upstream}/pulls?`)) return state.pr ? [state.pr] : [];
    if (endpoint.startsWith('repos/Luckyre/awesome-dsh-plugin/git/matching-refs/heads/')) return state.branch ? [{ ref: 'refs/heads/market/dsh-trae-pat-pool-v0.16.2' }] : [];
    if (endpoint === `repos/${upstream}/git/ref/heads/main`) return { object: { sha: 'base-sha' } };
    if (endpoint === 'repos/Luckyre/awesome-dsh-plugin/git/refs') { state.branch = true; return {}; }
    if (endpoint.startsWith(`repos/${upstream}/compare/`)) return { files: state.foreign ? [{ filename: 'other.yml' }] : state.file ? [{ filename: path }] : [] };
    if (endpoint.startsWith(`repos/Luckyre/awesome-dsh-plugin/contents/${path}?`)) return { content: encode(state.file ?? state.catalog), sha: 'fork-sha' };
    if (endpoint === `repos/Luckyre/awesome-dsh-plugin/contents/${path}`) { state.file = Buffer.from(body.content, 'base64').toString('utf8'); if (state.foreignAfterPut) state.foreign = true; return {}; }
    if (endpoint === `repos/${upstream}/pulls`) { if (state.failPR) throw new Error('PR unavailable'); state.pr = { html_url: 'https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/999', head: { ref: 'market/dsh-trae-pat-pool-v0.16.2' } }; return state.pr; }
    throw new Error(`Unexpected API: ${method} ${endpoint}`);
  };
  return { state, api };
}

test('changes only the tarball and preserves CRLF and descriptions', () => {
  assert.equal(updateEntry(entry('0.15.1'), '0.16.2'), entry('0.16.2'));
  assert.equal(updateEntry(entry('0.16.2'), '0.16.2'), entry('0.16.2'));
  assert.throws(() => updateEntry(entry('0.17.0'), '0.16.2'), /downgrade/);
  assert.throws(() => updateEntry(entry('0.15.1').replace('url: https://github.com/Luckyre/', 'url: https://github.com/other/'), '0.16.2'), /repository/);
  assert.throws(() => updateEntry(entry('0.15.1') + `tarball: ${url('0.15.1')}\n`, '0.16.2'), /unique/);
});
test('preview verifies published assets without any remote writes', () => {
  const { state, api } = fixture();
  const result = syncMarket({ version: '0.16.2', api });
  assert.equal(result.status, 'preview');
  assert.equal(result.after, entry('0.16.2'));
  assert.deepEqual(state.mutations, []);
});
test('rejects unpublished, mismatched or missing release artifacts before writing', () => {
  for (const release of [{ draft: true }, { prerelease: true }, { assets: [] }, { assets: [{ name: 'dsh-trae-pat-pool-0.16.2.tgz', browser_download_url: url('0.15.1'), size: 100, state: 'uploaded' }] }]) {
    const { state, api } = fixture(); state.release = release;
    assert.throws(() => syncMarket({ version: '0.16.2', api, apply: true }), /release|asset/i);
    assert.deepEqual(state.mutations, []);
  }
  const { state, api } = fixture(); state.version = '0.16.1';
  assert.throws(() => syncMarket({ version: '0.16.2', api, apply: true }), /manifest/i);
  assert.deepEqual(state.mutations, []);
});
test('creates one PR, then reuses it without duplicate commits or PRs', () => {
  const { state, api } = fixture();
  const first = syncMarket({ version: '0.16.2', api, apply: true });
  assert.equal(first.status, 'created');
  assert.equal(state.file, entry('0.16.2'));
  const count = state.mutations.length;
  const again = syncMarket({ version: '0.16.2', api, apply: true });
  assert.equal(again.status, 'existing'); assert.equal(again.url, first.url);
  assert.equal(state.mutations.length, count);
});
test('resumes after PR creation failed and refuses unrelated branch changes', () => {
  const { state, api } = fixture(); state.failPR = true;
  assert.throws(() => syncMarket({ version: '0.16.2', api, apply: true }), /PR unavailable/);
  state.failPR = false;
  assert.equal(syncMarket({ version: '0.16.2', api, apply: true }).status, 'created');
  assert.equal(state.mutations.filter((m) => m.method === 'PUT').length, 1);
  state.foreign = true;
  assert.throws(() => syncMarket({ version: '0.16.2', api, apply: true }), /unrelated/);
});
test('refuses unrelated changes added after writing the entry', () => {
  const { state, api } = fixture(); state.foreignAfterPut = true;
  assert.throws(() => syncMarket({ version: '0.16.2', api, apply: true }), /unrelated/);
  assert.equal(state.pr, null);
});

test('already collected is a no-op and invalid versions do not call APIs', () => {
  const { state, api } = fixture(); state.catalog = entry('0.16.2');
  assert.equal(syncMarket({ version: '0.16.2', api, apply: true }).status, 'current');
  assert.deepEqual(state.mutations, []);
  assert.throws(() => syncMarket({ version: '0.16.2-beta.1', api: () => assert.fail('API called') }), /version/);
});
