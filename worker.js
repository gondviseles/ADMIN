/* Napi meglepetés – szerveroldali sorsoló (Cloudflare Worker, ingyenes csomag).
   Titkok/változók: SA = Firebase szolgáltatásfiók JSON (Secret!), ADMINS = admin e-mailek vesszővel, ORIGINS = engedélyezett címek vesszővel. */
let tok, jwks;
const enc = new TextEncoder();
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
const rand = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return ((a[0] >>> 5) * 67108864 + (a[1] >>> 6)) / 2 ** 53; };
const fail = (status, msg, extra) => { throw Object.assign(new Error(msg), { status, extra }); };
const val = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : typeof v === 'object' ? { mapValue: { fields: fields(v) } } : typeof v === 'boolean' ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : typeof v === 'number' ? { doubleValue: v } : { stringValue: String(v) };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const js = v => 'integerValue' in v ? +v.integerValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(js) : 'mapValue' in v ? obj(v.mapValue.fields) : 'nullValue' in v ? null : Object.values(v)[0];
const obj = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, js(v)]));

async function access(env) {
  if (tok && tok.exp > Date.now()) return tok.v;
  const sa = JSON.parse(env.SA), now = Math.floor(Date.now() / 1000);
  const part = o => b64(enc.encode(JSON.stringify(o)));
  const body = part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const key = await crypto.subtle.importKey('pkcs8', unb(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(body)));
  const r = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: body + '.' + sig }) })).json();
  if (!r.access_token) fail(500, 'Szerverbeállítási hiba.');
  tok = { v: r.access_token, exp: Date.now() + 3e6 }; return tok.v;
}
async function user(req, env) {
  const [h, p, s] = (req.headers.get('Authorization') || '').replace('Bearer ', '').split('.');
  if (!s) fail(401, 'Jelentkezzen be.');
  const head = JSON.parse(new TextDecoder().decode(unb(h))), c = JSON.parse(new TextDecoder().decode(unb(p))), pid = JSON.parse(env.SA).project_id;
  if (!jwks || jwks.exp < Date.now()) jwks = { exp: Date.now() + 36e5, k: (await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()).keys };
  const jwk = jwks.k.find(k => k.kid === head.kid);
  const ok = jwk && head.alg === 'RS256' && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']), unb(s), enc.encode(h + '.' + p));
  if (!ok || c.aud !== pid || c.iss !== 'https://securetoken.google.com/' + pid || c.exp * 1000 < Date.now() || !c.sub) fail(401, 'Lejárt belépés, lépjen be újra.');
  return c;
}
function db(env) {
  const root = `projects/${JSON.parse(env.SA).project_id}/databases/(default)/documents`;
  const call = async (path, body) => {
    const r = await fetch('https://firestore.googleapis.com/v1/' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + await access(env), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.status === 404) return null;
    if (!r.ok) {
      console.log('Firestore hiba', r.status, await r.text());   // a Cloudflare naplóban (Logs) látszik az ok
      fail(r.status === 409 ? 409 : 500, 'Adatbázis-hiba, próbálja újra.');
    }
    return r.json();
  };
  return {
    del: name => call(root + ':commit', { writes: [{ delete: name }] }),
    tokens: async uid => ((await call(`${root}/members/${uid}/tokens`))?.documents || []).map(d => ({ name: d.name, token: d.fields.token?.stringValue })),
    due: async (now, limit) => {
      const f = (op, v) => ({ fieldFilter: { field: { fieldPath: 'due' }, op, value: val(v) } });
      const r = await call(root + ':runQuery', { structuredQuery: { from: [{ collectionId: 'drawUsers' }], where: { compositeFilter: { op: 'AND', filters: [f('GREATER_THAN', 0), f('LESS_THAN_OR_EQUAL', now)] } }, orderBy: [{ field: { fieldPath: 'due' } }], limit } });
      return (r || []).filter(x => x.document).map(x => ({ uid: x.document.name.split('/').pop(), ...obj(x.document.fields) }));
    },
    begin: async () => (await call(root + ':beginTransaction', {})).transaction,
    rollback: transaction => call(root + ':rollback', { transaction }),
    byEmail: async email => {
      const r = await call(root + ':runQuery', { structuredQuery: { from: [{ collectionId: 'members' }], where: { fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: val(email) } }, limit: 1 } });
      return (r || []).find(x => x.document)?.document.name.split('/').pop();
    },
    get: async (p, tx) => { const d = await call(`${root}/${p}${tx ? '?transaction=' + encodeURIComponent(tx) : ''}`); return d && obj(d.fields); },
    commit: (writes, transaction) => call(root + ':commit', { writes, transaction }),
    set: (p, o) => ({ update: { name: `${root}/${p}`, fields: fields(o) } }),
    add: (p, k, n) => ({ transform: { document: `${root}/${p}`, fieldTransforms: [{ fieldPath: k, increment: val(n) }] } }),
  };
}
const active = c => c && (c.mode === 'permanent' || (c.mode === 'timed' && Date.now() >= c.from && Date.now() <= c.to));

