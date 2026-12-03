// NeXverse accounts: username + password. Guests keep playing with progress saved in this browser; when they make an
// account, that progress moves into it. Logged-in players sync their progress to the server automatically.
(function () {
  const KEYS = ['limbusSurvivorsSave', 'limbusSurvivorsMeta', 'limbusSurvivorsSettings', 'limbusSurvivorsKeys'];
  const T = 'nxToken', U = 'nxUser', AT = 'nxCloudAt';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
  const snap = () => { const o = {}; for (const k of KEYS) { const v = ls.get(k); if (v != null) o[k] = v; } return o; };
  const apply = s => { for (const k of KEYS) { if (s[k] != null) ls.set(k, s[k]); else ls.del(k); } };
  async function call(path, method, body, keepalive) {
    const h = { 'content-type': 'application/json' }; const t = ls.get(T); if (t) h.authorization = 'Bearer ' + t;
    const r = await fetch(path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, keepalive: !!keepalive });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error(j.error || 'Could not reach the server.'), { status: r.status });
    return j;
  }
  let lastSent = JSON.stringify(snap()), busy = false;
  async function push(force, keepalive) {
    if (!ls.get(T) || busy) return; const s = snap(), str = JSON.stringify(s);
    if (!force && str === lastSent) return;
    busy = true;
    try { const r = await call('/api/save', 'PUT', { save: s }, keepalive); lastSent = str; ls.set(AT, String(r.savedAt)); setStatus('Progress saved to your account'); }
    catch (e) { if (e.status === 401) dropLogin(); }
    busy = false;
  }
  async function pull(afterLogin) {
    const r = await call('/api/save', 'GET');
    if (r.save && (afterLogin || r.savedAt > +(ls.get(AT) || 0))) { apply(r.save); ls.set(AT, String(r.savedAt)); location.reload(); return true; }
    if (!r.save) await push(true); // new account: guest progress moves into it
    return false;
  }
  function dropLogin() { ls.del(T); ls.del(U); ls.del(AT); draw(); }
  // ---- panel ----
  const css = `#acct{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(8,6,20,.72);font-family:'Trebuchet MS',Verdana,sans-serif;color:#fff}
#acct .box{width:min(380px,90vw);background:linear-gradient(180deg,#221d48,#16132e);border:2px solid #4a42a0;border-radius:18px;padding:22px 24px;box-shadow:0 0 30px rgba(120,80,255,.35)}
#acct h2{margin:0 0 4px;font-size:26px}#acct p{margin:0 0 14px;color:#cfc8ff;font-size:14px;line-height:1.35}
#acct input{width:100%;box-sizing:border-box;margin:0 0 10px;padding:11px 12px;border-radius:10px;border:1.5px solid #4a42a0;background:#0f0c26;color:#fff;font:16px 'Trebuchet MS',sans-serif;outline:none}#acct input:focus{border-color:#a35cff}
#acct .row{display:flex;gap:8px;margin-top:4px}#acct button{flex:1;padding:11px;border-radius:12px;border:0;font:bold 16px 'Trebuchet MS',sans-serif;color:#fff;cursor:pointer}
#acct .pri{background:linear-gradient(100deg,#ff3fb4,#b03cff 45%,#2fd6ff)}#acct .sec{background:#2f2a5a}#acct .x{position:absolute;right:14px;top:10px;flex:none;background:none;font-size:22px;padding:4px}
#acct .msg{min-height:18px;margin-top:10px;font-size:13px;color:#ffb3c7}#acct .ok{color:#8affb8}
#nxstat{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:41;background:rgba(18,14,44,.92);border:1.5px solid #4a42a0;border-radius:10px;padding:6px 14px;font:13px 'Trebuchet MS',sans-serif;color:#cfc8ff;opacity:0;transition:opacity .4s;pointer-events:none}`;
  let el, statT;
  function setStatus(t) { const s = document.getElementById('nxstat'); if (!s || !document.body.classList.contains('onmenu')) return; s.textContent = t; s.style.opacity = 1; clearTimeout(statT); statT = setTimeout(() => s.style.opacity = 0, 2200); }
  function build() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'acct';
    el.innerHTML = '<div class="box" style="position:relative"><button class="x" data-a="close">&times;</button><div class="in"></div></div>';
    document.body.appendChild(el);
    const s = document.createElement('div'); s.id = 'nxstat'; document.body.appendChild(s);
    el.addEventListener('click', e => { if (e.target === el) close(); });
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') act('login'); if (e.key === 'Escape') close(); });
    el.addEventListener('keyup', e => e.stopPropagation());
  }
  function draw() {
    const name = ls.get(U), huser = document.getElementById('huser');
    if (huser) huser.innerHTML = name ? name : 'Guest <small>&middot; Log in</small>';
    if (!el) return;
    const inner = el.querySelector('.in');
    if (name) inner.innerHTML = '<h2>' + name + '</h2><p>You are logged in. Your progress saves to your account automatically, so you can keep playing on any computer.</p><div class="row"><button class="pri" data-a="save">Save now</button><button class="sec" data-a="logout">Log out</button></div><div class="msg"></div>';
    else inner.innerHTML = '<h2>Your account</h2><p>Log in to load your progress on any computer. New here? Create an account and your current progress moves into it.</p><input id="acu" placeholder="Username" maxlength="20" autocomplete="username"><input id="acp" type="password" placeholder="Password (6+ characters)" maxlength="100" autocomplete="current-password"><div class="row"><button class="pri" data-a="login">Log in</button><button class="sec" data-a="register">Create account</button></div><div class="msg"></div>';
    inner.querySelectorAll('button[data-a]').forEach(b => b.onclick = () => act(b.dataset.a));
    el.querySelector('.x').onclick = close;
  }
  const msg = (t, ok) => { const m = el.querySelector('.msg'); if (m) { m.textContent = t; m.className = 'msg' + (ok ? ' ok' : ''); } };
  async function act(a) {
    try {
      if (a === 'close') return close();
      if (a === 'save') { await push(true); return msg('Saved!', true); }
      if (a === 'logout') {
        msg('Saving and logging out...', true); await push(true);
        try { await call('/api/logout', 'POST'); } catch (e) {}
        for (const k of KEYS) ls.del(k); dropLogin(); location.reload(); return;
      }
      const u = (document.getElementById('acu') || {}).value || '', p = (document.getElementById('acp') || {}).value || '';
      if (!u || !p) return msg('Enter a username and password.');
      msg(a === 'login' ? 'Logging in...' : 'Creating your account...', true);
      const r = await call(a === 'login' ? '/api/login' : '/api/register', 'POST', { username: u, password: p });
      ls.set(T, r.token); ls.set(U, r.username); ls.set(AT, '0');
      if (a === 'register') { await push(true); draw(); msg('Account created! Your progress is saved to it.', true); }
      else { const reloading = await pull(true); if (!reloading) { draw(); msg('Logged in!', true); } }
    } catch (e) { msg(e.message); }
  }
  function open() { if (!el) build(); draw(); el.style.display = 'flex'; const i = document.getElementById('acu'); if (i) setTimeout(() => i.focus(), 50); }
  function close() { if (el) el.style.display = 'none'; }
  // Leaderboards: guests can view; logged-in players post their best.
  async function submitScore(board, value, character) {
    if (!ls.get(T)) return null;
    try { return await call('/api/leaderboard', 'POST', { board, value, character }); } catch (e) { return null; }
  }
  async function board(b) { const r = await call('/api/leaderboard?board=' + b, 'GET'); return r.entries || []; }
  const clan = (act, body) => call('/api/clan/' + act, body ? 'POST' : 'GET', body);
  window.NX_ACCOUNT = { open, push, submitScore, board, clan, user: () => ls.get(U) };
  addEventListener('DOMContentLoaded', () => {
    if (!el) build(); draw();
    const bar = document.querySelector('#htop .hbar'); if (bar) { bar.style.cursor = 'pointer'; bar.title = 'Account'; bar.addEventListener('click', open); }
    if (ls.get(T)) pull(false).catch(e => { if (e.status === 401) dropLogin(); });
  });
  setInterval(() => push(false), 20000);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(false, true); });
})();
