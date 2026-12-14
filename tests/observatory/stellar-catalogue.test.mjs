import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const worker = await readFile(new URL('../../data-analytics-worker.js', import.meta.url), 'utf8');
const catalogue = await readFile(new URL('../../data/exoplanets.jsonl', import.meta.url), 'utf8');

// Exercise the worker itself, including streamed parsing; no external request.
async function analyse(payload, chunkSize = 0) {
  let receive, reply;
  const self = {
    addEventListener(name, callback) { assert.equal(name, 'message'); receive = callback; },
    postMessage(value) { reply = structuredClone(value); }
  };
  const bytes = new TextEncoder().encode(payload);
  let offset = 0;
  const body = chunkSize ? { getReader: () => ({
    async read() {
      if (offset >= bytes.length) return { done: true };
      const value = bytes.subarray(offset, offset + chunkSize);
      offset += chunkSize;
      return { done: false, value };
    }
  }) } : undefined;
  const fetch = async () => ({ ok: true, text: async () => payload, body });
  vm.runInNewContext(worker, { self, fetch, TextDecoder });
  await receive({ data: { type: 'analyse', url: 'local-fixture.jsonl' } });
  return reply;
}

test('blank, unavailable and invalid scores are distinct from genuine zeros and endpoints', async () => {
  const scores = [null, '', undefined, '  ', false, true, -0.1, 1.12, 'unknown',
    0, '0', .19999, .2, .4, .6, .8, '0.999', 1];
  const payload = scores.map((score, i) => JSON.stringify({
    kepid: 'α-' + (i % 4), status: 'CANDIDATE', score
  })).join('\r\n');
  const flat = await analyse(payload);
  assert.equal(flat.type, 'result');
  assert.equal(flat.stats.uniqueSystems, 4);
  assert.equal(flat.stats.rows, scores.length);
  assert.equal(flat.stats.candidates, scores.length);
  assert.equal(flat.stats.missingScores, 4);
  assert.equal(flat.stats.invalidScores, 5);
  assert.deepEqual(flat.stats.scoreBins, [3, 1, 1, 1, 3]);
  assert.deepEqual(await analyse(payload, 7), flat);
});

test('every local release record is accounted for, without rounding at bin edges', async t => {
  const rows = catalogue.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  const reply = await analyse(catalogue, 65533);
  assert.equal(reply.type, 'result');
  const { stats } = reply;
  const count = status => rows.filter(row => row.status === status).length;
  assert.equal(stats.rows, rows.length);
  assert.equal(stats.confirmed, count('Confirmed Planet'));
  assert.equal(stats.candidates, count('CANDIDATE'));
  assert.equal(stats.falsePositives, count('FALSE POSITIVE'));
  assert.equal(stats.confirmed + stats.candidates + stats.falsePositives + stats.other, stats.rows);
  const scores = rows.map(r => r.score).filter(n => typeof n === 'number' && n >= 0 && n <= 1);
  const edges = [0, 0.2, 0.4, 0.6, 0.8, Infinity];
  const expected = edges.slice(0, -1).map((edge, i) =>
    scores.filter(n => n >= edge && n < edges[i + 1]).length);
  assert.deepEqual(stats.scoreBins, expected);
  assert.equal(stats.missingScores, rows.filter(row => row.score == null).length);
  assert.equal(stats.missingScores + stats.invalidScores + scores.length, stats.rows);
  t.diagnostic(JSON.stringify({ ...stats, numericZeros: scores.filter(n => n === 0).length }));
});

test('invalid source never yields a partial catalogue', async () => {
  const result = await analyse('{"score":0}\ninvalid', 3);
  assert.equal(result.type, 'error');
  assert.equal(result.stats, undefined);
});
