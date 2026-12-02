// NeXverse server: serves the game files and a small account API for saving progress.
//   POST /api/register  {username, password}  -> {token, username}
//   POST /api/login     {username, password}  -> {token, username}
//   POST /api/logout    (Bearer token)
//   GET  /api/save      (Bearer token)        -> {save, savedAt}
//   PUT  /api/save      (Bearer token) {save} -> {savedAt}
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
