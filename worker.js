// NeXverse server: serves the game files and a small account API for saving progress.
//   POST /api/register  {username, password}  -> {token, username}
//   POST /api/login     {username, password}  -> {token, username}
//   POST /api/logout    (Bearer token)
//   GET  /api/save      (Bearer token)        -> {save, savedAt}
//   PUT  /api/save      (Bearer token) {save} -> {savedAt}
//   GET  /api/leaderboard?board=tower|exped|clear_desert|clear_ocean|clear_city
//   POST /api/leaderboard (Bearer token) {board, value, character}
// Storage: the SAVES key-value namespace. Passwords are never stored, only a salted PBKDF2 hash.
const SESSION_DAYS = 30;
const MAX_SAVE = 512 * 1024;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (msg, status = 400) => json({ error: msg }, status);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function hashPw(pw, saltHex) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256));
}
function sameHex(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function newSession(env, name) {
  const token = randHex(32);
  await env.SAVES.put('sess:' + token, name, { expirationTtl: SESSION_DAYS * 86400 });
  return token;
}
async function userFromToken(env, req) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
  return m ? await env.SAVES.get('sess:' + m[1]) : null;
}
async function readBody(req) { try { return await req.json(); } catch (e) { return null; } }
function checkCreds(b) {
  if (!b || typeof b.username !== 'string' || typeof b.password !== 'string') return 'Enter a username and password.';
  if (!/^[A-Za-z0-9_]{3,20}$/.test(b.username)) return 'Usernames are 3-20 letters, numbers or _.';
  if (b.password.length < 6 || b.password.length > 100) return 'Passwords need at least 6 characters.';
  return null;
}

// ---- Leaderboards: top 50 per board, one entry per player (their best) ----
const BOARDS = {
  tower: { better: 'high', max: 500 },          // highest Tower floor cleared
  exped: { better: 'high', max: 100000 },       // biggest Expedition bag extracted
  clear_desert: { better: 'low', min: 60 },     // fastest map clear, seconds
  clear_ocean: { better: 'low', min: 60 },
  clear_city: { better: 'low', min: 60 },
};
async function getBoard(env, b) { return JSON.parse(await env.SAVES.get('lb:' + b) || '[]'); }
async function leaderboardApi(req, env, url, name) {
  if (req.method === 'GET') {
    const b = url.searchParams.get('board'); if (!BOARDS[b]) return fail('Unknown board.');
    return json({ board: b, entries: await getBoard(env, b) });
  }
  if (!name) return fail('Log in to post scores.', 401);
  const body = await readBody(req); const B = body && BOARDS[body.board];
  if (!B || typeof body.value !== 'number' || !isFinite(body.value)) return fail('Bad score.');
  const v = Math.round(body.value * 10) / 10;
  if ((B.max && (v < 0 || v > B.max)) || (B.min && v < B.min)) return fail('Score out of range.');
  const u = JSON.parse(await env.SAVES.get('user:' + name) || 'null'); if (!u) return fail('Unknown player.', 401);
  const list = await getBoard(env, body.board);
  const better = (a, c) => B.better === 'high' ? a > c : a < c;
  const i = list.findIndex(e => e.k === name);
  if (i >= 0 && !better(v, list[i].v)) return json({ ok: true, improved: false });
  if (i >= 0) list.splice(i, 1);
  const g = await env.SAVES.get('uclan:' + name);
  list.push({ k: name, u: u.display, g: g || undefined, v, c: String(body.character || '').slice(0, 24), t: Date.now() });
  list.sort((a, c) => B.better === 'high' ? c.v - a.v : a.v - c.v);
  await env.SAVES.put('lb:' + body.board, JSON.stringify(list.slice(0, 50)));
  const rank = list.findIndex(e => e.k === name) + 1;
  return json({ ok: true, improved: true, rank: rank <= 50 ? rank : null });
}

