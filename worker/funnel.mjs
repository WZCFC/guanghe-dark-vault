const funnelSources = new Map([
  ['https://guanghe-dark-vault.fc545123.chatgpt.site', 'full'],
  ['https://wzcfc.github.io', 'github'],
]);
const funnelId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function validFunnelEvent(e) {
  if (!e || !funnelId.test(e.visitor) || !['live', 'test'].includes(e.traffic)) return false;
  if (e.mode === 'site') return e.run === '' && e.step === 'visit';
  if (!funnelId.test(e.run) || !['solo', 'online'].includes(e.mode)) return false;
  if (['start', 'bid', 'settle'].includes(e.step)) return true;
  if (e.mode === 'online') return /^(enter|finish)[1-3]$/.test(e.step);
  return /^(enter|finish)[1-5]$/.test(e.step) || ['qualified3', 'awardable3', 'paid'].includes(e.step);
}

async function funnelSummary(request, env) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!env.VAULT_INSIGHTS_READER || request.headers.get('Authorization') !== 'Bearer ' + env.VAULT_INSIGHTS_READER) {
    return new Response(null, { status: 403, headers });
  }
  if (request.method !== 'GET') return new Response(null, { status: 405, headers });
  const source = new URL(request.url).searchParams.get('source') ?? 'all';
  if (!['all', 'full', 'github'].includes(source)) return new Response(null, { status: 400, headers });
  // An owner can reclassify confirmed QA browser IDs without deleting or rewriting the original events.
  const qa = [...new Set((env.VAULT_FUNNEL_TEST_VISITORS ?? '').split(',').map(s => s.trim()).filter(id => funnelId.test(id)))];
  const relation = qa.length ? 'classified' : 'vault_funnel';
  const classify = qa.length ? 'WITH classified AS (SELECT source, CASE WHEN visitor IN (' +
    qa.map(() => '?').join(',') + ") THEN 'test' ELSE traffic END AS traffic, visitor, mode, run, step FROM vault_funnel) " : '';
  const where = source === 'all' ? '' : ' WHERE e.source = ?';
  const query = sql => {
    const statement = env.DB.prepare(classify + sql);
    const args = source === 'all' ? qa : [...qa, source];
    return args.length ? statement.bind(...args) : statement;
  };
  const counts = 'COUNT(DISTINCT e.visitor) AS people, COUNT(DISTINCT NULLIF(e.run,\'\')) AS runs';
  const table = ' FROM ' + relation + ' e';
  const grouped = query('SELECT e.traffic, e.mode, e.step, ' + counts + table + where + ' GROUP BY e.traffic, e.mode, e.step');
  const combined = query("SELECT e.traffic, 'all' AS mode, e.step, " + counts + table + where + ' GROUP BY e.traffic, e.step');
  // Join on the same run. A fourth round in another game cannot convert a third-round decision.
  const continued = query("SELECT e.traffic, 'solo' AS mode, e.step || '_continued' AS step, " + counts + table +
    (where ? where + ' AND ' : ' WHERE ') +
    "e.mode='solo' AND e.step IN ('qualified3','awardable3') AND EXISTS (SELECT 1 FROM " + relation + " n " +
    "WHERE n.traffic=e.traffic AND n.source=e.source AND n.mode=e.mode AND n.run=e.run AND n.step='enter4') " +
    'GROUP BY e.traffic, e.step');
  const result = await env.DB.batch([grouped, combined, continued]);
  return Response.json({ source, asOf: Date.now(), rows: result.flatMap(r => r.results) }, { headers });
}

async function funnelRequest(request, env, path) {
  if (path.endsWith('/summary')) return funnelSummary(request, env);
  const origin = request.headers.get('Origin');
  const source = funnelSources.get(origin);
  const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin' };
  if (!source) return new Response(null, { status: 403, headers });
  headers['Access-Control-Allow-Origin'] = origin;
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
  headers['Access-Control-Allow-Headers'] = 'Content-Type';
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });
  if (Number(request.headers.get('Content-Length')) > 10000) return new Response(null, { status: 413, headers });
  const body = await request.text();
  if (body.length > 10000) return new Response(null, { status: 413, headers });
  let events;
  try { events = JSON.parse(body); } catch {}
  if (!Array.isArray(events) || events.length < 1 || events.length > 32 || !events.every(validFunnelEvent) ||
      (source === 'github' && events.some(e => e.mode === 'online'))) return new Response(null, { status: 400, headers });
  const insert = env.DB.prepare('INSERT OR IGNORE INTO vault_funnel (source,traffic,visitor,mode,run,step,received) VALUES (?,?,?,?,?,?,?)');
  const now = Date.now();
  await env.DB.batch(events.map(e => insert.bind(source, e.traffic, e.visitor, e.mode, e.run, e.step, now)));
  return new Response(null, { status: 204, headers });
}