/* Nyerő időpontok: a tárgy időszakát annyi egyenlő részre osztjuk, ahány darab van; mindegyikben egy véletlen pillanat,
   két időpont között legalább minGapHours. */
function moments(prize) {
  const { qty, from, to } = prize, gap = (prize.minGapHours || 0) * 36e5, start = Math.max(from, Date.now()), slot = (to - start) / qty;
  if (!(qty > 0 && qty <= 200 && slot > 0 && slot >= gap)) fail(400, `„${prize.name}”: az időszakba nem fér bele ${qty} darab ekkora időközzel.`);
  let prev = -Infinity;
  return Array.from({ length: qty }, (_, i) => {
    const lo = Math.max(start + i * slot, prev + gap), hi = start + (i + 1) * slot;
    prev = Math.floor(lo + rand() * Math.max(0, hi - lo));
    return { id: crypto.randomUUID(), prize: prize.id, at: prev, claimed: false };
  });
}
/* Tranzakció: hiba esetén azonnal visszavonjuk, különben a zárolás percekig bent ragad, és mindenki „Adatbázis-hibát” kap.
   Ütközésnél (409: két kérés egyszerre) magától újrapróbálja. */
async function inTx(store, fn) {
  for (let i = 1; ; i++) {
    const tx = await store.begin();
    try { return await fn(tx); }
    catch (e) {
      await store.rollback(tx).catch(() => {});
      if (e.status !== 409 || i >= 4) throw e;
      await new Promise(r => setTimeout(r, i * 150 + rand() * 250));
    }
  }
}
/* Meglévő nyereményeket nem írunk felül: csak a még időpont nélküli tárgyakhoz generál. */
const init = store => inTx(store, async tx => {
  const cfg = await store.get('draw/config', tx), st = await store.get('drawPrivate/state', tx) || { moments: [], last: {} };
  const have = new Set(st.moments.map(m => m.prize));
  const add = cfg.prizes.filter(p => p.type === 'item' && !have.has(p.id)).flatMap(moments);
  st.moments.push(...add);
  await store.commit([store.set('drawPrivate/state', st)], tx);
  return { created: add.length };
});
const today = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
async function spin(store, u, accept) {
  /* ami zárolás nélkül eldönthető, azt még a tranzakció előtt ellenőrizzük */
  if (!u.email_verified) fail(403, 'Előbb erősítse meg az e-mail-címét.');
  const cfg = await store.get('draw/config');
  if (!active(cfg)) fail(403, 'A játék most nem elérhető.');
  if (accept !== cfg.rulesVersion) fail(412, 'Pörgetés előtt előbb fogadja el a játékszabályzatot.');
  return inTx(store, tx => draw(store, u, accept, cfg, tx));
}
async function draw(store, u, accept, cfg, tx) {
  const [me, mine, st] = [await store.get('members/' + u.sub, tx), await store.get('drawUsers/' + u.sub, tx), await store.get('drawPrivate/state', tx) || { moments: [], last: {} }];
  if (!me || me.suspended) fail(403, 'Ehhez aktív hűségfiók szükséges.');
  const now = Date.now(), next = (mine?.last || 0) + cfg.cooldownHours * 36e5;
  const extra = mine?.extra || 0, useExtra = now < next && extra > 0;   // admin által adott extra pörgetés
  if (now < next && !useExtra) fail(429, 'Még nem pörgethet.', { next });
  /* 1. esedékes tárgynyeremény (a tranzakció zárolja az állapotot, így egy időpontot csak egyvalaki kaphat) */
  const m = st.moments.filter(x => !x.claimed && x.at <= now).sort((a, b) => a.at - b.at).find(x => {
    const p = cfg.prizes.find(q => q.id === x.prize);
    return p && now <= p.to && now - (st.last[p.id] || 0) >= (p.minGapHours || 0) * 36e5;
  });
  let prize = m && cfg.prizes.find(p => p.id === m.prize);
  const daily = st.daily?.day === today(now) ? st.daily : { day: today(now), count: {} };
  /* 2. különben „cédulás doboz”: 100 pörgetésre pontosan annyi cédula jut egy nyereményre, amennyit az admin megadott.
     Minden pörgetés kivesz egyet; ha nincs több húzható cédula, új kör indul. Időszakon kívüli / napi korlátot elért sor kimarad. */
  if (!prize) {
    const all = cfg.prizes.filter(p => p.type !== 'item' && p.weight > 0);
    const ok = p => (!p.from || now >= p.from) && (!p.to || now <= p.to)
      && (!p.daily || (daily.count[p.id] || 0) < p.daily)
      && (p.type !== 'respin' || mine?.respinDay !== daily.day);
    const full = () => Object.fromEntries(all.map(p => [p.id, p.weight]));
    const key = all.map(p => p.id + ':' + p.weight).join('|');
    if (st.bag?.key !== key) st.bag = { key, left: full() };
    let pool = all.filter(p => ok(p) && st.bag.left[p.id] > 0);
    if (!pool.length) { st.bag.left = full(); pool = all.filter(ok); }
    let r = rand() * pool.reduce((a, p) => a + st.bag.left[p.id], 0);
    prize = pool.find(p => (r -= st.bag.left[p.id]) < 0);
    if (prize) st.bag.left[prize.id]--;
  }
  if (!prize) fail(500, 'Nincs beállított nyeremény.');
  const again = prize.type === 'respin';   // újrapörgetésnél nem indul el a várakozási idő
  const left = useExtra && !again ? extra - 1 : extra;   // extra pörgetés nem indítja újra a várakozást
  const after = useExtra ? mine.last : again ? 0 : now;
  const writes = [store.set('drawUsers/' + u.sub, { last: after, extra: left, rulesVersion: accept, respinDay: again ? daily.day : mine?.respinDay || '', notify: !!mine?.notify, due: useExtra ? mine.due || 0 : mine?.notify && !again ? now + cfg.cooldownHours * 36e5 : 0 })];
  const audit = crypto.randomUUID(), mp = 'members/' + u.sub;
  if (m) { Object.assign(m, { claimed: true, uid: u.sub, claimedAt: now }); st.last[prize.id] = now; }
  if (prize.daily) { daily.count[prize.id] = (daily.count[prize.id] || 0) + 1; st.daily = daily; }
  writes.push(store.set('drawPrivate/state', st));
  writes.push(store.set('drawAudit/' + audit, { uid: u.sub, at: new Date(now), prizeId: prize.id, prize: prize.name, type: prize.type, momentId: m?.id || null, rulesVersion: accept }));
  if (prize.type === 'points') writes.push(store.add(mp, 'points', prize.value), store.set(`${mp}/log/${audit}`, { delta: prize.value, note: cfg.title + ': ' + prize.name, at: new Date(now) }));
  if (prize.type === 'coupon' || prize.type === 'item') {
    const code = 'NY' + audit.replace(/-/g, '').slice(0, 12).toUpperCase(), to = new Date(now + (cfg.validDays || 30) * 864e5), title = 'Nyeremény: ' + prize.name;
    writes.push(store.set('coupons/' + code, { type: 'discount', value: prize.type === 'item' ? 100 : prize.value, single: true, title, from: new Date(now), to }),
      store.set('used/' + code, { uid: u.sub }), store.set(`${mp}/claims/${code}`, { title, type: 'discount', redeemed: false, at: new Date(now), to, ...(prize.img ? { img: prize.img } : {}) }));
  }
  await store.commit(writes, tx);
  return { id: prize.id, name: prize.name, type: prize.type, slice: cfg.prizes.findIndex(p => p.id === prize.id), next: after ? after + cfg.cooldownHours * 36e5 : 0, extra: left };
}
/* Értesítés kérése / lemondása a következő pörgetésről */
const setNotify = (store, u, on) => inTx(store, async tx => {
  const mine = await store.get('drawUsers/' + u.sub, tx) || { last: 0 }, cfg = await store.get('draw/config', tx);
  const next = (mine.last || 0) + (cfg?.cooldownHours || 24) * 36e5;
  await store.commit([store.set('drawUsers/' + u.sub, { ...mine, notify: !!on, due: on && next > Date.now() ? next : 0 })], tx);
  return { notify: !!on };
});
/* Admin: extra pörgetés egy tagnak e-mail-cím alapján (teszteléshez) */
async function addExtra(store, email, n) {
  email = String(email || '').trim(); n = Math.floor(+n);
  if (!email || !(n >= 1 && n <= 50)) fail(400, 'Adjon meg e-mail-címet és 1–50 közötti darabszámot.');
  const uid = await store.byEmail(email) || await store.byEmail(email.toLowerCase());
  if (!uid) fail(404, 'Nincs ilyen e-mail-című hűségtag.');
  return inTx(store, async tx => {
    const mine = await store.get('drawUsers/' + uid, tx) || { last: 0 };
    const extra = (mine.extra || 0) + n;
    await store.commit([store.set('drawUsers/' + uid, { ...mine, extra })], tx);
    return { extra };
  });
}
/* Időzített futás (Cron): szól, akinek újra lehet pörgetnie. Egy futásban legfeljebb 8 fő (ingyenes csomag korlátja). */
async function remind(env) {
  const store = db(env), now = Date.now(), cfg = await store.get('draw/config'), pid = JSON.parse(env.SA).project_id;
  if (!active(cfg)) return;
  for (const d of await store.due(now, 8)) {
    const { uid, ...doc } = d, me = await store.get('members/' + uid);
    const writes = [store.set('drawUsers/' + uid, { ...doc, due: 0 })];
    if (me && !me.suspended) writes.push(store.set(`members/${uid}/notifs/${crypto.randomUUID()}`, { text: cfg.title + ': újra pörgethet!', link: '/porgetes', read: false, at: new Date(now) }));
    await store.commit(writes);
    if (!me || me.suspended) continue;
    for (const t of (await store.tokens(uid)).slice(0, 2)) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${pid}/messages:send`, { method: 'POST', headers: { Authorization: 'Bearer ' + await access(env), 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token: t.token, data: { title: cfg.title, body: 'Újra pörgethet!', url: '/porgetes' } } }) });
      if (r.status === 404) await store.del(t.name);
    }
  }
}
export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(remind(env)); },
  async fetch(req, env) {
    const origin = req.headers.get('Origin'), list = (env.ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '')), ok = list.includes(origin);
    const head = { 'Access-Control-Allow-Origin': ok ? origin : 'null', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Cache-Control': 'no-store' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: head });
    /* Ellenőrzés: a Worker címét böngészőben megnyitva ezt kell látni. Titkot nem ad ki. */
    if (req.method === 'GET') { let sa = false; try { sa = !!JSON.parse(env.SA).private_key; } catch {} return Response.json({ porgetes: 'rendben', verzio: 6, SA: sa, engedelyezett: ok }, { headers: { ...head, 'Access-Control-Allow-Origin': '*' } }); }
    try {
      if (!ok || req.method !== 'POST') fail(403, 'Nem engedélyezett.');
      const u = await user(req, env), store = db(env), path = new URL(req.url).pathname, body = await req.json().catch(() => ({}));
      let out;
      const admin = () => { if (!u.email_verified || !(env.ADMINS || '').split(',').map(s => s.trim()).includes(u.email)) fail(403, 'Csak admin.'); };
      if (path === '/idopontok' || path === '/init') { admin(); out = await init(store); }
      else if (path === '/extra') { admin(); out = await addExtra(store, body.email, body.n); }
      else if (path === '/status') { const d = await store.get('drawUsers/' + u.sub); out = { next: (d?.last || 0) + ((await store.get('draw/config'))?.cooldownHours || 0) * 36e5, notify: !!d?.notify, extra: d?.extra || 0, accepted: d?.rulesVersion ?? null }; }
      else if (path === '/notify') out = await setNotify(store, u, body.on === true);
      else if (path === '/spin') out = await spin(store, u, body.accept);
      else fail(404, 'Nincs ilyen.');
      return Response.json(out, { headers: head });
    } catch (e) {
      return Response.json({ error: e.status ? e.message : 'Váratlan hiba.', ...e.extra }, { status: e.status || 500, headers: head });
    }
  },
};