// ---- Clans: up to 20 members, a 3-5 letter tag, joined with a 6-letter code ----
const CLAN_MAX = 20;
async function clanOf(env, name) { const t = await env.SAVES.get('uclan:' + name); return t ? JSON.parse(await env.SAVES.get('clan:' + t) || 'null') : null; }
const clanView = c => c && ({ name: c.name, tag: c.tag, code: c.code, owner: c.ownerDisplay, members: c.members.map(m => m.u) });
async function clanApi(req, env, path, name) {
  if (path === '/api/clan/top' && req.method === 'GET') {
    const [tw, ex] = [await getBoard(env, 'tower'), await getBoard(env, 'exped')];
    const sc = {};
    for (const e of tw) if (e.g) sc[e.g] = (sc[e.g] || 0) + e.v * 10;
    for (const e of ex) if (e.g) sc[e.g] = (sc[e.g] || 0) + e.v;
    const out = [];
    for (const tag of Object.keys(sc)) { const c = JSON.parse(await env.SAVES.get('clan:' + tag) || 'null'); if (c) out.push({ tag, name: c.name, members: c.members.length, v: Math.round(sc[tag]) }); }
    out.sort((a, b) => b.v - a.v); return json({ entries: out.slice(0, 50) });
  }
  if (!name) return fail('Log in to use clans.', 401);
  const me = JSON.parse(await env.SAVES.get('user:' + name) || 'null'); if (!me) return fail('Unknown player.', 401);
  if (path === '/api/clan/me' && req.method === 'GET') return json({ clan: clanView(await clanOf(env, name)) });
  if (path === '/api/clan/create' && req.method === 'POST') {
    if (await clanOf(env, name)) return fail('Leave your clan first.');
    const b = await readBody(req) || {}; const tag = String(b.tag || '').toUpperCase(), cname = String(b.name || '').trim();
    if (!/^[A-Z0-9]{3,5}$/.test(tag)) return fail('Tags are 3-5 letters or numbers.');
    if (!/^[A-Za-z0-9 _'-]{3,24}$/.test(cname)) return fail('Clan names are 3-24 letters, numbers or spaces.');
    if (await env.SAVES.get('clan:' + tag)) return fail('That tag is taken.', 409);
    let code; do { code = randHex(3).toUpperCase(); } while (await env.SAVES.get('clancode:' + code));
    const c = { name: cname, tag, code, owner: name, ownerDisplay: me.display, members: [{ k: name, u: me.display }], created: Date.now() };
    await env.SAVES.put('clan:' + tag, JSON.stringify(c)); await env.SAVES.put('clancode:' + code, tag); await env.SAVES.put('uclan:' + name, tag);
    return json({ clan: clanView(c) });
  }
  if (path === '/api/clan/join' && req.method === 'POST') {
    if (await clanOf(env, name)) return fail('Leave your clan first.');
    const b = await readBody(req) || {}; const tag = await env.SAVES.get('clancode:' + String(b.code || '').toUpperCase().trim());
    const c = tag && JSON.parse(await env.SAVES.get('clan:' + tag) || 'null'); if (!c) return fail('No clan has that code.', 404);
    if (c.members.length >= CLAN_MAX) return fail('That clan is full (20 members).');
    c.members.push({ k: name, u: me.display });
    await env.SAVES.put('clan:' + tag, JSON.stringify(c)); await env.SAVES.put('uclan:' + name, tag);
    return json({ clan: clanView(c) });
  }
  if (path === '/api/clan/leave' && req.method === 'POST') {
    const c = await clanOf(env, name); if (!c) return json({ clan: null });
    c.members = c.members.filter(m => m.k !== name); await env.SAVES.delete('uclan:' + name);
    if (!c.members.length) { await env.SAVES.delete('clan:' + c.tag); await env.SAVES.delete('clancode:' + c.code); }
    else { if (c.owner === name) { c.owner = c.members[0].k; c.ownerDisplay = c.members[0].u; } await env.SAVES.put('clan:' + c.tag, JSON.stringify(c)); }
    return json({ clan: null });
  }
  return fail('Not found.', 404);
}
async function api(req, env, path) {
  if (!env.SAVES) return fail('Accounts are not set up on the server yet.', 503);
  if (path === '/api/register' && req.method === 'POST') {
    const b = await readBody(req); const bad = checkCreds(b); if (bad) return fail(bad);
    const name = b.username.toLowerCase();
    if (await env.SAVES.get('user:' + name)) return fail('That username is taken.', 409);
    const salt = randHex(16);
    await env.SAVES.put('user:' + name, JSON.stringify({ display: b.username, salt, hash: await hashPw(b.password, salt), created: Date.now() }));
    return json({ token: await newSession(env, name), username: b.username });
  }
  if (path === '/api/login' && req.method === 'POST') {
    const b = await readBody(req); const bad = checkCreds(b); if (bad) return fail('Wrong username or password.', 401);
    const name = b.username.toLowerCase();
    const lockKey = 'fail:' + name; const fails = +(await env.SAVES.get(lockKey) || 0);
    if (fails >= 10) return fail('Too many tries. Wait 15 minutes and try again.', 429);
    const u = JSON.parse(await env.SAVES.get('user:' + name) || 'null');
    if (!u || !sameHex(await hashPw(b.password, u.salt), u.hash)) {
      await env.SAVES.put(lockKey, String(fails + 1), { expirationTtl: 900 });
      return fail('Wrong username or password.', 401);
    }
    return json({ token: await newSession(env, name), username: u.display });
  }
  if (path.startsWith('/api/clan/')) return clanApi(req, env, path, await userFromToken(env, req));
  if (path === '/api/leaderboard') return leaderboardApi(req, env, new URL(req.url), await userFromToken(env, req));
  const name = await userFromToken(env, req);
  if (!name) return fail('Please log in again.', 401);
  if (path === '/api/logout' && req.method === 'POST') {
    await env.SAVES.delete('sess:' + (req.headers.get('authorization') || '').slice(7)); return json({ ok: true });
  }
  if (path === '/api/save' && req.method === 'GET') {
    const s = JSON.parse(await env.SAVES.get('save:' + name) || 'null');
    return json(s || { save: null, savedAt: 0 });
  }
  if (path === '/api/save' && req.method === 'PUT') {
    const text = await req.text(); if (text.length > MAX_SAVE) return fail('Save is too big.', 413);
    let b; try { b = JSON.parse(text); } catch (e) { return fail('Bad save.'); }
    if (!b || typeof b.save !== 'object') return fail('Bad save.');
    const savedAt = Date.now();
    await env.SAVES.put('save:' + name, JSON.stringify({ save: b.save, savedAt }));
    return json({ savedAt });
  }
  return fail('Not found.', 404);
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url.pathname); } catch (e) { return fail('Server error.', 500); }
    }
    return env.ASSETS.fetch(req);
  },
};
