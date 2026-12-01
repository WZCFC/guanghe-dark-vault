const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { runInNewContext } = require('node:vm');
const dispatch = runInNewContext(readFileSync(__dirname + '/worker/funnel.mjs', 'utf8') + '\nfunnelRequest', { Response, URL });
const full = 'https://guanghe-dark-vault.fc545123.chatgpt.site';
const github = 'https://wzcfc.github.io';
const reader = 'local-only-test';
function environment() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(__dirname + '/drizzle/0003_funnel.sql', 'utf8'));
  function prepared(query, args = []) {
    return { bind: (...values) => prepared(query, values), execute: () => ({ results: sql.prepare(query).all(...args) }) };
  }
  return { VAULT_INSIGHTS_READER: reader, DB: { prepare: prepared, batch: inputs => inputs.map(item => item.execute()) } };
}
const visit = (visitor, traffic = 'live') => ({ visitor, traffic, mode: 'site', run: '', step: 'visit' });
const stages = (visitor, run, steps, traffic = 'live', mode = 'solo') =>
  steps.map(step => ({ visitor, traffic, mode, run, step }));
function post(env, origin, items) {
  return dispatch(new Request(full + '/api/funnel', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(items) }), env, '/api/funnel');
}
function read(env, source, key = reader) {
  return dispatch(new Request(full + '/api/funnel/summary?source=' + source, { headers: { Authorization: 'Bearer ' + key } }), env, '/api/funnel/summary');
}
test('an anonymous collector cannot read totals, and only declared sources and steps can write', async () => {
  const env = environment(), id = crypto.randomUUID();
  assert.equal((await read(env, 'all', '')).status, 403);
  assert.equal((await post(env, 'https://example.invalid', [visit(id)])).status, 403);
  assert.equal((await post(env, github, stages(id, id, ['finish5'], 'live', 'online'))).status, 400);
  assert.equal((await post(env, github, [visit(id)])).headers.get('Access-Control-Allow-Origin'), github);
});
test('unique people, unique runs, traffic isolation and the exact third-round cohort', async () => {
  const env = environment(), a = crypto.randomUUID(), b = crypto.randomUUID();
  const [one, two, three, room] = Array.from({ length: 4 }, () => crypto.randomUUID());
  const events = [visit(a), ...stages(a, one, ['start', 'qualified3', 'awardable3', 'settle', 'paid']),
    ...stages(a, two, ['start', 'qualified3', 'enter4', 'settle']),
    ...stages(a, three, ['start', 'qualified3', 'awardable3', 'enter4', 'settle', 'paid'])];
  await post(env, full, events); await post(env, full, events);
  await post(env, full, [...stages(a, room, ['start'], 'live','online'), ...stages(b, room, ['start'], 'live','online'),visit(b)]);
  await post(env, github, [visit(b,'test'), ...stages(b, two, ['start', 'enter4'],'test')]);
  const { rows } = await (await read(env,'all')).json();
  const pair = (traffic, mode, step) => {const r=rows.find(x=>x.traffic===traffic && x.mode===mode && x.step===step); return [r.people,r.runs];};
  assert.deepEqual(pair('live','solo','awardable3'), [1,2]);
  assert.deepEqual(pair('live','solo','awardable3_continued'), [1,1]);
  assert.deepEqual(pair('live','solo','qualified3_continued'), [1,2]);
  assert.deepEqual(pair('live','all','start'), [2,4]);
  assert.deepEqual(pair('test','all','start'), [1,1]);
  assert.deepEqual(pair('live','online','start'), [2,1]);
  assert.ok((await (await read(env,'github')).json()).rows.every(r=>r.traffic==='test'));
  env.VAULT_FUNNEL_TEST_VISITORS=a;
  const moved=(await (await read(env,'full')).json()).rows;
  assert.ok(!moved.some(r=>r.traffic==='live'&&r.mode==='solo'));
  assert.deepEqual(moved.filter(r=>r.traffic==='test' && r.step==='awardable3_continued').map(r=>[r.people,r.runs]),[[1,1]]);
  assert.equal(moved.find(r=>r.traffic==='live'&&r.mode==='all'&&r.step==='visit').people,1);
});
