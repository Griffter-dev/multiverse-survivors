// NeXverse — Milestone 5 (part 1): menu, Normal/Endless modes, Boss boss. Milestone 4: combat, waves, XP, upgrades, clash, map events and Character quests.
  // iPhones/iPads have no pointer lock: calling it threw an error and froze the game paused (level-up, chests, pause).
  if (!document.exitPointerLock) document.exitPointerLock = () => {};
  if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.requestPointerLock) HTMLElement.prototype.requestPointerLock = function () {};
(function () {
  // ---------- Settings (tune here) ----------
  const KEYS = {
    up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
    attack: ['KeyJ', 'Mouse0'], parry: ['KeyK', 'Mouse2'], dodge: ['KeyL'], jump: ['Space'], slide: ['ShiftLeft', 'ShiftRight'], aim: ['KeyT'],
    camLeft: ['ArrowLeft'], camRight: ['ArrowRight'], interact: ['KeyF'], riftShard: ['KeyC'],
    skill1: ['KeyQ', 'KeyU'], skill2: ['KeyE', 'KeyI'], skill4: ['KeyX'], skill5: ['KeyV'], skill3: ['KeyR', 'KeyO'],
  };
  const T = {
    moveSpeed: 6, dodgeSpeed: 13, dodgeTime: 0.45, iframes: 0.4, dodgeCooldown: 0.8,
    parryWindow: 0.3, parryLate: 0.5, parryCooldown: 0.4, strikeCue: 0.3,
    comboWindow: 0.45, attackRange: 2.6,
    attacks: [{ anim: 'attack1', time: 0.32, dmg: 10 }, { anim: 'attack2', time: 0.32, dmg: 12 }, { anim: 'attack3', time: 0.42, dmg: 20 }],
    playerHp: 100,
    xpBase: 5, xpPerLevel: 4, pickupRange: 2.5,
    spawnEvery: 2.2, startCap: 5, capPerMin: 5, maxEnemies: 40, hpPerMin: 0.3,
    enemyHp: 60, enemySpeed: 2.4, enemyReach: 2.4, enemyWindup: 1.1, enemyDmg: 10, enemyRest: 1.8, staggerTime: 2.0,
  };
  const PX = 2 / 112; // world units per sprite pixel (character ~2 units tall)
  const ANIM = {
    idle: { n: 4, fps: 6, loop: true }, run: { n: 6, fps: 12, loop: true },
    dodge: { n: 4, fps: 9, loop: false }, parry: { n: 3, fps: 10, loop: false },
    attack1: { n: 4, fps: 13, loop: false, scale: 0.88 }, attack2: { n: 4, fps: 13, loop: false, scale: 0.88 },
    attack3: { n: 4, fps: 10, loop: false, scale: 0.88 },
    hit: { n: 2, fps: 8, loop: false }, death: { n: 4, fps: 5, loop: false },
    skill1: { n: 5, fps: 12, loop: false, scale: 0.95 }, skill2: { n: 5, fps: 12, loop: false, scale: 0.95 }, skill3: { n: 6, fps: 11, loop: false, scale: 0.95 },
    skill4: { n: 4, fps: 8, loop: true }, skill5: { n: 3, fps: 10, loop: false }, stun: { n: 2, fps: 4, loop: true },
    u_attack1: { n: 4, fps: 5, loop: false }, u_attack3: { n: 4, fps: 5, loop: false }, // scythe strikes play slowly so they read clearly
    glide: { n: 6, fps: 6, loop: false }, trip: { n: 6, fps: 10, loop: false }, pose: { n: 5, fps: 7, loop: false }, barrage: { n: 5, fps: 12, loop: false }, myeye: { n: 5, fps: 8, loop: false },
  };

  // ---------- Renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141019);
  scene.fog = new THREE.Fog(0x141019, 18, 45);
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1200);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0xb8a888, 1.05)); // bright and even: no dark shading on props
  const sun = new THREE.DirectionalLight(0xffefd8, 0.55); sun.position.set(10, 20, 6); scene.add(sun);

  // Arena: floor, grid, pillars, walls
  let ARENA = 22;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2, ARENA * 2), new THREE.MeshLambertMaterial({ color: 0x2a2530 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const grid = new THREE.GridHelper(ARENA * 2, 22, 0x4a3a55, 0x352c3d); grid.position.y = 0.01; scene.add(grid);
  const stone = new THREE.MeshLambertMaterial({ color: 0x3b3346 });
  const pillars = [];
  [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, -14], [-14, 2], [14, -3]].forEach(([x, z]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5, 1.6), stone); p.position.set(x, 2.5, z); scene.add(p); pillars.push(p);
  });
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x241e2c });
  const walls = [];
  [[0, -ARENA, ARENA * 2, 1], [0, ARENA, ARENA * 2, 1], [-ARENA, 0, 1, ARENA * 2], [ARENA, 0, 1, ARENA * 2]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), wallMat); m.position.set(x, 1.5, z); scene.add(m); walls.push(m);
  });
  const pillarMeshes = pillars.slice();

  // ---------- Sprite billboard ----------
  const loader = new THREE.TextureLoader();
  // Per-Character stats. cell = sprite cell size in pixels; scale = per-animation size tweaks.
  const FIGHTER_DEFS = {
    'Character 1': { hp: 100, move: 6, range: 2.6, cell: [192, 128], scale: { attack1: 0.88, attack2: 0.88, attack3: 0.88, skill1: 0.95, skill2: 0.95, skill3: 0.95 },
      attacks: [{ anim: 'attack1', time: 0.32, dmg: 10 }, { anim: 'attack2', time: 0.32, dmg: 12 }, { anim: 'attack3', time: 0.42, dmg: 20 }] },
    'Character 2': { hp: 125, move: 5.5, range: 2.9, cell: [256, 192], scale: {},
      attacks: [{ anim: 'attack1', time: 0.38, dmg: 14 }, { anim: 'attack2', time: 0.38, dmg: 16 }, { anim: 'attack3', time: 0.5, dmg: 28 }] },
    'Krillion': { hp: 110, move: 6.0, range: 9, ranged: true, cell: [400, 140], scale: {},
      attacks: [{ anim: 'attack1', time: 0.3, dmg: 11 }, { anim: 'attack2', time: 0.32, dmg: 13 }, { anim: 'attack3', time: 0.4, dmg: 20 }] },
    'Noctia': { hp: 100, move: 6.1, range: 9, ranged: true, bolt: 'n_star', cell: [400, 140], scale: {},
      attacks: [{ anim: 'attack1', time: 0.3, dmg: 11 }, { anim: 'attack2', time: 0.3, dmg: 12 }, { anim: 'attack3', time: 0.4, dmg: 21 }] },
    'Character 3': { hp: 140, move: 5.6, range: 3.0, cell: [256, 192], scale: {},
      attacks: [{ anim: 'attack1', time: 0.36, dmg: 13 }, { anim: 'attack2', time: 0.36, dmg: 15 }, { anim: 'attack3', time: 0.48, dmg: 25 }] },
  };
  // Characters whose art is not in yet use a tinted placeholder mannequin with these stats.
  const PLACEHOLDER_DEF = { hp: 110, move: 5.8, range: 2.7, cell: [192, 128], scale: {},
    attacks: [{ anim: 'attack1', time: 0.34, dmg: 12 }, { anim: 'attack2', time: 0.34, dmg: 14 }, { anim: 'attack3', time: 0.45, dmg: 22 }] };
  const ALL_SETS = () => Object.assign({}, typeof SPRITE_SETS !== 'undefined' ? SPRITE_SETS : {}, typeof KRILL_SETS !== 'undefined' ? KRILL_SETS : {}, typeof NOC_SETS !== 'undefined' ? NOC_SETS : {});
  const charPortrait = n => (typeof PORTRAITS !== 'undefined' && PORTRAITS[n]) || (n === 'Krillion' && typeof KRILL_PORTRAIT !== 'undefined' && KRILL_PORTRAIT) || (n === 'Noctia' && typeof NOC_PORTRAIT !== 'undefined' && NOC_PORTRAIT) || PLACEHOLDER_PORTRAIT;
  const spritesOf = n => { const A = ALL_SETS(); const sk = typeof skinOf === 'function' ? skinOf(n) : null; return (sk && A[n + '__' + sk.id]) || A[n] || PLACEHOLDER_SPRITES; };
  const isPlaceholder = n => !ALL_SETS()[n];
  let fighter = 'Character 1', DEF = PLACEHOLDER_DEF;
  const tex = {};
  function loadCharacter(name) {
    fighter = name; DEF = FIGHTER_DEFS[name] || PLACEHOLDER_DEF;
    for (const k of Object.keys(tex)) delete tex[k];
    const skn = typeof skinOf === 'function' ? skinOf(name) : null;
    playerMat.color.set(isPlaceholder(name) ? (skn || metaOf(name)).color : (skn && skn.tintOnly ? skn.color : '#ffffff'));
    for (const [k, src] of Object.entries(spritesOf(name))) {
      const t = loader.load(src);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      t.wrapS = THREE.RepeatWrapping;
      tex[k] = t;
    }
    T.attacks = DEF.attacks; T.moveSpeed = DEF.move; T.attackRange = DEF.range;
    player.hp = player.maxHp = DEF.hp;
  }
  const playerMat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const playerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), playerMat);
  scene.add(playerMesh);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; scene.add(shadow);

  // ---------- Zone collision grid (from map images) ----------
  let zoneMask = null, zoneN = 0;
  function blockedAt(x, z) {
    if (HG) { if (Math.abs(x) > ARENA - 3 || Math.abs(z) > ARENA - 3 || groundY(x, z) < WATER - 0.8 || slopeAt(x, z) > 0.9) return true; for (const r of solidRects) if (x > r[0] - 0.5 && x < r[2] + 0.5 && z > r[1] - 0.5 && z < r[3] + 0.5) return true; for (const s of solids) if (Math.hypot(s[0] - x, s[1] - z) < s[2] + 0.3) return true; return false; }
    if (!zoneMask) return false;
    const j = Math.floor((x / (ARENA * 2) + 0.5) * zoneN), i = Math.floor((z / (ARENA * 2) + 0.5) * zoneN);
    if (i < 0 || j < 0 || i >= zoneN || j >= zoneN) return true;
    return zoneMask.charCodeAt(i * zoneN + j) === 49;
  }
  function slide(obj, px, pz) { // undo movement into blocked cells, one axis at a time
    if (!blockedAt(obj.x, obj.z)) return;
    if (!blockedAt(obj.x, pz)) obj.z = pz; else if (!blockedAt(px, obj.z)) obj.x = px; else { obj.x = px; obj.z = pz; }
  }

  // ---------- State ----------
  const player = {
    pos: new THREE.Vector3(0, 0, 6), facing: new THREE.Vector3(0, 0, -1), flip: false,
    hp: T.playerHp, maxHp: T.playerHp, sanity: 0, skillT: 0, anim: 'idle', animTime: 0,
    dodgeT: 0, dodgeCd: 0, dodgeDir: new THREE.Vector3(), iframeT: 0,
    parryT: -1, parryCd: 0, attackT: 0, combo: 0, comboTimer: 0, queued: false, hitDone: false,
    hurtT: 0, dead: false, y: 0, vy: 0, slideT: 0, slideCd: 0, slideDir: new THREE.Vector3(), ult: 0, cleverT: 0, cleverDur: 0, stunT: 0,
  };
  let camYaw = 0, camPitch = 0.38;
  const enemies = [];
  // Co-op state. The host's game runs the real enemies; guests draw copies ("ghosts") and send their hits to the host.
  const coop = { ws: null, code: '', id: '', host: false, players: {}, remotes: {}, sendT: 0, started: false,
    ghosts: new Map(), statics: new Map(), out: { dm: {}, st: [], sg: [], kb: [], nd: [] }, kills: [], hits: [], needStatic: new Set(), altarAt: null };
  const coopGuest = () => coop.started && !coop.host, coopHostRun = () => coop.started && coop.host;
  const coopCount = () => coop.started ? Math.max(1, Object.keys(coop.players).length) : 1;
  let nidSeq = 0, coopFrozen = false; // coopFrozen: a menu is open during co-op (the world keeps running, you can't act and can't be hurt)

  let totalDmg = 0;
  let runTime = 0, kills = 0, level = 1, xp = 0, paused = true, mode = 'normal', bossSpawned = false, bossRef = null;
  // Maps: each map has its own enemy set and boss, like PokeBonk. More maps arrive in Milestone 6.
  // Each map = 3 separate zone arenas. Beat the guardian -> portal -> next zone. Zone 3 has the boss; clearing it unlocks the next map.
  // zone.art = key in MAP_ART (the user's map images); zones without art use a tinted placeholder arena.
  const MAPS = [
    { id: 'desert', name: 'Desert Ruins', floor: 0x8a6a3a, tint: [1.15, 1.0, 0.7], alphaName: 'Sandstalker', boss: 'The Clockwork Reaper',
      zones: [{ name: 'Dune Ruins', art: 'desert_z1' }, { name: 'Temple City', art: 'desert_z2' }, { name: 'Red Canyon', art: 'desert_z3' }, { name: 'Colosseum', art: 'desert_shrine', shrine: true }] },
    { id: 'ocean', name: 'Ocean', floor: 0x2a5a6a, tint: [0.7, 1.0, 1.15], alphaName: 'Tidecaller', boss: 'The Clockwork Reaper',
      zones: [{ name: 'Beach Island', art: 'ocean_z1' }, { name: 'Boardwalk Isles', art: 'ocean_z2' }, { name: 'Shipwreck Shoals', art: 'ocean_z3' }, { name: 'Reef Lagoon', art: 'ocean_shrine', shrine: true }] },
    { id: 'city', name: 'Ruined City', floor: 0x3a3a40, tint: [0.85, 0.85, 1.0], alphaName: 'Wanderer', boss: 'The Clockwork Reaper',
      zones: [{ name: 'Outer Streets', art: 'city_z1' }, { name: 'Station Ruins', art: 'city_z2' }, { name: 'Rooftop Blocks', art: 'city_z3' }, { name: 'Scramble Crossing', art: 'city_shrine', shrine: true }] },
  ];
  let MAP = MAPS[0], mapIdx = 0, zone = 0, zoneTime = 0, guardian = null, portalOpen = false;
  // Like PokeBonk Classic: 3 zones, each with a guardian altar. Wake the guardian (F at the altar), beat it, a portal spawns in.
  // Zone 3's portal leads to the shrine, where the map's boss waits. Beat it, then enter the portal to clear the map.
  const ZONE_TIME = 600; // 10:00 zone timer; if it runs out, the guardian wakes on its own
  const MINIBOSS_AT = [180, 360]; // totem, then summoner mini-bosses on the zone timer
  const ZONES = () => MAP.zones.filter(z => !z.shrine).length;
  const inShrine = () => !!MAP.zones[zone].shrine;
  // Difficulty tiers: the next one unlocks when you win on the one before.
  const DIFFS = [
    { name: 'Normal', hp: 1, dmg: 1, spawn: 1, shards: 1 },
    { name: 'Hard', hp: 1.5, dmg: 1.3, spawn: 1.25, shards: 1.5 },
    { name: 'Nightmare', hp: 2.2, dmg: 1.7, spawn: 1.5, shards: 2.2 },
    { name: 'Inferno', hp: 3.2, dmg: 2.2, spawn: 1.8, shards: 3 },
  ];
  let diff = 0;
  const BOSS_TIME = 4; // the shrine boss appears this many seconds after you arrive
  const BOSS_NAME = 'The Clockwork Reaper'; // placeholder name
  const EPX = 2.3 / 110; // enemy ~2.3 units tall
  const EANIM = { idle: { n: 4, fps: 6, loop: true }, run: { n: 6, fps: 10, loop: true }, windup: { n: 4, fps: 6, loop: false },
    strike: { n: 4, fps: 12, loop: false }, hit: { n: 2, fps: 10, loop: false }, stagger: { n: 2, fps: 4, loop: true }, death: { n: 4, fps: 6, loop: false } };
  const etex = {};
  for (const k of Object.keys(EANIM)) {
    const t = loader.load(ENEMY_SPRITES[k]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; etex[k] = t;
  }
  // Per-species enemy art (ENEMY_ART from enemy_art.js); species without art use the tinted placeholder.
  const spTex = {};
  function speciesTex(id) {
    if (typeof ENEMY_ART === 'undefined' || !ENEMY_ART[id]) return null;
    if (!spTex[id]) { spTex[id] = {}; for (const k of Object.keys(EANIM)) { const t = loader.load(ENEMY_ART[id][k]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; spTex[id][k] = t; } }
    return spTex[id];
  }
  const BEPX = 6.2 / 290; // boss ~6 units tall
  const BANIM = { idle: { n: 4, fps: 5, loop: true }, walk: { n: 6, fps: 7, loop: true }, windup: { n: 4, fps: 4, loop: false },
    strike: { n: 4, fps: 11, loop: false }, slamwind: { n: 4, fps: 4, loop: false }, slam: { n: 5, fps: 10, loop: false },
    hit: { n: 2, fps: 10, loop: false }, stagger: { n: 3, fps: 4, loop: true }, phase: { n: 5, fps: 4.5, loop: false }, death: { n: 5, fps: 5, loop: false } };
  const btex = {}, mapBtex = {};
  // each map's own shrine boss art when it exists (BOSS_ART), else the shared boss sprites
  function bossTex() {
    const id = MAP && MAP.id, art = typeof BOSS_ART !== 'undefined' && BOSS_ART[id]; if (!art) return btex;
    if (!mapBtex[id]) { mapBtex[id] = {}; for (const k of Object.keys(BANIM)) { const t = loader.load(art[k]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; mapBtex[id][k] = t; } }
    return mapBtex[id];
  }
  for (const k of Object.keys(BANIM)) {
    const t = loader.load(BOSS_SPRITES[k]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; btex[k] = t;
  }
  const corpses = [];

  // ---------- Types (elemental chart) ----------
  // Strong hit = x1.5, resisted hit (target's type beats the attack's type) = x0.67. Enemies have types too, so some
  // characters fit some maps better.
  const TYPE_COLORS = { Water: '#3fa0e8', Fire: '#ff7a30', Nature: '#5ccf5a', Storm: '#f5d23f', Ice: '#8fe3ff', Metal: '#a8b0bc', Shadow: '#7a5aa8', Star: '#ffcf4a', Mind: '#ff6fb0', Normal: '#c8c0a8' };
  const TYPE_STRONG = { Water: ['Fire', 'Metal'], Fire: ['Nature', 'Ice', 'Metal'], Nature: ['Water', 'Storm'], Storm: ['Water', 'Metal'], Ice: ['Nature', 'Storm'],
    Metal: ['Ice', 'Star'], Shadow: ['Mind', 'Normal'], Star: ['Shadow', 'Storm'], Mind: ['Nature', 'Storm'], Normal: [] };
  const typeMul = (att, def) => !att || !def ? 1 : (TYPE_STRONG[att] || []).includes(def) ? 1.5 : (TYPE_STRONG[def] || []).includes(att) ? 0.67 : 1;
  // Enemy types per map: one pair per zone (main type first) and the shrine boss's type.
  const MAP_TYPES = { desert: { zones: [['Fire', 'Normal'], ['Fire', 'Metal'], ['Metal', 'Shadow']], boss: 'Metal' },
    ocean: { zones: [['Water', 'Nature'], ['Water', 'Ice'], ['Storm', 'Water']], boss: 'Storm' },
    city: { zones: [['Shadow', 'Normal'], ['Metal', 'Shadow'], ['Shadow', 'Mind']], boss: 'Shadow' } };
  const zoneTypes = (m, z) => { const t = MAP_TYPES[m.id] || MAP_TYPES.desert; return t.zones[Math.min(z, t.zones.length - 1)]; };
  const charType = n => { const t = (CHAR_META[n] || {}).tag; return TYPE_COLORS[t] ? t : 'Normal'; };

  // ---------- Status effects ----------
  // Only character moves apply these (never items or upgrades). Wet sets up combos: a Storm hit Shocks, an Ice hit Freezes.
  const STATUS = { burn: ['Burn', '#ff7a30'], bleed: ['Bleed', '#d8283c'], wet: ['Wet', '#3fa0e8'], shocked: ['Shock', '#f5d23f'], frozen: ['Frozen', '#8fe3ff'],
    sleep: ['Sleep', '#b49cff'], stun: ['Stun', '#ffffff'], root: ['Root', '#5ccf5a'], slow: ['Slow', '#7fe8b8'], weaken: ['Weak', '#c8c0a8'], curse: ['Curse', '#9b4dff'] };
  const DISABLING = ['stun', 'sleep', 'frozen', 'shocked'];
  function applyStatus(e, k, dur, power = 1) {
    if (!e || e.dead) return; e.st = e.st || {}; e.stPow = e.stPow || {};
    if (e.net) coop.out.st.push([e.nid, k, +dur.toFixed(2), power]);
    if (e.boss && DISABLING.includes(k)) dur *= 0.35; // bosses shrug disables off quickly
    e.st[k] = Math.max(e.st[k] || 0, dur); e.stPow[k] = Math.max(e.stPow[k] || 0, power);
  }
  const hasSt = (e, k) => e.st && e.st[k] > 0;
  const disabled = e => DISABLING.some(k => hasSt(e, k));
  function tickStatus(e, dt) {
    if (!e.st) return;
    let tags = '';
    for (const k in e.st) {
      if (e.st[k] <= 0) continue; e.st[k] -= dt;
      if ((k === 'burn' || k === 'bleed') && !e.net) { e.stAcc = (e.stAcc || 0) + dt; if (e.stAcc >= 0.5) { e.stAcc = 0; hurtEnemy(e, Math.max(1, Math.round(e.stPow[k] * (k === 'bleed' ? 1.3 : 1))), STATUS[k][1]); if (e.dead) return; } }
      tags += '<u style="background:' + STATUS[k][1] + '">' + STATUS[k][0] + '</u>';
    }
    if (e.stTags !== tags) { e.stTags = tags; let el = e.bar.querySelector('q'); if (!el) { el = document.createElement('q'); e.bar.appendChild(el); } el.innerHTML = tags; }
  }
  let strikeMul = 1; // Weaken: the striking enemy deals less damage

  // ---------- Enemy species (PokeBonk style: 12 per map, 3 per type; 3 possible guardians per zone) ----------
  // tint = placeholder colour until each species gets its own sprite sheet.
  const SP = (name, type, tint) => ({ id: name.toLowerCase().replace(/\W+/g, '_'), name, type, tint });
  const SPECIES = {
    desert: [SP('Cinder Scarab', 'Fire', [1.5, 0.7, 0.45]), SP('Ember Gecko', 'Fire', [1.6, 0.9, 0.5]), SP('Ash Vulture', 'Fire', [1.1, 0.8, 0.7]),
      SP('Dune Jackal', 'Normal', [1.25, 1.05, 0.75]), SP('Burrow Hare', 'Normal', [1.2, 1.15, 0.95]), SP('Shell Tortoise', 'Normal', [1.0, 1.0, 0.75]),
      SP('Bronze Sentry', 'Metal', [0.85, 1.1, 0.8]), SP('Gear Scorpion', 'Metal', [1.3, 1.05, 0.55]), SP('Copper Drone Beetle', 'Metal', [1.3, 0.85, 0.6]),
      SP('Tomb Shade', 'Shadow', [0.65, 0.55, 0.95]), SP('Crypt Rat', 'Shadow', [0.6, 0.6, 0.7]), SP('Eclipse Bat', 'Shadow', [0.75, 0.6, 1.0])],
    ocean: [SP('Bubble Jelly', 'Water', [1, 1, 1]), SP('Pistol Crab', 'Water', [1, 1, 1]), SP('Ink Squidling', 'Water', [1, 1, 1]), SP('Tide Slug', 'Water', [1, 1, 1]),
      SP('Kelp Eel', 'Nature', [1, 1, 1]), SP('Coral Beetle', 'Nature', [1, 1, 1]), SP('Urchin Roller', 'Nature', [1, 1, 1]), SP('Barnacle Golem', 'Nature', [1, 1, 1]),
      SP('Frost Seal Pup', 'Ice', [1, 1, 1]), SP('Hermit Knight', 'Ice', [1, 1, 1]), SP('Lantern Angler', 'Storm', [1, 1, 1]), SP('Puffer Sprite', 'Storm', [1, 1, 1])],
    city: [SP('Cone Imp', 'Normal', [1, 1, 1]), SP('Sewer Croc', 'Normal', [1, 1, 1]), SP('Trash Ghoul', 'Normal', [1, 1, 1]),
      SP('Scrap Drone', 'Metal', [1, 1, 1]), SP('Rust Rat', 'Metal', [1, 1, 1]), SP('Wire Spider', 'Metal', [1, 1, 1]), SP('Security Bot', 'Metal', [1, 1, 1]), SP('Pipe Golem', 'Metal', [1, 1, 1]),
      SP('Shadow Cat', 'Shadow', [1, 1, 1]), SP('Vending Mimic', 'Shadow', [1, 1, 1]), SP('Neon Wisp', 'Mind', [1, 1, 1]), SP('Graffiti Sprite', 'Mind', [1, 1, 1])],
  };
  // One guardian is picked at random for each zone, every run.
  const GUARDIANS = {
    desert: [[SP('Pyre Scarab Queen', 'Fire', [1.6, 0.6, 0.4]), SP('Sandfang', 'Normal', [1.3, 1.1, 0.8]), SP('Kiln Drake', 'Fire', [1.5, 0.75, 0.5])],
      [SP('Brass Salamander', 'Metal', [1.35, 1.0, 0.55]), SP('Forge Golem', 'Fire', [1.4, 0.8, 0.6]), SP('Sun Vulture', 'Fire', [1.5, 1.2, 0.6])],
      [SP('Gear Scorpion King', 'Metal', [1.3, 1.1, 0.6]), SP('Pharaoh Shade', 'Shadow', [0.8, 0.65, 1.1]), SP('Obsidian Sphinx', 'Shadow', [0.55, 0.5, 0.75])]],
    ocean: [[SP('Giant Clam Titan', 'Water', [1, 1, 1]), SP('Hammerhead Brute', 'Water', [1, 1, 1]), SP('Coral Serpent', 'Nature', [1, 1, 1])],
      [SP('Kraken Calf', 'Water', [1, 1, 1]), SP('Lobster General', 'Water', [1, 1, 1]), SP('Storm Manta', 'Storm', [1, 1, 1])],
      [SP('Angler Queen', 'Water', [1, 1, 1]), SP('Ice Leviathan', 'Ice', [1, 1, 1]), SP('Sunken Hermit Colossus', 'Water', [0.75, 0.8, 1.1])]], // art pending: placeholder
    // city guardians: placeholders (tinted) until their art arrives
    city: [[SP('Bulldozer Beast', 'Metal', [1.3, 1.1, 0.5]), SP('Billboard Phantom', 'Shadow', [0.7, 0.6, 1.1]), SP('Junkyard Hound Alpha', 'Normal', [1.0, 0.9, 0.75])],
      [SP('Train-Car Centipede', 'Metal', [0.9, 0.95, 1.05]), SP('Transformer Titan', 'Metal', [1.3, 1.3, 0.6]), SP('Shadow Conductor', 'Shadow', [0.55, 0.5, 0.8])],
      [SP('Radio-Tower Dragon', 'Metal', [1.2, 0.7, 0.6]), SP('Mirror-Glass Knight', 'Mind', [0.9, 1.2, 1.4]), SP('Crane-Arm Colossus', 'Metal', [1.3, 1.1, 0.55])]],
  };
  const speciesOf = (m, type) => { const l = (SPECIES[m.id] || SPECIES.desert).filter(x => x.type === type); return l.length ? l[Math.floor(Math.random() * l.length)] : null; };
  let zoneGuardian = null, goldenT = 0, goldenDone = false;
  function pickZoneGuardian() { const g = (GUARDIANS[MAP.id] || GUARDIANS.desert)[Math.min(zone, 2)]; zoneGuardian = g[Math.floor(Math.random() * g.length)]; goldenT = 50 + Math.random() * 70; goldenDone = false; }
  const S = { dmg: 1, atkSpd: 1, move: 1, pickup: 1, lv: {}, crit: 0.03, critDmg: 1.5, armor: 0, regen: 0, thorns: 0, lunaMul: 1, xpMul: 1, revive: 0, luck: 0, supSlots: 2, supPower: 1, moveSlots: 4 };
  function spawnEnemy(x, z, opts = {}) {
    const g = new THREE.Group();
    // Billboard sprite; tint() stands in for the old emissive glow (tells, flashes, stagger).
    const pm = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const A = opts.boss ? BANIM : EANIM, srcT = opts.boss ? bossTex() : etex;
    const [cw, ch, px] = opts.boss ? [448, 352, BEPX] : [256, 128, EPX];
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(cw * px, ch * px), pm); plane.position.y = ch * px / 2;
    const texs = {};
    for (const k of Object.keys(A)) { const t = srcT[k].clone(); t.needsUpdate = true; texs[k] = t; }
    const bodyMat = { emissive: { setHex(h) {
      const b = pm.userData.base || [1, 1, 1];
      if (!h) return pm.color.setRGB(b[0], b[1], b[2]);
      pm.color.setRGB(1 + ((h >> 16) & 255) / 140, 1 + ((h >> 8) & 255) / 140, 1 + (h & 255) / 140);
    } } };
    if (!opts.boss && MAP.tint) { pm.userData.base = MAP.tint.slice(); pm.color.setRGB(MAP.tint[0], MAP.tint[1], MAP.tint[2]); }
    g.add(plane); g.position.set(x, 0, z); scene.add(g);
    const bar = document.createElement('div'); bar.className = 'ebar'; bar.innerHTML = '<i></i><b></b>'; document.body.appendChild(bar);
    const maxHp = Math.round(T.enemyHp * DIFFS[diff].hp * (1 + zone * 0.8) * (1 + T.hpPerMin * runTime / 60) * (tower ? tower.hp * (1 + 0.12 * (tower.floor - 1)) : 1) * (exped && exped.night ? 2.2 : 1));
    enemies.push({ g, plane, pm, texs, A, animT: 0, strikeT: 0, hitT: 0, mat: bodyMat, hp: maxHp, maxHp, burnT: 0, orbitCd: 0, state: 'chase', t: 0, kind: 'yellow', stagger: 0, bar, dead: false, flash: 0 });
    const e = enemies[enemies.length - 1];
    e.nid = opts.nid || (coopGuest() ? 500000 : 0) + ++nidSeq; if (opts.net) e.net = true;
    { const zt = zoneTypes(MAP, zone); e.type = opts.boss ? (MAP_TYPES[MAP.id] || MAP_TYPES.desert).boss : opts.elite || Math.random() < 0.65 ? zt[0] : zt[1]; }
    if (!opts.boss) { const sp = opts.net ? opts.species : opts.species || speciesOf(MAP, e.type); if (sp) { e.species = sp; e.type = sp.type; const st = speciesTex(sp.id);
      if (st) { for (const k of Object.keys(EANIM)) { const t = st[k].clone(); t.needsUpdate = true; texs[k] = t; } pm.userData.base = [1, 1, 1]; pm.color.setRGB(1, 1, 1); }
      else { pm.userData.base = sp.tint.slice(); pm.color.setRGB(sp.tint[0], sp.tint[1], sp.tint[2]); } } }
    bar.insertAdjacentHTML('beforeend', '<s style="background:' + TYPE_COLORS[e.type] + '">' + e.type + '</s>');
    if (opts.boss) {
      e.boss = true; e.maxHp = e.hp = Math.round(1800 * DIFFS[diff].hp * (1 + 0.15 * S.dmg)); e.baseScale = 1;
      e.reach = 4.2; e.dmg = 22; e.windup = 1.3; e.speed = 2.0; e.onDeath = opts.onDeath;
      bar.style.display = 'none';
    }
    if (opts.elite) {
      e.elite = true; e.maxHp = e.hp = e.maxHp * 5; g.scale.setScalar(1.5); e.baseScale = 1.5;
      bar.classList.add('elite'); e.onDeath = opts.onDeath;
    }
    if (coopHostRun() && coopCount() > 1) e.maxHp = e.hp = Math.round(e.maxHp * (1 + 0.35 * (coopCount() - 1))); // tougher with more players
    return e;
  }
  function spawnAroundPlayer() {
    const c = coopSpawnCenter();
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 6;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (Math.abs(x) < ARENA - 2 && Math.abs(z) < ARENA - 2 && !blockedAt(x, z)) return spawnEnemy(x, z);
    }
  }

  // ---------- Input ----------
  const down = new Set(), pressed = new Set();
  const keyDown = c => { if (!down.has(c)) pressed.add(c); down.add(c); };
  addEventListener('keydown', e => { keyDown(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
  addEventListener('keyup', e => down.delete(e.code));
  renderer.domElement.addEventListener('mousedown', e => {
    if (TOUCH) return;
    if (document.pointerLockElement !== renderer.domElement) { renderer.domElement.requestPointerLock(); return; }
    keyDown('Mouse' + e.button);
  });
  addEventListener('mouseup', e => down.delete('Mouse' + e.button));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (document.pointerLockElement !== renderer.domElement) return;
    camYaw -= e.movementX * 0.0035;
    camPitch = Math.min(1.1, Math.max(0.1, camPitch + e.movementY * 0.0025));
  });

  // ---------- Touch controls (phones and tablets) ----------
  // Left thumb: movement stick. Right side: drag to turn the camera. Buttons: jump, dodge, slide, use, ult, rift.
  // Move hexagons can be tapped to cast by hand. No pointer lock on touch screens.
  const TOUCH = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
  const touchMove = { x: 0, y: 0 };
  function setupTouch() {
    document.body.classList.add('touch');
    const ui = document.createElement('div'); ui.id = 'tctl';
    ui.innerHTML = '<div id="tzone"></div><div id="tpad"><i></i></div><div id="tbtns">'
      + [['ult', 'KeyR', 'Ult'], ['act', 'KeyF', 'Use'], ['rift', 'KeyC', 'Rift'], ['slide', 'ShiftLeft', 'Slide'], ['dodge', 'KeyL', 'Dodge'], ['jump', 'Space', 'Jump']]
        .map(([id, code, t]) => '<button id="tb-' + id + '" data-code="' + code + '">' + t + '</button>').join('') + '</div>';
    document.body.appendChild(ui);
    // the drag area sits under every HUD element and screen (only the 3D view is below it), so cards and menus stay tappable
    const zone = ui.querySelector('#tzone'); document.body.insertBefore(zone, document.body.firstChild);
    setInterval(() => document.body.classList.toggle('gpaused', !!paused || !inGame), 150);
    const pad = $('tpad'), knob = pad.querySelector('i'); let stickId = null, sx = 0, sy = 0, camId = null, cx = 0, cy = 0;
    const R = 55;
    $('tzone').addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && stickId === null) { stickId = t.identifier; sx = t.clientX; sy = t.clientY; pad.style.left = (sx - 70) + 'px'; pad.style.top = (sy - 70) + 'px'; pad.classList.add('on'); }
        else if (camId === null) { camId = t.identifier; cx = t.clientX; cy = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    $('tzone').addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
          touchMove.x = dx / R; touchMove.y = dy / R; knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; }
        else if (t.identifier === camId) { camYaw -= (t.clientX - cx) * 0.006; camPitch = Math.min(1.1, Math.max(0.1, camPitch + (t.clientY - cy) * 0.004)); cx = t.clientX; cy = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => { for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ''; pad.classList.remove('on'); }
      if (t.identifier === camId) camId = null; } };
    $('tzone').addEventListener('touchend', end); $('tzone').addEventListener('touchcancel', end);
    ui.querySelectorAll('#tbtns button').forEach(b => {
      b.addEventListener('touchstart', e => { keyDown(b.dataset.code); b.classList.add('on'); e.preventDefault(); e.stopPropagation(); }, { passive: false });
      const up = e => { down.delete(b.dataset.code); b.classList.remove('on'); e.preventDefault(); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
    // tap a move hexagon to cast it by hand
    for (const k of ['skill1', 'skill2', 'skill4', 'skill5', 'skill3']) { const el = $(k + 'hud'); if (!el) continue;
      el.addEventListener('touchstart', e => { keyDown(KEYS[k][0]); setTimeout(() => down.delete(KEYS[k][0]), 120); e.preventDefault(); }, { passive: false }); }
  }
  if (TOUCH) setTimeout(setupTouch, 0); // after the rest of setup ($ and the HUD) exists
  const SETTINGS = (() => { const d = { theme: 'brass', autoAim: true, auto: { basic: true, skill1: true, skill2: true, skill4: true, skill5: true, skill3: false } };
    try { const v = JSON.parse(localStorage.getItem('multiverseSurvivorsSettings')); if (v && v.auto) Object.assign(d.auto, v.auto); if (v && v.theme) d.theme = v.theme; if (v && v.autoAim === false) d.autoAim = false; } catch (e) {} return d; })();
  const saveSettings = () => { try { localStorage.setItem('multiverseSurvivorsSettings', JSON.stringify(SETTINGS)); } catch (e) {} };
  function applyTheme(t) { document.body.classList.remove('th-brass', 'th-bright', 'th-neutral'); document.body.classList.add('th-' + t); }
  applyTheme(SETTINGS.theme);
  document.querySelectorAll('#set-theme button').forEach(b => b.onclick = () => { SETTINGS.theme = b.dataset.t; applyTheme(b.dataset.t); saveSettings(); });
  const held = a => KEYS[a].some(k => down.has(k));
  const tapped = a => KEYS[a].some(k => pressed.has(k));

  // ---------- HUD ----------
  const $ = id => document.getElementById(id);
  function popup(text, color) {
    const d = document.createElement('div'); d.className = 'popup'; d.textContent = text; d.style.color = color;
    document.body.appendChild(d); setTimeout(() => d.remove(), 900);
  }
  function setAnim(a) { if (player.anim !== a) { player.anim = a; player.animTime = 0; } }
  function addSanity(n) { player.sanity = Math.max(-45, Math.min(45, player.sanity + n)); }

  // ---------- Combat ----------
  function damageEnemy(e, dmg, srcType) {
    if (e.dead) return;
    const mult = e.stagger > 0 ? 2 : 1;
    // Crit over 100% turns the extra into mega crit chance (x1.5 more on top of a crit)
    const crit = Math.random() < S.crit, mega = crit && S.crit > 1 && Math.random() < S.crit - 1;
    const st = srcType || charType(fighter), tm = typeMul(st, e.type);
    let combo = 1;
    if (hasSt(e, 'wet') && st === 'Storm') { e.st.wet = 0; applyStatus(e, 'shocked', 1.2); combo = 1.3; popup('SHOCKED!', '#f5d23f'); }
    else if (hasSt(e, 'wet') && st === 'Ice') { e.st.wet = 0; applyStatus(e, 'frozen', 2); combo = 1.2; popup('FROZEN!', '#8fe3ff'); }
    const total = Math.round(dmg * mult * (1 + player.sanity / 100) * (crit ? S.critDmg : 1) * (mega ? 1.5 : 1) * tm * combo);
    return hurtEnemy(e, total, mega ? '#ff5ce0' : crit ? '#ffd23f' : mult > 1 ? '#ff5e5e' : tm < 1 ? '#9a9a9a' : '#fff', tm);
  }
  function hurtEnemy(e, total, color, tm = 1) {
    if (e.dead) return;
    if (castMul !== 1) total = Math.round(total * castMul); // fused / bonded moves
    if (hasSt(e, 'curse')) total = Math.round(total * 1.25);
    if (hasSt(e, 'sleep')) e.st.sleep = 0; // any hit wakes a sleeping enemy
    if (e.net) { // a guest's hit: show it now, the host's game applies it and decides the kill
      e.hp -= total; e.flash = 0.12; e.hitT = 0.2; e.predT = 0.5; totalDmg += total; player.ult = Math.min(100, player.ult + total / (40 + level * 6));
      floatNum(e.g.position, total, color, tm); coop.out.dm[e.nid] = (coop.out.dm[e.nid] || 0) + total; return;
    }
    e.hp -= total; e.flash = 0.12; totalDmg += total; player.ult = Math.min(100, player.ult + total / (40 + level * 6));
    floatNum(e.g.position, total, color, tm); e.hitT = 0.2;
    if (e.hp <= 0) { player.ult = Math.min(100, player.ult + (e.elite ? 10 : 1.5)); killEnemy(e); }
  }
  // Every kill drops XP (and the usual kill loot) for every player in co-op: each player gets their own copy.
  function killEnemy(e) {
    if (e.dead) return;
    if (e.onDeath && !e.net) e.onDeath();
    onEnemyKilled(e);
    e.dead = true; e.bar.remove(); addSanity(4); kills++;
    dropXp(e.g.position); spawnFx('burst', e.g.position.x, e.g.position.z, e.boss ? 7 : e.elite ? 4 : 2.6, Math.random() < 0.5, 1);
    const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1);
    e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1); e.anim = null; e.animT = 0; corpses.push(e);
    if (e.net) coop.ghosts.delete(e.nid); else if (coopHostRun()) coop.kills.push(e.nid);
  }
  function floatNum(pos, text, color, tm = 1) {
    const v = pos.clone(); v.y += 2.8; v.project(camera);
    const d = document.createElement('div'); d.className = 'num' + (tm > 1 ? ' sup' : tm < 1 ? ' res' : ''); d.textContent = tm > 1 ? text + ' Super!' : text; d.style.color = tm > 1 ? '#7bff8a' : color;
    d.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; d.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 800);
  }

  // Ranged basic attack (Krillion): flick a sea pebble at the target
  function firePebble(dmg) {
    const t = nearestEnemy(T.attackRange + 1);
    const dir = t ? new THREE.Vector3(t.e.g.position.x - player.pos.x, 0, t.e.g.position.z - player.pos.z).normalize() : player.facing.clone();
    const bolt = DEF.bolt && fxPlane(DEF.bolt, 0.7);
    const peb = bolt || new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshLambertMaterial({ color: 0x8fa3b0, flatShading: true }));
    const p = new THREE.Vector3(player.pos.x + dir.x * 0.6, player.pos.y + 0.9, player.pos.z + dir.z * 0.6); scene.add(peb);
    let travel = 0;
    kEnts.push({ update(dt) {
      const step = 22 * dt; p.addScaledVector(dir, step); travel += step; p.y = groundY(p.x, p.z) + 0.9 - travel * 0.015;
      peb.position.copy(p); if (bolt) { peb.rotation.set(0, camYaw, peb.rotation.z + dt * 10); } else { peb.rotation.x += dt * 12; peb.rotation.z += dt * 9; }
      const h = nearestFrom(p.x, p.z, 0.8);
      if (h) { damageEnemy(h.e, dmg); spawnFx('impact', p.x, p.z, 1.2, false, 0.6); return false; }
      return travel < T.attackRange + 2;
    }, dispose() { scene.remove(peb); } });
  }
  function playerHitCheck(dmg) {
    if (DEF.ranged) return firePebble(dmg);
    for (const e of enemies) {
      if (e.dead) continue;
      const to = e.g.position.clone().sub(player.pos); to.y = 0;
      const dist = to.length();
      if (!(dist < T.attackRange && (dist < 0.8 || to.normalize().dot(player.facing) > 0.3))) continue;
      if (e.state === 'windup' && e.t <= T.strikeCue + 0.1) {
        // CLASH: attack meets attack. Heavier combo hits and higher Sanity win more often.
        const chance = 0.45 + player.combo * 0.15 + player.sanity / 100;
        if (Math.random() < chance) {
          popup('CLASH WON!', '#f5d76e'); addSanity(8);
          e.state = 'stagger'; e.stagger = T.staggerTime; e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1); if (e.net) coop.out.sg.push(e.nid);
          damageEnemy(e, dmg * S.dmg * 1.5);
        } else {
          popup('CLASH LOST', '#ff9b8a'); e.state = 'chase'; e.t = T.enemyRest; e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1);
          hurtPlayer(Math.round((e.dmg || T.enemyDmg) / 2));
        }
        continue;
      }
      damageEnemy(e, dmg * S.dmg);
    }
  }

  function enemyStrike(e) {
    const hostNet = !e.net && coopHostRun(), wk = hasSt(e, 'weaken') ? 0.7 : 1;
    if (hostNet && e.boss && e.kind === 'red') { for (const id in coop.remotes) { const r = coop.remotes[id]; if (r.hp > 0 && Math.hypot(r.x - e.g.position.x, r.z - e.g.position.z) < 6) coop.hits.push([id, e.nid, Math.round(e.dmg * wk), 1, 1]); } }
    else if (hostNet && e.tgtId) { coop.hits.push([e.tgtId, e.nid, Math.round((e.dmg || T.enemyDmg) * wk), e.kind === 'yellow' ? 0 : 1, 0]); return; }
    if (e.boss && e.kind === 'red') {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.6, 32), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(e.g.position.x, 0.1, e.g.position.z); scene.add(ring);
      let t = 0; const grow = () => { t += 0.05; ring.scale.setScalar(1 + t * 30); ring.material.opacity = 1 - t * 3; if (t < 0.33) requestAnimationFrame(grow); else scene.remove(ring); }; grow();
      const d = Math.hypot(player.pos.x - e.g.position.x, player.pos.z - e.g.position.z);
      if (d < 6 + (e.net ? 1.5 : 0) && !player.dead) { if (player.iframeT > 0) { if (!coopFrozen) popup('DODGED', '#9fd3ff'); } else { strikeMul = defMul('spd'); hurtPlayer(e.dmg); } }
      return;
    }
    strikeMul = (!e.net && hasSt(e, 'weaken') ? 0.7 : 1) * defMul(e.kind === 'red' ? 'spd' : 'def'); // yellow = physical, red = special
    const to = player.pos.clone().sub(e.g.position); to.y = 0;
    if (to.length() > (e.reach || T.enemyReach) + (e.net ? 1.6 : 0.4) || player.dead) return; // guests get a little slack for lag
    if (player.iframeT > 0) { if (!coopFrozen) popup('DODGED', '#9fd3ff'); return; }
    if (player.y > 1.0) { popup('JUMPED', '#9fd3ff'); return; }
    const sinceParry = player.parryT >= 0 ? player.parryT : 99;
    if (e.kind === 'yellow' && sinceParry <= T.parryWindow) {
      popup('PERFECT PARRY!', '#f5d76e'); addSanity(10); onPerfectParry();
      e.stagger = T.staggerTime; e.state = 'stagger'; if (e.net) coop.out.sg.push(e.nid);
      if (S.lv.shock) shockwave(e.g.position, 3 + S.lv.shock, 12 * S.lv.shock);
      return;
    }
    if (e.kind === 'yellow' && sinceParry <= T.parryLate) {
      popup('Blocked', '#ddd'); hurtPlayer(Math.round((e.dmg || T.enemyDmg) / 2)); return;
    }
    hurtPlayer(e.dmg || T.enemyDmg, e);
  }
  function hurtPlayer(d, src) {
    if (player.cleverT > 0) { popup('TOO CLEVER', '#9fd3ff'); return; }
    d = d * DIFFS[diff].dmg * strikeMul * (tower ? tower.taken : 1); strikeMul = 1;
    d = Math.max(1, Math.round(d * (1 - Math.min(0.6, S.armor))));
    if (src && S.thorns) hurtEnemy(src, Math.round(S.thorns), '#c9b6ff');
    if (player.hp - d <= 0 && S.revive > 0) { S.revive--; player.hp = Math.round(player.maxHp * 0.35); popup('REVIVED', '#97c459'); player.iframeT = 1.5; removeItemById('revive'); return; }
    onPlayerHurt();
    player.hp = Math.max(0, player.hp - d); addSanity(-6); player.hurtT = 0.25;
    floatNum(player.pos, d, '#ff9b8a');
    if (player.hp === 0) {
      if (tryAutocorrect()) { player.hp = 1; return; }
      die();
    }
    else if (player.attackT <= 0 && player.dodgeT <= 0) setAnim('hit');
  }
  // In co-op you get knocked down instead: a teammate revives you by standing next to you. The run ends when everyone is down.
  function die() {
    if (coop.started && !coop.over && coopCount() > 1 && inGame) return coopDown();
    realDie();
  }
  function realDie() {
    runOver = true; clearRunSave();
    player.downed = false; $('downed').style.display = 'none';
    player.dead = true; setAnim('death'); document.exitPointerLock(); clearKrill();
    if (exped && exped.bag) { popup('Your bag was lost (' + exped.bag + ' Shards)', '#ff9b8a'); exped.bag = 0; drawBag(); }
    $('stats').textContent = 'Survived ' + fmtTime(runTime) + '  ·  Level ' + level + '  ·  ' + kills + ' kills';
    $('dead').style.display = 'flex'; endRunRewards(false);
  }

  // ---------- Update ----------
  const clock = new THREE.Clock();
  function update(dt) {
    // Camera keys
    if (held('camLeft')) camYaw += 2 * dt;
    if (held('camRight')) camYaw -= 2 * dt;
    const camFwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    const camRight = new THREE.Vector3(-camFwd.z, 0, camFwd.x);

    // Timers
    player.dodgeCd -= dt; player.parryCd -= dt; player.iframeT -= dt; player.hurtT -= dt; player.comboTimer -= dt;
    if (player.parryT >= 0) { player.parryT += dt; if (player.parryT > 0.4) player.parryT = -1; }

    const prevX = player.pos.x, prevZ = player.pos.z;
    if (coopFrozen) { player.iframeT = Math.max(player.iframeT, 0.2); if (player.anim === 'run') setAnim('idle'); }
    if (!player.dead && !coopFrozen) {
      const input = new THREE.Vector3();
      if (held('up')) input.add(camFwd); if (held('down')) input.sub(camFwd);
      if (held('right')) input.add(camRight); if (held('left')) input.sub(camRight);
      if (touchMove.x || touchMove.y) { input.addScaledVector(camFwd, -touchMove.y); input.addScaledVector(camRight, touchMove.x); }
      if (input.lengthSq() > 0) input.normalize();
      if (player.stunT > 0 || aim) input.set(0, 0, 0); // stunned after Too Clever, or rooted while aiming the ultimate

      // PokeBonk-style combat: you only steer, dodge, parry and press R.
      // Light attacks and Q/E skills fire on their own at the nearest enemy.
      const tgt = nearestEnemy(T.attackRange + 8);
      if (tapped('aim')) { SETTINGS.autoAim = !SETTINGS.autoAim; saveSettings(); popup(SETTINGS.autoAim ? 'Auto-aim ON' : 'Auto-aim OFF (camera aim)', '#ddd'); }
      const tgtDir = !SETTINGS.autoAim ? camFwd.clone() : tgt ? new THREE.Vector3(tgt.e.g.position.x - player.pos.x, 0, tgt.e.g.position.z - player.pos.z).normalize() : null;
      // Jump (hold to glide) and slide, on top of dodge and parry
      player.slideCd -= dt;
      if (tapped('jump') && player.y <= 0.01) { player.vy = 9; }
      if (player.y > 0.001 || player.vy > 0) {
        if (player.nocGlide > 0) player.nocGlide -= dt;
        const glide = (held('jump') || player.nocGlide > 0) && player.vy < 0;
        player.vy -= (glide ? 6 : 26) * dt; if (glide) player.vy = Math.max(player.vy, -2.2);
        player.y = Math.max(0, player.y + player.vy * dt); if (player.y === 0) player.vy = 0;
      }
      if (tapped('slide') && player.slideCd <= 0 && player.dodgeT <= 0) {
        player.slideDir.copy(input.lengthSq() ? input : player.facing); player.slideT = 0.45; player.slideCd = 1.1;
      }
      if (player.slideT > 0) { player.slideT -= dt; player.pos.addScaledVector(player.slideDir, 14 * dt * Math.max(0.3, player.slideT / 0.45)); }
      if (player.anim === 'parry' && player.animTime > 0.35) setAnim('idle');
      if (player.anim === 'hit' && player.hurtT <= 0) setAnim('idle');
      if (player.dodgeT > 0) {
        player.dodgeT -= dt;
        player.pos.addScaledVector(player.dodgeDir, T.dodgeSpeed * dt * (player.dodgeT > 0.1 ? 1 : 0.3));
        if (player.dodgeT <= 0) setAnim('idle');
      } else if (tapped('dodge') && player.dodgeCd <= 0) {
        player.attackT = 0; player.skillT = 0; // dodge cancels attacks
        player.dodgeDir.copy(input.lengthSq() ? input : player.facing);
        player.facing.copy(player.dodgeDir);
        player.dodgeT = T.dodgeTime; player.iframeT = T.iframes; player.dodgeCd = T.dodgeCooldown; setAnim('dodge');
      } else if (tapped('parry') && player.parryCd <= 0) {
        player.attackT = 0; player.skillT = 0;
        if (tgtDir) player.facing.copy(tgtDir);
        player.parryT = 0; player.parryCd = T.parryCooldown; setAnim('parry');
      } else {
        if (tapped('skill3')) { player.ultQueue = 0.8; if (player.ult < 100 && !aim) popup('Ult charging: ' + Math.floor(player.ult) + '%', '#ff9b40'); }
        if (player.ultQueue > 0) player.ultQueue -= dt;
        if (player.skillT <= 0 && player.attackT > 0 && useSkills(tgt, tgtDir)) player.attackT = 0; // a move or the ult cuts the basic attack short
        const busy = player.skillT > 0 || player.attackT > 0;
        // free movement at all times (slower during a dash skill)
        if (input.lengthSq() > 0 && player.anim !== 'parry' && !(player.skillT > 0 && player.skill.dash)) {
          player.pos.addScaledVector(input, T.moveSpeed * S.move * speMul() * dt * (busy ? 0.85 : 1) * (HG && groundY(player.pos.x, player.pos.z) < WATER - 0.1 ? 0.78 : 1)); // wading slows you a little
          if (!busy) player.facing.copy(input);
        }
        if (player.skillT > 0) {
          player.skillT -= dt;
          const sk = player.skill;
          if (sk.dash) player.pos.addScaledVector(player.facing, sk.dash * dt / (player.skillDur || sk.time));
          if (!player.skillHit && player.skillT < (player.skillDur || sk.time) * 0.5) { player.skillHit = true; castFlash(sk); const n0 = kEnts.length, cm = fuseMul(sk.id) * moveMul(sk); castMul = cm; sk.hit(); const f = S.fused[sk.id]; if (f) f.partner.hit(); castMul = 1; for (let q = n0; q < kEnts.length; q++) kEnts[q].mul = cm; }
          if (player.skillT <= 0) setAnim('idle');
        } else if (player.attackT > 0) {
          player.attackT -= dt;
          if (tgtDir) player.facing.copy(tgtDir); // keep aiming at the target mid-swing
          const atk = T.attacks[player.combo];
          if (!player.hitDone && player.attackT < atk.time / S.atkSpd * 0.55) { player.hitDone = true; playerHitCheck(atk.dmg * basicMul()); if (player.combo === 2) shake(0.12, 0.12); }
          if (player.attackT <= 0) { player.comboTimer = T.comboWindow; setAnim('idle'); }
        } else if (useSkills(tgt, tgtDir)) {
          // a skill started (auto Q/E, or R pressed)
        } else if (SKILLS.skill0 && S.lv[SKILLS.skill0.id] > 0 && (SETTINGS.auto.basic || held('attack')) && tgt && tgt.d <= T.attackRange + 0.3 && player.parryCd < T.parryCooldown - 0.25) {
          // auto light attack: cycle the 3-hit combo while enemies are in reach
          player.facing.copy(tgtDir);
          startAttack(player.comboTimer > 0 && player.lastCombo < 2 ? player.lastCombo + 1 : 0);
        } else if (input.lengthSq() > 0 && player.anim !== 'parry') {
          setAnim('run');
        } else if (player.anim === 'run') {
          setAnim('idle');
        }
      }
      // Keep inside arena and out of pillars
      player.pos.x = Math.max(-ARENA + 1.2, Math.min(ARENA - 1.2, player.pos.x));
      player.pos.z = Math.max(-ARENA + 1.2, Math.min(ARENA - 1.2, player.pos.z));
      if (HG) {
        const prevG = groundY(prevX, prevZ), alt = prevG + player.y;
        let nx = player.pos.x, nz = player.pos.z;
        if (stepBlocked(prevX, prevZ, nx, nz, alt)) { if (!stepBlocked(prevX, prevZ, prevX, nz, alt)) nx = prevX; else if (!stepBlocked(prevX, prevZ, nx, prevZ, alt)) nz = prevZ; else { nx = prevX; nz = prevZ; } }
        player.pos.x = nx; player.pos.z = nz;
        const ng = groundY(nx, nz); player.y = Math.max(0, alt - ng); // walking off a ledge keeps your height, so you fall
      } else slide(player.pos, prevX, prevZ);
      for (const p of pillars) {
        const dx = player.pos.x - p.position.x, dz = player.pos.z - p.position.z;
        if (Math.abs(dx) < 1.3 && Math.abs(dz) < 1.3) {
          if (Math.abs(dx) > Math.abs(dz)) player.pos.x = p.position.x + Math.sign(dx) * 1.3;
          else player.pos.z = p.position.z + Math.sign(dz) * 1.3;
        }
      }
    }

    // Enemies
    for (const e of enemies.slice()) {
      if (e.dead) continue;
      const tg = enemyTarget(e);
      const to = new THREE.Vector3(tg.x - e.g.position.x, 0, tg.z - e.g.position.z);
      const dist = to.length(); e.tdist = dist; e.tgtX = tg.x; e.tgtZ = tg.z; e.tgtId = tg.id;
      const epx = e.g.position.x, epz = e.g.position.z;
      e.t -= dt; e.flash -= dt;
      if (e.net) ghostTick(e, dt); else {
      if (e.boss && !e.enraged && e.hp < e.maxHp / 2 && e.state !== 'phase') {
        e.state = 'phase'; e.t = 1.2; e.mat.emissive.setHex(0); popup('THE BOSS IS ENRAGED!', '#ff5e5e'); shake(0.4, 1.0);
      }
      if (e.state === 'phase') {
        if (e.t <= 0) {
          e.enraged = true; e.state = 'chase'; e.t = 0.5;
          e.speed *= 1.4; e.windup *= 0.75; e.dmg = Math.round(e.dmg * 1.25);
          e.pm.userData.base = [1.25, 0.85, 0.85]; e.mat.emissive.setHex(0);
        }
      } else if (e.state === 'stagger') {
        e.stagger -= dt; e.mat.emissive.setHex(0x333366);
        if (e.stagger <= 0) { e.state = 'chase'; e.t = 1.0; }
      } else if (e.state === 'chase') {
        e.mat.emissive.setHex(e.flash > 0 ? 0x555555 : 0x000000);
        if (e.slowT > 0) e.slowT -= dt; if (e.dragged > 0) e.dragged -= dt;
        if (disabled(e)) { /* stunned, asleep, frozen or shocked: can't move or attack */ }
        else if (dist > (e.reach || T.enemyReach) * 0.8 && !tg.dead && !(e.dragged > 0)) { if (!hasSt(e, 'root')) e.g.position.addScaledVector(to.normalize(), (e.speed || T.enemySpeed) * (tower ? tower.spd : 1) * (exped && exped.night ? 1.35 : 1) * (e.slowT > 0 || hasSt(e, 'slow') ? 0.5 : 1) * dt); }
        else if (e.t <= 0 && !tg.dead) { e.state = 'windup'; e.t = e.windup || T.enemyWindup; e.kind = Math.random() < (e.boss ? 0.5 : 0.7) ? 'yellow' : 'red'; }
      } else if (e.state === 'windup') {
        if (disabled(e)) { e.state = 'chase'; e.t = 0.6; e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1); continue; }
        const now = e.t <= T.strikeCue;
        const blink = Math.floor(e.t * 5) % 2 === 0;
        const col = e.kind === 'yellow' ? (now ? 0xffd200 : 0x6a5200) : (now ? 0xff2020 : 0x6a0000);
        e.mat.emissive.setHex(now || blink ? col : 0x000000);
        e.g.scale.setScalar((e.baseScale || 1) * (now ? 1.12 : 1));
        if (e.t <= 0) { e.mat.emissive.setHex(0x000000); e.g.scale.setScalar(e.baseScale || 1); e.strikeT = e.boss && e.kind === 'red' ? 0.5 : 0.35; enemyStrike(e); if (e.state !== 'stagger') { e.state = 'chase'; e.t = T.enemyRest; } }
      }
      // separate enemies a little
      for (const o of enemies) if (o !== e && !o.dead) {
        const d = e.g.position.clone().sub(o.g.position); d.y = 0;
        if (d.length() < 1.4 && d.length() > 0) e.g.position.addScaledVector(d.normalize(), (1.4 - d.length()) * 0.5);
      }
      if (HG) { if (stepBlocked(epx, epz, e.g.position.x, e.g.position.z, groundY(epx, epz) + 0.4)) { if (!stepBlocked(epx, epz, epx, e.g.position.z, groundY(epx, epz) + 0.4)) e.g.position.x = epx; else if (!stepBlocked(epx, epz, e.g.position.x, epz, groundY(epx, epz) + 0.4)) e.g.position.z = epz; else if (!e.boss) { e.g.position.x = epx; e.g.position.z = epz; } }
        e.g.position.y = groundY(e.g.position.x, e.g.position.z); }
      else if (!e.boss) slide(e.g.position, epx, epz);
      } // end of host-side enemy AI
      // health bar
      const v = e.g.position.clone(); v.y += 3; v.project(camera);
      e.bar.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; e.bar.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
      e.bar.style.display = v.z < 1 ? '' : 'none';
      e.bar.querySelector('i').style.width = Math.max(0, e.hp / e.maxHp * 100) + '%';
      e.bar.querySelector('b').textContent = e.state === 'stagger' ? 'STAGGERED' : e.state === 'windup' ? (e.t <= T.strikeCue ? (e.kind === 'yellow' ? 'PARRY NOW!' : 'DODGE NOW!') : (e.kind === 'yellow' ? 'parry...' : 'dodge...')) : (e.nameTxt || '');
      e.bar.querySelector('b').style.color = e.kind === 'yellow' ? '#f5d76e' : '#ff5e5e';
    }

    // Player sprite animation + billboard
    if (player.cleverT > 0 && tex.skill4) setAnim('skill4'); else if (player.stunT > 0 && tex.stun) setAnim('stun'); else if ((player.anim === 'skill4' || player.anim === 'stun') && player.skillT <= 0) setAnim('idle');
    const a = ANIM[player.anim];
    player.animTime += dt;
    let f = Math.floor(player.animTime * a.fps * (player.anim.startsWith('attack') ? S.atkSpd : 1));
    f = a.loop ? f % a.n : Math.min(f, a.n - 1);
    // 8 directions: pick N/NE/E/SE/S art from facing vs camera; W/NW/SW are mirrors.
    const fx = player.facing.dot(camRight), fz = player.facing.dot(camFwd);
    const oct = Math.round(Math.atan2(fx, fz) / (Math.PI / 4)); // 0=N(away),2=E,4/-4=S,-2=W
    const DIRS = { 0: 'N', 1: 'NE', 2: 'E', 3: 'SE', 4: 'S', '-4': 'S', '-1': 'NE', '-2': 'E', '-3': 'SE' };
    const dir = DIRS[oct];
    if (oct !== 0 && Math.abs(oct) !== 4) player.flip = oct < 0;
    const order = dir === 'E' ? ['E'] : dir === 'NE' ? ['NE', 'N', 'E'] : dir === 'SE' ? ['SE', 'S', 'E'] : dir === 'N' ? ['N', 'NE', 'E'] : ['S', 'SE', 'E'];
    let key = player.anim;
    for (const d of order) { const k2 = d === 'E' ? player.anim : player.anim + '_' + d; if (tex[k2]) { key = k2; break; } }
    const t = tex[key];
    if (playerMat.map !== t) { playerMat.map = t; playerMat.needsUpdate = true; }
    const s = DEF.scale[player.anim] || 1;
    playerMesh.scale.set(DEF.cell[0] * PX * s, DEF.cell[1] * PX * s, 1);
    t.repeat.set((player.flip ? -1 : 1) / a.n, 1);
    t.offset.set(player.flip ? (f + 1) / a.n : f / a.n, 0);
    const pg = groundY(player.pos.x, player.pos.z); player.pos.y = pg;
    playerMesh.position.set(player.pos.x, DEF.cell[1] * PX * s / 2 + player.y + pg, player.pos.z);
    shadow.scale.setScalar(Math.max(0.4, 1 - player.y / 6));
    playerMesh.rotation.set(0, camYaw, 0);
    playerMat.color.setHex(player.hurtT > 0 ? 0xff8888 : player.iframeT > 0 ? 0x9fd3ff : 0xffffff);
    shadow.position.set(player.pos.x, pg + 0.03, player.pos.z);
    for (const e of enemies) {
      e.g.rotation.y = camYaw;
      e.strikeT -= dt; e.hitT -= dt;
      const moving = e.net ? e.netMove : e.state === 'chase' && (e.tdist != null ? e.tdist : Math.hypot(player.pos.x - e.g.position.x, player.pos.z - e.g.position.z)) > (e.reach || T.enemyReach) * 0.8;
      let want = e.state === 'phase' ? 'phase' : e.state === 'stagger' ? 'stagger' : e.state === 'windup' ? 'windup' : e.strikeT > 0 ? 'strike' : e.hitT > 0 ? 'hit' : moving ? 'run' : 'idle';
      if (e.boss) want = want === 'run' ? 'walk' : want === 'windup' && e.kind === 'red' ? 'slamwind' : want === 'strike' && e.kind === 'red' ? 'slam' : want;
      const fx_ = e.net ? e.faceX || 0 : (e.tgtX != null ? e.tgtX : player.pos.x) - e.g.position.x, fz_ = e.net ? e.faceZ || 0 : (e.tgtZ != null ? e.tgtZ : player.pos.z) - e.g.position.z;
      animateEnemy(e, want, fx_ * camRight.x + fz_ * camRight.z > 0, dt);
    }
    for (const c of corpses.slice()) {
      c.g.rotation.y = camYaw; animateEnemy(c, 'death', c.flipped, dt);
      if (c.animT > 1.1) { scene.remove(c.g); corpses.splice(corpses.indexOf(c), 1); }
    }

    // Camera follow
    const dist = 7.5;
    if (player.downed && tapped('jump')) coop.spec++; // while down: Space switches which teammate you watch
    const cp = coopCamTarget();
    camera.position.set(
      cp.x + Math.sin(camYaw) * Math.cos(camPitch) * dist,
      1 + cp.y + Math.sin(camPitch) * dist,
      cp.z + Math.cos(camYaw) * Math.cos(camPitch) * dist);
    if (shakeT > 0) {
      shakeT -= dt;
      camera.position.x += (Math.random() - 0.5) * shakeAmp; camera.position.y += (Math.random() - 0.5) * shakeAmp;
      if (shakeT <= 0) shakeAmp = 0;
    }
    camera.lookAt(cp.x, 1.3 + cp.y, cp.z);
    for (const m of swayMats) m.uniforms.time.value = clock.elapsedTime || performance.now() / 1000;
    updateFx(dt);

    // HUD
    $('hp').style.width = (player.hp / player.maxHp * 100) + '%';
    $('hpt').textContent = Math.ceil(player.hp) + ' / ' + player.maxHp;
    $('san').textContent = player.sanity;
    updateSkillHud(dt); updateHudExtras(dt);
    $('lvl').textContent = kills;
    $('xp').style.width = (xp / xpNeeded() * 100) + '%';
    pressed.clear();
  }

  function animateEnemy(e, want, faceRight, dt) {
    if (e.anim !== want) { e.anim = want; e.animT = 0; }
    e.animT += dt; e.flipped = faceRight;
    const a = e.A[want], t = e.texs[want];
    let f = Math.floor(e.animT * a.fps); f = a.loop ? f % a.n : Math.min(f, a.n - 1);
    if (e.pm.map !== t) { e.pm.map = t; e.pm.needsUpdate = true; }
    t.repeat.set((faceRight ? -1 : 1) / a.n, 1);
    t.offset.set(faceRight ? (f + 1) / a.n : f / a.n, 0);
  }

  // ---------- Survivor systems ----------
  const fmtTime = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const xpNeeded = () => Math.round(4 + (level - 1) * 2.6); // ~35% faster than before
  const shards = [];
  const shardGeo = new THREE.OctahedronGeometry(0.22), shardMat = new THREE.MeshBasicMaterial({ color: 0x5ad1ff });
  function dropXp(pos) {
    const m = new THREE.Mesh(shardGeo, shardMat); m.position.set(pos.x, groundY(pos.x, pos.z) + 0.4, pos.z); scene.add(m); shards.push(m);
  }
  const blades = [];
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  function syncBlades() {
    while (blades.length < (S.lv.orbit || 0)) {
      const b = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 4), bladeMat); b.rotation.z = Math.PI / 2; scene.add(b); blades.push(b);
    }
  }
  function shockwave(pos, radius, dmg) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.5, 32), new THREE.MeshBasicMaterial({ color: 0xf5d76e, transparent: true, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, 0.1, pos.z); scene.add(ring);
    let t = 0; const grow = () => { t += 0.05; ring.scale.setScalar(1 + t * radius * 4); ring.material.opacity = 1 - t * 3; if (t < 0.33) requestAnimationFrame(grow); else scene.remove(ring); }; grow();
    if (dmg > 0) for (const e of enemies.slice()) if (Math.hypot(e.g.position.x - pos.x, e.g.position.z - pos.z) < radius) hurtEnemy(e, dmg, '#f5d76e');
  }
  let spawnT = 0;
  function runSystems(dt) {
    runTime += dt;
    updateEvents(dt); updateEconomy(dt); updateKrill(dt); updateAim(dt);
    if (player.cleverT > 0) { player.cleverT -= dt; if (player.cleverT <= 0) { player.stunT = player.cleverDur * 0.33; popup('Stunned...', '#bbb'); } }
    if (player.stunT > 0) player.stunT -= dt;
    for (const e of enemies) if (e.summoner && !e.dead) { e.sumT = (e.sumT || 4) - dt; if (e.sumT <= 0) { e.sumT = 4; for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28; if (!blockedAt(e.g.position.x + Math.cos(a) * 2, e.g.position.z + Math.sin(a) * 2)) spawnEnemy(e.g.position.x + Math.cos(a) * 2, e.g.position.z + Math.sin(a) * 2); } } }
    nocTick(dt);
    if (S.regen > 0 && !player.dead) player.hp = Math.min(player.maxHp, player.hp + S.regen * dt);
    zoneTime += dt;
    if (mode === 'tower') updateTower();
    if (mode === 'expedition') updateExpedition();
    const lastZone = inShrine();
    if (mode === 'normal' && !lastZone) {
      checkForge();
      if (!coopGuest() && !goldenDone && !MAP.zones[zone].shrine && zoneTime >= goldenT) { goldenDone = true; spawnGolden(); }
      if (!coopGuest() && !guardian && !portalOpen && zoneTime >= ZONE_TIME) { popup('Time is up: the guardian wakes!', '#ff9b40'); wakeGuardian(); }
      if (!coopGuest()) MINIBOSS_AT.forEach((t, i) => { if (zoneTime >= t && zoneTime - dt < t) spawnMiniboss(i ? 'summoner' : 'totem'); });
    }
    if (mode === 'normal' && lastZone && !bossSpawned && !coopGuest()) {
      if (zoneTime >= BOSS_TIME) {
        bossSpawned = true; popup('BOSS: ' + MAP.boss.toUpperCase(), '#c9b6ff');
        const a = Math.random() * Math.PI * 2;
        bossRef = spawnEnemy(player.pos.x + Math.cos(a) * 12, player.pos.z + Math.sin(a) * 12, { boss: true, onDeath: () => { popup('BOSS DEFEATED! Enter the portal to complete the map', '#f5d76e'); setTimeout(() => openPortal(true), 1200); } });
      }
    }
    if (bossRef && !bossRef.dead) { $('bossbar').style.display = 'block'; $('bossfill').style.width = (bossRef.hp / bossRef.maxHp * 100) + '%'; }
    else $('bossbar').style.display = 'none';
    const cap = Math.round(Math.min(T.maxEnemies, T.startCap + zone * 6 + Math.floor(zoneTime / 60 * T.capPerMin)) * Math.min(1.5, DIFFS[diff].spawn)) + (tower ? 4 + tower.cap + tower.floor : 0) + (exped && exped.night ? 14 : 0);
    spawnT -= dt;
    if (!coopGuest() && spawnT <= 0 && enemies.length < cap * (1 + 0.5 * (coopCount() - 1))) { spawnAroundPlayer(); if (runTime > 60) spawnAroundPlayer(); spawnT = Math.max(0.5, T.spawnEvery - runTime / 120) / DIFFS[diff].spawn; }
    // XP shards: magnet + pickup
    for (const s of coopFrozen || player.dead ? [] : shards.slice()) {
      s.rotation.y += dt * 3;
      const d = Math.hypot(player.pos.x - s.position.x, player.pos.z - s.position.z);
      if (d < T.pickupRange * S.pickup) s.position.lerp(new THREE.Vector3(player.pos.x, player.pos.y + 0.6, player.pos.z), Math.min(1, dt * 10));
      if (d < 0.6) { scene.remove(s); shards.splice(shards.indexOf(s), 1); gainXp(1); }
    }
    // Burn ticks
    for (const e of enemies.slice()) {
      tickStatus(e, dt);
    }
    // Orbiting ink blades
    syncBlades();
    blades.forEach((b, i) => {
      const a = runTime * 3 + i * Math.PI * 2 / blades.length;
      b.position.set(player.pos.x + Math.cos(a) * 2.2, player.pos.y + 1, player.pos.z + Math.sin(a) * 2.2);
      b.rotation.y = -a;
      for (const e of enemies.slice()) {
        e.orbitCd -= dt / blades.length;
        if (e.orbitCd <= 0 && Math.hypot(e.g.position.x - b.position.x, e.g.position.z - b.position.z) < 1) { e.orbitCd = 0.5; hurtEnemy(e, 5 * S.lv.orbit, '#c9b6ff'); }
      }
    });
  }
  let xpFrac = 0;
  function gainXp(n) {
    xpFrac += n * S.xpMul; n = Math.floor(xpFrac); xpFrac -= n; if (!n) return;
    xp += n;
    if (xp >= xpNeeded()) { xp -= xpNeeded(); level++; showLevelUp(); }
  }

  // ---------- Save data (unlocked Characters + quest progress) ----------
  const save = (() => { try { return JSON.parse(localStorage.getItem('multiverseSurvivorsSave')) || null; } catch (e) { return null; } })()
    || { unlocked: [], quests: {} };
  const writeSave = () => { try { localStorage.setItem('multiverseSurvivorsSave', JSON.stringify(save)); } catch (e) {} };

  // ---------- Character quests ----------
  const QUESTS = [
    { fighter: 'Character 1', steps: [
      { type: 'rift', rift: 'nohit', text: "Find Character 1's lost journal without a scratch" },
      { type: 'hunt', text: 'Hunt the beast feeding on ink' },
      { type: 'defend', text: 'Guard the quiet writing desk' },
    ] },
    { fighter: 'Character 2', steps: [
      { type: 'hunt', text: "Hunt the beast that stole Character 2's bat" },
      { type: 'defend', text: 'Hold off the Kurokumo ambush' },
      { type: 'rift', rift: 'parry', text: 'Prove your nerve: 5 perfect parries' },
    ] },
    { fighter: 'Character 3', steps: [
      { type: 'defend', text: 'Hold the deck against the boarders' },
      { type: 'rift', rift: 'parry', text: 'Read the waves: 5 perfect parries' },
      { type: 'hunt', text: 'Hunt the white beast' },
    ] },
  ];
  const activeQuest = () => QUESTS.find(q => !save.unlocked.includes(q.fighter));
  const questStep = q => save.quests[q.fighter] || 0;
  let questAdvanced = false;
  function refreshQuest() {
    const q = activeQuest();
    $('quest').innerHTML = (q ? '★ ' + q.fighter + ' quest ' + (questStep(q) + 1) + '/' + q.steps.length + '<br><small>' + q.steps[questStep(q)].text + (questAdvanced ? ' (next run)' : '') + '</small><br>' : '')
      + '<small>Unlocked: ' + save.unlocked.join(', ') + '</small>';
  }
  function advanceQuest(q) {
    save.quests[q.fighter] = questStep(q) + 1; questAdvanced = true;
    if (questStep(q) >= q.steps.length) {
      save.unlocked.push(q.fighter);
      popup(q.fighter.toUpperCase() + ' UNLOCKED!', '#c9b6ff');
    } else popup('Quest step complete!', '#c9b6ff');
    writeSave(); refreshQuest();
  }

  // ---------- Map events ----------
  const EVENT_TYPES = {
    chest:  { name: 'Chest', color: 0xf5d76e, hint: 'Open for a reward. Might be guarded.' },
    shrine: { name: 'Shrine', color: 0xc0392b, hint: 'Pay 25% of your HP for a reward.' },
    hunt:   { name: 'Hunt', color: 0xff7a30, hint: 'Kill the elite that appears.' },
    defend: { name: 'Defend', color: 0x5ad1ff, hint: 'Stay in the circle for 30 seconds.' },
    rift:   { name: 'Rift', color: 0x9b59b6, hint: 'Complete a timed challenge.' },
    extract: { name: 'Exit portal', color: 0xffb84d, hint: 'Press F to extract with your bag.' },
    crift:  { name: 'Challenge rift', color: 0xc99bff, hint: 'Complete the challenge.' },
    merchant: { name: 'Merchant', color: 0x2ecc71, hint: 'Buy items for Gold. Leaves soon.' },
    capture: { name: 'Capture Alpha', color: 0xffd23f, hint: 'Make it your support for this run.' },
    portal: { name: 'Portal', color: 0xb06cff, hint: 'Enter the next zone.' },
    forge: { name: 'Nexus Forge', color: 0x5fd8ff, hint: 'Fuse or Bond two Lv 8 moves.' },
    altar: { name: 'Wake the guardian', color: 0xe03030, hint: 'Level up and open chests first.' },
  };
  const events = [];
  let activeEvent = null, riftParries = 0, riftHitFree = 0;
  function makeEvent(type, x, z, quest) {
    const def = EVENT_TYPES[type], color = quest ? 0xc9b6ff : def.color;
    const grp = new THREE.Group(); grp.position.set(x, groundY(x, z), z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 12, 12, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    beam.position.y = 6;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 32), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
    grp.add(beam, ring); scene.add(grp);
    const label = document.createElement('div'); label.className = 'evlabel'; document.body.appendChild(label);
    const ev = { type, quest, grp, ring, beam, label, state: 'ready', t: 0, col: '#' + color.toString(16).padStart(6, '0') };
    label.innerHTML = (quest ? '★ QUEST: ' : '') + def.name + '<br><small>' + (quest ? quest.steps[questStep(quest)].text : def.hint) + '</small>';
    events.push(ev); return ev;
  }
  function placeEvents() {
    const types = ['chest', 'chest', 'shrine', 'hunt', 'defend', 'rift'].concat(Array(zone).fill('chest'), zone ? ['shrine'] : [], Array(Math.round((ARENA / 55) ** 2 * 2)).fill('chest'));
    const q = activeQuest();
    const spots = [];
    const free = (x, z) => spots.every(([a, b]) => Math.hypot(a - x, b - z) > 8) && Math.hypot(x - player.pos.x, z - player.pos.z) > 7
      && pillars.every(p => Math.hypot(p.position.x - x, p.position.z - z) > 3) && !blockedAt(x, z) && !blockedAt(x + 1.5, z) && !blockedAt(x - 1.5, z) && !blockedAt(x, z + 1.5) && !blockedAt(x, z - 1.5);
    const pick = () => { for (let i = 0; i < 50; i++) { const x = (Math.random() - 0.5) * (ARENA * 2 - 8), z = (Math.random() - 0.5) * (ARENA * 2 - 8); if (free(x, z)) { spots.push([x, z]); return [x, z]; } } return [0, 0]; };
    if (q) { const [x, z] = pick(); makeEvent(q.steps[questStep(q)].type, x, z, q); }
    types.forEach(t => { const [x, z] = pick(); makeEvent(t, x, z, null); });
  }
  function finishEvent(ev, success) {
    ev.state = 'done'; activeEvent = null; $('objective').style.display = 'none';
    scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1);
    if (!success) { popup(EVENT_TYPES[ev.type].name + ' failed', '#ff9b8a'); return; }
    if (ev.quest) advanceQuest(ev.quest);
    else showLevelUp('REWARD');
  }

  // ---------- Nexus Forge (PokeBonk-style move fusion) ----------
  // Appears once you have two Lv 8 moves (one use per zone). Fuse: a recipe pair becomes one named move that fires
  // both effects with bonus damage (levels 1-3 from cards). Bond: any pair, +15% damage. Either way a move slot frees up.
  const FUSIONS = [
    { a: 'plankton', b: 'schooler', name: 'Krill Tide', desc: 'Plankton cloud and krill swarm in one cast' },
    { a: 'tooclever', b: 'deepcut', name: 'Clever Cut', desc: 'Dodge everything, then a bleeding Deep Cut' },
    { a: 'schooler', b: 'deepcut', name: 'Razor School', desc: 'Krill swarm and Deep Cut slashes together' },
  ];
  S.fused = {}; S.absorbed = {}; // fused[primaryId] = { partner, name, kind }
  let forgeZone = -1, castMul = 1;
  const fuseMul = id => { const f = S.fused[id]; if (!f) return 1; return f.kind === 'bond' ? 1.15 : 1.3 + 0.15 * ((S.lv['fuse_' + id] || 1) - 1); };
  const forgeable = () => MOVE_KEYS.map(k => SKILLS[k]).filter(sk => sk && !sk.ult && !sk.basic && (S.lv[sk.id] || 0) >= sk.max && !S.absorbed[sk.id] && !S.fused[sk.id]);
  function checkForge() {
    if (forgeZone === zone || !inGame) return;
    if (forgeable().length < 2 || events.some(e => e.type === 'forge')) return;
    forgeZone = zone; const [x, z] = openSpot(12); makeEvent('forge', x, z, null); popup('A Nexus Forge appeared!', '#9fe8ff');
  }
  function openForge(ev) {
    const list = forgeable(); if (list.length < 2) return popup('Need two Lv 8 moves', '#ff9b8a');
    paused = true; document.exitPointerLock();
    let sel = [];
    const draw = () => {
      const pair = sel.length === 2 ? FUSIONS.find(f => (f.a === sel[0].id && f.b === sel[1].id) || (f.a === sel[1].id && f.b === sel[0].id)) : null;
      $('forgebox').innerHTML = '<h2>Nexus Forge</h2><p>Pick two Lv 8 moves.</p><div class="fgl">' + list.map((sk, i) => '<button data-i="' + i + '" class="' + (sel.includes(sk) ? 'on' : '') + '">' + sk.key + ' &middot; ' + sk.name + '</button>').join('') + '</div>'
        + (sel.length === 2 ? '<div class="fgo">' + (pair ? '<button data-act="fuse" class="fuse"><b>Fuse: ' + pair.name + '</b><small>' + pair.desc + '. +30% damage, levels up to 3. Frees a move slot.</small></button>' : '<p class="nofuse">These two have no fusion recipe.</p>')
          + '<button data-act="bond"><b>Bond</b><small>Both stay as they are with +15% damage. Frees a move slot.</small></button></div>' : '')
        + '<button data-act="close" class="fgx">Leave</button>';
      $('forgebox').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const sk = list[+b.dataset.i]; sel = sel.includes(sk) ? sel.filter(x => x !== sk) : sel.concat(sk).slice(-2); draw(); });
      $('forgebox').querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
        const act = b.dataset.act;
        if (act !== 'close') {
          const [p1, p2] = pair && act === 'fuse' ? (sel[0].id === pair.a ? sel : [sel[1], sel[0]]) : sel;
          S.fused[p1.id] = { partner: p2, name: act === 'fuse' ? pair.name : p1.name + ' + ' + p2.name, kind: act };
          S.absorbed[p2.id] = true;
          if (act === 'fuse') { S.lv['fuse_' + p1.id] = 1; UPGRADES.push({ id: 'fuse_' + p1.id, fighter: true, max: 3, name: '★ FUSION · ' + pair.name, desc: pair.desc + ' [' + p1.key + ']', descUp: 'More fusion damage' }); }
          popup((act === 'fuse' ? 'FUSED: ' + pair.name : 'BONDED') + '! A move slot is free', '#9fe8ff');
          ev.state = 'done'; scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1);
        }
        $('forge').style.display = 'none'; paused = false; clock.getDelta(); down.clear();
      });
    };
    draw(); $('forge').style.display = 'flex';
  }

  // ---------- Challenge rifts (Rift Shards, C key) ----------
  // Rift Shards drop from chests, elites and golden encounters. Press C to tear open a rift where you stand and take on
  // a random challenge: survive the swarm, an elite duel (no healing), a speed hunt, or a cursed run (bigger reward).
  let riftShards = 0, noHeal = false;
  const CRIFTS = {
    swarm: { name: 'Survive the swarm', time: 30 },
    duel: { name: 'Elite duel', time: 45 },
    hunt: { name: 'Speed hunt', time: 30, goal: 15 },
    cursed: { name: 'Cursed run', time: 30, goal: 10 },
  };
  function gainRiftShard(n = 1) { riftShards += n; popup('+' + n + ' Rift Shard (press C to open a rift)', '#c99bff'); drawRiftChip(); }
  function drawRiftChip() { const c = $('riftchip'); if (!c) return; c.style.display = riftShards > 0 ? '' : 'none'; c.innerHTML = '<b>Rift Shards &times;' + riftShards + '</b> <span>C</span>'; }
  function openRift() {
    if (activeEvent || riftShards <= 0 || player.dead) return;
    riftShards--; drawRiftChip();
    const ev = makeEvent('crift', player.pos.x, player.pos.z, null); ev.label.style.display = 'none';
    const keys = Object.keys(CRIFTS); ev.kind = keys[Math.floor(Math.random() * keys.length)]; const c = CRIFTS[ev.kind];
    ev.t = c.time; ev.spawnT = 0; ev.kills0 = kills; ev.state = 'active'; activeEvent = ev;
    if (ev.kind === 'swarm') ev.ring.scale.setScalar(4);
    if (ev.kind === 'duel') { noHeal = true; const a = Math.random() * 6.28;
      ev.elite = spawnEnemy(player.pos.x + Math.cos(a) * 6, player.pos.z + Math.sin(a) * 6, { elite: true, onDeath: () => endRift(ev, true) }); ev.elite.maxHp = ev.elite.hp = Math.round(ev.elite.maxHp * 1.5); }
    if (ev.kind === 'cursed') { ev.saved = [S.move, S.dmg]; S.move *= 0.7; S.dmg *= 0.5; }
    $('objective').style.display = 'block'; popup('RIFT: ' + c.name.toUpperCase(), '#c99bff'); shake(0.25, 0.3);
  }
  function endRift(ev, success) {
    if (ev.state === 'done') return;
    noHeal = false; if (ev.saved) { S.move = ev.saved[0]; S.dmg = ev.saved[1]; }
    if (ev.elite && !ev.elite.dead) ev.elite.onDeath = null;
    ev.state = 'done'; activeEvent = null; $('objective').style.display = 'none';
    scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1);
    if (!success) return popup('Rift failed', '#ff9b8a');
    const big = ev.kind === 'cursed' ? 2 : 1, roll = Math.random();
    if (roll < 0.45) { popup('Rift cleared! Pick an item', '#c99bff'); openChest(); }
    else if (roll < 0.75) { coins += 40 * big; popup('Rift cleared! +' + 40 * big + ' Gold', '#ffd23f'); }
    else { meta.shards += 15 * big; writeMeta(); popup('Rift cleared! +' + 15 * big + ' Shards', '#9fe8ff'); }
  }
  function updateRift(ev, dt) {
    const c = CRIFTS[ev.kind], inRing = Math.hypot(ev.grp.position.x - player.pos.x, ev.grp.position.z - player.pos.z) < 6.2;
    let text = '';
    if (ev.kind === 'swarm') {
      if (!inRing) ev.t += dt; ev.spawnT -= dt; if (ev.spawnT <= 0) { spawnAroundPlayer(); ev.spawnT = 0.8; }
      text = 'Rift: survive inside the ring ' + Math.ceil(ev.t) + 's' + (inRing ? '' : '  (OUTSIDE: timer paused)');
      if (ev.t <= 0) return endRift(ev, true);
    } else if (ev.kind === 'duel') {
      text = 'Rift: defeat the elite, no healing (' + Math.ceil(ev.t) + 's)';
      if (ev.t <= 0) return endRift(ev, false);
    } else {
      ev.spawnT -= dt; if (ev.spawnT <= 0) { spawnAroundPlayer(); ev.spawnT = 0.5; }
      const done = kills - ev.kills0;
      text = 'Rift: ' + (ev.kind === 'cursed' ? 'CURSED (slow, half damage): ' : '') + 'defeat ' + c.goal + ' enemies ' + done + ' / ' + c.goal + ' (' + Math.ceil(ev.t) + 's)';
      if (done >= c.goal) return endRift(ev, true);
      if (ev.t <= 0) return endRift(ev, false);
    }
    $('objective').textContent = text;
  }

  // ---------- Tower mode (PokeBonk-style climb) ----------
  // Short arena floors: defeat the floor's enemies, then pick 1 of 2 curses. Curses stack; Shards grow every floor.
  // Every 5th floor has a champion elite. Shards earned on the climb are kept when the run ends.
  let tower = null;
  const CURSES = [
    { id: 'swift', name: 'Swift Foes', desc: 'Enemies move 20% faster', fx: t => t.spd *= 1.2 },
    { id: 'tough', name: 'Thick Hides', desc: 'Enemies have 25% more HP', fx: t => t.hp *= 1.25 },
    { id: 'frail', name: 'Frail', desc: 'You take 15% more damage', fx: t => t.taken *= 1.15 },
    { id: 'famine', name: 'Famine', desc: 'All healing is halved', fx: t => t.heal *= 0.5 },
    { id: 'dim', name: 'Dim Lessons', desc: 'You gain 20% less XP', fx: t => { S.xpMul *= 0.8; } },
    { id: 'champ', name: 'Champions', desc: '+1 elite on every floor', fx: t => t.elites++ },
    { id: 'horde', name: 'Horde', desc: 'More enemies at once', fx: t => t.cap += 6 },
  ];
  function clearField() { for (const e of enemies) { e.bar.remove(); scene.remove(e.g); } enemies.length = 0; for (const ev of events.slice()) { scene.remove(ev.grp); ev.label.remove(); } events.length = 0; activeEvent = null; }
  function startTower() { tower = { floor: 1, hp: 1, spd: 1, taken: 1, heal: 1, elites: 0, cap: 0, shards: 0, curses: [] }; towerFloor(); }
  function towerFloor() {
    clearField();
    const theme = WTHEME[MAP.id] || WTHEME.desert; buildWorld(theme, 700 + tower.floor * 13 + mapIdx * 31, true);
    player.pos.set(0, groundY(0, ARENA * 0.45), ARENA * 0.45); player.y = 0; player.vy = 0;
    tower.goal = 8 + tower.floor * 3; tower.k0 = kills; tower.champ = null; tower.done = false;
    const elites = tower.elites + (tower.floor % 5 === 0 ? 1 : 0);
    for (let k = 0; k < elites; k++) { const a = Math.random() * 6.28, e = spawnEnemy(Math.cos(a) * 10, Math.sin(a) * 10, { elite: true }); if (tower.floor % 5 === 0 && k === 0) { e.maxHp = e.hp = e.maxHp * 3; e.g.scale.setScalar(2); e.baseScale = 2; e.nameTxt = e.bar.querySelector('b').textContent = 'Floor ' + tower.floor + ' Champion'; tower.champ = e; } }
    $('mapname').textContent = MAP.name + ' Tower · Floor ' + tower.floor; $('objective').style.display = 'block';
    popup('FLOOR ' + tower.floor + (tower.floor % 5 === 0 ? ': CHAMPION' : ''), '#c9b6ff');
  }
  function updateTower() {
    if (!tower || tower.done) return;
    const done = kills - tower.k0, champOk = !tower.champ || tower.champ.dead;
    $('objective').textContent = 'Floor ' + tower.floor + ': defeat ' + Math.min(done, tower.goal) + ' / ' + tower.goal + (tower.champ && !tower.champ.dead ? ' and the Champion' : '') + (tower.curses.length ? '  ·  Curses: ' + tower.curses.length : '');
    if (done >= tower.goal && champOk) {
      tower.done = true; const gain = 5 * tower.floor; tower.shards += gain;
      popup('FLOOR CLEARED! +' + gain + ' Shards', '#9fe8ff');
      setTimeout(towerCursePick, 700);
    }
  }
  function towerCursePick() {
    paused = true; document.exitPointerLock();
    const pool = CURSES.slice().sort(() => Math.random() - 0.5).slice(0, 2);
    $('forgebox').innerHTML = '<h2>Floor ' + tower.floor + ' cleared</h2><p>Climb higher: choose a curse. Curses stack for the rest of the climb. (' + tower.shards + ' Shards banked)</p><div class="fgo">'
      + pool.map((c, i) => '<button data-c="' + i + '"><b>' + c.name + '</b><small>' + c.desc + '</small></button>').join('') + '</div>';
    $('forgebox').querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      const c = pool[+b.dataset.c]; c.fx(tower); tower.curses.push(c.id);
      $('forge').style.display = 'none'; paused = false; clock.getDelta(); down.clear();
      tower.floor++; meta.towerBest = Math.max(meta.towerBest || 0, tower.floor - 1); writeMeta(); towerFloor();
    });
    $('forge').style.display = 'flex';
  }

  // ---------- Expedition mode (PokeBonk-style extraction) ----------
  // Loot goes into your bag as you fight. At 8:00 the red night falls: enemies get much stronger and an exit portal
  // opens somewhere on the map. Reach it and press F to extract and keep the bag. Die and the bag is lost.
  let exped = null;
  const NIGHT_AT = 480;
  function startExpedition() { exped = { bag: 0, night: false, portal: null }; drawBag(); $('objective').style.display = 'block'; popup('EXPEDITION: fill your bag, get out before you fall', '#ffb84d'); }
  function drawBag() { const c = $('bagchip'); if (!c) return; c.style.display = exped ? '' : 'none'; if (exped) c.innerHTML = '<b>Bag: ' + exped.bag + ' Shards</b>' + (exped.night ? ' <span>EXTRACT!</span>' : ''); }
  function bagLoot(n, src) { if (!exped || player.dead) return; exped.bag += n; drawBag(); floatNum(src || player.pos, '+' + n + ' bag', '#ffb84d'); }
  function updateExpedition() {
    if (!exped) return;
    if (!exped.night) {
      $('objective').textContent = 'Expedition: loot the map  ·  Red night in ' + fmtTime(Math.max(0, NIGHT_AT - runTime));
      if (runTime >= NIGHT_AT) {
        exped.night = true; shake(0.5, 1.2); popup('THE RED NIGHT FALLS! Reach the exit portal', '#ff4040');
        const red = new THREE.Color(0x3a0610); scene.background = red; if (renderer.setClearColor) renderer.setClearColor(red); if (scene.fog) scene.fog.color = red;
        const [x, z] = openSpot(25); exped.portal = makeEvent('extract', x, z, null); drawBag();
      }
    } else {
      const p = exped.portal, d = p ? Math.hypot(p.grp.position.x - player.pos.x, p.grp.position.z - player.pos.z) : 0;
      $('objective').textContent = 'RED NIGHT: reach the exit portal (' + Math.round(d) + 'm) and press F to extract';
    }
  }
  function extract() {
    paused = true; document.exitPointerLock();
    const bag = exped.bag; postScore('exped', bag); meta.shards += bag; meta.expBest = Math.max(meta.expBest || 0, bag); writeMeta();
    $('wintitle').textContent = 'EXTRACTED!';
    $('winstats').textContent = 'Bag kept: +' + bag + ' Shards  ·  Survived ' + fmtTime(runTime) + '  ·  Level ' + level + '  ·  ' + kills + ' kills';
    exped = null; $('win').style.display = 'flex'; endRunRewards(false);
  }

  // ---------- Leaderboards ----------
  const LB = { tower: ['Highest Tower floor', v => 'Floor ' + v], exped: ['Biggest Expedition bag', v => v + ' Shards'],
    clear_desert: ['Fastest Desert Ruins clear', v => fmtTime(v)], clear_ocean: ['Fastest Ocean clear', v => fmtTime(v)], clear_city: ['Fastest Ruined City clear', v => fmtTime(v)] };
  let lbBoard = 'tower';
  const esc = t => String(t == null ? '' : t).replace(/[<>&"]/g, '');
  async function drawMyClan(A, me) {
    if (!me) { $('lblist').innerHTML = '<p style="color:#a9a2d6">Log in (top right) to create or join a clan.</p>'; return; }
    const r = await A.clan('me'), c = r.clan, err = m => { const e = $('clerr'); if (e) e.textContent = m; };
    if (c) {
      $('lblist').innerHTML = '<div class="cf"><h3><span class="tg">[' + esc(c.tag) + ']</span>' + esc(c.name) + '</h3><span>Invite code (share it with friends): <code>' + esc(c.code) + '</code></span><small>Leader: ' + esc(c.owner) + ' · ' + c.members.length + ' / 20 members</small></div>'
        + c.members.map((m, i) => '<div class="lbr"><i>' + (i + 1) + '</i><span><b>' + esc(m) + '</b></span><em></em></div>').join('')
        + '<div class="cf"><button class="sec" id="clleave">Leave clan</button><small id="clerr"></small></div>';
      $('clleave').onclick = async () => { await A.clan('leave', {}); drawLeaderboard(); };
    } else {
      $('lblist').innerHTML = '<div class="cf"><h3>Join a clan</h3><input id="clcode" placeholder="Invite code" maxlength="6"><button id="cljoin">Join</button></div>'
        + '<div class="cf"><h3>Create a clan</h3><input id="clname" placeholder="Clan name" maxlength="24"><input id="cltag" placeholder="Tag (3-5 letters)" maxlength="5"><button id="clmake">Create</button></div><small id="clerr" style="color:#ffb3c7"></small>';
      $('lbbox').querySelectorAll('input').forEach(i => { i.onkeydown = e => e.stopPropagation(); i.onkeyup = e => e.stopPropagation(); });
      $('cljoin').onclick = async () => { try { await A.clan('join', { code: $('clcode').value }); drawLeaderboard(); } catch (e) { err(e.message); } };
      $('clmake').onclick = async () => { try { await A.clan('create', { name: $('clname').value, tag: $('cltag').value }); drawLeaderboard(); } catch (e) { err(e.message); } };
    }
  }
  async function drawLeaderboard() {
    document.querySelectorAll('#lbtabs button').forEach(b => b.classList.toggle('on', b.dataset.b === lbBoard));
    const A = window.NX_ACCOUNT, me = A && A.user();
    $('lbnote').textContent = lbBoard === 'clans' ? 'Clans ranked by members\' Tower floors (x10) plus Expedition bags' : lbBoard === 'myclan' ? 'Your clan' : LB[lbBoard][0] + (me ? '' : '  ·  Log in (top right) to get on the board');
    $('lblist').innerHTML = '<p style="color:#a9a2d6">Loading...</p>';
    try {
      if (lbBoard === 'myclan') return await drawMyClan(A, me);
      if (lbBoard === 'clans') { const r = await A.clan('top'); const l = r.entries || [];
        $('lblist').innerHTML = l.length ? l.map((e, i) => '<div class="lbr r' + (i + 1) + '"><i>' + (i + 1) + '</i><span><b><span class="tg">[' + esc(e.tag) + ']</span>' + esc(e.name) + '</b><small>' + e.members + ' members</small></span><em>' + e.v + ' pts</em></div>').join('') : '<p style="color:#a9a2d6">No clans on the board yet.</p>'; return; }
      const list = await A.board(lbBoard);
      $('lblist').innerHTML = list.length ? list.map((e, i) => '<div class="lbr r' + (i + 1) + (me && e.u.toLowerCase() === me.toLowerCase() ? ' me' : '') + '"><i>' + (i + 1) + '</i><span><b>' + (e.g ? '<span class="tg">[' + esc(e.g) + ']</span>' : '') + esc(e.u) + '</b><small>' + (e.c || '').replace(/</g, '') + '</small></span><em>' + LB[lbBoard][1](e.v) + '</em></div>').join('')
        : '<p style="color:#a9a2d6">No scores yet. Be the first!</p>';
    } catch (e) { $('lblist').innerHTML = '<p style="color:#ffb3c7">' + (e.message || 'Could not load the leaderboard.') + '</p>'; }
  }
  $('hrank').onclick = () => { $('lbm').style.display = 'flex'; drawLeaderboard(); };
  $('lbclose').onclick = () => $('lbm').style.display = 'none';
  document.querySelectorAll('#lbtabs button').forEach(b => b.onclick = () => { lbBoard = b.dataset.b; drawLeaderboard(); });
  async function postScore(board, value) {
    const A = window.NX_ACCOUNT; if (!A || !A.user()) return;
    const r = await A.submitScore(board, value, fighter);
    if (r && r.improved && r.rank) toast('New best! #' + r.rank + ' on the ' + LB[board][0] + ' leaderboard');
  }

  // ---------- Move flair + ultimate cut-in ----------
  let slowT = 0;
  function castFlash(sk) {
    const hexs = (CHAR_META[fighter] || {}).color || '#ffffff', col = parseInt(hexs.slice(1), 16);
    const p = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
    try { aoeRing(p, sk.ult ? 6 : 2.6, col); } catch (e) {}
    spawnFx('burst', p.x, p.z, sk.ult ? 6 : 2.6, Math.random() < 0.5, 1.1);
    shake(sk.ult ? 0.35 : 0.1, sk.ult ? 0.5 : 0.14);
    if (!sk.basic) { const nm = S.fused && S.fused[sk.id] ? S.fused[sk.id].name : sk.name; floatNum(player.pos, nm, hexs); }
  }
  // Full-screen ult banner: dark flash, the character's portrait sweeping across, the ult name in big letters, brief slow motion.
  function ultCutIn(sk) {
    const m = CHAR_META[fighter] || {}, el = $('ultcut');
    el.style.setProperty('--uc', m.color || '#a35cff');
    el.innerHTML = '<div class="ucband"><div class="ucport"><img src="' + charPortrait(fighter) + '"></div><div class="uctxt"><small>ULTIMATE!</small><b>' + sk.name + '</b></div></div><div class="ucflash"></div>';
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    slowT = 0.75; shake(0.4, 0.6);
    clearTimeout(ultCutIn.t); ultCutIn.t = setTimeout(() => el.classList.remove('on'), 1400);
  }

  // ---------- Co-op (milestone 1: rooms + seeing each other) ----------
  // Host a room (4-letter code) or join one; the host picks the map, mode and difficulty and starts. Everyone sends
  // their position and animation ~10 times a second; other players are drawn as their characters with name tags.
  // (Shared enemies, damage and loot come in the next co-op milestone.)
  const guestNo = 100 + Math.floor(Math.random() * 900);
  const coopName = () => (window.NX_ACCOUNT && NX_ACCOUNT.user()) || 'Guest ' + guestNo;
  function coopUrl(code) { const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'; return proto + '//' + location.host + '/api/room/' + code; }
  function coopConnect(code) {
    coopLeave(); coop.code = code; $('cpmsg').textContent = 'Connecting...';
    let ws; try { ws = new WebSocket(coopUrl(code)); } catch (e) { $('cpmsg').textContent = 'Could not connect.'; return; }
    coop.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: coopName(), char: chosen }));
    ws.onclose = () => { if (coop.ws === ws) { coop.ws = null; $('cpmsg').textContent = coop.started ? '' : 'Disconnected (the room may be full or the code wrong).'; for (const id in coop.remotes) dropRemote(id); drawLobby(); } };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } coopMsg(m); };
  }
  function coopLeave() { if (coop.ws) { const w = coop.ws; coop.ws = null; try { w.close(); } catch (e) {} } coop.players = {}; coop.host = false; coop.started = false; for (const id in coop.remotes) dropRemote(id); }
  function coopSend(o) { if (coop.ws && coop.ws.readyState === 1) coop.ws.send(JSON.stringify(o)); }
  function coopMsg(m) {
    if (m.t === 'welcome') { coop.id = m.id; coop.host = m.host; coop.players = {}; for (const p of m.players) coop.players[p.id] = p; $('cpmsg').textContent = ''; }
    else if (m.t === 'join') { coop.players[m.p.id] = m.p; toast(m.p.name + ' joined the room'); if (coop.host) coopSend({ t: 'lobby', map: mapIdx, mode: runMode, diff }); }
    else if (m.t === 'leave') { const p = coop.players[m.id]; delete coop.players[m.id]; dropRemote(m.id); if (p) toast(p.name + ' left'); }
    else if (m.t === 'host') { for (const id in coop.players) coop.players[id].host = id === m.id; if (m.id === coop.id) { coop.host = true; toast('You are now the host'); coopTakeOver(); } }
    else if (m.t === 'char') { if (coop.players[m.id]) coop.players[m.id].char = m.char; dropRemote(m.id); }
    else if (m.t === 'lobby') { if (!coop.started) { if (m.map <= meta.mapsUnlocked) previewMap(m.map); runMode = m.mode; diff = m.diff; drawMsel(); } }
    else if (m.t === 'start') { coopStart(m); }
    else if (m.t === 's') {
      if (!coop.started) return;
      updateRemote(m);
      const fromHost = coop.players[m.id] && coop.players[m.id].host;
      if (fromHost && !coop.host && m.en) coopSnap(m);
      if (coop.host) coopFromGuest(m);
      return; // no lobby redraw for the 10-per-second updates
    }
    else if (!coop.started) { /* run messages below only matter in a run */ }
    else if (m.t === 'altar' && !coop.host) { coop.altarAt = [m.x, m.z]; const a = events.find(v => v.type === 'altar'); if (a) { a.grp.position.set(m.x, groundY(m.x, m.z), m.z); altarPos = [m.x, m.z]; } }
    else if (m.t === 'portal' && !coop.host) { if (!events.some(v => v.type === 'portal')) openPortal(m.final, [m.x, m.z]); }
    else if (m.t === 'zone' && !coop.host) { coop.altarAt = null; coop.statics.clear(); if (m.z === zone + 1) nextZone(); }
    else if (m.t === 'over' && !coop.host) { if (!coop.over) { coop.over = true; realDie(); } }
    else if (m.t === 'win' && !coop.host) { if ($('win').style.display !== 'flex') winRun(); }
    else if (m.t === 'req' && coop.host && inGame) {
      if (m.a === 'altar' && mode === 'normal' && !guardian && !portalOpen) wakeGuardian();
      if (m.a === 'portal') { const pt = events.find(v => v.type === 'portal' && v.state !== 'spawning'); if (pt) startEvent(pt); }
    }
    drawLobby();
  }
  function drawLobby() {
    const list = Object.values(coop.players);
    $('cproom').style.display = coop.ws ? '' : 'none'; $('cpjoin').style.display = coop.ws ? 'none' : '';
    // co-op is Classic (normal) and Survival (endless) only: Tower and Expedition are solo modes
    document.body.classList.toggle('incoop', !!coop.ws);
    if (coop.ws && runMode !== 'normal' && runMode !== 'endless') { runMode = 'normal'; drawMsel(); }
    if (!coop.ws) return;
    $('cpcode').textContent = coop.code;
    $('cplist').innerHTML = list.map(p => '<div class="cpp"><img src="' + charPortrait(p.char || 'Krillion') + '"><b>' + esc(p.name) + (p.id === coop.id ? ' (you)' : '') + '</b><small>' + esc(p.char) + (p.host ? ' · Host' : '') + '</small></div>').join('');
    $('cpstart').style.display = coop.host ? '' : 'none'; $('cpwait').style.display = coop.host ? 'none' : '';
    $('cpstart').textContent = 'Start: ' + MAP.name + ' · ' + ({ normal: 'Classic', endless: 'Survival' }[runMode] || 'Classic');
  }
  function coopStart(m) {
    coop.started = true; coop.over = false; $('coopm').style.display = 'none';
    if (typeof m.map === 'number') { mapIdx = m.map; MAP = MAPS[m.map]; } runMode = m.mode || runMode; if (typeof m.diff === 'number') diff = m.diff;
    hideScreens(); document.querySelector('.modebtn[data-mode=' + runMode + ']').onclick();
    toast('Co-op run started with ' + Object.keys(coop.players).length + ' players');
  }
  // remote players
  function makeRemote(id) {
    const p = coop.players[id]; if (!p) return null;
    const set = spritesOf(p.char || 'Krillion'), def = FIGHTER_DEFS[p.char] || PLACEHOLDER_DEF, texs = {};
    for (const [k, src] of Object.entries(set)) { const t = loader.load(src); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; texs[k] = t; }
    const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); scene.add(mesh);
    const tag = document.createElement('div'); tag.className = 'cptag'; tag.textContent = p.name; document.body.appendChild(tag);
    return coop.remotes[id] = { mesh, mat, texs, def, tag, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, anim: 'idle', animT: 0, flip: false, seen: false };
  }
  function dropRemote(id) { const r = coop.remotes[id]; if (!r) return; scene.remove(r.mesh); r.tag.remove(); delete coop.remotes[id]; }
  function updateRemote(m) {
    const r = coop.remotes[m.id] || makeRemote(m.id); if (!r) return;
    r.tx = m.x; r.ty = m.y || 0; r.tz = m.z; if (!r.seen) { r.x = m.x; r.z = m.z; r.seen = true; }
    if (m.a !== r.anim) { r.anim = ANIM[m.a] ? m.a : 'idle'; r.animT = 0; } r.flip = !!m.f; r.hp = m.hp; r.mhp = m.mhp; r.fz = !!m.fz;
    if (m.dn && !r.dn && coop.players[m.id]) toast(coop.players[m.id].name + ' is down! Stand next to them to revive');
    r.dn = !!m.dn; r.rv = m.rv || 0;
  }
  const REVIVE_TIME = 3, REVIVE_RANGE = 2.6;
  function coopTick(dt) {
    if (!coop.started) return;
    if (player.downed) {
      let helping = 0;
      for (const id in coop.remotes) { const r = coop.remotes[id]; if (r.seen && !r.dn && r.hp > 0 && !r.fz && Math.hypot(r.x - player.pos.x, r.z - player.pos.z) < REVIVE_RANGE) helping++; }
      coop.reviveT = helping ? coop.reviveT + dt * (1 + 0.5 * (helping - 1)) : Math.max(0, coop.reviveT - dt * 0.5);
      $('dnfill').style.width = Math.min(100, coop.reviveT / REVIVE_TIME * 100) + '%';
      $('dnhelp').textContent = helping ? 'Being revived...' : 'A teammate can revive you by standing next to you.';
      const w = coopSpecList()[coop.spec % Math.max(1, coopSpecList().length)];
      $('dnwatch').textContent = w ? 'Watching ' + (coop.players[w] ? coop.players[w].name : '') + ' · Space (or tap here) to switch' : '';
      if (coop.reviveT >= REVIVE_TIME) coopRevive(0.4);
    }
    // the host ends the run when every player is down
    if (coop.host && inGame && !coop.over && player.downed) {
      const alive = Object.values(coop.remotes).some(r => r.seen && !r.dn && r.hp > 0);
      if (!alive) { coop.over = true; coopSend({ t: 'over' }); realDie(); }
    }
    coop.sendT -= dt;
    if (coop.sendT <= 0 && inGame) {
      coop.sendT = 0.1;
      const m = { t: 's', x: +player.pos.x.toFixed(2), y: +player.y.toFixed(2), z: +player.pos.z.toFixed(2), a: player.anim, f: player.flip ? 1 : 0, hp: Math.round(player.hp), mhp: player.maxHp, fz: paused ? 1 : 0, dn: player.downed ? 1 : 0, rv: player.downed ? +(coop.reviveT / REVIVE_TIME).toFixed(2) : 0 };
      if (coop.host) {
        m.zn = zone; m.en = []; m.nw = [];
        for (const e of enemies) { if (e.dead) continue;
          m.en.push([e.nid, +e.g.position.x.toFixed(1), +e.g.position.z.toFixed(1), Math.max(0, Math.round(e.hp)), ({ chase: 0, windup: 1, stagger: 2, phase: 3 }[e.state] || 0) * 4 + (e.kind === 'red' ? 2 : 0) + (e.state === 'windup' && e.t <= T.strikeCue ? 1 : 0)]);
          if (!e.sentS || coop.needStatic.has(e.nid)) { e.sentS = true; m.nw.push(ghostStatic(e)); } }
        coop.needStatic.clear(); if (!m.nw.length) delete m.nw;
        if (coop.kills.length) { m.k = coop.kills; coop.kills = []; }
        if (coop.hits.length) { m.h = coop.hits; coop.hits = []; }
      } else {
        const o = coop.out;
        if (Object.keys(o.dm).length) m.dm = o.dm; if (o.st.length) m.st = o.st; if (o.sg.length) m.sg = o.sg; if (o.kb.length) m.kb = o.kb; if (o.nd.length) m.nd = [...new Set(o.nd)];
        coop.out = { dm: {}, st: [], sg: [], kb: [], nd: [] };
      }
      coopSend(m);
    }
    for (const id in coop.remotes) {
      const r = coop.remotes[id]; const k = Math.min(1, dt * 12);
      r.x += (r.tx - r.x) * k; r.z += (r.tz - r.z) * k; r.y += (r.ty - r.y) * k;
      const a = ANIM[r.anim] || ANIM.idle, t = r.texs[r.anim] || r.texs.idle; if (!t) continue;
      r.animT += dt; let f = Math.floor(r.animT * a.fps); f = a.loop ? f % a.n : Math.min(f, a.n - 1);
      if (r.mat.map !== t) { r.mat.map = t; r.mat.needsUpdate = true; }
      t.repeat.set((r.flip ? -1 : 1) / a.n, 1); t.offset.set(r.flip ? (f + 1) / a.n : f / a.n, 0);
      const gy = groundY(r.x, r.z), w = r.def.cell[0] * PX, h = r.def.cell[1] * PX;
      r.mesh.scale.set(w, h, 1); r.mesh.position.set(r.x, gy + h / 2 + r.y, r.z); r.mesh.rotation.set(0, camYaw, 0);
      const v = new THREE.Vector3(r.x, gy + h + 0.4, r.z); v.project(camera);
      r.tag.style.display = v.z < 1 ? '' : 'none'; r.tag.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; r.tag.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
      r.tag.classList.toggle('down', r.dn);
      r.tag.innerHTML = esc(coop.players[id] ? coop.players[id].name : '') + (r.dn ? '<em>DOWN · stand next to them to revive</em><i><u style="width:' + Math.round(r.rv * 100) + '%;background:#ffd23f"></u></i>'
        : r.mhp ? '<i><u style="width:' + Math.max(0, Math.min(100, r.hp / r.mhp * 100)) + '%"></u></i>' : '');
    }
  }


  // ----- knocked down / revive -----
  function coopDown() {
    player.dead = true; player.downed = true; player.hp = 0; coop.reviveT = 0; coop.spec = 0;
    setAnim('death'); player.attackT = 0; player.skillT = 0; clearKrill();
    $('downed').style.display = 'block'; popup('KNOCKED DOWN!', '#ff5e5e'); shake(0.3, 0.5);
  }
  function coopRevive(frac) {
    if (!player.downed) return;
    player.downed = false; player.dead = false; coop.reviveT = 0;
    player.hp = Math.max(1, Math.round(player.maxHp * frac)); player.iframeT = 2; setAnim('idle');
    $('downed').style.display = 'none'; popup('REVIVED!', '#7bff8a'); spawnFx('burst', player.pos.x, player.pos.z, 3, false, 1);
  }
  const coopSpecList = () => Object.keys(coop.remotes).filter(id => { const r = coop.remotes[id]; return r.seen && !r.dn && r.hp > 0; });
  // where the camera looks: yourself, or the teammate you're watching while you're down
  function coopCamTarget() {
    if (!player.downed) return player.pos;
    const l = coopSpecList(); if (!l.length) return player.pos;
    const r = coop.remotes[l[coop.spec % l.length]];
    return { x: r.x, y: groundY(r.x, r.z), z: r.z };
  }
  // ----- shared enemies -----
  // Where new enemies appear: around a random living player.
  function coopSpawnCenter() {
    if (!coopHostRun()) return player.pos;
    const l = player.dead ? [] : [player.pos];
    for (const id in coop.remotes) { const r = coop.remotes[id]; if (r.seen && r.hp > 0) l.push({ x: r.x, z: r.z }); }
    return l.length ? l[Math.floor(Math.random() * l.length)] : player.pos;
  }
  // Who an enemy chases: the nearest living player who isn't in a menu (on the host; everyone else's enemies just chase them).
  function enemyTarget(e) {
    const me = { x: player.pos.x, z: player.pos.z, id: null, dead: player.dead };
    if (!coopHostRun() || e.net) return me;
    const ex = e.g.position.x, ez = e.g.position.z; let best = null, bd = 1e9, fallback = null;
    const consider = (c, menu) => { if (c.dead) return; const d = Math.hypot(c.x - ex, c.z - ez); if (menu) { if (!fallback) fallback = c; return; } if (d < bd) { bd = d; best = c; } };
    consider(me, paused);
    for (const id in coop.remotes) { const r = coop.remotes[id]; if (r.seen) consider({ x: r.x, z: r.z, id, dead: !(r.hp > 0) }, r.fz); }
    return best || fallback || me;
  }
  const ALL_SPECIES = () => Object.values(SPECIES).flat().concat(Object.values(GUARDIANS).flat(2));
  const specById = id => id ? ALL_SPECIES().find(x => x && x.id === id) || null : null;
  // what a guest needs to build its copy of an enemy (sent once per enemy)
  function ghostStatic(e) {
    const fl = (e.boss ? 1 : 0) | (e.elite ? 2 : 0) | (e.golden ? 4 : 0) | (e.alpha ? 8 : 0) | (e === guardian ? 16 : 0) | (e.summoner ? 32 : 0);
    return [e.nid, fl, e.species ? e.species.id : '', e.type, +(e.baseScale || 1).toFixed(2), Math.round(e.maxHp), e.nameTxt || '', e.alpha ? ALPHA_PASSIVES.indexOf(e.alphaPassive) : -1];
  }
  function makeGhost(st, x, z) {
    const [nid, fl, spid, type, sc, mhp, name, ap] = st;
    const e = spawnEnemy(x, z, { boss: !!(fl & 1), elite: !!(fl & 2) && !(fl & 1), species: specById(spid), nid, net: true });
    e.maxHp = e.hp = mhp; e.type = type; e.baseScale = sc; e.g.scale.setScalar(sc); e.nx = x; e.nz = z;
    const tg = e.bar.querySelector('s'); if (tg) { tg.textContent = type; tg.style.background = TYPE_COLORS[type]; }
    if (name) e.nameTxt = e.bar.querySelector('b').textContent = name;
    if (fl & 4) { e.golden = true; e.pm.userData.base = [1.9, 1.6, 0.45]; e.pm.color.setRGB(1.9, 1.6, 0.45); }
    if (fl & 8) { e.alpha = true; e.alphaName = name || 'Alpha'; e.alphaPassive = ALPHA_PASSIVES[ap] || ALPHA_PASSIVES[0]; e.pm.userData.base = [1.3, 1.15, 0.6]; e.mat.emissive.setHex(0); }
    if (fl & 16) { e.guardian = true; guardian = e; removeAltar(); }
    if (fl & 32) e.summoner = true;
    if (fl & 1) { bossRef = e; bossSpawned = true; e.bar.style.display = 'none'; }
    coop.ghosts.set(nid, e); return e;
  }
  function removeGhost(e) { e.dead = true; e.bar.remove(); scene.remove(e.g); const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1); coop.ghosts.delete(e.nid); }
  // a guest applies the host's enemy list: move copies, add new ones, play kills, drop the ones that left
  function coopSnap(m) {
    if (!inGame || m.zn !== zone) return;
    if (m.nw) for (const st of m.nw) coop.statics.set(st[0], st);
    if (m.k) for (const nid of m.k) { const e = coop.ghosts.get(nid); if (e && !e.dead) killEnemy(e); coop.statics.delete(nid); }
    const seen = new Set();
    for (const [nid, x, z, hp, sc] of m.en) {
      seen.add(nid);
      let e = coop.ghosts.get(nid);
      if (!e || e.dead) { const st = coop.statics.get(nid); if (!st) { coop.out.nd.push(nid); continue; } e = makeGhost(st, x, z); }
      const dx = x - (e.nx != null ? e.nx : x), dz = z - (e.nz != null ? e.nz : z);
      if (Math.abs(dx) + Math.abs(dz) > 0.05) { e.faceX = dx; e.faceZ = dz; }
      e.netMove = Math.abs(dx) + Math.abs(dz) > 0.1; e.nx = x; e.nz = z;
      e.hp = e.predT > 0 ? Math.min(e.hp, hp) : hp;
      const state = ['chase', 'windup', 'stagger', 'phase'][sc >> 2] || 'chase';
      if (e.state === 'windup' && state !== 'windup') e.strikeT = 0.35;
      e.state = state; e.kind = sc & 2 ? 'red' : 'yellow'; e.t = sc & 1 ? 0 : T.strikeCue + 0.5;
    }
    for (const [nid, e] of coop.ghosts) if (!seen.has(nid)) removeGhost(e);
    if (m.h) for (const h of m.h) if (h[0] === coop.id) netHit(h);
  }
  // a guest's copy of an enemy glides to where the host says it is and shows the same attack warnings
  function ghostTick(e, dt) {
    if (e.predT > 0) e.predT -= dt;
    if (e.kbT > 0) e.kbT -= dt;
    else if (e.nx != null) { const k = Math.min(1, dt * 10); e.g.position.x += (e.nx - e.g.position.x) * k; e.g.position.z += (e.nz - e.g.position.z) * k; }
    if (HG) e.g.position.y = groundY(e.g.position.x, e.g.position.z);
    if (e.state === 'windup') {
      const now = e.t <= T.strikeCue, blink = Math.floor(performance.now() / 200) % 2 === 0;
      e.mat.emissive.setHex(now || blink ? (e.kind === 'yellow' ? (now ? 0xffd200 : 0x6a5200) : (now ? 0xff2020 : 0x6a0000)) : 0);
      e.g.scale.setScalar((e.baseScale || 1) * (now ? 1.12 : 1));
    } else { e.g.scale.setScalar(e.baseScale || 1); e.mat.emissive.setHex(e.state === 'stagger' ? 0x333366 : e.flash > 0 ? 0x555555 : 0); }
  }
  // the host says an enemy struck at this player: dodge, jump, parry and block are checked here, on the player's own screen
  function netHit(h) {
    const e = coop.ghosts.get(h[1]); if (!e || e.dead || player.dead) return;
    e.dmg = h[2]; e.kind = h[3] ? 'red' : 'yellow'; e.strikeT = 0.35;
    enemyStrike(e);
  }
  // the host applies what guests did to its enemies
  function coopFromGuest(m) {
    const find = nid => enemies.find(e => e.nid === +nid && !e.dead && !e.net);
    if (m.dm) for (const k in m.dm) { const e = find(k); if (e) { e.hp -= m.dm[k]; e.flash = 0.12; e.hitT = 0.2; if (hasSt(e, 'sleep')) e.st.sleep = 0; if (e.hp <= 0) killEnemy(e); } }
    if (m.st) for (const [nid, k, dur, pw] of m.st) { const e = find(nid); if (e && STATUS[k]) applyStatus(e, k, dur, pw); }
    if (m.sg) for (const nid of m.sg) { const e = find(nid); if (e) { e.state = 'stagger'; e.stagger = T.staggerTime; e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1); } }
    if (m.kb) for (const [nid, dx, dz] of m.kb) { const e = find(nid); if (e) { e.g.position.x += dx; e.g.position.z += dz; } }
    if (m.nd) for (const nid of m.nd) coop.needStatic.add(nid);
  }
  // the host left mid-run and this player was promoted: their copies become the real enemies
  function coopTakeOver() {
    if (!coop.started) return;
    for (const e of coop.ghosts.values()) {
      e.net = false; e.state = 'chase'; e.t = 0.6; e.sentS = false; nidSeq = Math.max(nidSeq, e.nid);
      if (e.guardian) e.onDeath = () => { popup('GUARDIAN DEFEATED!', '#f5d76e'); openPortal(); };
      if (e.boss) { e.reach = 4.2; e.dmg = e.dmg || 22; e.windup = 1.3; e.speed = 2.0; e.onDeath = () => { popup('BOSS DEFEATED! Enter the portal to complete the map', '#f5d76e'); setTimeout(() => openPortal(true), 1200); }; }
    }
    coop.ghosts.clear(); coop.statics.clear();
    if (altarPos && events.some(v => v.type === 'altar')) coopSend({ t: 'altar', x: altarPos[0], z: altarPos[1] });
  }
  // lobby window
  $('ms-coop').onclick = () => { $('coopm').style.display = 'flex'; drawLobby(); };
  $('cpclose').onclick = () => $('coopm').style.display = 'none';
  $('downed').onclick = () => coop.spec++;
  $('cphost').onclick = () => { const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c = ''; for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)]; coopConnect(c); };
  $('cpgo').onclick = () => { const c = $('cpin').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== 4) { $('cpmsg').textContent = 'Room codes are 4 letters.'; return; } coopConnect(c); };
  $('cpin').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('cpgo').onclick(); }; $('cpin').onkeyup = e => e.stopPropagation();
  $('cpleave').onclick = () => { coopLeave(); drawLobby(); };
  $('cpstart').onclick = () => { if (!coop.host || (runMode !== 'normal' && runMode !== 'endless')) return; const m = { t: 'start', map: mapIdx, mode: runMode, diff }; coopSend(m); coopStart(m); };
  function startEvent(ev) {
    const def = EVENT_TYPES[ev.type];
    if (ev.type === 'chest') {
      const cost = ev.free ? 0 : chestCost();
      if (coins < cost) return popup('Need ' + cost + ' Gold', '#ff9b8a');
      coins -= cost; if (!ev.free) chestsOpened++;
      if (!ev.free && Math.random() < 0.3) { popup('Ambush!', '#ff9b8a'); for (let i = 0; i < 3; i++) spawnAroundPlayer(); }
      ev.state = 'done'; scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1);
      return openChest();
    }
    if (ev.type === 'merchant') return openShop(ev);
    if (ev.type === 'forge') return openForge(ev);
    if (ev.type === 'extract') return extract();
    if (ev.type === 'capture') return captureAlpha(ev);
    if (ev.type === 'altar') { if (coopGuest()) { coopSend({ t: 'req', a: 'altar' }); return popup('The guardian is waking...', '#ff9b40'); } return wakeGuardian(); }
    if (ev.type === 'portal' && coopGuest()) { coopSend({ t: 'req', a: 'portal' }); return popup('Taking everyone through the portal...', '#b06cff'); }
    if (ev.type === 'portal') { if (ev.final) { scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1); portalOpen = false; return winRun(); } return nextZone(); }
    if (ev.type === 'shrine') {
      const cost = Math.ceil(player.hp * 0.25);
      if (player.hp - cost < 1) return popup('Not enough HP', '#ff9b8a');
      player.hp -= cost; floatNum(player.pos, cost, '#c0392b');
      return finishEvent(ev, true);
    }
    activeEvent = ev; ev.state = 'active'; ev.label.style.display = 'none';
    if (ev.type === 'hunt') {
      const a = Math.random() * Math.PI * 2;
      ev.elite = spawnEnemy(ev.grp.position.x + Math.cos(a) * 5, ev.grp.position.z + Math.sin(a) * 5,
        { elite: true, onDeath: () => finishEvent(ev, true) });
      ev.t = 60;
    } else if (ev.type === 'defend') {
      ev.t = 30; ev.spawnT = 0;
    } else if (ev.type === 'rift') {
      ev.rift = ev.quest ? ev.quest.steps[questStep(ev.quest)].rift : (Math.random() < 0.5 ? 'parry' : 'nohit');
      ev.t = ev.rift === 'parry' ? 45 : 25; riftParries = 0; riftHitFree = 0;
    }
    $('objective').style.display = 'block';
    popup((ev.quest ? 'QUEST: ' : '') + def.name + ' started', ev.quest ? '#c9b6ff' : '#fff');
  }
  function onPerfectParry() { riftParries++; }
  function onPlayerHurt() { if (activeEvent && activeEvent.type === 'rift' && activeEvent.rift === 'nohit') finishEvent(activeEvent, false); }
  function updateEvents(dt) {
    // markers: pulse, labels, interact prompt
    let near = null;
    for (const ev of events.slice()) {
      if (ev.life !== undefined) { ev.life -= dt; if (ev.life <= 0) { ev.state = 'done'; scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1); continue; } ev.label.querySelector('small').textContent = EVENT_TYPES[ev.type].hint + ' (' + Math.ceil(ev.life) + 's)'; }
      if (ev.grow !== undefined && ev.grow < 1) { ev.grow = Math.min(1, ev.grow + dt / 1.6); const k = 1 - Math.pow(1 - ev.grow, 3); ev.grp.scale.setScalar(Math.max(0.01, k)); if (ev.grow >= 1) ev.state = 'ready'; }
      ev.ring.rotation.z += dt; ev.beam.material.opacity = 0.18 + Math.sin(runTime * 3) * 0.08;
      const d = Math.hypot(ev.grp.position.x - player.pos.x, ev.grp.position.z - player.pos.z);
      if (ev.state === 'ready' && d < 2.2 && !activeEvent) near = ev;
      const v = ev.grp.position.clone(); v.y += 3.2; v.project(camera);
      ev.label.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; ev.label.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
      if (ev.state === 'ready') ev.label.style.display = v.z < 1 && d < 30 ? '' : 'none';
    }
    $('prompt').style.display = near ? 'block' : 'none';
    if (near) { $('prompt').textContent = 'Press F: ' + (near.quest ? 'Quest — ' : '') + EVENT_TYPES[near.type].name + (near.type === 'chest' ? ' (' + (near.free ? 'free' : chestCost() + ' Gold') + ')' : ''); if (tapped('interact')) startEvent(near); }
    if (tapped('riftShard') && inGame) openRift();
    const ev = activeEvent; if (!ev) return;
    ev.t -= dt;
    if (ev.type === 'crift') return updateRift(ev, dt);
    const inCircle = Math.hypot(ev.grp.position.x - player.pos.x, ev.grp.position.z - player.pos.z) < 4;
    let text = '';
    if (ev.type === 'hunt') {
      text = 'Hunt: kill the elite (' + Math.ceil(ev.t) + 's)';
      if (ev.t <= 0) { if (ev.elite && !ev.elite.dead) { ev.elite.onDeath = null; } finishEvent(ev, false); return; }
    } else if (ev.type === 'defend') {
      ev.ring.scale.setScalar(2.7);
      if (inCircle) ev.held = (ev.held || 0) + dt; else ev.t += dt; // timer pauses outside the circle
      ev.spawnT -= dt; if (ev.spawnT <= 0) { spawnAroundPlayer(); ev.spawnT = 1.6; }
      text = 'Defend: stay in the circle ' + Math.ceil(ev.t) + 's' + (inCircle ? '' : '  (OUTSIDE — timer paused)');
      if (ev.t <= 0) return finishEvent(ev, true);
    } else if (ev.type === 'rift') {
      if (ev.rift === 'parry') {
        text = 'Rift: perfect parries ' + riftParries + ' / 5  (' + Math.ceil(ev.t) + 's)';
        if (riftParries >= 5) return finishEvent(ev, true);
        if (ev.t <= 0) return finishEvent(ev, false);
      } else {
        text = "Rift: don't get hit for " + Math.ceil(ev.t) + 's';
        if (ev.t <= 0) return finishEvent(ev, true);
      }
    }
    $('objective').textContent = (ev.quest ? '★ ' : '') + text;
  }

  // ---------- Visual effects + game feel (shake, hit-freeze) ----------
  const FXA = { trail: { n: 5, fps: 16 }, impact: { n: 4, fps: 18 }, spin: { n: 6, fps: 16 }, cleave: { n: 6, fps: 15 }, crack: { n: 4, fps: 10 }, burst: { n: 4, fps: 16 } };
  const fxTex = {};
  for (const k of Object.keys(FXA)) { const t = loader.load(FX_SPRITES[k]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; fxTex[k] = t; }
  const fxList = [];
  let shakeT = 0, shakeAmp = 0, freezeT = 0;
  function shake(amp, time) { shakeAmp = Math.max(shakeAmp, amp); shakeT = Math.max(shakeT, time); }
  function freeze(t) { freezeT = Math.max(freezeT, t); }
  // size = width in world units; y = height of the effect's center; ground = lay flat on the floor
  function spawnFx(name, x, z, size, flip, y = 1.2, ground = false) {
    const t = fxTex[name].clone(); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.25, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, groundY(x, z) + (ground ? 0.06 : y), z);
    if (ground) m.rotation.x = -Math.PI / 2;
    scene.add(m);
    fxList.push({ m, t, a: FXA[name], age: 0, flip, ground });
  }
  function updateFx(dt) {
    for (const f of fxList.slice()) {
      f.age += dt;
      const fr = Math.floor(f.age * f.a.fps);
      if (fr >= f.a.n) { scene.remove(f.m); fxList.splice(fxList.indexOf(f), 1); continue; }
      f.t.repeat.set((f.flip ? -1 : 1) / f.a.n, 1);
      f.t.offset.set(f.flip ? (fr + 1) / f.a.n : fr / f.a.n, 0);
      if (!f.ground) f.m.rotation.y = camYaw; else f.m.rotation.z = -camYaw;
    }
  }
  const fwdPoint = d => ({ x: player.pos.x + player.facing.x * d, z: player.pos.z + player.facing.z * d });
  // Shows the exact area a skill hits: a ring at the real radius that flashes and fades.
  // coneDot > -1 draws only the front arc (for cone skills).
  function aoeRing(c, radius, color, coneDot = -1) {
    const arc = coneDot > -1 ? Math.acos(coneDot) * 2 : Math.PI * 2;
    const start = coneDot > -1 ? Math.atan2(player.facing.z, player.facing.x) - arc / 2 : 0;
    const mk = (inner, op) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, radius, 48, 1, start, arc),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = 0; m.scale.y = -1; m.position.set(c.x, (c.y || 0) + 0.07, c.z); scene.add(m); return m;
    };
    const edge = mk(radius - 0.15, 0.9), fill = mk(0, 0.18);
    let t = 0; const fade = () => { t += 0.03; edge.material.opacity = 0.9 * (1 - t); fill.material.opacity = 0.18 * (1 - t);
      if (t < 1) requestAnimationFrame(fade); else { scene.remove(edge); scene.remove(fill); } }; fade();
  }

  // ---------- Character skills (unlocked + upgraded through level-up cards) ----------
  const skillCd = { skill1: 0, skill2: 0, skill3: 0 };
  function hitArea(radius, coneDot, dmg, color, opts = {}) {
    let n = 0;
    for (const e of enemies.slice()) {
      const c = opts.center || player.pos;
      const to = e.g.position.clone().sub(new THREE.Vector3(c.x, 0, c.z)); to.y = 0; const d = to.length();
      if (d < radius && (coneDot <= -1 || d < 0.8 || to.normalize().dot(player.facing) > coneDot)) {
        spawnFx('impact', e.g.position.x, e.g.position.z, 2.4, Math.random() < 0.5, 1.2);
        damageEnemy(e, dmg * S.dmg); n++;
        if (opts.stagger && !e.dead && !e.boss) { e.state = 'stagger'; e.stagger = opts.stagger; e.mat.emissive.setHex(0); e.g.scale.setScalar(e.baseScale || 1); }
        if (opts.knock && !e.dead) { const k = e.g.position.clone().sub(player.pos); k.y = 0; e.g.position.addScaledVector(k.normalize(), e.boss ? opts.knock * 0.2 : opts.knock); }
      }
    }
    if (n) { freeze(0.06); shake(0.25, 0.2); }
    return n;
  }
  const SKILL_SETS = {};
  // Q and E are normal skills (max level 8); R is the ultimate (max level 5).
  // Area skills grow with level, and aoeRing shows the real hit area in game.
  const L = id => S.lv[id] || 1;
  SKILL_SETS['Character 1'] = {
    skill1: { id: 'inkstroke', name: 'Inkstroke', key: 'Q', max: 8, desc: 'Dash forward and slash everything in your path',
      cd: lv => Math.max(3, 8 - lv * 0.6), time: 0.42, dash: 6,
      start: () => { const p = fwdPoint(3); spawnFx('trail', p.x, p.z, 7, player.flip, 1.1); },
      hit: () => hitArea(3.2, -1, 18 + 9 * L('inkstroke')) },
    skill2: { id: 'cuttingedge', name: 'Cutting Edge', key: 'E', max: 8, aoe: true, desc: 'A spinning slash all around you. Area grows with level',
      cd: lv => Math.max(4, 10 - lv * 0.7), time: 0.42,
      radius: () => 3.4 + 0.35 * L('cuttingedge'),
      start: () => { const r = SKILLS.skill2.radius(); spawnFx('spin', player.pos.x, player.pos.z, r * 2.2, player.flip, 0.9); },
      hit: () => { const r = SKILLS.skill2.radius(); aoeRing(player.pos, r, 0xff3040); hitArea(r, -1, 14 + 7 * L('cuttingedge')); shake(0.3, 0.25); } },
    skill3: { id: 'inkblade', name: 'Inkblade', key: 'R', max: 5, ult: true, aoe: true, desc: 'ULTIMATE: a giant ink blade cleaves everything in front of you. Area grows with level',
      cd: lv => 18 - lv * 1.5, time: 0.55,
      radius: () => 5.5 + 0.7 * L('inkblade'),
      start: () => { const r = SKILLS.skill3.radius(); const p = fwdPoint(r * 0.5); spawnFx('cleave', p.x, p.z, r * 1.4, player.flip, 1.6); },
      hit: () => {
        const r = SKILLS.skill3.radius();
        for (let i = 1; i <= 3; i++) { const p = fwdPoint(i * r / 3); setTimeout(() => spawnFx('crack', p.x, p.z, 4, player.flip, 0, true), i * 70); }
        aoeRing(player.pos, r, 0xff3040, 0.2); hitArea(r, 0.2, 40 + 22 * L('inkblade')); shake(0.55, 0.35); freeze(0.1);
      } },
  };
  SKILL_SETS['Character 2'] = {
    skill1: { id: 'uppercut', name: 'Charging Uppercut', key: 'Q', max: 8, desc: 'Charge forward and launch enemies with an uppercut, staggering them',
      cd: lv => Math.max(3, 8 - lv * 0.6), time: 0.45, dash: 4,
      hit: () => hitArea(3.0, 0, 22 + 10 * L('uppercut'), null, { stagger: 1.2 }) },
    skill2: { id: 'groundpound', name: 'Ground Pound', key: 'E', max: 8, aoe: true, desc: 'Slam the ground, staggering everything around you. Area grows with level',
      cd: lv => Math.max(4, 11 - lv * 0.8), time: 0.5,
      radius: () => 3.8 + 0.4 * L('groundpound'),
      hit: () => { const r = SKILLS.skill2.radius(); aoeRing(player.pos, r, 0x9b59b6); shockwave(player.pos, r * 0.25, 0); hitArea(r, -1, 18 + 9 * L('groundpound'), null, { stagger: 1.5 }); shake(0.5, 0.3); freeze(0.08); } },
    skill3: { id: 'homerun', name: 'Home Run', key: 'R', max: 5, ult: true, aoe: true, desc: 'ULTIMATE: a massive swing that blasts everything in front of you away. Area grows with level',
      cd: lv => 18 - lv * 1.5, time: 0.6,
      radius: () => 5 + 0.7 * L('homerun'),
      hit: () => { const r = SKILLS.skill3.radius(); aoeRing(player.pos, r, 0x9b59b6, 0.1); hitArea(r, 0.1, 45 + 24 * L('homerun'), null, { knock: 5 }); shake(0.6, 0.35); freeze(0.12); } },
  };
  SKILL_SETS['Character 3'] = {
    skill1: { id: 'thrust', name: 'Piercing Thrust', key: 'Q', max: 8, desc: 'Lunge forward with a long mace thrust that hits everything in a line',
      cd: lv => Math.max(3, 7 - lv * 0.5), time: 0.45, dash: 2.5,
      hit: () => hitArea(4 + 0.25 * L('thrust'), 0.7, 20 + 9 * L('thrust')) },
    skill2: { id: 'whirlwind', name: 'Whirlwind', key: 'E', max: 8, aoe: true, desc: 'Spin the mace in a full circle around you. Area grows with level',
      cd: lv => Math.max(4, 10 - lv * 0.7), time: 0.45,
      radius: () => 3.6 + 0.4 * L('whirlwind'),
      hit: () => { const r = SKILLS.skill2.radius(); aoeRing(player.pos, r, 0xff9b40); hitArea(r, -1, 16 + 8 * L('whirlwind'), null, { knock: 1.5 }); shake(0.3, 0.25); } },
    skill3: { id: 'crashingwave', name: 'Crashing Wave', key: 'R', max: 5, ult: true, aoe: true, desc: 'ULTIMATE: leap and smash the ground ahead, blasting a huge area. Area grows with level',
      cd: lv => 18 - lv * 1.5, time: 0.65,
      radius: () => 4.5 + 0.6 * L('crashingwave'),
      hit: () => { const r = SKILLS.skill3.radius(), c = fwdPoint(2.5); aoeRing(c, r, 0xff9b40); spawnFx('burst', c.x, c.z, r * 1.2, player.flip, 0.8);
        hitArea(r, -1, 50 + 24 * L('crashingwave'), null, { center: c, stagger: 1.5 }); shake(0.7, 0.4); freeze(0.12); } },
  };

  // ---------- Krillion (original character) ----------
  // Moves carry PokeBonk-style stat tags: A = Attack, SA = Sp. Attack, S = Speed, D = Defense, SD = Sp. Defense.
  const kEnts = []; // live effects owned by moves (clouds, swarms, slashes, the golden krill)
  const krillTex = {};
  function fxPlane(key, size, opacity = 1) {
    const FXS = Object.assign({}, typeof KRILL_FX !== 'undefined' ? KRILL_FX : {}, typeof NOC_FX !== 'undefined' ? NOC_FX : {});
    if (!FXS[key]) return null;
    if (!krillTex[key]) { const t = loader.load(FXS[key]); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; krillTex[key] = t; }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: krillTex[key], transparent: true, alphaTest: 0.4, opacity, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(m); return m;
  }
  function billboardDot(color, size, opacity = 1) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(m); return m;
  }
  function enemiesNear(x, z, r) { return enemies.filter(e => !e.dead && Math.hypot(e.g.position.x - x, e.g.position.z - z) < r); }
  function nearestFrom(x, z, maxD, skip) { let b = null; for (const e of enemies) { if (e.dead || e === skip) continue; const d = Math.hypot(e.g.position.x - x, e.g.position.z - z); if (d <= maxD && (!b || d < b.d)) b = { e, d }; } return b; }
  function heal(n) { if (tower) n *= tower.heal; if (n <= 0 || player.dead || noHeal) return; player.hp = Math.min(player.maxHp, player.hp + n); }
  function updateKrill(dt) {
    for (let i = kEnts.length - 1; i >= 0; i--) { castMul = kEnts[i].mul || 1; const keep = kEnts[i].update(dt); castMul = 1; if (keep === false) { kEnts[i].dispose(); kEnts.splice(i, 1); } }
  }
  function clearKrill() { for (const k of kEnts) k.dispose(); kEnts.length = 0; endAim(true); }
  // Plankton: a drifting cloud on the nearest enemy that slows, damages and heals you
  function castPlankton() {
    const lv = L('plankton'), t = nearestEnemy(10); if (!t) return;
    const x = t.e.g.position.x, z = t.e.g.position.z, r = 2.2 + 0.15 * lv;
    aoeRing({ x, y: groundY(x, z), z }, r, 0x56d6a0);
    const dots = []; for (let k = 0; k < 14; k++) dots.push(fxPlane('k_cloud', 0.6 + Math.random() * 0.4, 0.9) || billboardDot(k % 3 ? 0x7fe8b8 : 0xd8fff0, 0.18 + Math.random() * 0.12, 0.85));
    let life = 3, tick = 0;
    kEnts.push({ update(dt) {
      life -= dt; tick -= dt; const gy = groundY(x, z);
      dots.forEach((d, k) => { const a = k * 2.4 + runTime * (0.6 + k * 0.05), rr = r * (0.3 + (k % 5) * 0.14); d.position.set(x + Math.cos(a) * rr, gy + 0.4 + Math.sin(runTime * 3 + k) * 0.25, z + Math.sin(a) * rr); d.rotation.y = camYaw; });
      if (tick <= 0) { tick = 0.5; let dealt = 0;
        for (const e of enemiesNear(x, z, r)) { e.slowT = 1; applyStatus(e, 'wet', 4); const before = e.hp; hurtEnemy(e, Math.round((5 + 2 * (lv - 1)) * S.dmg), '#7fe8b8'); dealt += Math.max(0, before - Math.max(0, e.hp)); }
        heal(Math.round(dealt * 0.2)); }
      return life > 0;
    }, dispose() { dots.forEach(d => scene.remove(d)); } });
  }
  // Schooler: a swarm that latches onto an enemy for 2s, then jumps to the next; it shrinks with each jump and regrows on a kill
  function castSchooler() {
    const lv = L('schooler'), first = nearestEnemy(12); if (!first) return;
    const dots = []; for (let k = 0; k < 12; k++) dots.push(fxPlane('k_krill', 0.45) || billboardDot(k % 2 ? 0xff7a5a : 0xffb08a, 0.22, 1));
    const pos = new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z);
    let target = first.e, size = 1, latch = 0, tick = 0;
    kEnts.push({ update(dt) {
      if (!target || target.dead) { const n = nearestFrom(pos.x, pos.z, 12, target); if (target && target.dead && latch > 0) size = 1; // a kill regrows the swarm
        if (!n) return false; target = n.e; latch = 0; }
      const tp = target.g.position, d = Math.hypot(tp.x - pos.x, tp.z - pos.z);
      if (latch <= 0 && d > 0.6) { const sp = 16 * dt / d; pos.x += (tp.x - pos.x) * Math.min(1, sp); pos.z += (tp.z - pos.z) * Math.min(1, sp); }
      else { if (latch <= 0) latch = 0.0001; latch += dt; pos.set(tp.x, pos.y, tp.z); tick -= dt;
        if (tick <= 0) { tick = 0.33; hurtEnemy(target, Math.max(1, Math.round((4 + 1.5 * (lv - 1)) * size * S.dmg)), '#ff9b7a'); }
        if (latch >= 2 && !target.dead) { const n = nearestFrom(tp.x, tp.z, 12, target); size *= 0.8; latch = 0; if (!n || size < 0.35) return false; target = n.e; } }
      pos.y = groundY(pos.x, pos.z) + 1;
      dots.forEach((dd, k) => { const a = runTime * 6 + k * 0.52, rr = 0.7 * size + 0.1 * Math.sin(runTime * 9 + k); dd.position.set(pos.x + Math.cos(a) * rr, pos.y + Math.sin(a * 1.3) * 0.4 * size, pos.z + Math.sin(a) * rr); dd.scale.setScalar(Math.max(0.4, size)); dd.rotation.y = camYaw; dd.visible = k < Math.ceil(12 * size); });
      return true;
    }, dispose() { dots.forEach(d => scene.remove(d)); } });
  }
  // Too Clever: dodge everything for a few seconds, no moves meanwhile, then a short stun
  function castTooClever() {
    const lv = L('tooclever'), dur = 3 + 0.25 * (lv - 1);
    player.cleverT = dur; player.cleverDur = dur; popup('TOO CLEVER!', '#9fd3ff');
    const ring = fxPlane('k_puff', 2.6, 0.5) || billboardDot(0x9fd3ff, 2.4, 0.35);
    kEnts.push({ update() { ring.position.set(player.pos.x, player.pos.y + 1, player.pos.z); ring.rotation.y = camYaw; ring.material.opacity = 0.25 + 0.15 * Math.sin(runTime * 12); return player.cleverT > 0; }, dispose() { scene.remove(ring); } });
  }
  // Deep Cut: a long-range slash; when it lands it bursts into five more slashes on the target
  function castDeepCut() {
    const lv = L('deepcut'), t = nearestEnemy(18); if (!t) return;
    const dir = new THREE.Vector3(t.e.g.position.x - player.pos.x, 0, t.e.g.position.z - player.pos.z).normalize();
    const tb = fxPlane('k_crescent', 2.2); const blade = tb || new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 16, 1, -0.9, 1.8), new THREE.MeshBasicMaterial({ color: 0xffeef0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
    if (!tb) scene.add(blade);
    const p = new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z); let travel = 0;
    kEnts.push({ update(dt) {
      const step = 30 * dt; p.addScaledVector(dir, step); travel += step; p.y = groundY(p.x, p.z) + 1;
      blade.position.copy(p); blade.rotation.set(0, tb ? camYaw : Math.atan2(dir.x, dir.z) + Math.PI / 2, 0);
      const hit = nearestFrom(p.x, p.z, 1.2);
      if (hit) {
        const e = hit.e; hurtEnemy(e, Math.round((15 + 6 * (lv - 1)) * S.dmg), '#ffffff'); applyStatus(e, 'bleed', 4, (2 + lv) * S.dmg); shake(0.15, 0.15);
        for (let k = 0; k < 5; k++) setTimeout(() => {
          if (player.dead) return; const cx = e.g.position.x, cz = e.g.position.z;
          let s = fxPlane('k_line', 2.6);
          if (!s) { s = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.12), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xff5a5a : 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide })); scene.add(s); }
          s.position.set(cx, groundY(cx, cz) + 1, cz); s.rotation.set(0, camYaw, Math.random() * Math.PI);
          let a = 0.18; kEnts.push({ update(dt) { a -= dt; s.material.opacity = Math.max(0.01, a / 0.18); s.scale.x = 1 + (0.18 - a) * 4; return a > 0; }, dispose() { scene.remove(s); } });
          for (const n of enemiesNear(cx, cz, 2.5)) hurtEnemy(n, Math.round((3 + 1 * (lv - 1)) * S.dmg), '#ffd0d0');
        }, 90 * (k + 1));
        return false;
      }
      return travel < 26;
    }, dispose() { scene.remove(blade); } });
  }
  // One in a Krillion (ultimate): aim mode with a crosshair; fire a golden krill that pierces and drags enemies in its aura
  let aim = null;
  function castKrillion() {
    aim = { t: 6, auto: SETTINGS.auto.skill3, autoT: 0.7 };
    camera.fov = 30; camera.updateProjectionMatrix(); $('aimui').style.display = 'block';
    popup('ONE IN A KRILLION', '#ffd23f');
  }
  function endAim(silent) { if (!aim) return; aim = null; camera.fov = 55; camera.updateProjectionMatrix(); $('aimui').style.display = 'none'; }
  function updateAim(dt) {
    if (!aim) return;
    aim.t -= dt;
    if (aim.auto) { aim.autoT -= dt; const t = nearestEnemy(30); if (t) camYaw = Math.atan2(player.pos.x - t.e.g.position.x, player.pos.z - t.e.g.position.z); if (aim.autoT <= 0) return fireKrill(); }
    if (tapped('attack') || tapped('skill3') || aim.t <= 0) fireKrill();
  }
  function fireKrill() {
    const lv = L('krillion'), dir = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw)), r = 2 + 0.3 * (lv - 1);
    endAim();
    const g = new THREE.Group();
    const gk = fxPlane('k_gold', 1.8); if (gk) { scene.remove(gk); g.add(gk); g.userData.bill = gk; }
    else { const body = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.4, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f })); body.rotation.x = Math.PI / 2; g.add(body); }
    const aura = new THREE.Mesh(new THREE.RingGeometry(r * 0.85, r, 32), new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })); aura.rotation.x = Math.PI / 2; g.add(aura);
    scene.add(g);
    const p = new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z); let travel = 0, tick = 0; const caught = new Set();
    shake(0.3, 0.3);
    kEnts.push({ update(dt) {
      const step = 28 * dt; p.addScaledVector(dir, step); travel += step; p.y = groundY(p.x, p.z) + 1;
      g.position.copy(p); g.rotation.y = Math.atan2(dir.x, dir.z); aura.rotation.z += dt * 6; if (g.userData.bill) g.userData.bill.rotation.y = camYaw - g.rotation.y;
      for (const e of enemiesNear(p.x, p.z, r)) caught.add(e);
      tick -= dt; const doTick = tick <= 0; if (doTick) tick = 0.25;
      for (const e of caught) { if (e.dead) { caught.delete(e); continue; }
        if (!e.boss) { e.dragged = 0.3; e.g.position.x += (p.x - e.g.position.x) * Math.min(1, dt * 10); e.g.position.z += (p.z - e.g.position.z) * Math.min(1, dt * 10); }
        if (doTick) hurtEnemy(e, Math.round((12 + 5 * (lv - 1)) * S.dmg), '#ffd23f'); }
      return travel < 70 && Math.abs(p.x) < ARENA && Math.abs(p.z) < ARENA;
    }, dispose() { scene.remove(g); } });
  }
  SKILL_SETS['Krillion'] = {
    passive: { id: 'autocorrect', name: 'Autocorrect', desc: 'Once per run, when you would die you get a krill question. Answer it right (and have Deep Cut) to revive.' },
    skill1: { id: 'plankton', name: 'Plankton', key: 'Q', stat: 'SA', max: 8, desc: 'A plankton cloud slows enemies and makes them Wet, deals 5 damage per tick and heals you for part of it',
      cd: lv => Math.max(2.5, 5 - lv * 0.3), time: 0.3, radius: () => 6, hit: castPlankton },
    skill2: { id: 'schooler', name: 'Schooler', key: 'E', stat: 'A+S', max: 8, desc: 'A krill swarm latches on for 2s (4 damage per tick), then jumps to the next enemy. Shrinks each jump, regrows on a kill',
      cd: lv => Math.max(4, 9 - lv * 0.5), time: 0.3, radius: () => 8, hit: castSchooler },
    skill4: { id: 'tooclever', name: 'Too Clever', key: 'X', stat: 'SD', max: 8, desc: 'Dodge every attack for 3s. No moves meanwhile, then you are stunned for a third of the time',
      cd: lv => Math.max(10, 18 - lv * 0.8), time: 0.2, radius: () => 2.2, hit: castTooClever },
    skill5: { id: 'deepcut', name: 'Deep Cut', key: 'V', stat: 'SA', max: 8, desc: 'A long-range slash (15 damage, causes Bleed) that bursts into 5 more slashes (3 each) where it lands',
      cd: lv => Math.max(3, 6.5 - lv * 0.4), time: 0.35, radius: () => 15, hit: castDeepCut },
    skill3: { id: 'krillion', name: 'One in a Krillion', key: 'R', stat: 'SA', max: 5, ult: true, desc: 'ULTIMATE: aim with a crosshair and fire a golden krill that pierces and drags enemies in its aura (12 damage per tick)',
      cd: () => 1, time: 0.2, radius: () => 25, hit: castKrillion },
  };
  // Autocorrect quiz (facts about krill; one try)
  const KRILL_QUIZ = [
    ['What do krill mainly eat?', ['Phytoplankton', 'Small fish', 'Seaweed', 'Sand'], 0],
    ['Krill are a kind of...', ['Fish', 'Crustacean', 'Jellyfish', 'Snail'], 1],
    ['Which huge animal eats tons of krill every day?', ['Great white shark', 'Octopus', 'Blue whale', 'Sea turtle'], 2],
    ['Krill can make their own light. That is called...', ['Photosynthesis', 'Echolocation', 'Camouflage', 'Bioluminescence'], 3],
    ['Antarctic krill live in which ocean?', ['Southern Ocean', 'Arctic Ocean', 'Indian Ocean', 'Mediterranean Sea'], 0],
    ['A giant group of krill is called a...', ['Herd', 'Swarm', 'Pride', 'Flock'], 1],
    ['Finish the line: "I am one in a..."', ['Million', 'Billion', 'Krillion', 'Trillion'], 2],
  ];
  let autocorrectUsed = false;
  function tryAutocorrect() {
    if (!SKILLS.passive || SKILLS.passive.id !== 'autocorrect' || autocorrectUsed || !(S.lv.deepcut > 0)) return false;
    autocorrectUsed = true; paused = true; document.exitPointerLock();
    const [q, opts, ans] = KRILL_QUIZ[Math.floor(Math.random() * KRILL_QUIZ.length)];
    $('quizq').textContent = q;
    let left = 10; $('quizt').textContent = left + 's';
    const done = ok => { clearInterval(iv); $('quiz').style.display = 'none'; paused = false; clock.getDelta(); down.clear();
      if (ok) { player.hp = Math.round(player.maxHp * 0.5); player.iframeT = 2; popup('AUTOCORRECTED!', '#97c459'); } else die(); };
    $('quizo').innerHTML = opts.map((o, i) => '<button class="sl pbt" data-i="' + i + '">' + o + '</button>').join('');
    $('quizo').querySelectorAll('button').forEach(b => b.onclick = () => done(+b.dataset.i === ans));
    const iv = setInterval(() => { left--; $('quizt').textContent = left + 's'; if (left <= 0) done(false); }, 1000);
    $('quiz').style.display = 'flex';
    return true;
  }
  // Skins: bought with Shards in the Lab, or unlocked by an achievement
  const SKINS = {
    Krillion: [
      { id: 'red', name: 'Red Krill', rarity: 'OG', color: '#e8553f' },
      { id: 'blue', name: 'Blue Krill', rarity: 'Rare', color: '#4aa0e8', price: 500, goal: 'Get 1,000 kills as Krillion (all runs)', test: () => (meta.krill.kills || 0) >= 1000 },
      { id: 'helmet', name: 'Diving Helmet', rarity: 'Rare', color: '#c8923a', price: 500, goal: 'Clear zone 3 as Krillion', test: () => (meta.krill.zone3 || 0) >= 1 },
      { id: 'gold', name: 'Gold Krill', rarity: 'Legendary', color: '#ffcf3a', price: 1500, goal: 'Clear a map as Krillion', test: () => (meta.krill.wins || 0) >= 1 },
      { id: 'puffer', name: 'Puffer Fish', rarity: 'Mythic', color: '#e8e070', tintOnly: true, price: 3000, goal: 'Reach a x300 streak as Krillion', test: () => (meta.krill.streak || 0) >= 300 },
    ],
  };
  const RARCOL = { OG: '#e8553f', Rare: '#3a8ee6', Legendary: '#f39c12', Mythic: '#e84393' };
  const metaSafe = () => { try { return meta; } catch (e) { return { skins: {}, skinSel: {} }; } }; // the menu can draw before saved data loads
  const skinOf = n => { const list = SKINS[n]; if (!list) return null; const id = (metaSafe().skinSel || {})[n] || list[0].id; return list.find(s => s.id === id) || list[0]; };
  function ownsSkin(n, s) { return !s.price || ((metaSafe().skins || {})[n] || []).includes(s.id); }
  function checkSkinGoals() {
    meta.skins = meta.skins || {};
    for (const n in SKINS) for (const s of SKINS[n]) if (s.test && !ownsSkin(n, s) && s.test()) { (meta.skins[n] = meta.skins[n] || []).push(s.id); writeMeta(); toast('Skin unlocked: ' + s.name + '!'); }
  }
  function drawSkins() {
    meta.skins = meta.skins || {};
    $('labskins').innerHTML = Object.keys(SKINS).map(n => '<small class="ph">' + n + '</small>' + SKINS[n].map(s => '<div class="pr"><span><b style="color:' + RARCOL[s.rarity] + '">' + s.name + '</b> <small>' + s.rarity + (s.goal ? ' · or: ' + s.goal : '') + '</small></span>'
      + (ownsSkin(n, s) ? '<span>Owned</span>' : '<button class="kb" data-sk="' + n + '|' + s.id + '">' + s.price + ' Shards</button>') + '</div>').join('')).join('');
    document.querySelectorAll('#labskins [data-sk]').forEach(b => b.onclick = () => { const [n, id] = b.dataset.sk.split('|'); const s = SKINS[n].find(x => x.id === id);
      if (meta.shards < s.price) return; meta.shards -= s.price; (meta.skins[n] = meta.skins[n] || []).push(id); writeMeta(); drawLab(); drawSkins(); });
  }
  function drawSkinPicker(n) {
    const list = SKINS[n]; if (!list) { $('skinrow').innerHTML = ''; return; }
    $('skinrow').innerHTML = '<span>Skin:</span>' + list.map(s => '<button class="sl pbt' + (skinOf(n).id === s.id ? ' go' : '') + '" data-s="' + s.id + '"' + (ownsSkin(n, s) ? '' : ' disabled title="Unlock in the Lab"') + ' style="border-color:' + RARCOL[s.rarity] + '">' + s.name + (ownsSkin(n, s) ? '' : ' (locked)') + '</button>').join('');
    $('skinrow').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { if (b.disabled) return; meta.skinSel = meta.skinSel || {}; meta.skinSel[n] = b.dataset.s; writeMeta(); drawSkinPicker(n); });
  }

  // Generic kit for placeholder characters (replaced when a real character is added).
  const PLACEHOLDER_SKILLS = () => ({
    skill1: { id: 'ph_dash', name: 'Dash Strike', key: 'Q', max: 8, desc: 'Dash forward and hit everything in your path',
      cd: lv => Math.max(3, 8 - lv * 0.6), time: 0.42, dash: 5,
      hit: () => hitArea(3.0, -1, 18 + 9 * L('ph_dash')) },
    skill2: { id: 'ph_spin', name: 'Spin', key: 'E', max: 8, aoe: true, desc: 'Hit everything around you. Area grows with level',
      cd: lv => Math.max(4, 10 - lv * 0.7), time: 0.42,
      radius: () => 3.4 + 0.35 * L('ph_spin'),
      hit: () => { const r = SKILLS.skill2.radius(); aoeRing(player.pos, r, parseInt(metaOf(fighter).color.slice(1), 16)); hitArea(r, -1, 14 + 7 * L('ph_spin')); shake(0.3, 0.25); } },
    skill3: { id: 'ph_ult', name: 'Big Slam', key: 'R', max: 5, ult: true, aoe: true, desc: 'ULTIMATE: slam the ground for a huge blast. Area grows with level',
      cd: lv => 18 - lv * 1.5, time: 0.6,
      radius: () => 5 + 0.7 * L('ph_ult'),
      hit: () => { const r = SKILLS.skill3.radius(); aoeRing(player.pos, r, parseInt(metaOf(fighter).color.slice(1), 16)); spawnFx('burst', player.pos.x, player.pos.z, r * 1.2, player.flip, 0.8); hitArea(r, -1, 45 + 22 * L('ph_ult'), null, { stagger: 1.2 }); shake(0.6, 0.35); freeze(0.1); } },
  });

  // ---------- Noctia's kit (original character) ----------
  // Chuunibyo: many moves have a second version while My Eye! is active. Imagination: every 5 minutes, a 1-25% chance
  // that move 1, 2 or 3 comes off cooldown (50/50 that its next cast uses the second version).
  const noc = { eyeT: 0, forced: {}, poseT: 0, imagT: 300, saved: null };
  const nocVar = k => noc.eyeT > 0 || !!noc.forced[k];
  const nocBoost = () => noc.eyeT > 0 ? 1.3 : 1; // My Eye!: more damage and area
  const nocCol = 0x6c4bd8;
  function nocTick(dt) {
    if (fighter !== 'Noctia' || !inGame) return;
    if (noc.eyeT > 0) { noc.eyeT -= dt; if (noc.eyeT <= 0) { S.move /= 1.15; popup('My Eye! fades', '#b49cff'); } }
    if (noc.poseT > 0) { noc.poseT -= dt; if (noc.poseT <= 0 && noc.saved) { [S.dmg, S.move, S.atkSpd, S.crit] = noc.saved; noc.saved = null; popup('Pose wears off', '#b49cff'); } }
    noc.imagT -= dt;
    if (noc.imagT <= 0) {
      noc.imagT = 300;
      const chance = (1 + Math.random() * 24) / 100;
      if (Math.random() < chance) {
        const keys = ['skill1', 'skill2', 'skill4'].filter(k => SKILLS[k] && S.lv[SKILLS[k].id] > 0);
        if (keys.length) { const k = keys[Math.floor(Math.random() * keys.length)]; skillCd[k] = 0; if (Math.random() < 0.5) noc.forced[k] = true;
          popup('IMAGINATION! ' + SKILLS[k].name + (noc.forced[k] ? ' (second version ready)' : ' ready'), '#ffd23f'); }
      }
    }
  }
  const useForced = k => { const v = nocVar(k); delete noc.forced[k]; return v; };
  function knockAround(r, power, center) { const c = center || player.pos; for (const e of enemies) { if (e.dead) continue; const k = e.g.position.clone().sub(c); k.y = 0; const d = k.length(); if (d < r) { const p = e.boss ? power * 0.2 : power; k.normalize(); e.g.position.addScaledVector(k, p); if (e.net) { e.kbT = 0.4; coop.out.kb.push([e.nid, +(k.x * p).toFixed(2), +(k.z * p).toFixed(2)]); } } } }
  SKILL_SETS['Noctia'] = {
    passive: { id: 'chuunibyo', name: 'Chuunibyo + Imagination', desc: 'Chuunibyo: lots of her moves have a second version while My Eye! is active. Imagination: every 5 minutes, a 1-25% chance that move 1, 2 or 3 comes off cooldown, with a 50/50 chance its next cast uses its second version.' },
    skill1: { id: 'umbrellaescape', name: 'Umbrella Escape', key: 'Q', stat: 'A', max: 8, desc: 'Jump high and glide down on your umbrella, dealing area damage where you land. With My Eye!: Fully Spring Loaded Umbrella Slam, a huge area slam.',
      cd: lv => Math.max(4, 9 - lv * 0.5), time: 0.35, timeFn: () => nocVar('skill1') ? 1.0 : 0.6, radius: () => 6, anim: () => nocVar('skill1') ? 'u_attack3' : 'glide',
      hit: () => { const lv = L('umbrellaescape');
        if (useForced('skill1')) { const r = 6.5 * nocBoost(); aoeRing(player.pos, r, nocCol); spawnFx('burst', player.pos.x, player.pos.z, r * 1.3, player.flip, 0.8); hitArea(r, -1, (40 + 14 * lv) * nocBoost(), null, { knock: 2 }); shake(0.45, 0.4); floatNum(player.pos, 'Fully Spring Loaded Umbrella Slam!', '#c9a7ff'); return; }
        player.vy = 11; player.nocGlide = 1.4; let t = 0;
        kEnts.push({ update(dt) { t += dt; if (t < 0.25 || player.y > 0.02) return t < 4; const r = 3.6 * nocBoost(); aoeRing(player.pos, r, nocCol); spawnFx('burst', player.pos.x, player.pos.z, r * 1.1, player.flip, 0.6); hitArea(r, -1, (22 + 8 * lv) * nocBoost()); player.nocGlide = 0; return false; }, dispose() {} }); } },
    skill2: { id: 'nocspin', name: 'Spin', key: 'E', stat: 'A', max: 8, aoe: true, desc: 'Do a little spin and trip: small area damage that knocks back and paralyzes enemies. With My Eye!: Pose, spin and pose (successfully this time) for +25% to all stats for 15s, knockback only.',
      cd: lv => Math.max(5, 11 - lv * 0.6), time: 0.45, timeFn: () => nocVar('skill2') ? 0.75 : 0.6, radius: () => 3.2, anim: () => nocVar('skill2') ? 'pose' : 'trip',
      hit: () => { const lv = L('nocspin');
        if (useForced('skill2')) { knockAround(3.5 * nocBoost(), 3); aoeRing(player.pos, 3.5, 0xffd23f);
          if (!noc.saved) { noc.saved = [S.dmg, S.move, S.atkSpd, S.crit]; S.dmg *= 1.25; S.move *= 1.25; S.atkSpd *= 1.25; S.crit *= 1.25; }
          noc.poseT = 15; floatNum(player.pos, 'POSE! +25% stats', '#ffd23f'); return; }
        const r = 3 * nocBoost(); aoeRing(player.pos, r, nocCol);
        for (const e of enemies) if (!e.dead && Math.hypot(e.g.position.x - player.pos.x, e.g.position.z - player.pos.z) < r) applyStatus(e, 'stun', 1.2);
        hitArea(r, -1, (10 + 4 * lv) * nocBoost(), null, { knock: 3 });
        player.stunT = Math.max(player.stunT, 0.35); floatNum(player.pos, '*trips*', '#cfc8ff'); } },
    skill4: { id: 'barrage', name: 'Umbrella Barrage', key: 'X', stat: 'A', max: 8, desc: 'Poke your umbrella around fast: high damage in the direction you face, medium range. With My Eye!: Fully Spring Loaded Umbrella Charge, one much stronger strike with high knockback.',
      cd: lv => Math.max(2.5, 6 - lv * 0.35), time: 0.5, timeFn: () => nocVar('skill4') ? 0.95 : 0.5, radius: () => 4.5, anim: () => nocVar('skill4') ? 'u_attack1' : 'barrage',
      hit: () => { const lv = L('barrage');
        if (useForced('skill4')) { hitArea(5 * nocBoost(), 0.55, (55 + 18 * lv) * nocBoost(), null, { knock: 6 }); spawnFx('burst', player.pos.x + player.facing.x * 3, player.pos.z + player.facing.z * 3, 3.5, player.flip, 1); shake(0.35, 0.3); floatNum(player.pos, 'Fully Spring Loaded Umbrella Charge!', '#c9a7ff'); return; }
        let n = 0, t = 0; kEnts.push({ update(dt) { t -= dt; if (t > 0) return true; t = 0.08; n++; hitArea(4.5 * nocBoost(), 0.6, (7 + 3 * lv) * nocBoost()); return n < 6; }, dispose() {} }); } },
    skill5: { id: 'myeye', name: 'My Eye!', key: 'V', stat: 'SA', max: 8, desc: 'Unleash her sealed power for 15s: all moves get more damage, speed and area, and switch to their second versions.',
      cd: lv => Math.max(30, 45 - lv * 1.5), time: 0.65, radius: () => 99, anim: () => 'myeye',
      hit: () => { if (noc.eyeT <= 0) S.move *= 1.15; noc.eyeT = 15; aoeRing(player.pos, 5, 0xffd23f); spawnFx('burst', player.pos.x, player.pos.z, 5, player.flip, 1.2); shake(0.3, 0.4);
        for (const k of ['skill1', 'skill2', 'skill4']) skillCd[k] = Math.min(skillCd[k] || 0, 0.5); popup('MY EYE! Her power is unsealed', '#ffd23f'); } },
    skill3: { id: 'banished', name: 'Banished Beyond the Stars!', key: 'R', stat: 'A+SA', max: 5, ult: true, aoe: true, desc: 'ULTIMATE: a giant burst with high damage. With My Eye!: Shadow Sovereign, her giant shadow-self unleashes a huge flame attack: more damage, smaller range, and it Burns.',
      cd: () => 1, time: 0.6, radius: () => 9, anim: () => 'skill3',
      hit: () => { const lv = L('banished');
        if (nocVar('skill3')) { const r = 6; aoeRing(player.pos, r, 0x9b4dff); spawnFx('burst', player.pos.x, player.pos.z, r * 1.6, player.flip, 1.5);
          const sh = fxPlane('n_shadow', 12) || fxPlane('n_after', 7); if (sh) { sh.scale.y = 0.32; sh.position.set(player.pos.x + player.facing.x * 3, player.pos.y + 2.1, player.pos.z + player.facing.z * 3); let a = 1.6; kEnts.push({ update(dt) { a -= dt; sh.rotation.y = camYaw; sh.material.opacity = Math.min(1, a); return a > 0; }, dispose() { scene.remove(sh); } }); }
          hitArea(r, -1, 110 + 25 * lv); for (const e of enemies) if (!e.dead && Math.hypot(e.g.position.x - player.pos.x, e.g.position.z - player.pos.z) < r) applyStatus(e, 'burn', 5, 6 + 2 * lv);
          floatNum(player.pos, 'SHADOW SOVEREIGN!', '#9b4dff'); shake(0.6, 0.7); return; }
        const r = 9; aoeRing(player.pos, r, 0xffd23f); spawnFx('burst', player.pos.x, player.pos.z, r * 1.4, player.flip, 1.2); hitArea(r, -1, 70 + 20 * lv); shake(0.5, 0.6); } },
  };
  // Like PokeBonk there is no separate basic attack: every character starts with a basic MOVE that auto-casts,
  // takes a move slot, and levels up to 8 from level-up cards (+4% damage and slightly faster per level).
  const BASIC_NAMES = { 'Krillion': ['Sea Pebble', 'Flicks a sea pebble at the nearest enemy.'], 'Noctia': ['Star Bolt', 'Jabs her umbrella and fires a star bolt at the nearest enemy.'] };
  const basicMove = n => { const [name, desc] = BASIC_NAMES[n] || ['Basic Combo', 'A 3-hit combo on the nearest enemy.'];
    return { id: 'basic_' + n.replace(/\W/g, ''), key: 'M1', name, desc: desc + ' Auto-casts; hold attack to cast by hand.', max: 8, basic: true, cd: () => 0 }; };
  const basicMul = () => { const b = SKILLS && SKILLS.skill0; const lv = b ? S.lv[b.id] || 0 : 1; return (1 + 0.04 * Math.max(0, lv - 1)) * (b ? moveMul(b) : 1); };
  // ---------- The 6 stats (PokeBonk style) ----------
  // 70 is an average stat. Scaling is gentle: +70 points over average = double. Moves use the stat on their tag
  // (A = Attack, SA = Sp. Atk, both = the average). Defense softens parryable (yellow) hits, Sp. Def dodge-only (red) hits
  // and boss slams. Speed raises move speed and shortens cooldowns. HP: each point is +2 max HP.
  const stat = k => S.st && S.st[k] != null ? S.st[k] : 70;
  const statMul = k => (stat(k) + 70) / 140;
  const MOVE_STAT = { A: ['atk'], SA: ['spa'], 'A+SA': ['atk', 'spa'], 'A+S': ['atk', 'spe'], SD: ['spd'], S: ['spe'] };
  // One stat per move. A move tagged with two stats uses its first (Attack). Only a fused move (two maxed moves combined)
  // scales with two stats: its own and its partner's.
  function moveMul(sk) {
    const one = x => (MOVE_STAT[x && x.stat] || ['atk'])[0], f = sk && S.fused && S.fused[sk.id];
    const ks = f && f.partner ? [...new Set([one(sk), one(f.partner)])] : [one(sk)]; return ks.reduce((a, k) => a + statMul(k), 0) / ks.length * (1 + ((S.mvB || {})[sk && sk.id] || 0)); }
  const defMul = k => 140 / (stat(k) + 70);
  const speMul = () => (stat('spe') + 210) / 280;
  const skillsOf = n => { const set = SKILL_SETS[n] || (SKILL_SETS[n] = PLACEHOLDER_SKILLS()); if (!set.skill0) set.skill0 = basicMove(n); return set; };
  for (const k of ['Character 1', 'Character 2', 'Character 3']) { delete SKILL_SETS[k]; delete FIGHTER_DEFS[k]; }
  let SKILLS = PLACEHOLDER_SKILLS();
  const MOVE_KEYS = ['skill0', 'skill1', 'skill2', 'skill4', 'skill5', 'skill3'];
  function useSkills(tgt, tgtDir) {
    if (player.cleverT > 0 || player.stunT > 0 || aim) return false; // Too Clever / stun / aiming: no moves
    for (const k of MOVE_KEYS) {
      const sk = SKILLS[k]; if (!sk || sk.basic || S.absorbed[sk.id]) continue; const lv = S.lv[sk.id] || 0;
      if (!lv || (sk.ult ? player.ult < 100 : skillCd[k] > 0)) continue;
      const reach = sk.radius ? sk.radius() * (sk.ult ? 1 : 0.9) : (sk.dash ? sk.dash + 2 : 4.5);
      const want = tapped(k) || (sk.ult && player.ultQueue > 0) || (SETTINGS.auto[k] && tgt && tgt.d <= reach);
      if (!want) continue;
      if (tgtDir) player.facing.copy(tgtDir); // skills auto-face the target
      player.skill = sk; player.skillDur = player.skillT = sk.timeFn ? sk.timeFn() : sk.time; player.skillHit = false; if (sk.ult) { player.ult = 0; player.ultQueue = 0; ultCutIn(sk); } else skillCd[k] = sk.cd(lv) / speMul();
      const an = sk.anim ? sk.anim() : null; setAnim(an && tex[an] && ANIM[an] ? an : tex[k] ? k : (k === 'skill4' ? 'parry' : 'skill2')); if (sk.start) sk.start(); return true; // moves 3-4 reuse existing animations until their own art arrives
    }
    return false;
  }
  function nearestEnemy(maxD) {
    let best = null;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.g.position.x - player.pos.x, e.g.position.z - player.pos.z);
      if (d <= maxD && (!best || d < best.d)) best = { e, d };
    }
    return best;
  }
  function updateSkillHud(dt) {
    for (const k of MOVE_KEYS) {
      const el = $(k + 'hud'); if (!el) continue;
      if (!SKILLS[k]) { el.classList.add('off'); const ii = el.querySelector('.hexi'); if (ii && ii.innerHTML !== '<b>—</b><span>Empty</span>') ii.innerHTML = '<b>—</b><span>Empty</span>'; continue; }
      skillCd[k] = (skillCd[k] || 0) - dt;
      const sk = SKILLS[k], lv = S.lv[sk.id] || 0;
      const cdFrac = sk.ult ? (lv ? 1 - player.ult / 100 : 0) : lv && skillCd[k] > 0 ? Math.min(1, skillCd[k] / sk.cd(lv)) : 0;
      el.classList.toggle('off', !lv);
      el.classList.toggle('ready', !!(sk.ult && lv && player.ult >= 100));
      el.querySelector('em').style.height = (cdFrac * 100) + '%';
      const inner = sk.ult ? el.querySelector('div') : el.querySelector('.hexi');
      const ico = typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[sk.id] ? '<img class="mi" src="' + SKILL_ICONS[sk.id] + '">' : '';
      const txt = sk.ult ? ico + '<b>' + sk.key + '</b><span>' + (lv ? (player.ult >= 100 ? 'Ready' : Math.floor(player.ult) + '%') : 'Locked') + '</span>'
        : ico + '<kbd>' + sk.key + '</kbd><b>' + (S.fused[sk.id] ? S.fused[sk.id].name : sk.name) + '</b>' + (S.absorbed[sk.id] ? '<span>Fused</span>' : !lv ? '<span>Locked</span>' : skillCd[k] > 0 && sk.cd(lv) > 0.5 ? '<strong>' + Math.ceil(skillCd[k]) + '</strong>' : '<span>Lv ' + lv + '/' + sk.max + '</span>');
      const shown = !sk.ult && !lv && !S.absorbed[sk.id] ? '' : txt; // empty slot until you learn the move
      if (inner.innerHTML !== shown) inner.innerHTML = shown;
    }
    const dEm = $('dodgecd').querySelector('em');
    dEm.style.height = (player.dodgeCd > 0 ? Math.min(1, player.dodgeCd / T.dodgeCooldown) * 100 : 0) + '%';
  }

  // ---------- HUD extras: streak, Gold, minimap, event timer ----------
  // Universal character info: any character from any source gets a tag + accent color here.
  const CHAR_META = {
    'Character 1': { tag: 'Placeholder', color: '#4fa3d9' },
    'Character 2': { tag: 'Placeholder', color: '#9b59b6' },
    'Character 3': { tag: 'Placeholder', color: '#e0b23a' },
    // Placeholders until the real characters and art are picked.
    'Krillion': { tag: 'Water', color: '#e8553f' },
    'Noctia': { tag: 'Star', color: '#6c4bd8' },
    'Character 5': { tag: 'Placeholder', color: '#2ecc71' },
    'Character 6': { tag: 'Placeholder', color: '#f39c12' },
    'Character 7': { tag: 'Placeholder', color: '#1abc9c' },
    'Character 8': { tag: 'Placeholder', color: '#e84393' },
    'Character 9': { tag: 'Placeholder', color: '#74b9ff' },
  };
  const metaOf = n => CHAR_META[n] || { tag: 'Fighter', color: '#c0392b' };
  let lunaAcc = 0, hudReady = false;
  let streak = 0, streakT = 0, coins = 0, toastT = 0, lastKills = 0, bestStreak = 0;
  const STREAK_WINDOW = 3;
  function setupHud() {
    const { tag: sinName, color: col } = metaOf(fighter);
    document.documentElement.style.setProperty('--ac', col);
    $('pname').textContent = fighter; $('psin').textContent = sinName;
    $('pimg').src = charPortrait(fighter);
    $('modetag').textContent = (mode === 'endless' ? 'Endless' : mode === 'tower' ? 'Tower' : mode === 'expedition' ? 'Expedition' : 'Normal') + ' · ' + DIFFS[diff].name;
    if (!tower) $('mapname').textContent = MAP.name + ' · ' + MAP.zones[zone].name;
    if (!hudReady) { hudReady = true; streak = 0; streakT = 0; coins = 0; lastKills = kills; applyLab(); } renderItems(); renderSupports();
  }
  function toast(text) { $('toast').textContent = text; $('toast').style.opacity = 1; toastT = 2.5; }
  function updateHudExtras(dt) {
    const newKills = kills - lastKills; lastKills = kills;
    if (newKills > 0) {
      for (let i = 0; i < newKills; i++) {
        streak++; lunaAcc += (1 + Math.floor(streak / 50)) * S.lunaMul; const gain = Math.floor(lunaAcc); lunaAcc -= gain; coins += gain;
        if (streak % 50 === 0) {
          const heal = Math.round(player.maxHp * 0.1); player.hp = Math.min(player.maxHp, player.hp + heal);
          coins += 10; S.pickup += 0.05;
          toast('Streak x' + streak + '! +10 Gold · +5% pickup · +' + heal + ' HP');
        }
      }
      bestStreak = Math.max(bestStreak, streak); streakT = STREAK_WINDOW;
    } else if (streakT > 0) { streakT -= dt; if (streakT <= 0) streak = 0; }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    $('streak').style.opacity = streak >= 5 ? 1 : 0;
    $('streakn').textContent = 'x' + streak;
    $('streakbar').firstChild.style.width = (Math.max(0, streakT) / STREAK_WINDOW * 100) + '%';
    $('luna').textContent = coins;
    $('plv').textContent = 'Lv ' + level; $('lvl2').textContent = level;
    const rc = runTime; $('runclock').textContent = Math.floor(rc / 60) + ':' + String(Math.floor(rc % 60)).padStart(2, '0') + '.' + Math.floor(rc * 10 % 10);
    const lz = inShrine();
    $('timer').textContent = mode !== 'normal' || lz ? fmtTime(runTime) : fmtTime(Math.max(0, ZONE_TIME - zoneTime));
    $('zonetag').textContent = inShrine() ? 'Shrine' : 'Zone ' + (zone + 1) + '/' + ZONES();
    // Event timer: boss countdown in Normal, otherwise the nearest event.
    let nm = '', tt = '';
    if (mode === 'normal' && portalOpen) { nm = 'Portal open'; tt = 'F'; }
    else if (mode === 'normal' && guardian && !guardian.dead) { nm = 'Guardian'; tt = Math.ceil(guardian.hp / guardian.maxHp * 100) + '%'; }
    else if (mode === 'normal' && !lz) { nm = 'Guardian wakes'; tt = Math.ceil((ZONE_TIME - zoneTime) / 60) + ' min'; }
    else if (bossRef && !bossRef.dead) { nm = 'Boss fight'; tt = Math.ceil(bossRef.hp / bossRef.maxHp * 100) + '%'; }
    $('evname').textContent = nm; $('evt').textContent = tt;
    $('evtimer').style.display = nm ? 'flex' : 'none';
    $('evcount').textContent = 'Events ' + events.filter(e => e.state !== 'done').length;
    const mer = events.find(e => e.type === 'merchant'); if (!nm && mer) { $('evname').textContent = 'Merchant'; $('evt').textContent = Math.ceil(mer.life) + ' s'; $('evtimer').style.display = 'flex'; }
    drawMinimap();
  }
  const mini = document.getElementById('mini'), mctx = mini.getContext('2d');
  function drawMinimap() {
    const W = 150, R = 75, scale = 2.2; // px per world unit
    mctx.clearRect(0, 0, W, W);
    mctx.save(); mctx.beginPath(); mctx.arc(R, R, R, 0, Math.PI * 2); mctx.clip();
    mctx.fillStyle = '#16130f'; mctx.fillRect(0, 0, W, W);
    const cs = Math.cos(camYaw), sn = Math.sin(camYaw);
    const toMap = (x, z) => { const dx = x - player.pos.x, dz = z - player.pos.z; return [R + (dx * cs - dz * sn) * scale, R + (dx * sn + dz * cs) * scale]; };
    mctx.strokeStyle = 'rgba(154,114,54,.35)'; mctx.lineWidth = 1;
    for (const r of [25, 50]) { mctx.beginPath(); mctx.arc(R, R, r, 0, Math.PI * 2); mctx.stroke(); }
    mctx.fillStyle = '#d9473a';
    for (const e of enemies) { if (e.dead) continue; const [x, y] = toMap(e.g.position.x, e.g.position.z); const s = e.boss ? 6 : e.elite ? 4 : 2; mctx.fillRect(x - s / 2, y - s / 2, s, s); }
    for (const ev of events) {
      if (ev.state === 'done') continue;
      let [x, y] = toMap(ev.grp.position.x, ev.grp.position.z);
      const dx = x - R, dy = y - R, d = Math.hypot(dx, dy); if (d > R - 9) { x = R + dx / d * (R - 9); y = R + dy / d * (R - 9); }
      mctx.fillStyle = ev.col; mctx.strokeStyle = '#ecc77d';
      mctx.beginPath(); mctx.arc(x, y, 6, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
    }
    mctx.restore();
    mctx.fillStyle = '#ecc77d'; mctx.beginPath(); mctx.moveTo(R, R - 7); mctx.lineTo(R + 5, R + 5); mctx.lineTo(R, R + 2); mctx.lineTo(R - 5, R + 5); mctx.closePath(); mctx.fill();
  }

  // ---------- Upgrades ----------
  const UPGRADES = [
    { id: 'dmg', name: 'Sharpened Ink', desc: '+15% damage', apply: () => S.dmg += 0.15 },
    { id: 'atk', name: 'Quick Hands', desc: '+12% attack speed', apply: () => S.atkSpd += 0.12 },
    { id: 'move', name: 'Light Steps', desc: '+10% move speed', apply: () => S.move += 0.1 },
    { id: 'hp', name: 'Thick Coat', desc: '+20 max HP and heal 20', apply: () => { player.maxHp += 20; player.hp = Math.min(player.maxHp, player.hp + 20); } },
    { id: 'pickup', name: 'Ink Magnet', desc: '+40% XP pickup range', apply: () => S.pickup += 0.4 },
    { id: 'orbit', name: 'Orbiting Ink Blades', desc: '+1 blade that circles you and cuts enemies' },
    { id: 'shock', name: 'Parry Shockwave', desc: 'Perfect parries release a damaging shockwave' },
  ];
  function addSkillCards() {
    SKILLS = skillsOf(fighter);
    for (const k of MOVE_KEYS) {
      const sk = SKILLS[k]; if (!sk) continue;
      UPGRADES.push({ id: sk.id, fighter: true, move: !sk.ult, max: sk.max, name: (sk.ult ? '★ ULT · ' : '') + fighter + ' · ' + sk.name, desc: sk.desc + ' [' + sk.key + ']',
        descUp: 'More damage, shorter cooldown' + (sk.aoe ? ', bigger area' : '') });
    }
  }

  // ---------- Card art ----------
  // Move cards play the move itself: the character's real animation for that move, with effects in the move's colour.
  // Tonics are potion bottles and items have their own drawn icons (all original art).
  const CARD_FX = { basic_Krillion: ['#ffb347', 'sparks'], plankton: ['#3ee6c4', 'spores'], schooler: ['#ff6b6b', 'swarm'], tooclever: ['#a9b8ff', 'ring'], deepcut: ['#ff7a90', 'slash'], krillion: ['#ffd23f', 'burst'],
    basic_Noctia: ['#ffe27a', 'stars'], umbrellaescape: ['#b9a6ff', 'wind'], nocspin: ['#ffe27a', 'stars'], barrage: ['#9f86ff', 'slash'], myeye: ['#ffcf4a', 'ring'], banished: ['#8a5cff', 'burst'] };
  const fxDots = n => { let h = ''; for (let i = 0; i < n; i++) h += '<b class="cpt" style="--i:' + i + '"></b>'; return h; };
  function moveArt(id) {
    const key = id.replace(/^fuse_/, ''), a = typeof CARD_ART !== 'undefined' && CARD_ART[key], fx = CARD_FX[key] || ['#ffd23f', 'sparks'];
    if (!a) { const ic = typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[key]; return '<div class="cart fx-' + fx[1] + '" style="--fc:' + fx[0] + '"><div class="crays"></div>' + (ic ? '<img class="cico" src="' + ic + '">' : '') + fxDots(10) + '</div>'; }
    const sc = Math.min(196 / a.w, 112 / a.h, 2.4), dw = Math.round(a.w * sc), dh = Math.round(a.h * sc);
    return '<div class="cart fx-' + fx[1] + '" style="--fc:' + fx[0] + '"><div class="crays"></div><div class="cglow"></div>'
      + '<div class="cspr" style="width:' + dw + 'px;height:' + dh + 'px;background-image:url(' + a.src + ');background-size:' + dw * a.n + 'px ' + dh + 'px;--n:' + a.n + ';--dw:' + dw + 'px;animation-duration:' + (a.n / a.fps + 0.35).toFixed(2) + 's"></div>'
      + fxDots(10) + '</div>';
  }
  // Tonics: potion bottles, one colour and symbol per stat
  const TONIC_LOOK = { hp: ['#ff5a7a', 'M32 44 C20 35 14 29 14 23 a8 8 0 0 1 18-3 a8 8 0 0 1 18 3 c0 6-6 12-18 21z'],
    atk: ['#ff8a3d', 'M22 42 L40 18 l4 3 -18 24z M18 40 l8 8 M38 16 l8 -4 -4 8z'],
    def: ['#f5c542', 'M32 14 l14 5 v10 c0 9-6 15-14 19 c-8-4-14-10-14-19 v-10z'],
    spa: ['#4fa3ff', 'M32 12 l5 11 12 1 -9 8 3 12 -11-6 -11 6 3-12 -9-8 12-1z'],
    spd: ['#3fd48a', 'M32 12 l12 12 -12 22 -12-22z M20 24 h24'],
    spe: ['#b67bff', 'M36 10 L22 32 h9 l-4 20 15-25 h-9z'],
    luck: ['#7bd94a', 'M14 24 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M26 18 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M38 24 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M26 32 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M32 38 q2 8 -4 12'] };
  function tonicArt(st) {
    const [c, sym] = TONIC_LOOK[st] || TONIC_LOOK.hp;
    return '<div class="cart tonicart fx-bubbles" style="--fc:' + c + '"><div class="crays"></div><div class="cglow"></div>'
      + '<svg class="bottle" viewBox="0 0 64 80"><defs><linearGradient id="lq' + st + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".95"/><stop offset="1" stop-color="' + c + '" stop-opacity=".55"/></linearGradient></defs>'
      + '<rect x="25" y="4" width="14" height="9" rx="3" fill="#8a5a33" stroke="#3a2412" stroke-width="2"/><rect x="23" y="12" width="18" height="8" rx="2" fill="#d9ecff" fill-opacity=".35" stroke="#e8f4ff" stroke-width="2"/>'
      + '<path d="M24 20 h16 v6 c10 4 16 12 16 23 c0 14-11 25-24 25 s-24-11-24-25 c0-11 6-19 16-23z" fill="#cfe6ff" fill-opacity=".18" stroke="#eaf5ff" stroke-width="2.5"/>'
      + '<path d="M11 46 c6 3 12-2 21 0 s15 4 21 0 c0 13-10 23-21 23 s-21-10-21-23z" fill="url(#lq' + st + ')"/>'
      + '<circle cx="22" cy="56" r="2.2" fill="#fff" opacity=".7"><animate attributeName="cy" values="64;44;64" dur="2.2s" repeatCount="indefinite"/></circle><circle cx="40" cy="60" r="1.6" fill="#fff" opacity=".6"><animate attributeName="cy" values="66;46;66" dur="1.7s" repeatCount="indefinite"/></circle>'
      + '<g transform="translate(16 26) scale(.5)"><circle cx="32" cy="30" r="24" fill="#fff" fill-opacity=".92"/><path d="' + sym + '" fill="' + c + '" stroke="' + c + '" stroke-width="3" stroke-linejoin="round"/></g>'
      + '<path d="M17 36 c-3 6-3 14 1 20" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-linecap="round"/></svg>' + fxDots(8) + '</div>';
  }
  // Items: small drawn icons (viewBox 64x64)
  const ITEM_ART = {
    whetstone: '<rect x="10" y="24" width="44" height="16" rx="5" fill="#8d96a8" stroke="#2c3140" stroke-width="3" transform="rotate(-20 32 32)"/><path d="M14 30 l36-13" stroke="#c9d1df" stroke-width="3"/><path d="M48 10 l2 6 6 2 -6 2 -2 6 -2-6 -6-2 6-2z" fill="#fff"/>',
    boots: '<path d="M18 10 h16 v26 c8 1 16 5 18 12 v6 H14 v-10z" fill="#9a6034" stroke="#3a2412" stroke-width="3" stroke-linejoin="round"/><path d="M14 48 h38" stroke="#3a2412" stroke-width="3"/><path d="M8 26 h6 M6 34 h8" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>',
    bandage: '<circle cx="28" cy="34" r="16" fill="#f2e6cc" stroke="#6a5a3a" stroke-width="3"/><circle cx="28" cy="34" r="6" fill="#d8c7a2" stroke="#6a5a3a" stroke-width="2"/><path d="M40 26 l16 -8 v14 l-12 6z" fill="#f2e6cc" stroke="#6a5a3a" stroke-width="3" stroke-linejoin="round"/><path d="M24 14 h8 v-6 M28 10 v8" stroke="#ff5a6a" stroke-width="3"/>',
    lens: '<circle cx="26" cy="26" r="15" fill="#9fdcff" fill-opacity=".45" stroke="#c9a24a" stroke-width="4"/><path d="M37 37 l15 15" stroke="#6a4a2a" stroke-width="7" stroke-linecap="round"/><path d="M18 20 l6 6 -3 5 7 4" stroke="#fff" stroke-width="2" fill="none"/>',
    coinpurse: '<path d="M16 26 c-6 10-4 26 16 26 s22-16 16-26z" fill="#b5673a" stroke="#4a2410" stroke-width="3"/><path d="M20 26 q12-12 24 0" fill="none" stroke="#4a2410" stroke-width="3"/><circle cx="44" cy="16" r="8" fill="#ffd23f" stroke="#a07000" stroke-width="3"/><circle cx="32" cy="38" r="5" fill="#ffd23f" stroke="#a07000" stroke-width="2"/>',
    magnet: '<path d="M14 12 h12 v22 a6 6 0 0 0 12 0 v-22 h12 v22 a18 18 0 0 1 -36 0z" fill="#e0453a" stroke="#4a1010" stroke-width="3" stroke-linejoin="round"/><rect x="14" y="10" width="12" height="9" fill="#d9dee8" stroke="#4a1010" stroke-width="3"/><rect x="38" y="10" width="12" height="9" fill="#d9dee8" stroke="#4a1010" stroke-width="3"/><path d="M8 50 q4-4 8 0 M48 52 q4-4 8 0" stroke="#7fd0ff" stroke-width="3" fill="none"/>',
    gloves: '<path d="M18 54 v-20 c0-4 2-6 4-6 v-12 a3 3 0 0 1 6 0 v10 v-14 a3 3 0 0 1 6 0 v14 v-12 a3 3 0 0 1 6 0 v14 v-8 a3 3 0 0 1 6 0 v18 c0 8-4 16-12 16z" fill="#e9c27a" stroke="#5a3a10" stroke-width="3" stroke-linejoin="round"/><path d="M8 24 h6 M6 32 h8" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>',
    plating: '<path d="M32 8 l20 8 v14 c0 14-9 22-20 26 c-11-4-20-12-20-26 v-14z" fill="#9aa6b8" stroke="#2c3340" stroke-width="3"/><path d="M32 14 v38 M18 24 h28" stroke="#5c6678" stroke-width="2"/><circle cx="20" cy="20" r="2" fill="#2c3340"/><circle cx="44" cy="20" r="2" fill="#2c3340"/><circle cx="32" cy="46" r="2" fill="#2c3340"/>',
    tonic: '<path d="M26 8 h12 v10 c8 3 12 9 12 18 c0 11-8 20-18 20 s-18-9-18-20 c0-9 4-15 12-18z" fill="#3fd48a" fill-opacity=".8" stroke="#1a4a30" stroke-width="3"/><path d="M32 46 c-8-6-8-14 0-20 c8 6 8 14 0 20z M32 46 v-18" fill="#b8ffcf" stroke="#1a4a30" stroke-width="2"/>',
    spikes: '<circle cx="32" cy="34" r="14" fill="#5a8a3a" stroke="#1e3a10" stroke-width="3"/><path d="M32 6 l4 14 h-8z M32 62 l4-14 h-8z M4 34 l14 4 v-8z M60 34 l-14 4 v-8z M12 14 l12 10 -6 6z M52 54 l-12-10 6-6z M52 14 l-10 12 -6-6z M12 54 l10-12 6 6z" fill="#cfe0a0" stroke="#1e3a10" stroke-width="2" stroke-linejoin="round"/>',
    scope: '<circle cx="32" cy="32" r="20" fill="#1c2a3a" stroke="#c9a24a" stroke-width="4"/><circle cx="32" cy="32" r="12" fill="none" stroke="#ff5a5a" stroke-width="2"/><path d="M32 10 v14 M32 40 v14 M10 32 h14 M40 32 h14" stroke="#ff5a5a" stroke-width="2.5"/><circle cx="32" cy="32" r="2.5" fill="#ff5a5a"/>',
    tome: '<path d="M12 12 h20 c3 0 4 2 4 4 v38 c0-2-1-4-4-4 h-20z" fill="#4a6ad8" stroke="#16224a" stroke-width="3"/><path d="M52 12 h-20 c-3 0-4 2-4 4 v38 c0-2 1-4 4-4 h20z" fill="#5a7ae8" stroke="#16224a" stroke-width="3"/><path d="M16 22 h12 M16 30 h12 M36 22 h12 M36 30 h12" stroke="#d9e4ff" stroke-width="2"/><path d="M46 40 l2 4 4 1 -3 3 1 4 -4-2 -4 2 1-4 -3-3 4-1z" fill="#ffd23f"/>',
    charm: '<circle cx="24" cy="24" r="10" fill="#4cc94a" stroke="#14501a" stroke-width="3"/><circle cx="40" cy="24" r="10" fill="#4cc94a" stroke="#14501a" stroke-width="3"/><circle cx="24" cy="40" r="10" fill="#4cc94a" stroke="#14501a" stroke-width="3"/><circle cx="40" cy="40" r="10" fill="#4cc94a" stroke="#14501a" stroke-width="3"/><circle cx="32" cy="32" r="4" fill="#ffd23f"/><path d="M38 46 q6 8 14 12" stroke="#14501a" stroke-width="3" fill="none"/>',
    whistle: '<path d="M10 30 h28 a12 12 0 1 1 -2 14 h-14 c-6 0-12-4-12-10z" fill="#e2c84a" stroke="#5a4a10" stroke-width="3" stroke-linejoin="round"/><circle cx="46" cy="38" r="5" fill="#5a4a10"/><path d="M44 18 q4-6 10-6 M50 24 q4-4 8-4" stroke="#7fd0ff" stroke-width="3" fill="none" stroke-linecap="round"/>',
    heart: '<path d="M32 54 C14 42 8 34 8 24 a12 12 0 0 1 24-4 a12 12 0 0 1 24 4 c0 10-6 18-24 30z" fill="#ff4a6a" stroke="#5a0a1a" stroke-width="3"/><path d="M22 24 l20 14 M24 32 l4-4 M30 36 l4-4 M36 40 l4-4" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    collar: '<ellipse cx="32" cy="26" rx="22" ry="12" fill="none" stroke="#c0392b" stroke-width="7"/><circle cx="24" cy="31" r="2" fill="#ffd23f"/><circle cx="40" cy="31" r="2" fill="#ffd23f"/><path d="M32 38 v4" stroke="#8a8a8a" stroke-width="3"/><circle cx="32" cy="48" r="7" fill="#ffd23f" stroke="#a07000" stroke-width="3"/>',
    crown: '<path d="M8 46 l4-26 12 12 8-18 8 18 12-12 4 26z" fill="#ffd23f" stroke="#7a5200" stroke-width="3" stroke-linejoin="round"/><rect x="8" y="46" width="48" height="8" fill="#e0a800" stroke="#7a5200" stroke-width="3"/><path d="M30 20 l4 10 -3 8 4 8" stroke="#7a5200" stroke-width="2" fill="none"/><circle cx="32" cy="50" r="2.5" fill="#4fa3ff"/>',
  };
  const itemIcon = id => ITEM_ART[id] ? '<svg class="isvg" viewBox="0 0 64 64">' + ITEM_ART[id] + '</svg>' : '';
  const MOVE_KIND = { A: 'Physical move', SA: 'Special move', 'A+SA': 'Physical + Special', 'A+S': 'Physical move', SD: 'Support move', S: 'Speed move' };
  // ---------- Level-up cards (PokeBonk style) ----------
  // Cards: new moves, move upgrades and Tonics (stat boosts). Each card rolls a rarity (Luck raises the odds); higher rarity
  // = bigger boost. Refresh rerolls the cards, Skip passes, Banish removes a card from this run's pool for good.
  const RARITY = [['Common', '#b8b8b8', 1], ['Uncommon', '#2ecc71', 1.5], ['Rare', '#3a8ee6', 2], ['Epic', '#b45cff', 3], ['Legendary', '#f39c12', 4]];
  const MOVE_BONUS = [0, 0.05, 0.1, 0.18, 0.3]; // extra damage for that move, by rarity
  const TONICS = [
    { id: 't_hp', st: 'hp', name: 'Vital Tonic', what: 'HP', base: 5 },
    { id: 't_atk', st: 'atk', name: 'Power Tonic', what: 'Attack', base: 5, note: 'physical move damage' },
    { id: 't_def', st: 'def', name: 'Guard Tonic', what: 'Defense', base: 5, note: 'less damage from parryable hits' },
    { id: 't_spa', st: 'spa', name: 'Mystic Tonic', what: 'Sp. Atk', base: 5, note: 'special move damage' },
    { id: 't_spd', st: 'spd', name: 'Spirit Tonic', what: 'Sp. Def', base: 5, note: 'less damage from dodge-only hits' },
    { id: 't_spe', st: 'spe', name: 'Swift Tonic', what: 'Speed', base: 5, note: 'move speed and cooldowns' },
    { id: 't_luck', st: 'luck', name: 'Fortune Tonic', what: 'Luck', base: 4, note: 'better card and item rarity' },
  ].map(t => Object.assign(t, { tonic: true, max: 10 }));
  const STAT_SHORT = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
  function startStats(n) {
    S.st = Object.assign({}, statsOf(n)); S.mvB = {}; S.ban = []; S.rr = 3; S.sk = 2; S.bn = 2;
    player.maxHp = player.hp = Math.round(T.playerHp * (S.st.hp + 70) / 140);
    const ult = SKILLS && SKILLS.skill3; if (ult && !S.lv[ult.id]) S.lv[ult.id] = 1; // the ultimate is unlocked from the start
  }
  function rollRarity() {
    const L = Math.max(0, S.luck || 0), w = [0, 25 * (1 + L / 60), 10 * (1 + L / 40), 4 * (1 + L / 30), 1 * (1 + L / 25)];
    let r = Math.random() * 100; for (let i = 4; i >= 1; i--) { if (r < w[i]) return i; r -= w[i]; } return 0;
  }
  const tonicPts = (t, r) => Math.round(t.base * RARITY[r][2]);
  function cardText(u, r) {
    if (u.tonic) {
      const p = tonicPts(u, r);
      return '+' + p + ' ' + u.what + (u.st === 'hp' ? ' (+' + p * 2 + ' max HP)' : '') + (u.note ? '<span class="sub">' + u.note + '</span>' : '') + (r >= 3 ? '<br><b>+ ' + Math.round(p / 2) + ' to a random other stat</b>' : '');
    }
    const lv = S.lv[u.id] || 0;
    if (!lv) return u.desc;
    const to = Math.min(u.max || 5, lv + (r === 4 ? 2 : 1));
    return (u.descUp || 'Stronger') + '<span class="sub">Level ' + lv + ' &rarr; ' + to + (MOVE_BONUS[r] ? ', +' + Math.round(MOVE_BONUS[r] * 100) + '% damage for this move' : '') + '</span>';
  }
  function applyCard(u, r) {
    if (u.tonic) {
      const p = tonicPts(u, r);
      const add = (k, n) => { if (k === 'luck') S.luck = (S.luck || 0) + n; else { S.st[k] = stat(k) + n; if (k === 'hp') { player.maxHp += n * 2; player.hp += n * 2; } } };
      add(u.st, p);
      if (r >= 3) { const others = Object.keys(STAT_SHORT).filter(k => k !== u.st); const k2 = others[Math.floor(Math.random() * others.length)]; add(k2, Math.round(p / 2)); popup('+' + Math.round(p / 2) + ' ' + STAT_SHORT[k2] + ' bonus!', RARITY[r][1]); }
      S.lv[u.id] = (S.lv[u.id] || 0) + 1; return;
    }
    const lv = S.lv[u.id] || 0;
    S.lv[u.id] = lv ? Math.min(u.max || 5, lv + (r === 4 ? 2 : 1)) : 1;
    if (lv && MOVE_BONUS[r]) { S.mvB = S.mvB || {}; S.mvB[u.id] = (S.mvB[u.id] || 0) + MOVE_BONUS[r]; }
    if (u.apply) u.apply();
  }
  function cardPool() {
    const ban = S.ban || [];
    const learned = UPGRADES.filter(u => u.move && S.lv[u.id] > 0 && !S.absorbed[u.id]).length;
    const ultId = SKILLS && SKILLS.skill3 && SKILLS.skill3.id; // ultimates never show up as cards: they only grow through their stat (Tonics)
    const moves = UPGRADES.filter(u => u.fighter && u.id !== ultId && u.id !== 'fuse_' + ultId && !ban.includes(u.id) && (S.lv[u.id] || 0) < (u.max || 5) && !S.absorbed[u.id] && !(u.move && !S.lv[u.id] && learned >= S.moveSlots));
    const tonics = TONICS.filter(t => !ban.includes(t.id) && (S.lv[t.id] || 0) < t.max);
    return { learned, moves, tonics };
  }
  function drawCards(keep) {
    const { learned, moves, tonics } = cardPool();
    const out = keep ? keep.slice() : [];
    const used = new Set(out.map(c => c.u.id));
    const newMoves = moves.filter(u => u.move && !S.lv[u.id] && !used.has(u.id));
    if (!keep && newMoves.length && learned < S.moveSlots) { const u = newMoves[Math.floor(Math.random() * newMoves.length)]; out.push({ u, r: 0 }); used.add(u.id); } // a new move while a slot is free
    const bag = moves.flatMap(u => [u, u]).concat(tonics).filter(u => !used.has(u.id)); // move cards show up about twice as often as each Tonic
    while (out.length < 3 && bag.length) { const u = bag.splice(Math.floor(Math.random() * bag.length), 1)[0]; if (used.has(u.id)) continue; used.add(u.id); out.push({ u, r: u.move && !S.lv[u.id] ? 0 : rollRarity() }); }
    return out;
  }
  // ---- PokeBonk-style card pieces ----
  const HEAD_COL = [['#c3c6dc', '#d6d8e8'], ['#72cc86', '#8fdaa0'], ['#5aa2ee', '#7db7f4'], ['#a079ee', '#b896f4'], ['#f0a83a', '#ffc65c']];
  const pill = (t, cls) => '<span class="ppill ' + (cls || '') + '">' + t + '</span>';
  const bullets = l => '<ul class="pbul">' + l.map(x => '<li>' + x + '</li>').join('') + '</ul>';
  const arrowStat = (label, a, b, unit) => '<div class="pstat">' + label + ' <span>' + a + (unit || '') + '</span> <b>&rarr; ' + b + (unit || '') + '</b></div>';
  const STAT_LONG = { hp: 'Max HP', atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', luck: 'Luck' };
  function tonicAffects(st) {
    if (st === 'atk' || st === 'spa') { const l = MOVE_KEYS.map(k => SKILLS[k]).filter(sk => sk && S.lv[sk.id] > 0 && (MOVE_STAT[sk.stat] || ['atk']).includes(st)).map(sk => sk.name); return l.length ? l.join(' · ') : (st === 'atk' ? 'Physical moves' : 'Special moves'); }
    return { hp: 'Max HP', def: 'Parryable (yellow) hits', spd: 'Dodge-only (red) hits and boss slams', spe: 'Move speed · all cooldowns', luck: 'Card and item rarity' }[st];
  }
  function cardHTML(u, r) {
    const isNew = !u.tonic && !S.lv[u.id], tcol = TYPE_COLORS[charType(fighter)] || '#ff8a3d';
    const hc = isNew ? [tcol, 'color-mix(in srgb,' + tcol + ' 72%,#fff)'] : HEAD_COL[r];
    const sk = !u.tonic && MOVE_KEYS.map(k => SKILLS[k]).find(x => x && x.id === u.id.replace(/^fuse_/, ''));
    const lv = S.lv[u.id] || 0, mx = u.max || 5;
    let left = isNew ? 'Move' : RARITY[r][0], right = u.tonic ? (lv ? 'UPGRADE' : 'NEW') : isNew ? 'NEW' : 'UPGRADE';
    let title = u.name, body = '';
    if (u.tonic) {
      const p = tonicPts(u, r), cur = u.st === 'luck' ? (S.luck || 0) : u.st === 'hp' ? player.maxHp : stat(u.st), nxt = cur + (u.st === 'hp' ? p * 2 : p);
      const bl = ['+' + p + ' ' + STAT_LONG[u.st] + (u.st === 'hp' ? ' (+' + p * 2 + ' max HP)' : '')];
      if (r >= 3) bl.push('+' + Math.round(p / 2) + ' to a random other stat');
      body = '<div class="psub">' + (lv ? 'Tonic · ' + lv + ' / ' + u.max + ' taken' : 'New tonic') + '</div>' + bullets(bl)
        + '<div class="paff">Affects: ' + tonicAffects(u.st) + '</div>' + arrowStat(STAT_LONG[u.st], cur, nxt);
    } else if (sk) {
      title = u.id.startsWith('fuse_') && S.fused[sk.id] ? S.fused[sk.id].name : sk.name;
      const kind = sk.ult ? 'Ultimate' : sk.basic ? 'Basic move' : (MOVE_KIND[sk.stat] || 'Move').replace(' move', '');
      if (isNew) {
        body = '<div class="psub">New move</div><div class="ptype">' + pill(charType(fighter), 'type" style="background:' + tcol) + '<span>' + kind + (sk.key ? ' · ' + sk.key : '') + '</span></div>'
          + '<p class="pdesc">' + sk.desc.replace(/ \[[A-Z0-9]+\]$/, '') + '</p>'
          + (sk.ult ? '<div class="pstat">Charges as you deal damage</div>' : sk.cd ? '<div class="pstat">Cooldown <b>' + (sk.cd(1) / speMul()).toFixed(1) + ' s</b></div>' : '');
      } else {
        const to = Math.min(mx, lv + (r === 4 ? 2 : 1)), bl = [];
        bl.push(MOVE_BONUS[r] ? '+' + Math.round(MOVE_BONUS[r] * 100) + '% damage' : 'More damage');
        if (sk.aoe) bl.push('Bigger area'); if (r === 4) bl.push('+2 levels at once');
        const c0 = sk.cd && !sk.ult && !sk.basic ? sk.cd(lv) / speMul() : 0, c1 = c0 ? sk.cd(to) / speMul() : 0;
        if (c0 && c1 < c0) bl.push('Shorter cooldown');
        body = '<div class="psub">Level ' + lv + ' &rarr; ' + to + ' (max ' + mx + ')</div>' + bullets(bl) + (c0 && c1 < c0 ? arrowStat('Cooldown', c0.toFixed(1), c1.toFixed(1), ' s') : '');
      }
    }
    const art = u.tonic ? tonicArt(u.st) : moveArt(u.id);
    return { cls: 'pcard' + (r === 4 && !isNew ? ' leg' : '') + (r === 3 && !isNew ? ' epi' : ''), hc, html: '<div class="phead">' + pill(left, 'l') + pill(right, 'r') + art + '</div><div class="pbody"><h3>' + title + '</h3>' + body + '</div>' };
  }
  const ICO = {
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9M4 13a8 8 0 0 0 14.3 4.9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M5 2v5h5M19 22v-5h-5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    skip: '<svg viewBox="0 0 24 24"><path d="M3 5l8 7-8 7zM12 5l8 7-8 7z" fill="#ffd23f" stroke="#a07000" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    banish: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#fff"/><circle cx="12" cy="12" r="8" fill="#e8434f"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/></svg>',
    tip: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#ffd23f"/><path d="M7 15c3-1 7-4 9-8M9 17l2-3M14 15l1-3" stroke="#7a5200" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="7" r="2.5" fill="#b67bff"/></svg>' };
  function showLevelUp(title) {
    $('lutitle').textContent = title === 'REWARD' ? 'Reward!' : title || 'Level ' + level + '!';
    paused = true; document.exitPointerLock();
    let hand = drawCards(), banishing = false;
    S.luTips = (S.luTips || 0) + 1;
    const render = () => {
      const box = $('cards'); box.innerHTML = ''; box.classList.toggle('banishing', banishing);
      hand.forEach(({ u, r }, i) => {
        const c = cardHTML(u, r), el = document.createElement('div');
        el.className = c.cls; el.style.setProperty('--h1', c.hc[0]); el.style.setProperty('--h2', c.hc[1]); el.style.setProperty('--rc', c.hc[0]); el.style.animationDelay = (i * 0.08) + 's';
        el.innerHTML = c.html; el.onclick = () => banishing ? banish(i) : pick(i); box.appendChild(el);
      });
      $('lu-rr').innerHTML = ICO.refresh + 'Refresh (' + (S.rr || 0) + ')'; $('lu-sk').innerHTML = ICO.skip + 'Skip (' + (S.sk || 0) + ')'; $('lu-bn').innerHTML = ICO.banish + (banishing ? 'Cancel' : 'Banish (' + (S.bn || 0) + ')');
      $('lu-rr').disabled = !(S.rr > 0); $('lu-sk').disabled = !(S.sk > 0); $('lu-bn').disabled = !(S.bn > 0) && !banishing;
      const tcol = TYPE_COLORS[charType(fighter)] || '#ff8a3d';
      $('lumoves').innerHTML = MOVE_KEYS.map(k => SKILLS[k]).filter(sk => sk && !sk.basic && !sk.ult && S.lv[sk.id] > 0 && !S.absorbed[sk.id]).map(sk => '<span style="background:' + tcol + '">' + (S.fused[sk.id] ? S.fused[sk.id].name : sk.name) + ' Lv.' + S.lv[sk.id] + '</span>').join('');
      const tip = banishing ? ['Banish', 'Pick the card to banish. It won\'t show up again this run.'] : S.luTips <= 2 ? ['Level up', 'Pick a card: new moves, move upgrades or Tonics. What you pick lasts the whole run.'] : null;
      $('luhint').style.display = tip ? '' : 'none'; if (tip) $('luhint').innerHTML = ICO.tip + '<div><b>' + tip[0] + '</b><span>' + tip[1] + '</span></div>';
    };
    const close = () => { removeEventListener('keydown', onKey); $('levelup').style.display = 'none'; paused = false; clock.getDelta(); down.clear(); };
    function pick(i) { const c = hand[i]; if (!c) return; applyCard(c.u, c.r); if (c.r >= 2) popup(RARITY[c.r][0].toUpperCase() + '!', RARITY[c.r][1]); close(); }
    function banish(i) { const c = hand[i]; if (!c || !(S.bn > 0)) return; S.bn--; S.ban = S.ban || []; S.ban.push(c.u.id); banishing = false;
      hand.splice(i, 1); hand = drawCards(hand); if (!hand.length) return close(); render(); }
    $('lu-rr').onclick = () => { if (!(S.rr > 0)) return; S.rr--; banishing = false; hand = drawCards(); render(); };
    $('lu-sk').onclick = () => { if (!(S.sk > 0)) return; S.sk--; close(); };
    $('lu-bn').onclick = () => { if (!banishing && !(S.bn > 0)) return; banishing = !banishing; render(); };
    const onKey = e => { const n = +e.key; if (n >= 1 && n <= hand.length) banishing ? banish(n - 1) : pick(n - 1); };
    addEventListener('keydown', onKey);
    render(); $('levelup').style.display = 'flex';
    if (!hand.length) close();
  }

  function startAttack(i) {
    player.combo = i; player.lastCombo = i; player.queued = false; player.hitDone = false;
    player.attackT = T.attacks[i].time / S.atkSpd / (1 + 0.75 * (basicMul() - 1)); setAnim(T.attacks[i].anim);
  }

  $('restart').onclick = () => location.reload();
  function winRun() {
    runOver = true; clearRunSave();
    if (coopHostRun()) coopSend({ t: 'win' });
    setTimeout(() => {
      paused = true; document.exitPointerLock();
      if (mapIdx >= meta.mapsUnlocked && mapIdx < MAPS.length - 1) { meta.mapsUnlocked = mapIdx + 1; writeMeta(); }
      if (mode === 'normal') postScore('clear_' + MAP.id, Math.round(runTime));
      $('wintitle').textContent = MAP.name.toUpperCase() + ' CLEARED';
      $('winstats').textContent = (mapIdx < MAPS.length - 1 ? MAPS[mapIdx + 1].name + ' unlocked! · ' : '') + 'Cleared in ' + fmtTime(runTime) + '  ·  Level ' + level + '  ·  ' + kills + ' kills';
      $('win').style.display = 'flex'; endRunRewards(true);
    }, 800);
  }
  $('again').onclick = () => location.reload();
  // Main menu: mode + Character select
  // Roster: 3 starters + 6 more. Characters 4-9 are placeholders until their art is in.
  const ROSTER = ['Krillion', 'Noctia', 'Character 1', 'Character 2', 'Character 3', 'Character 6', 'Character 7', 'Character 8', 'Character 9'];
  const PLAYABLE = ROSTER.slice(); // placeholders are playable for testing
  const OPEN_CHARS = ['Krillion', 'Noctia']; // playable without a quest (for now)
  const isOpen = n => isPlaceholder(n) || OPEN_CHARS.includes(n) || save.unlocked.includes(n);
  const STARTERS = ['Character 1', 'Character 2', 'Character 3'];
  let chosen = null;
  function drawMenu() {
    const firstTime = save.unlocked.length === 0;
    $('menutitle').textContent = firstTime ? 'Choose your starter Character (the others unlock through quests)' : 'Choose your Character';
    if (!chosen) chosen = 'Krillion'; // Krillion is the first character, picked by default
    $('fighters').innerHTML = ROSTER.map(n => {
      const playable = PLAYABLE.includes(n), unlocked = isOpen(n) || (firstTime && STARTERS.includes(n));
      const ok = playable && unlocked;
      const note = OPEN_CHARS.includes(n) ? 'new' : isPlaceholder(n) ? 'placeholder' : firstTime && STARTERS.includes(n) ? (playable ? 'starter' : 'starter — art coming') : !save.unlocked.includes(n) ? 'locked — quest' : playable ? 'ready' : 'art coming';
      return '<div class="sn' + (n === chosen ? ' sel' : '') + (ok ? ' ok' : ' off') + '" data-n="' + n + '">' + n + '<small>' + note + '</small></div>';
    }).join('');
    document.querySelectorAll('.sn.ok').forEach(d => d.onclick = () => { chosen = d.dataset.n; drawMenu(); if (typeof drawHome === 'function') drawHome(); });
    if (chosen && typeof drawSkinPicker === 'function') setTimeout(() => drawSkinPicker(chosen), 0);
  }
  drawMenu();

  // ---------- Main menu (home) ----------
  // The live 3D world slowly turns behind the menu; the middle shows the characters you own, one at a time.
  let homePanel = null;
  const owned = () => ROSTER.filter(n => PLAYABLE.includes(n) && (isOpen(n) || (save.unlocked.length === 0 && STARTERS.includes(n))));
  function htoast(t) { $('htoast').textContent = t; $('htoast').style.opacity = 1; clearTimeout(htoast.t); htoast.t = setTimeout(() => $('htoast').style.opacity = 0, 1800); }
  function charPreview(n) {
    const set = spritesOf(n), def = FIGHTER_DEFS[n] || PLACEHOLDER_DEF, frames = ANIM.idle.n;
    const scale = Math.min(3, (innerHeight * 0.34) / def.cell[1]);
    const el = $('hchar');
    el.style.width = def.cell[0] * scale + 'px'; el.style.height = def.cell[1] * scale + 'px';
    el.style.background = 'url(' + set.idle + ') 0 0 / ' + (frames * 100) + '% 100% no-repeat';
    el.style.filter = isPlaceholder(n) ? 'drop-shadow(0 0 0 ' + metaOf(n).color + ') sepia(1) hue-rotate(-30deg) saturate(3)' : '';
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'hidle ' + (frames / 6) + 's steps(' + frames + ', jump-none) infinite';
  }
  function drawHome() {
    const list = owned(); if (!list.includes(chosen)) chosen = list[0];
    $('hname').textContent = chosen; charPreview(chosen);
    $('hdots').innerHTML = list.map(n => '<i class="' + (n === chosen ? 'on' : '') + '"></i>').join('');
    $('havatar').src = charPortrait(chosen);
    $('hshards').textContent = metaSafe().shards || 0; $('hgold').textContent = 0;
  }
  function cycle(d) { const list = owned(); const i = list.indexOf(chosen); chosen = list[(i + d + list.length) % list.length]; drawHome(); drawMenu(); }
  $('hprev').onclick = () => cycle(-1); $('hnext').onclick = () => cycle(1);
  function openPanel(which) { // the old menu screen is now two sub-pages: Play (map/difficulty/mode) and Characters
    homePanel = which; $('home').style.display = 'none'; $('menu').style.display = 'flex';
    const chars = which === 'chars';
    for (const id of ['menutitle', 'fighters', 'skinrow']) $(id).style.display = chars ? '' : 'none';
    document.querySelectorAll('#menu > div:not(#fighters):not(#skinrow):not(#menutitle), #labbtn').forEach(e => e.style.display = chars ? 'none' : '');
    $('menu').querySelector('h1').textContent = chars ? 'Characters' : 'Play';
    $('labbtn').style.display = 'none'; // the Lab has its own button on the home screen
  }
  function closePanel() { $('menu').style.display = 'none'; $('home').style.display = 'block'; homePanel = null; drawHome(); }
  $('mback').onclick = closePanel;
  $('hplay').onclick = () => openCsel('play');
  document.querySelectorAll('.hgrid button').forEach(b => b.onclick = () => {
    const h = b.dataset.h;
    if (h === 'chars') openCsel('chars');
    else if (h === 'lab' || h === 'ach') $('labbtn').onclick();
    else if (h === 'settings') $('pa-settings').onclick();
    else htoast((h === 'shop' ? 'Shop' : 'Codex') + ' is coming soon');
  });
  $('hevent').onclick = () => htoast('Events are coming soon');
  $('hmail').onclick = () => htoast('Mail is coming soon'); $('hcomm').onclick = () => htoast('Community links are coming soon');
  $('menu').style.display = 'none';
  // build the first map's world now so it shows behind the menu
  setTimeout(() => { try { drawHome(); } catch (e) {} }, 0); // redraw once saved data has loaded (Shards counter)
  setTimeout(() => { try { if (!inGame) applyZone(); } catch (e) { console.error('Map build failed', e); } }, 0); // after all setup code has run
  drawHome();
  $('devunlock').onclick = () => { save.unlocked = ROSTER.slice(); writeSave(); meta.mapsUnlocked = MAPS.length - 1; writeMeta(); drawMaps(); refreshQuest(); drawMenu(); };
  document.querySelectorAll('.modebtn').forEach(b => b.onclick = () => {
    if (!chosen) return;
    if (!save.unlocked.includes(chosen) && !isPlaceholder(chosen)) { save.unlocked.push(chosen); writeSave(); }
    loadCharacter(chosen); addSkillCards(); startStats(chosen); if (SKILLS.skill0) S.lv[SKILLS.skill0.id] = 1; /* start with your basic move, like PokeBonk */ if (SKILLS.skill3) S.lv[SKILLS.skill3.id] = 1; /* the ult is ready to charge from the start */ refreshQuest(); zone = 0; applyZone(); mode = b.dataset.mode; if (mode !== 'tower') placeEvents();
    if (mode === 'normal') placeAltar(); if (mode === 'tower') startTower(); if (mode === 'expedition') startExpedition(); setupHud(); inGame = true; $('menu').style.display = 'none'; $('home').style.display = 'none'; document.body.classList.remove('onmenu'); paused = false; clock.getDelta();
  });



  // ---------- Character select + map select (PokeBonk's League screen and Choose map screen) ----------
  // Base stats (HP, Attack, Defense, Sp. Attack, Sp. Defense, Speed). Krillion's are a proposal until approved.
  const STAT_NAMES = [['hp', 'HP'], ['atk', 'Attack'], ['def', 'Defense'], ['spa', 'Sp. Atk'], ['spd', 'Sp. Def'], ['spe', 'Speed']];
  const BASE_STATS = {
    'Krillion': { hp: 70, atk: 55, def: 60, spa: 85, spd: 65, spe: 90 },
    'Noctia': { hp: 65, atk: 60, def: 55, spa: 95, spd: 70, spe: 85 },
    'Character 1': { hp: 65, atk: 70, def: 55, spa: 90, spd: 70, spe: 80 },
    'Character 2': { hp: 80, atk: 95, def: 70, spa: 45, spd: 60, spe: 75 },
    'Character 3': { hp: 75, atk: 85, def: 75, spa: 60, spd: 70, spe: 65 },
  };
  const statsOf = n => BASE_STATS[n] || { hp: 70, atk: 70, def: 70, spa: 70, spd: 70, spe: 70 };
  const portraitOf = charPortrait;
  const MAP_TAGS = { desert: [['Desert', '#e0a040'], ['Ruins', '#b07850'], ['Sand', '#d8c070']], ocean: [['Water', '#3fa0e8'], ['Beach', '#e8d08a'], ['Reef', '#3fd0b0']], city: [['Urban', '#8a8fa8'], ['Ruins', '#b07850'], ['Night', '#6a5acd']] };
  let selFrom = 'play', csTab = 'sum', csFilter = 'all', csView = null, runMode = 'normal';
  const scrOpen = id => $(id).style.display === 'block';
  function hideScreens() { $('csel').style.display = 'none'; $('msel').style.display = 'none'; clearWalkers(); }
  function openCsel(from) {
    selFrom = from; csView = chosen; hideScreens(); $('home').style.display = 'none'; $('menu').style.display = 'none';
    $('csel').style.display = 'block'; $('cs-go').firstChild.textContent = from === 'play' ? 'Choose! ' : 'Select ';
    drawCsel();
  }
  function backHome() { hideScreens(); $('home').style.display = 'block'; drawHome(); try { applyZone(); } catch (e) {} }
  function drawCsel() {
    if ($('skinrow').parentElement.id === 'cs-skins') { $('skinrow').style.display = 'none'; $('menu').appendChild($('skinrow')); }
    const n = csView, m = metaOf(n), st = statsOf(n), sk = skillsOf(n), ownedList = owned(), isOwned = ownedList.includes(n);
    $('cs-card').style.setProperty('--cc', m.color);
    $('cs-count').textContent = ownedList.length + '/' + ROSTER.length + ' owned';
    $('cs-sub').innerHTML = '#' + String(ROSTER.indexOf(n) + 1).padStart(3, '0') + ' &middot; <span class="chip">' + (isPlaceholder(n) ? 'Placeholder' : 'Original') + '</span>';
    $('cs-name').textContent = n;
    $('cs-tags').innerHTML = '<span class="chip" style="background:' + TYPE_COLORS[charType(n)] + ';color:#111">' + charType(n) + '</span>' + (charType(n) !== 'Normal' ? '<span class="chip" style="background:rgba(0,0,0,.25)">Strong vs ' + (TYPE_STRONG[charType(n)].join(', ') || '-') + '</span>' : '');
    // Maturity: like PokeBonk, characters without forms still grow a step at Lv24 and Lv44 (+12% damage and HP)
    const p = portraitOf(n);
    $('cs-evol').textContent = 'Grows during a run (Maturity)';
    $('cs-evo').innerHTML = '<img src="' + p + '"><span>&rsaquo;<br>Lv 24</span><img src="' + p + '" style="border-color:#ff9b40"><span>&rsaquo;<br>Lv 44</span><img src="' + p + '" style="border-color:#ff5ce0">';
    previewSprite(n, $('cs-char'), innerHeight * 0.3);
    drawRadar(st, m.color);
    document.querySelectorAll('#cs-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === csTab));
    $('cs-tabs').querySelector('[data-t=skins]').style.display = (typeof SKINS !== 'undefined' && SKINS[n]) ? '' : 'none';
    const body = $('cs-body'); body.classList.remove('wardrobe');
    if (csTab === 'sum') {
      body.innerHTML = '<div class="cs-box"><small>Passive</small><h4>' + (sk.passive ? sk.passive.name : 'None yet') + '</h4><p>' + (sk.passive ? sk.passive.desc : 'This character has no passive yet.') + '</p></div>'
        + '<div class="cs-box"><small>Ultimate (R key)</small><h4>' + (sk.skill3 ? sk.skill3.name : '-') + '</h4><p>' + (sk.skill3 ? sk.skill3.desc.replace(/^ULTIMATE: (.)/, (a, c) => c.toUpperCase()) : '') + '</p></div>'
        + '<div class="cs-box cs-wide"><small>Starting move (auto-casts)</small><h4>' + (sk.skill0 ? sk.skill0.name : '-') + '</h4><p>' + (sk.skill0 ? sk.skill0.desc : '') + '</p></div>';
    } else if (csTab === 'moves') {
      body.innerHTML = MOVE_KEYS.filter(k => sk[k]).map(k => '<div class="cs-box">' + (typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[sk[k].id] ? '<img class="csi" src="' + SKILL_ICONS[sk[k].id] + '">' : '') + '<small>' + (sk[k].ult ? 'Ultimate' : 'Move') + ' &middot; ' + sk[k].key + ' &middot; max Lv ' + sk[k].max + '</small><h4>' + sk[k].name + '</h4><p>' + sk[k].desc.replace(/^ULTIMATE: (.)/, (a, c) => c.toUpperCase()) + '</p></div>').join('');
    } else if (csTab === 'stats') {
      const tot = STAT_NAMES.reduce((a, [k]) => a + st[k], 0);
      body.innerHTML = '<div class="cs-box cs-wide">' + STAT_NAMES.map(([k, l]) => '<div class="cs-stat"><span>' + l + '</span><b>' + st[k] + '</b><div><i style="width:' + Math.min(100, st[k] / 1.5) + '%;background:' + (st[k] >= 85 ? '#7bff8a' : st[k] >= 65 ? '#ffd23f' : '#ff8a5c') + '"></i></div></div>').join('')
        + '<div class="cs-stat"><span>Total</span><b>' + tot + '</b><div></div></div></div>';
    } else {
      const A = ALL_SETS(), list = (typeof SKINS !== 'undefined' && SKINS[n]) || [];
      body.classList.add('wardrobe');
      body.innerHTML = list.map(sk => { const own = ownsSkin(n, sk), on = skinOf(n).id === sk.id, set = A[n + '__' + sk.id] || A[n] || PLACEHOLDER_SPRITES;
        return '<div class="wd' + (on ? ' on' : '') + (own ? '' : ' lk') + '" style="--rc:' + RARCOL[sk.rarity] + '"><div class="wdp" style="background-image:url(' + set.idle + ');background-size:' + (ANIM.idle.n * 300) + 'px 105px;background-position:-75px -4px"></div>'
          + '<b>' + sk.name + '</b><small>' + sk.rarity + '</small>'
          + (on ? '<button disabled>Equipped</button>' : own ? '<button data-eq="' + sk.id + '">Equip</button>' : '<button data-buy="' + sk.id + '">' + sk.price + ' Shards</button>' + (sk.goal ? '<em>or: ' + sk.goal + '</em>' : '')) + '</div>'; }).join('') || '<div class="cs-box cs-wide"><p>No skins for this character yet.</p></div>';
      body.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { meta.skinSel = meta.skinSel || {}; meta.skinSel[n] = b.dataset.eq; writeMeta(); drawCsel(); drawHome(); });
      body.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const sk = list.find(x => x.id === b.dataset.buy);
        if (meta.shards < sk.price) { b.textContent = 'Need ' + sk.price + ' Shards'; return; } meta.shards -= sk.price; (meta.skins[n] = meta.skins[n] || []).push(sk.id); writeMeta(); drawCsel(); drawHome(); });
    }
    // roster grid
    const list = ROSTER.filter(x => csFilter === 'all' || ownedList.includes(x));
    $('cs-grid').innerHTML = list.map(x => { const o = ownedList.includes(x); return '<div class="cst' + (o ? ' own' : ' lock') + (x === n ? ' sel' : '') + '" data-n="' + x + '" style="--c:' + metaOf(x).color + '">' + (o ? '' : '<span class="lk">&#128274;</span>') + '<img src="' + portraitOf(x) + '"><b>' + (o ? x : '???') + '</b></div>'; }).join('');
    document.querySelectorAll('.cst').forEach(d => {
      d.onclick = () => { csView = d.dataset.n; drawCsel(); };
      d.onmouseenter = () => { const x = d.dataset.n; if (ownedList.includes(x)) return; const q = QUESTS.find(q => q.fighter === x); const tip = $('cs-tip');
        tip.innerHTML = '<b>???</b><br>' + (q ? 'Unlock: finish ' + x + "'s quest (" + questStep(q) + '/' + q.steps.length + ')<br><small>' + q.steps[Math.min(questStep(q), q.steps.length - 1)].text + '</small>' : 'Coming soon');
        tip.style.display = 'block'; tip.style.left = Math.min(d.offsetLeft, $('cs-list').clientWidth - 250) + 'px'; tip.style.top = (d.offsetTop + d.offsetHeight + 60) + 'px'; };
      d.onmouseleave = () => $('cs-tip').style.display = 'none';
    });
    document.querySelectorAll('#cs-filt [data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === csFilter));
    $('cs-prog').querySelector('i').style.width = (ownedList.length / ROSTER.length * 100) + '%'; $('cs-prog').querySelector('b').textContent = ownedList.length + '/' + ROSTER.length;
    $('cs-go').disabled = !isOwned;
  }
  function previewSprite(n, el, h) {
    const set = spritesOf(n), def = FIGHTER_DEFS[n] || PLACEHOLDER_DEF, frames = ANIM.idle.n;
    const scale = Math.min(3, h / def.cell[1]);
    el.style.width = def.cell[0] * scale + 'px'; el.style.height = def.cell[1] * scale + 'px';
    el.style.background = 'url(' + set.idle + ') 0 0 / ' + (frames * 100) + '% 100% no-repeat';
    el.style.filter = isPlaceholder(n) ? 'sepia(1) hue-rotate(-30deg) saturate(3)' : '';
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'hidle ' + (frames / 6) + 's steps(' + frames + ', jump-none) infinite';
  }
  function drawRadar(st, color) {
    const c = $('cs-rc'), x = c.getContext('2d'), W = c.width, H = c.height, cx = W / 2, cy = H / 2 + 4, R = 88;
    x.clearRect(0, 0, W, H);
    const pt = (i, r) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    const order = ['hp', 'atk', 'def', 'spe', 'spd', 'spa'], labels = { hp: 'HP', atk: 'Attack', def: 'Defense', spe: 'Speed', spd: 'Sp. Def', spa: 'Sp. Atk' };
    for (const f of [1, 0.66, 0.33]) { x.beginPath(); for (let i = 0; i < 6; i++) { const [px, py] = pt(i, R * f); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); x.fillStyle = f === 1 ? 'rgba(0,0,0,.25)' : 'rgba(0,0,0,.12)'; x.fill(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.5; x.stroke(); }
    x.beginPath(); order.forEach((k, i) => { const [px, py] = pt(i, R * Math.min(1, st[k] / 120)); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath();
    x.fillStyle = 'rgba(255,210,63,.75)'; x.fill(); x.strokeStyle = '#fff3b0'; x.lineWidth = 2.5; x.stroke();
    x.fillStyle = '#fff'; x.font = 'bold 12px Trebuchet MS,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    order.forEach((k, i) => { const [px, py] = pt(i, R + 26); x.fillText(labels[k] + ' ' + st[k], px, py); });
  }
  document.querySelectorAll('#cs-tabs button').forEach(b => b.onclick = () => { csTab = b.dataset.t; drawCsel(); });
  document.querySelectorAll('#cs-filt [data-f]').forEach(b => b.onclick = () => { csFilter = b.dataset.f; drawCsel(); });
  $('cs-rand').onclick = () => { const o = owned(); csView = o[Math.floor(Math.random() * o.length)]; drawCsel(); };
  $('cs-go').onclick = () => {
    if (!owned().includes(csView)) return;
    chosen = csView; drawMenu(); drawHome();
    if (selFrom === 'play') openMsel(); else backHome();
  };
  $('csel').querySelector('.sback').onclick = backHome;
  // ----- Choose map: live view of the map with its enemies walking around -----
  function openMsel() { hideScreens(); $('msel').style.display = 'block'; previewMap(Math.min(mapIdx, meta.mapsUnlocked)); }
  function previewMap(i) {
    mapIdx = i; MAP = MAPS[i]; zone = 0;
    try { applyZone(); } catch (e) { console.error('Map preview failed', e); }
    spawnWalkers(); drawMsel();
  }
  function drawMsel() {
    const m = metaOf(chosen);
    $('ms-tabs').innerHTML = MAPS.map((mp, i) => { const lock = i > meta.mapsUnlocked; const th = WTHEME[mp.id] || WTHEME.desert;
      return '<div class="mst' + (i === mapIdx ? ' sel' : '') + (lock ? ' lock' : '') + '" data-i="' + i + '"' + (lock ? ' title="Clear ' + MAPS[i - 1].name + ' to unlock"' : '') + '><img src="' + TERRAIN_SPRITES[th.mtn] + '"><b>' + mp.name + '</b>' + (lock ? '<span class="lk">&#128274;</span>' : '') + '</div>'; }).join('');
    document.querySelectorAll('.mst').forEach(d => d.onclick = () => { const i = +d.dataset.i; if (i <= meta.mapsUnlocked && i !== mapIdx) previewMap(i); });
    $('ms-name').textContent = MAP.name; $('ms-pmap').textContent = MAP.name;
    $('ms-tags').innerHTML = (MAP_TAGS[MAP.id] || []).map(([t, c]) => '<span class="chip" style="background:' + c + '">' + t + '</span>').join('');
    $('ms-yimg').src = portraitOf(chosen); $('ms-yimg').style.setProperty('--cc', m.color); $('ms-yname').textContent = chosen; $('ms-ytag').textContent = charType(chosen); $('ms-ytag').style.background = TYPE_COLORS[charType(chosen)]; $('ms-ytag').style.color = '#111';
    const icon = (src, n, fw, fh, ox, oy) => 'background-image:url(' + src + ');background-size:' + (n * fw) + 'px ' + fh + 'px;background-position:' + ox + 'px ' + oy + 'px';
    const zs = MAP.zones.filter(z => !z.shrine), shrine = MAP.zones.find(z => z.shrine);
    const tchip = t => '<em class="tch" style="background:' + TYPE_COLORS[t] + '">' + t + '</em>';
    $('ms-zones').innerHTML = zs.map((z, k) => '<div class="msz"><small>ZONE ' + (k + 1) + ' &middot; ' + z.name + '</small><p>' + zoneTypes(MAP, k).map(tchip).join('') + '</p><div>' + (GUARDIANS[MAP.id] || GUARDIANS.desert)[k].map(gd => '<span title="' + gd.name + ' (' + gd.type + ')" style="' + icon(ENEMY_SPRITES.idle, EANIM.idle.n, 132, 66, -44, -20) + ';border-color:' + TYPE_COLORS[gd.type] + '"></span>').join('') + '</div><ul>' + (GUARDIANS[MAP.id] || GUARDIANS.desert)[k].map(gd => '<li>' + gd.name + '</li>').join('') + '</ul></div><i>&rsaquo;</i>').join('')
      + '<div class="msz shrine"><small>' + (shrine ? shrine.name.toUpperCase() : 'SHRINE') + ' &middot; ' + MAP.boss + '</small><p>' + tchip((MAP_TYPES[MAP.id] || MAP_TYPES.desert).boss) + '</p><div><span style="' + icon(BOSS_SPRITES.idle, BANIM.idle.n, 80, 63, -18, -14) + '"></span></div></div>';
    document.querySelectorAll('#ms-modes button').forEach(b => b.classList.toggle('on', b.dataset.m === runMode));
    $('ms-diffs').innerHTML = DIFFS.map((d, i) => { const lock = i > meta.diffUnlocked; return '<button data-d="' + i + '"' + (i === diff ? ' class="on"' : '') + (lock ? ' disabled' : '') + '><span>' + (lock ? '&#128274; ' : '') + d.name + '</span><small>x' + d.shards + ' Shards' + (i ? ' &middot; enemies +' + Math.round((d.hp - 1) * 100) + '% HP' : '') + '</small></button>'; }).join('');
    document.querySelectorAll('#ms-diffs button').forEach(b => b.onclick = () => { diff = +b.dataset.d; drawDiffs(); drawMsel(); });
  }
  document.querySelectorAll('#ms-modes button').forEach(b => b.onclick = () => { runMode = b.dataset.m; drawMsel(); });
  $('ms-change').onclick = () => openCsel('play');
  $('msel').querySelector('.sback').onclick = () => openCsel('play');
  $('ms-start').onclick = () => { hideScreens(); document.querySelector('.modebtn[data-mode=' + runMode + ']').onclick(); };
  // Menu walkers: the map's enemies wandering around the live preview (no fighting).
  const walkers = [];
  function clearWalkers() { for (const w of walkers) scene.remove(w.m); walkers.length = 0; }
  function spawnWalkers() {
    clearWalkers();
    const cx = player.pos.x, cz = player.pos.z;
    for (let k = 0; k < 16; k++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 13, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (blockedAt(x, z)) continue;
      // the map's own enemies (their real art when it exists, else the tinted placeholder)
      const list = (SPECIES[MAP.id] || []).concat(k === 0 ? [].concat(...(GUARDIANS[MAP.id] || [])) : []), spc = list.length ? list[Math.floor(Math.random() * list.length)] : null;
      const st = spc && speciesTex(spc.id);
      const alpha = k === 0, t = (st ? st.run : etex.run).clone(); t.needsUpdate = true;
      const pm = new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
      if (!st && spc) pm.color.setRGB(spc.tint[0], spc.tint[1], spc.tint[2]); else if (!st && MAP.tint) pm.color.setRGB(MAP.tint[0], MAP.tint[1], MAP.tint[2]);
      const s = alpha ? 1.6 : 1;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(256 * EPX * s, 128 * EPX * s), pm);
      scene.add(m);
      walkers.push({ m, t, x, z, h: 128 * EPX * s / 2, tx: x, tz: z, wait: Math.random() * 2, f: Math.random() * 6, right: false, sp: 1.2 + Math.random() * 0.8 });
    }
  }
  function updateWalkers(dt) {
    if (!walkers.length) return;
    const n = EANIM.run.n;
    for (const w of walkers) {
      const dx = w.tx - w.x, dz = w.tz - w.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { w.wait -= dt; if (w.wait <= 0) { const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 6; const nx = w.x + Math.cos(a) * r, nz = w.z + Math.sin(a) * r;
        if (!blockedAt(nx, nz) && Math.hypot(nx - player.pos.x, nz - player.pos.z) < 18) { w.tx = nx; w.tz = nz; } w.wait = 0.5 + Math.random() * 2.5; } }
      else { const st = Math.min(d, w.sp * dt); w.x += dx / d * st; w.z += dz / d * st; w.f += dt * EANIM.run.fps;
        // face right when moving right on screen
        const sx = dx * Math.cos(camYaw) - dz * Math.sin(camYaw); w.right = sx > 0; }
      const f = d < 0.3 ? 0 : Math.floor(w.f) % n;
      w.t.repeat.set((w.right ? -1 : 1) / n, 1); w.t.offset.set(w.right ? (f + 1) / n : f / n, 0);
      w.m.position.set(w.x, groundY(w.x, w.z) + w.h, w.z); w.m.rotation.y = camYaw;
    }
  }
  addEventListener('keydown', e => {
    if (inGame) return;
    if (scrOpen('csel')) { if (e.code === 'Escape') $('csel').querySelector('.sback').onclick(); else if (e.code === 'Enter') $('cs-go').onclick(); }
    else if (scrOpen('msel')) { if (e.code === 'Escape') $('msel').querySelector('.sback').onclick(); else if (e.code === 'Enter') $('ms-start').onclick(); }
  });


  // ---------- PokeBonk-style world: rolling terrain with plateaus and cliffs, tiled pixel textures by slope,
  // billboard pixel foliage, distant mountains, sky and haze. All drawn procedurally (original placeholders). ----------
  const WTHEME = {
    desert: { kind: 'hills', top: 'sand', cliff: 'sandstone_cliff', mtn: 'mtn_desert', sky: 0xf0d4a4, water: 0.0, waterLevel: -9, terr: 2.4,
      big: [['d_palm', 4.6, 0.5], ['d_palm2', 3.8, 0.5], ['d_cactus', 3.0, 0.45], ['d_cactus2', 1.3, 0.55]], small: [['d_deadbush', 1.6, 0], ['d_flowerbush', 1.4, 0]], deco: [['d_tuft', 0.9], ['d_tuft', 0.9], ['d_reeds', 1.2]],
      props: ['pillar', 'pillar', 'brokenPillar', 'arch', 'wall', 'wall', 'boulder', 'pots', 'brazier'] },
    ocean: { kind: 'ocean', top: 'beach', cliff: 'rock_cliff', mtn: 'mtn_ocean', sky: 0xa6d8f0, waterLevel: 0, terr: 2.0,
      big: [['o_palm', 4.6, 0.5], ['o_palm2', 4.2, 0.5], ['o_sapling', 2.0, 0.4]], small: [['o_bigleaf', 1.5, 0], ['o_hibiscus', 1.5, 0], ['o_fern', 1.3, 0]], deco: [['o_grass', 1.1], ['o_reeds', 1.3], ['o_fern', 0.8]],
      props: ['boulder', 'boulder', 'rockPile', 'coral', 'dockPost', 'rowboat', 'driftwood', 'crate'] },
    city: { kind: 'city', top: 'asphalt', cliff: 'concrete_cliff', mtn: 'mtn_city', sky: 0xa0a4b8, waterLevel: -9, terr: 2.2,
      big: [['c_tree', 4.2, 0.55], ['c_deadtree', 4.0, 0.4], ['c_post', 2.2, 0.35]], small: [['c_weedbush', 1.6, 0], ['c_drybush', 1.3, 0], ['c_sapling', 1.6, 0]], deco: [['c_grass', 1.0], ['c_weeds', 1.3], ['c_grass', 0.8]],
      props: ['streetLamp', 'trafficLight', 'car', 'car', 'vending', 'rubble', 'barrier', 'pole', 'cones'] },
  };
  const tilesTex = {}, spriteTex = {};
  const texOf = (src, store, key, repeat) => {
    if (!store[key]) { const t = loader.load(src); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } store[key] = t; }
    return store[key];
  };
  let worldGroup = null, TN = 0, HG = null, WATER = -9, solids = [], solidRects = [], worldTheme = null;
  // value noise
  function makeNoise(seed) {
    const P = new Uint8Array(512); let s = seed * 9301 + 49297;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 256; i++) P[i] = i; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const g = (x, y) => P[(P[x & 255] + y) & 511] / 255;
    const sm = t => t * t * (3 - 2 * t);
    return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
      const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1); return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf; };
  }
  function groundY(x, z) {
    if (!HG) return 0;
    const fx = (x + ARENA) / (ARENA * 2) * TN, fz = (z + ARENA) / (ARENA * 2) * TN;
    const i = Math.max(0, Math.min(TN - 1, Math.floor(fz))), j = Math.max(0, Math.min(TN - 1, Math.floor(fx)));
    const tx = Math.min(1, Math.max(0, fx - j)), tz = Math.min(1, Math.max(0, fz - i)), V = TN + 1;
    const h = (a, b) => HG[a * V + b];
    return (h(i, j) * (1 - tx) + h(i, j + 1) * tx) * (1 - tz) + (h(i + 1, j) * (1 - tx) + h(i + 1, j + 1) * tx) * tz;
  }
  // can something standing at altitude `alt` move from (px,pz) to (x,z)? steep rises are cliffs; water and solid props block
  const CLIMB = 1.6; // max rise per unit moved
  function stepBlocked(px, pz, x, z, alt) {
    if (Math.abs(x) > ARENA - 2 || Math.abs(z) > ARENA - 2) return true;
    const g = groundY(x, z);
    if (g < WATER - 0.8) return true; // deep water; shallow water can be waded through
    for (const r of solidRects) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true;
    for (const s of solids) if (Math.hypot(s[0] - x, s[1] - z) < s[2]) return true;
    const d = Math.hypot(x - px, z - pz) + 1e-4;
    return g - alt > CLIMB * d + 0.03;
  }
  function slopeAt(x, z) { const e = 0.6; return Math.max(Math.abs(groundY(x + e, z) - groundY(x - e, z)), Math.abs(groundY(x, z + e) - groundY(x, z - e))) / (2 * e); }
  function buildWorld(theme, seed, shrine) {
    if (worldGroup) { scene.remove(worldGroup); worldGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    worldGroup = new THREE.Group(); scene.add(worldGroup); worldTheme = theme; swayMats.length = 0;
    ARENA = shrine ? 60 : 140; /* PokeBonk-sized maps */ TN = Math.round(ARENA * 2 / 1.25); const V = TN + 1, cell = ARENA * 2 / TN;
    const n1 = makeNoise(seed), n2 = makeNoise(seed + 7), n3 = makeNoise(seed + 13), n4 = makeNoise(seed + 21), n5 = makeNoise(seed + 29);
    HG = new Float32Array(V * V);
    for (let i = 0; i < V; i++) for (let j = 0; j < V; j++) {
      const x = -ARENA + j * cell, z = -ARENA + i * cell;
      let h;
      const e = Math.max(Math.abs(x), Math.abs(z)) / ARENA;
      if (theme.kind === 'city') {
        h = 0; // completely flat streets; buildings are separate 3D models
      } else if (theme.kind === 'ocean') {
        // mostly flat: open shallow sea you can wade through, lakes, and low sand bars just above the water
        const r = Math.hypot(x, z) / ARENA;
        // thin winding sand bars (they loop around lagoons) plus a few small islands; everything else is shallow water
        const bar = 1 - Math.abs(2 * n4(x * 0.035, z * 0.035) - 1);
        const isl = n1(x * 0.04, z * 0.04) * 0.7 + n2(x * 0.09, z * 0.09) * 0.3;
        const v = shrine ? (r < 0.5 ? 1 : (r < 0.56 ? (0.56 - r) / 0.06 : 0)) : Math.max((bar - 0.86) / 0.06, (isl - 0.68) / 0.06);
        const t = Math.min(1, Math.max(0, v));
        h = -0.45 + t * 0.8 + n3(x * 0.2, z * 0.2) * 0.06;
        const c = Math.hypot(x, z - ARENA * 0.6); if (c < 8) h = Math.max(h, 0.3 * (1 - c / 8) + h * (c / 8)); // start on a sand bar
        if (e > 0.88) h -= (e - 0.88) * 30; // deep water at the edge of the world
      } else if (shrine) { // flat round arena on a raised plateau, ringed by cliffs
        const r = Math.hypot(x, z) / ARENA; h = r < 0.62 ? 0 : 3 + (r - 0.62) * 14 + n1(x * 0.1, z * 0.1) * 2;
      } else {
        const base = n1(x * 0.03, z * 0.03) * 0.6 + n2(x * 0.07, z * 0.07) * 0.4;
        // winding ridges like PokeBonk's, with gaps so every area stays reachable
        const gap = Math.min(1, Math.max(0, (n5(x * 0.05, z * 0.05) - 0.3) / 0.15));
        const ridge = (1 - Math.abs(2 * n4(x * 0.045, z * 0.045) - 1)) * gap;
        const v = base * 0.6 + Math.max(0, ridge - 0.72) * 2.2;
        // terraces: flat plateaus with steep steps between them (the cliffs)
        const lv = v * 3.2, k = Math.floor(lv), f = lv - k;
        h = (k + Math.min(1, Math.max(0, (f - 0.7) / 0.3))) * theme.terr + n3(x * 0.3, z * 0.3) * 0.2;
        h -= 1.0 * theme.terr; // middle level near 0
        // keep the start area gentle, raise the world edge into a wall of cliffs
        const c = Math.hypot(x, z - ARENA * 0.6); if (c < 10) h *= c / 10;
        if (e > 0.86) h += (e - 0.86) * 60;
      }
      HG[i * V + j] = h;
    }
    WATER = theme.waterLevel;
    // terrain mesh
    const pos = new Float32Array(V * V * 3), idx = [];
    for (let i = 0; i < V; i++) for (let j = 0; j < V; j++) { const k = i * V + j; pos[k * 3] = -ARENA + j * cell; pos[k * 3 + 1] = HG[k]; pos[k * 3 + 2] = -ARENA + i * cell; }
    for (let i = 0; i < TN; i++) for (let j = 0; j < TN; j++) { const a = i * V + j, b = a + 1, d = a + V, e = d + 1; idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const skyCol = new THREE.Color(theme.sky);
    const mat = new THREE.ShaderMaterial({
      uniforms: { topTex: { value: texOf(TERRAIN_TILES[theme.top], tilesTex, theme.top, true) }, cliffTex: { value: texOf(TERRAIN_TILES[theme.cliff], tilesTex, theme.cliff, true) },
        fogCol: { value: skyCol }, camPos: { value: camera.position } },
      vertexShader: 'varying vec3 vP; varying vec3 vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D topTex; uniform sampler2D cliffTex; uniform vec3 fogCol; uniform vec3 camPos; varying vec3 vP; varying vec3 vN;
        void main(){ vec3 n = normalize(vN);
          vec3 top = texture2D(topTex, vP.xz / 5.0).rgb;
          vec3 cx = texture2D(cliffTex, vec2(vP.z, vP.y) / 4.0).rgb, cz = texture2D(cliffTex, vec2(vP.x, vP.y) / 4.0).rgb;
          vec3 cliff = mix(cz, cx, smoothstep(0.3, 0.7, abs(n.x) / (abs(n.x) + abs(n.z) + 0.001)));
          float s = smoothstep(0.82, 0.62, n.y);
          vec3 c = mix(top, cliff, s);
          float light = 0.72 + 0.38 * max(dot(n, normalize(vec3(0.4, 0.9, 0.3))), 0.0);
          c *= light;
          float d = length(vP - camPos); c = mix(c, fogCol, smoothstep(${(ARENA * 0.9).toFixed(1)}, ${(ARENA * 2.6).toFixed(1)}, d) * 0.85);
          gl_FragColor = vec4(c, 1.0); }`,
    });
    worldGroup.add(new THREE.Mesh(g, mat));
    // water
    if (WATER > -5) {
      const wt = texOf(TERRAIN_TILES.water, tilesTex, 'water', true); wt.repeat.set(ARENA / 2, ARENA / 2);
      const w = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 4, ARENA * 4), new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0.72, depthWrite: false }));
      w.rotation.x = -Math.PI / 2; w.position.y = WATER + 0.02; worldGroup.add(w);
    }
    // sky + distant mountains ring
    scene.background = skyCol; if (renderer.setClearColor) renderer.setClearColor(skyCol);
    scene.fog = new THREE.Fog(skyCol, ARENA * 0.9, ARENA * 2.6); // soft haze in the sky colour, far away (no dark edges)
    const mt = texOf(TERRAIN_SPRITES[theme.mtn], spriteTex, theme.mtn, true); mt.repeat.set(4, 1);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(ARENA * 1.7, ARENA * 1.7, ARENA * 0.55, 64, 1, true), new THREE.MeshBasicMaterial({ fog: false, map: mt, transparent: true, side: THREE.BackSide, alphaTest: 0.5 }));
    ring.position.y = ARENA * 0.17; worldGroup.add(ring);
    // foliage and props: billboards batched per sprite (one draw call each)
    solids = []; solidRects = [];
    const rnd = makeNoise(seed + 99); let rs = seed * 7 + 1; const rr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
    const place = (list, count, collide) => {
      const groups = {};
      for (let k = 0; k < count; k++) {
        const x = (rr() - 0.5) * (ARENA * 2 - 10), z = (rr() - 0.5) * (ARENA * 2 - 10);
        if (Math.hypot(x, z - ARENA * 0.6) < 7) continue; // keep the start clear
        if (shrine && Math.hypot(x, z) < ARENA * 0.6) continue;
        const gy = groundY(x, z); if (gy < WATER + 0.1 || slopeAt(x, z) > 0.5) continue;
        if (solidRects.some(r => x > r[0] - 1 && x < r[2] + 1 && z > r[1] - 1 && z < r[3] + 1)) continue;
        if (collide && rnd(x * 0.05, z * 0.05) < 0.35) continue; // clusters
        const it = list[Math.floor(rr() * list.length)]; (groups[it[0]] = groups[it[0]] || []).push([x, gy, z, it[1] * (0.85 + rr() * 0.3)]);
        if (collide && it[2]) solids.push([x, z, it[2]]);
      }
      for (const key in groups) worldGroup.add(billboards(key, groups[key]));
    };
    // how many standing sprites each world gets (trees/palms, bushes, grass and flowers)
    const AF = (ARENA / 55) ** 2; // same density as before on a much bigger map
    place(theme.big, Math.round((shrine ? 10 : 45) * AF), true);
    place(theme.small, Math.round((shrine ? 8 : 30) * AF), true);
    place(theme.deco, Math.round((shrine ? 50 : 260) * AF), false);
    if (theme.kind === 'city') placeBuildings(theme, rr, shrine);
    placeProps3D(theme, Math.round((shrine ? 14 : (theme.kind === 'city' ? 40 : 55)) * AF * 0.7), rr, shrine);
  }

  // ---------- 3D prop models (built in code, textured with the map's pixel textures). AI-made GLB models can replace these later. ----------
  const swayMats = [];
  function propMats(theme) {
    const stoneTex = texOf(TERRAIN_TILES[theme.cliff], tilesTex, theme.cliff + '_prop', true);
    const L = (o) => new THREE.MeshLambertMaterial(Object.assign({ flatShading: true }, o));
    return { stone: L({ map: stoneTex }), stoneDk: L({ map: stoneTex, color: 0xb0a090 }), wood: L({ color: 0x8a5a34 }), woodDk: L({ color: 0x5e3c22 }), metal: L({ color: 0x55565e }),
      dark: L({ color: 0x2a2a30 }), red: L({ color: 0xa83a30 }), blue: L({ color: 0x3a5a8a }), glass: L({ color: 0x8fb4c8 }), fire: new THREE.MeshBasicMaterial({ color: 0xffa030 }),
      clay: L({ color: 0xb8683a }), coral: L({ color: 0xe8708a }), orange: L({ color: 0xe8702a }), white: L({ color: 0xe8e4da }), yellow: L({ color: 0xf0d040 }), rock: L({ map: stoneTex, color: 0xdddddd }) };
  }
  function mk(g, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (t, b, h, n = 8) => new THREE.CylinderGeometry(t, b, h, n);
  const PROP3D = {
    pillar: (g, M) => { mk(g, B(1.3, 0.4, 1.3), M.stoneDk, 0, 0.2, 0); mk(g, C(0.45, 0.5, 3.6, 10), M.stone, 0, 2.2, 0); mk(g, B(1.2, 0.35, 1.2), M.stoneDk, 0, 4.15, 0); return 0.7; },
    brokenPillar: (g, M) => { mk(g, B(1.3, 0.4, 1.3), M.stoneDk, 0, 0.2, 0); mk(g, C(0.45, 0.5, 1.8, 10), M.stone, 0, 1.3, 0, 0.1, 0, 0.08); mk(g, C(0.42, 0.42, 1.4, 10), M.stone, 1.1, 0.42, 0.3, 0, 0.5, Math.PI / 2); return 0.8; },
    arch: (g, M) => { mk(g, B(0.9, 3.4, 1.1), M.stone, -1.5, 1.7, 0); mk(g, B(0.9, 3.4, 1.1), M.stone, 1.5, 1.7, 0); mk(g, B(4, 0.8, 1.2), M.stoneDk, 0, 3.8, 0); return [[-1.5, 0, 0.7], [1.5, 0, 0.7]]; },
    wall: (g, M) => { const n = 4; for (let k = 0; k < n; k++) mk(g, B(1.1, 1 + Math.random() * 2, 0.9), k % 2 ? M.stone : M.stoneDk, -1.7 + k * 1.12, 0.9, 0); mk(g, B(0.6, 0.5, 0.6), M.stone, 0.6, 0.25, 0.9, 0, 0.6); return [[-1.1, 0, 0.9], [1.1, 0, 0.9]]; },
    boulder: (g, M) => { const m = mk(g, new THREE.IcosahedronGeometry(1.2, 0), M.rock, 0, 0.7, 0); m.scale.set(1.2, 0.8, 1); mk(g, new THREE.IcosahedronGeometry(0.5, 0), M.rock, 1.2, 0.3, 0.5); return 1.2; },
    rockPile: (g, M) => { for (let k = 0; k < 4; k++) mk(g, new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.3, 0), M.rock, Math.cos(k * 1.6) * 0.6, 0.3, Math.sin(k * 1.6) * 0.6); return 0.9; },
    pots: (g, M) => { for (const [x, z, s] of [[0, 0, 1], [0.6, 0.3, 0.8], [-0.5, 0.4, 0.7]]) { mk(g, C(0.25 * s, 0.4 * s, 0.9 * s, 8), M.clay, x, 0.45 * s, z); mk(g, C(0.18 * s, 0.25 * s, 0.2 * s, 8), M.clay, x, 0.95 * s, z); } return 0.7; },
    brazier: (g, M) => { mk(g, C(0.15, 0.25, 1.2, 6), M.metal, 0, 0.6, 0); mk(g, C(0.6, 0.35, 0.4, 8), M.metal, 0, 1.3, 0); mk(g, new THREE.ConeGeometry(0.4, 0.8, 6), M.fire, 0, 1.8, 0); return 0.5; },
    coral: (g, M) => { for (let k = 0; k < 5; k++) mk(g, new THREE.ConeGeometry(0.18, 1 + Math.random(), 5), M.coral, Math.cos(k) * 0.4, 0.6, Math.sin(k * 2) * 0.4, Math.random() * 0.4 - 0.2, 0, Math.random() * 0.4 - 0.2); return 0.6; },
    dockPost: (g, M) => { mk(g, C(0.22, 0.25, 2.2, 7), M.woodDk, 0, 1.1, 0); mk(g, C(0.24, 0.24, 0.15, 7), M.white, 0, 1.6, 0); return 0.4; },
    rowboat: (g, M) => { mk(g, B(2.6, 0.5, 1.1), M.wood, 0, 0.3, 0, 0, 0.4, 0.15); mk(g, B(2.2, 0.15, 0.9), M.woodDk, 0, 0.58, 0, 0, 0.4, 0.15); return [[-0.7, 0.3, 0.8], [0.7, -0.3, 0.8]]; },
    driftwood: (g, M) => { mk(g, C(0.25, 0.3, 2.8, 6), M.wood, 0, 0.3, 0, 0, Math.random() * 3, Math.PI / 2); return 0.8; },
    crate: (g, M) => { mk(g, B(1, 1, 1), M.wood, 0, 0.5, 0, 0, 0.3); mk(g, B(0.7, 0.7, 0.7), M.woodDk, 0.8, 0.35, 0.5, 0, 0.9); return 0.8; },
    streetLamp: (g, M) => { mk(g, C(0.1, 0.14, 4, 6), M.metal, 0, 2, 0, 0, 0, 0.12); mk(g, B(1, 0.12, 0.12), M.metal, 0.6, 3.9, 0); mk(g, B(0.4, 0.2, 0.3), M.yellow, 1.05, 3.8, 0); return 0.35; },
    trafficLight: (g, M) => { mk(g, C(0.1, 0.12, 3.4, 6), M.metal, 0, 1.7, 0, 0, 0, -0.2); const b = mk(g, B(0.4, 1.1, 0.4), M.dark, -0.38, 3.4, 0, 0, 0, -0.2); for (const [y, m] of [[0.3, M.red], [0, M.yellow], [-0.3, M.glass]]) mk(g, B(0.2, 0.2, 0.05), m, -0.4 + y * 0.2, 3.4 + y, 0.22, 0, 0, -0.2); return 0.35; },
    car: (g, M) => { const c = [M.red, M.blue, M.white, M.dark][Math.floor(Math.random() * 4)]; mk(g, B(2.4, 0.75, 1.2), c, 0, 0.6, 0); mk(g, B(1.3, 0.6, 1.05), M.glass, -0.1, 1.25, 0); for (const [a, b] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) mk(g, C(0.28, 0.28, 0.2, 8), M.dark, a, 0.28, b, Math.PI / 2); g.rotation.y = Math.random() * Math.PI; return [[-0.8, 0, 0.8], [0.8, 0, 0.8]]; },
    vending: (g, M) => { mk(g, B(1.1, 2, 0.8), M.blue, 0, 1, 0, 0, 0, 0.1); mk(g, B(0.7, 1.2, 0.05), M.glass, -0.05, 1.2, 0.42, 0, 0, 0.1); return 0.7; },
    rubble: (g, M) => { for (let k = 0; k < 6; k++) mk(g, B(0.5 + Math.random() * 0.6, 0.3 + Math.random() * 0.5, 0.5 + Math.random() * 0.6), M.stone, (Math.random() - 0.5) * 1.6, 0.25, (Math.random() - 0.5) * 1.6, 0, Math.random() * 3, Math.random() * 0.4); return 1.0; },
    barrier: (g, M) => { mk(g, B(2.2, 0.4, 0.7), M.stone, 0, 0.2, 0); mk(g, B(2.2, 0.7, 0.35), M.stone, 0, 0.75, 0); return [[-0.7, 0, 0.6], [0.7, 0, 0.6]]; },
    pole: (g, M) => { mk(g, C(0.16, 0.2, 5, 6), M.woodDk, 0, 0.3, 0, 0, Math.random() * 3, Math.PI / 2 - 0.15); return [[-1.5, 0, 0.5], [0, 0, 0.5], [1.5, 0, 0.5]]; },
    cones: (g, M) => { for (const [x, z] of [[0, 0], [0.6, 0.3], [-0.4, 0.5]]) { mk(g, new THREE.ConeGeometry(0.22, 0.7, 8), M.orange, x, 0.35, z); mk(g, C(0.16, 0.16, 0.08, 8), M.white, x, 0.4, z); } return 0.6; },
  };

  // City buildings: spread out on a loose grid so the streets stay wide open
  function placeBuildings(theme, rr, shrine) {
    const wallTex = texOf(TERRAIN_TILES[theme.cliff], tilesTex, theme.cliff, true);
    const roofM = new THREE.MeshLambertMaterial({ color: 0x4a4650, flatShading: true }), winM = new THREE.MeshBasicMaterial({ color: 0x1e2028 }), litM = new THREE.MeshBasicMaterial({ color: 0xe8c870 });
    const add = (x, z, w, d, h) => {
      const t = wallTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(w, d) / 4, h / 4);
      const g = new THREE.Group(); g.position.set(x, 0, z);
      mk(g, B(w, h, d), new THREE.MeshLambertMaterial({ map: t }), 0, h / 2, 0);
      mk(g, B(w + 0.3, 0.4, d + 0.3), roofM, 0, h + 0.2, 0);
      for (let y = 2; y < h - 1; y += 2.4) for (let k = -w / 2 + 1.2; k < w / 2 - 0.8; k += 1.8) { mk(g, B(0.8, 1, 0.06), Math.random() < 0.12 ? litM : winM, k, y, d / 2 + 0.03); mk(g, B(0.8, 1, 0.06), winM, k, y, -d / 2 - 0.03); }
      if (Math.random() < 0.5) for (let k = 0; k < 4; k++) mk(g, B(1 + Math.random() * 2, 0.5 + Math.random(), 1 + Math.random() * 2), roofM, (Math.random() - 0.5) * w * 0.8, h + 0.4, (Math.random() - 0.5) * d * 0.8, 0, Math.random() * 3); // rooftop rubble
      worldGroup.add(g); solidRects.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    };
    if (shrine) { for (let a = 0; a < 12; a++) { const r = ARENA * 0.72, x = Math.cos(a / 12 * 6.283) * r, z = Math.sin(a / 12 * 6.283) * r; add(x, z, 7, 7, 8 + rr() * 8); } return; }
    const step = 30;
    for (let gx = -ARENA + 14; gx < ARENA - 10; gx += step) for (let gz = -ARENA + 14; gz < ARENA - 10; gz += step) {
      if (rr() > 0.42) continue;
      const x = gx + (rr() - 0.5) * 6, z = gz + (rr() - 0.5) * 6;
      if (Math.hypot(x, z - ARENA * 0.6) < 14) continue;
      add(x, z, 6 + rr() * 5, 6 + rr() * 5, 5 + rr() * 9);
    }
    // a skyline of tall buildings just past the edge closes the city in
    for (let k = -ARENA; k <= ARENA; k += 24) for (const [x, z] of [[k, -ARENA - 4], [k, ARENA + 4], [-ARENA - 4, k], [ARENA + 4, k]]) add(x, z, 9, 9, 10 + rr() * 14);
  }
  function placeProps3D(theme, count, rr, shrine) {
    const M = propMats(theme);
    for (let k = 0; k < count; k++) {
      const x = (rr() - 0.5) * (ARENA * 2 - 12), z = (rr() - 0.5) * (ARENA * 2 - 12);
      if (Math.hypot(x, z - ARENA * 0.6) < 8) continue;
      if (shrine && Math.hypot(x, z) < ARENA * 0.55) continue;
      const gy = groundY(x, z); if (gy < WATER + 0.1 || slopeAt(x, z) > 0.35) continue;
      if (solids.some(s => Math.hypot(s[0] - x, s[1] - z) < 3) || solidRects.some(r => x > r[0] - 2 && x < r[2] + 2 && z > r[1] - 2 && z < r[3] + 2)) continue;
      const kind = theme.props[Math.floor(rr() * theme.props.length)];
      const g = new THREE.Group(); g.position.set(x, gy - 0.05, z);
      const col = PROP3D[kind](g, M);
      if (kind !== 'car') g.rotation.y = rr() * Math.PI * 2;
      worldGroup.add(g);
      // collision: a radius, or several circles along the model (rotated with it)
      if (typeof col === 'number') solids.push([x, z, col]);
      else { const cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y); for (const [a, b, r] of col) solids.push([x + a * cs + b * sn, z - a * sn + b * cs, r]); }
    }
  }

  // batched cylindrical billboards: every quad turns to face the camera around the Y axis in the vertex shader
  function billboards(key, items) {
    const tex = texOf(TERRAIN_SPRITES[key], spriteTex, key, false);
    const n = items.length, pos = new Float32Array(n * 12), cor = new Float32Array(n * 8), uv = new Float32Array(n * 8), idx = [];
    const img = tex.image, aspect = img && img.width ? img.width / img.height : 1;
    items.forEach(([x, y, z, h], k) => {
      const w = h * (spriteAspect[key] || aspect);
      for (let c = 0; c < 4; c++) { pos.set([x, y, z], k * 12 + c * 3); }
      cor.set([-w / 2, 0, w / 2, 0, w / 2, h, -w / 2, h], k * 8); uv.set([0, 0, 1, 0, 1, 1, 0, 1], k * 8);
      const b = k * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(cor, 2)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, fogCol: { value: new THREE.Color(worldTheme.sky) }, camPos: { value: camera.position }, time: { value: 0 }, sway: { value: SWAY[key] || 0 } }, transparent: false,
      vertexShader: `attribute vec2 corner; varying vec2 vUv; varying float vD; uniform vec3 camPos; uniform float time; uniform float sway;
        void main(){ vUv = uv; vec3 toCam = camPos - position; toCam.y = 0.0; vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
          float bend = sway * corner.y * corner.y * (sin(time * 1.7 + position.x * 0.37 + position.z * 0.23) + 0.35 * sin(time * 3.1 + position.z));
          vec3 p = position + right * (corner.x + bend) + vec3(0.0, corner.y, 0.0); vD = length(p - camPos); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogCol; varying vec2 vUv; varying float vD;
        void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; gl_FragColor = vec4(mix(c.rgb, fogCol, smoothstep(${(ARENA * 0.9).toFixed(1)}, ${(ARENA * 2.6).toFixed(1)}, vD) * 0.85), 1.0); }`,
    }));
    m.frustumCulled = false; swayMats.push(m.material); return m;
  }
  // how much each sprite sways in the wind (tops move, bases stay planted); 0 = still
  const SWAY = { c_tree: 0.025, c_deadtree: 0.012, c_post: 0, c_weedbush: 0.06, c_drybush: 0.06, c_sapling: 0.07, c_grass: 0.16, c_weeds: 0.14, o_palm: 0.03, o_palm2: 0.035, o_sapling: 0.06, o_bigleaf: 0.06, o_hibiscus: 0.05, o_fern: 0.08, o_grass: 0.16, o_reeds: 0.14, d_palm: 0.03, d_palm2: 0.035, d_cactus: 0.004, d_cactus2: 0, d_deadbush: 0.05, d_flowerbush: 0.06, d_tuft: 0.16, d_reeds: 0.14, tree: 0.025, tree2: 0.025, pinktree: 0.025, palm: 0.03, deadtree: 0.012, bush: 0.06, bush_dry: 0.06, tuft: 0.18, tuft_dry: 0.18, flower_r: 0.2, flower_y: 0.2, flower_p: 0.2, flower_b: 0.2, cactus: 0.004, mushroom: 0 };
  const spriteAspect = { c_tree: 79 / 102, c_deadtree: 74 / 100, c_weedbush: 83 / 86, c_weeds: 69 / 97, c_grass: 75 / 88, c_post: 43 / 91, c_sapling: 64 / 80, c_drybush: 76 / 69, o_palm: 72 / 103, o_palm2: 69 / 101, o_bigleaf: 71 / 78, o_hibiscus: 78 / 77, o_grass: 71 / 92, o_reeds: 53 / 95, o_fern: 78 / 73, o_sapling: 68 / 76, d_palm: 87 / 124, d_palm2: 76 / 101, d_cactus: 61 / 114, d_cactus2: 59 / 55, d_deadbush: 80 / 77, d_flowerbush: 72 / 67, d_tuft: 69 / 65, d_reeds: 61 / 84, tree: 40 / 52, tree2: 40 / 52, pinktree: 40 / 52, bush: 24 / 16, bush_dry: 24 / 16, flower_r: 10 / 12, flower_y: 10 / 12, flower_p: 10 / 12, flower_b: 10 / 12,
    tuft: 12 / 10, tuft_dry: 12 / 10, mushroom: 1, rock: 20 / 14, rock_red: 20 / 14, palm: 40 / 56, cactus: 24 / 36, pillar: 16 / 40, deadtree: 30 / 44, lamp: 14 / 44, wreck: 30 / 18 };

  // ---------- Zones, guardian, portal, map clear ----------
  const artTex = {}, floorLambert = floor.material;
  function applyZone() {
    const z = MAP.zones[zone];
    const theme = WTHEME[MAP.id] || WTHEME.desert;
    buildWorld(theme, 11 + mapIdx * 31 + zone * 7, !!z.shrine);
    floor.visible = false; grid.visible = false; walls.forEach(w => w.visible = false);
    pillars.length = 0; pillarMeshes.forEach(p => p.visible = false);
    zoneMask = null; zoneN = 0;
    const sz = ARENA * (z.shrine ? 0.45 : 0.6); player.pos.set(0, groundY(0, sz), sz); player.y = 0; player.vy = 0;
    zoneTime = 0; guardian = null; portalOpen = false; pickZoneGuardian();
  }
  let altarPos = null;
  function openSpot(minFromPlayer) {
    for (let i = 0; i < 300; i++) {
      const tx = (Math.random() - 0.5) * (ARENA * 2 - 8), tz = (Math.random() - 0.5) * (ARENA * 2 - 8);
      const open = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => !blockedAt(tx + a, tz + b));
      if (open && Math.hypot(tx - player.pos.x, tz - player.pos.z) > minFromPlayer) return [tx, tz];
    }
    return [0, 0];
  }
  function placeAltar() {
    const [x, z] = coopGuest() && coop.altarAt ? coop.altarAt : openSpot(16); altarPos = [x, z];
    const ev = makeEvent('altar', x, z, null);
    ev.label.innerHTML = 'Guardian altar<br><small>Level up and open chests first</small>';
    if (coopHostRun()) coopSend({ t: 'altar', x, z });
  }
  function wakeGuardian() {
    removeAltar();
    const [ax, az] = altarPos || openSpot(10);
    if (!zoneGuardian) pickZoneGuardian();
    guardian = spawnEnemy(ax, az + 2, { elite: true, species: zoneGuardian, onDeath: () => { popup('GUARDIAN DEFEATED!', '#f5d76e'); openPortal(); } });
    guardian.maxHp = guardian.hp = guardian.maxHp * 3; guardian.dmg = Math.round(T.enemyDmg * 2); guardian.g.scale.setScalar(2.2); guardian.baseScale = 2.2;
    guardian.maxHp = guardian.hp = Math.round(guardian.maxHp * (1 + zone * 0.6));
    guardian.nameTxt = guardian.bar.querySelector('b').textContent = zoneGuardian.name;
    { const tg = guardian.bar.querySelector('s'); if (tg) { tg.textContent = zoneGuardian.type; tg.style.background = TYPE_COLORS[zoneGuardian.type]; } }
    popup(zoneGuardian.name.toUpperCase() + ' AWAKENS!', '#ff9b40'); shake(0.4, 0.5);
  }
  // Rare golden encounter: a gold version of one of this zone's species. Tough, worth Gold and a free chest. Can't be captured.
  function spawnGolden() {
    const [x, z] = openSpot(10); const zt = zoneTypes(MAP, zone); const sp = speciesOf(MAP, zt[Math.floor(Math.random() * 2)]); if (!sp) return;
    const e = spawnEnemy(x, z, { elite: true, species: sp, onDeath: () => { coins += 60; popup('+60 Gold from the golden ' + sp.name + '!', '#ffd23f'); spawnEventNear('chest', 1.5, { free: true }); } });
    e.maxHp = e.hp = e.maxHp * 2; e.golden = true; e.pm.userData.base = [1.9, 1.6, 0.45]; e.pm.color.setRGB(1.9, 1.6, 0.45);
    e.nameTxt = e.bar.querySelector('b').textContent = 'Golden ' + sp.name; popup('A golden ' + sp.name + ' appeared!', '#ffd23f');
  }
  function spawnMiniboss(kind) {
    const [x, z] = openSpot(8);
    const e = spawnEnemy(x, z, { elite: true });
    e.maxHp = e.hp = e.maxHp * 2; e.g.scale.setScalar(1.8); e.baseScale = 1.8;
    if (kind === 'totem') { e.speed = 0.6; e.dmg = Math.round(T.enemyDmg * 1.8); e.nameTxt = e.bar.querySelector('b').textContent = 'Totem'; popup('A Totem appeared!', '#ff9b40'); }
    else { e.summoner = true; e.speed = 1.4; e.nameTxt = e.bar.querySelector('b').textContent = 'Summoner'; popup('A Summoner appeared!', '#ff9b40'); }
  }
  function removeAltar() { const altar = events.find(e => e.type === 'altar'); if (altar) { altar.state = 'done'; scene.remove(altar.grp); altar.label.remove(); events.splice(events.indexOf(altar), 1); } }
  function openPortal(final, at) {
    portalOpen = true;
    // the portal spawns in where the guardian's altar stood (the shrine's opens in the middle of the arena)
    let [x, z] = at || (final || !altarPos ? openSpot(6) : altarPos);
    if (!at && final && !blockedAt(0, 0)) { x = 0; z = 0; }
    if (coopHostRun()) coopSend({ t: 'portal', final: !!final, x, z });
    const ev = makeEvent('portal', x, z, null);
    ev.grow = 0; ev.state = 'spawning'; ev.grp.scale.setScalar(0.01);
    ev.ring.scale.setScalar(1.4); ev.beam.scale.set(2.2, 1, 2.2);
    ev.final = !!final;
    ev.label.innerHTML = 'Portal<br><small>' + (final ? 'Complete the map' : zone === ZONES() - 1 ? 'Enter the shrine' : 'Enter the next zone') + '</small>';
    popup('A PORTAL OPENED!', '#b06cff'); shake(0.3, 0.4);
    // light up where it opened
    spawnFx('burst', x, z, 6, false, 1.5);
  }
  function clearZoneObjects() {
    for (const e of enemies.slice()) { e.dead = true; e.bar.remove(); scene.remove(e.g); }
    enemies.length = 0;
    for (const c of corpses) scene.remove(c.g); corpses.length = 0;
    for (const ev of events.slice()) { scene.remove(ev.grp); ev.label.remove(); }
    events.length = 0; activeEvent = null; $('objective').style.display = 'none';
    for (const sh of shards.slice()) scene.remove(sh); shards.length = 0;
    coop.ghosts.clear(); coop.statics.clear();
  }
  function nextZone() {
    if (zone >= MAP.zones.length - 1) return;
    if (coopHostRun()) coopSend({ t: 'zone', z: zone + 1 });
    paused = true;
    const f = $('fade'); f.style.opacity = 1;
    setTimeout(() => {
      clearZoneObjects(); clearKrill(); zone++; S.rr = (S.rr || 0) + 1; applyZone(); if (player.downed) coopRevive(0.5); if (!inShrine()) { placeEvents(); placeAltar(); } setupHud();
      supports.forEach((s, i) => s.g.position.set(player.pos.x + i * 1.5 - 0.75, 0, player.pos.z + 2));
      popup(inShrine() ? 'THE SHRINE: ' + MAP.zones[zone].name.toUpperCase() : 'ZONE ' + (zone + 1) + ': ' + MAP.zones[zone].name.toUpperCase(), '#f5d76e');
      f.style.opacity = 0; paused = false; clock.getDelta(); down.clear();
    }, 600);
  }

  // ---------- Items, chests, merchant, support Alphas, Lab (PokeBonk-style economy) ----------
  // Rarity: 0 common, 1 uncommon, 2 rare, 3 epic, 4 legendary. max = copies that count.
  const RAR = [['Common', '#b8b8b8'], ['Uncommon', '#2ecc71'], ['Rare', '#3a8ee6'], ['Epic', '#9b59b6'], ['Legendary', '#f39c12']];
  const ITEMS = [
    { id: 'whetstone', name: 'Whetstone', r: 0, max: 5, desc: '+8% damage', fx: () => S.dmg += 0.08 },
    { id: 'boots', name: 'Worn Boots', r: 0, max: 5, desc: '+6% move speed', fx: () => S.move += 0.06 },
    { id: 'bandage', name: 'Bandage Roll', r: 0, max: 5, desc: '+15 max HP', fx: () => { player.maxHp += 15; player.hp += 15; } },
    { id: 'lens', name: 'Cracked Lens', r: 0, max: 5, desc: '+4% crit chance', fx: () => S.crit += 0.04 },
    { id: 'coinpurse', name: 'Coin Purse', r: 1, max: 4, desc: '+15% Gold', fx: () => S.lunaMul += 0.15 },
    { id: 'magnet', name: 'Lodestone', r: 1, max: 4, desc: '+25% pickup range', fx: () => S.pickup += 0.25 },
    { id: 'gloves', name: 'Quick Gloves', r: 1, max: 4, desc: '+10% attack speed', fx: () => S.atkSpd += 0.1 },
    { id: 'plating', name: 'Iron Plating', r: 1, max: 4, desc: '+6% damage reduction', fx: () => S.armor += 0.06 },
    { id: 'tonic', name: 'Herbal Tonic', r: 1, max: 4, desc: '+0.6 HP regen per second', fx: () => S.regen += 0.6 },
    { id: 'spikes', name: 'Thorn Coat', r: 2, max: 3, desc: 'Enemies that hit you take 15 damage', fx: () => S.thorns += 15 },
    { id: 'scope', name: 'Hunter Scope', r: 2, max: 3, desc: '+30% crit damage', fx: () => S.critDmg += 0.3 },
    { id: 'tome', name: 'Study Notes', r: 2, max: 3, desc: '+20% XP', fx: () => S.xpMul += 0.2 },
    { id: 'charm', name: 'Lucky Charm', r: 2, max: 3, desc: '+10 luck: better item rarity', fx: () => S.luck += 10, lab: 300 },
    { id: 'whistle', name: 'Pack Whistle', r: 3, max: 2, desc: 'Support Alphas are 50% stronger', fx: () => S.supPower += 0.5, lab: 550 },
    { id: 'heart', name: 'Spare Heart', r: 3, max: 1, desc: 'Revive once with 35% HP', fx: () => S.revive += 1, lab: 1200 },
    { id: 'collar', name: 'Extra Collar', r: 3, max: 1, desc: '+1 support Alpha slot this run', fx: () => { S.supSlots += 1; renderSupports(); }, lab: 1200 },
    { id: 'crown', name: 'Cracked Crown', r: 4, max: 1, desc: '+25% damage, +10% crit', fx: () => { S.dmg += 0.25; S.crit += 0.1; }, lab: 2800 },
  ];
  const held_ = {}; // id -> count
  const itemById = id => ITEMS.find(i => i.id === id);
  const itemPool = () => ITEMS.filter(i => (!i.lab || meta.unlockedItems.includes(i.id)) && (held_[i.id] || 0) < i.max && !(meta.archive || []).includes(i.id)); // Archive: blocked items never show up
  function rollItem(exclude = []) {
    const pool = itemPool().filter(i => !exclude.includes(i));
    if (!pool.length) return null;
    const w = i => [60, 30, 14, 6, 2][i.r] * (1 + S.luck / 100 * i.r);
    let tot = pool.reduce((a, i) => a + w(i), 0), r = Math.random() * tot;
    for (const i of pool) { r -= w(i); if (r <= 0) return i; }
    return pool[0];
  }
  function giveItem(it) {
    held_[it.id] = (held_[it.id] || 0) + 1; it.fx();
    popup(it.name + (it.max > 1 ? ' x' + held_[it.id] : ''), RAR[it.r][1]); renderItems();
  }
  function removeItemById(id) { if (held_[id]) { held_[id]--; if (!held_[id]) delete held_[id]; renderItems(); } }
  const abbr = n => n.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  function itemTile(it, n) { return '<i class="itm cut" title="' + it.name + ': ' + it.desc + '" style="border-color:' + RAR[it.r][1] + '">' + (itemIcon(it.id) || '<b>' + abbr(it.name) + '</b>') + (n > 1 ? '<em>' + n + '</em>' : '') + '</i>'; }
  function renderItems() {
    const ids = Object.keys(held_);
    let h = ids.slice(0, 5).map(id => itemTile(itemById(id), held_[id])).join('');
    for (let i = ids.length; i < 5; i++) h += '<i class="cut emp"></i>';
    if (ids.length > 5) h += '<span class="more">+' + (ids.length - 5) + '</span>';
    $('items').innerHTML = h;
  }
  // Generic pick screen (chest = pick 1 of 3 free; shop = buy any you can afford)
  const ITEM_FLAV = { whetstone: 'A rough stone for keeping an edge sharp.', boots: 'Broken in by a long road. Light on the feet.', bandage: 'Wraps up scrapes so you can keep going.',
    lens: 'Cracked, but it still spots weak points.', coinpurse: 'Somehow always a little heavier than before.', magnet: 'Pulls shards in from further away.', gloves: 'Snug gloves for quick hands.',
    plating: 'Hammered metal that takes the hits for you.', tonic: 'Brewed from field herbs. Soothes as you fight.', spikes: 'Anything that hits you gets hurt too.', scope: 'Lines up the cleanest, hardest hits.',
    tome: 'Notes from someone who learned the hard way.', charm: 'A four-leaf clover pressed in glass.', whistle: 'Your companions answer it with fire in their eyes.', heart: 'Stitched back together. Beats once more.',
    collar: 'Room for one more companion at your side.', crown: 'Cracked, but it still remembers how to rule.' };
  const sellPrice = it => [10, 18, 30, 55, 100][it.r];
  function itemCardHTML(it, extra) {
    const hc = HEAD_COL[it.r];
    return '<div class="pcard pitem' + (it.r === 4 ? ' leg' : it.r === 3 ? ' epi' : '') + '" style="--h1:' + hc[0] + ';--h2:' + hc[1] + ';--rc:' + hc[0] + '">'
      + '<div class="phead">' + pill(RAR[it.r][0], 'l') + ((held_[it.id] || 0) ? pill('UPGRADE', 'r') : pill('NEW', 'r')) + '<div class="iart">' + itemIcon(it.id) + '</div></div>'
      + '<div class="pbody"><h3>' + it.name + '</h3><div class="peff">' + it.desc + '.</div><p class="pdesc">' + (ITEM_FLAV[it.id] || '') + '</p><div class="psub">Have ' + (held_[it.id] || 0) + ' · stacks up to ' + it.max + '.</div>' + (extra || '') + '</div></div>';
  }
  function itemScreen(title, offers, opts = {}) {
    paused = true; document.exitPointerLock();
    const close = () => { $('itemscreen').style.display = 'none'; paused = false; clock.getDelta(); down.clear(); };
    $('itembanner').textContent = opts.shop ? 'Merchant' : 'You found an item!';
    const draw = () => {
      $('itemluna').textContent = 'Gold ' + coins;
      if (!opts.shop) { // chest: one item, take it or sell it
        const it = offers[0].it;
        $('itemcards').innerHTML = itemCardHTML(it);
        $('itembtns').innerHTML = '<button class="pbtn take">Take</button><button class="pbtn sell">Sell (+' + sellPrice(it) + ' Gold)</button>';
        $('itembtns').querySelector('.take').onclick = () => { giveItem(it); close(); };
        $('itembtns').querySelector('.sell').onclick = () => { coins += sellPrice(it); popup('+' + sellPrice(it) + ' Gold', '#ffd23f'); close(); };
        return;
      }
      $('itemcards').innerHTML = offers.map((o, i) => o.it ? '<div class="shopc' + (o.sold ? ' sold' : '') + '" data-i="' + i + '">' + itemCardHTML(o.it) + '<button class="pbtn buy">' + (o.sold ? 'Sold' : o.price + ' Gold') + '</button></div>' : '').join('');
      $('itembtns').innerHTML = '<button class="pbtn sell">Leave</button>';
      $('itembtns').querySelector('.sell').onclick = close;
      document.querySelectorAll('#itemcards .shopc').forEach(c => c.querySelector('.buy').onclick = () => {
        const o = offers[+c.dataset.i]; if (o.sold) return;
        if (coins < o.price) return popup('Not enough Gold', '#ff9b8a');
        coins -= o.price; o.sold = true; giveItem(o.it); draw();
      });
    };
    draw(); $('itemscreen').style.display = 'flex';
  }

  let chestsOpened = 0;
  const chestCost = () => Math.round((15 + chestsOpened * 12) * Math.max(0.5, 1 - S.luck / 200)); // Luck makes chests cheaper (down to half price)
  function openChest() {
    if (exped) bagLoot(8 + Math.floor(Math.random() * 8));
    if (Math.random() < 0.3) gainRiftShard();
    const a = rollItem();
    if (!a) return popup('Nothing left to find', '#ddd');
    itemScreen('', [{ it: a }]);
  }
  function openShop(ev) {
    if (!ev.stock) { const st = []; for (let i = 0; i < 4; i++) { const it = rollItem(st.map(o => o.it)); if (it) st.push({ it, price: [20, 35, 60, 110, 200][it.r] + chestsOpened * 4 }); } ev.stock = st; }
    itemScreen('Merchant', ev.stock, { shop: true });
  }
  function spawnEventNear(type, dist, extra = {}) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, x = player.pos.x + Math.cos(a) * dist, z = player.pos.z + Math.sin(a) * dist;
      if (Math.abs(x) < ARENA - 3 && Math.abs(z) < ARENA - 3 && !blockedAt(x, z)) { const ev = makeEvent(type, x, z, null); Object.assign(ev, extra); if (extra.free) ev.label.innerHTML = 'Chest<br><small>Free</small>'; return ev; }
    }
  }
  // Support Alphas
  const supports = [];
  const ALPHA_PASSIVES = [
    { name: '+15 max HP', fx: p => { player.maxHp += Math.round(15 * p); player.hp += Math.round(15 * p); } },
    { name: '+8% damage', fx: p => S.dmg += 0.08 * p },
    { name: '+6% move speed', fx: p => S.move += 0.06 * p },
    { name: '+0.5 HP regen', fx: p => S.regen += 0.5 * p },
    { name: '+5% crit', fx: p => S.crit += 0.05 * p },
  ];
  let firstEliteDropped = false, alphaT = 100, supplyT = 75, merchantT = 110;
  function onEnemyKilled(e) {
    if (exped && !e.boss) { if (e.elite) bagLoot(15 + Math.floor(Math.random() * 16), e.g.position); else if (Math.random() < 0.12) bagLoot(2 + Math.floor(Math.random() * 5), e.g.position); }
    if (e.golden || (e.elite && !e.boss && Math.random() < 0.3)) gainRiftShard();
    if (e.elite && !firstEliteDropped) { firstEliteDropped = true; spawnEventNear('chest', 1.5, { free: true }); popup('The elite dropped a chest!', '#f5d76e'); }
    if (e.alpha) {
      const ev = makeEvent('capture', e.g.position.x, e.g.position.z, null); ev.life = 12; ev.passive = e.alphaPassive; ev.alphaName = e.alphaName; ev.etype = e.type;
      ev.label.innerHTML = 'Capture Alpha<br><small></small>';
    }
  }
  function spawnAlpha() {
    if (coopGuest()) return; // the host's Alpha is shared; everyone gets a capture when it dies
    const a = Math.random() * Math.PI * 2;
    const e = spawnEnemy(player.pos.x + Math.cos(a) * 14, player.pos.z + Math.sin(a) * 14, { elite: true });
    if (!e) return;
    e.alpha = true; e.alphaName = 'Alpha ' + MAP.alphaName; e.alphaPassive = ALPHA_PASSIVES[Math.floor(Math.random() * ALPHA_PASSIVES.length)];
    e.maxHp = e.hp = e.maxHp * 1.6; e.g.scale.setScalar(1.8); e.baseScale = 1.8; e.pm.userData.base = [1.3, 1.15, 0.6]; e.mat.emissive.setHex(0);
    e.nameTxt = e.bar.querySelector('b').textContent = e.alphaName; popup('An Alpha appeared!', '#ffd23f');
  }
  function captureAlpha(ev) {
    if (supports.length >= S.supSlots) return popup('Support slots full (' + S.supSlots + ')', '#ff9b8a');
    ev.state = 'done'; scene.remove(ev.grp); ev.label.remove(); events.splice(events.indexOf(ev), 1);
    makeSupport(ev.alphaName, ev.etype || 'Normal', ev.passive, true, ev.grp.position.x, ev.grp.position.z);
  }
  function makeSupport(name, type, passive, applyNow, x, z) {
    const pm = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    pm.color.setRGB(1.2, 1.1, 0.7);
    const t = etex.idle.clone(); t.needsUpdate = true; pm.map = t;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(256 * EPX * 0.8, 128 * EPX * 0.8), pm); mesh.position.y = 128 * EPX * 0.4;
    const g = new THREE.Group(); g.add(mesh); g.position.set(x != null ? x : player.pos.x, 0, z != null ? z : player.pos.z); scene.add(g);
    const texs = {}; for (const k of ['idle', 'run']) { const tx = etex[k].clone(); tx.needsUpdate = true; texs[k] = tx; }
    const sup = { name, type, passive, g, pm, texs, cd: 0, animT: 0, slot: supports.length };
    if (applyNow) passive.fx(S.supPower); supports.push(sup);
    if (applyNow) popup(sup.name + ' joined you!', '#ffd23f'); renderSupports();
  }
  function renderSupports() {
    let h = '';
    for (let i = 0; i < S.supSlots; i++) {
      const s = supports[i];
      h += s ? '<div class="supc pn cut"><i class="oc" style="background:#6b5a1e"></i><div><span>' + s.name + '</span> <span class="tag sl" style="background:#ffd23f;color:#3a2a00">Alpha</span><br><small>' + s.passive.name + '</small></div></div>'
        : '<div class="supc pn cut emp"><i class="oc"></i><div><span>Empty support slot</span><br><small>Defeat an Alpha, then capture it</small></div></div>';
    }
    $('supports').innerHTML = h;
  }
  function updateSupports(dt) {
    supports.forEach((s, i) => {
      const ang = runTime * 0.6 + i * Math.PI * 2 / supports.length;
      const want = new THREE.Vector3(player.pos.x + Math.cos(ang) * 2.4, 0, player.pos.z + Math.sin(ang) * 2.4);
      const tgt = nearestEnemy(9);
      const goal = tgt && Math.hypot(tgt.e.g.position.x - s.g.position.x, tgt.e.g.position.z - s.g.position.z) > 1.8 ? tgt.e.g.position : want;
      const d = Math.hypot(goal.x - s.g.position.x, goal.z - s.g.position.z);
      const moving = d > 0.4;
      if (moving) { s.g.position.x += (goal.x - s.g.position.x) / d * Math.min(d, 7 * dt); s.g.position.z += (goal.z - s.g.position.z) / d * Math.min(d, 7 * dt); }
      if (d > 30) s.g.position.set(want.x, 0, want.z);
      s.g.position.y = groundY(s.g.position.x, s.g.position.z);
      s.g.rotation.y = camYaw;
      s.cd -= dt;
      if (tgt && s.cd <= 0 && Math.hypot(tgt.e.g.position.x - s.g.position.x, tgt.e.g.position.z - s.g.position.z) < 2.4) {
        s.cd = 1.1; { const tm = typeMul(s.type, tgt.e.type); hurtEnemy(tgt.e, Math.round((8 + level * 1.5) * S.supPower * tm), '#ffd23f', tm); } spawnFx('impact', tgt.e.g.position.x, tgt.e.g.position.z, 2, false, 1);
      }
      s.animT += dt; const a = EANIM[moving ? 'run' : 'idle'], tx = s.texs[moving ? 'run' : 'idle'];
      if (s.pm.map !== tx) { s.pm.map = tx; s.pm.needsUpdate = true; }
      const f = Math.floor(s.animT * a.fps) % a.n; const right = goal.x > s.g.position.x;
      tx.repeat.set((right ? -1 : 1) / a.n, 1); tx.offset.set(right ? (f + 1) / a.n : f / a.n, 0);
    });
  }
  function updateEconomy(dt) {
    supplyT -= dt; if (supplyT <= 0) { supplyT = 75; spawnEventNear('chest', 9); popup('Supply drop!', '#f5d76e'); }
    merchantT -= dt; if (merchantT <= 0) { merchantT = 120; const m = spawnEventNear('merchant', 10); if (m) { m.life = 45; popup('A merchant is passing by', '#2ecc71'); } }
    alphaT -= dt; if (alphaT <= 0) { alphaT = 120; spawnAlpha(); }
    updateSupports(dt); checkAch();
  }
  // Bag
  function openBag() {
    if (!inGame || player.dead) return;
    const ids = Object.keys(held_);
    $('baglist').innerHTML = ids.length ? ids.map(id => { const it = itemById(id); return '<div class="pr">' + itemTile(it, held_[id]) + '<span style="flex:1"><b style="color:' + RAR[it.r][1] + '">' + it.name + '</b><small>' + it.desc + '</small></span><span>' + held_[id] + '/' + it.max + '</span></div>'; }).join('')
      : '<small>No items yet. Open chests or visit a merchant.</small>';
    if (!paused) { paused = true; bagPaused = true; document.exitPointerLock(); }
    $('bag').style.display = 'flex';
  }
  let bagPaused = false;
  $('bagclose').onclick = () => { $('bag').style.display = 'none'; if (bagPaused) { bagPaused = false; paused = false; clock.getDelta(); } };

  // ---------- Achievements / tasks (give Shards) ----------
  const ACH = [
    { id: 'k100', name: 'First blood', desc: 'Kill 100 enemies in one run', reward: 100, test: () => kills >= 100 },
    { id: 'k500', name: 'Crowd control', desc: 'Kill 500 enemies in one run', reward: 300, test: () => kills >= 500 },
    { id: 's50', name: 'On a roll', desc: 'Reach a x50 streak', reward: 150, test: () => bestStreak >= 50 },
    { id: 's200', name: 'Unstoppable', desc: 'Reach a x200 streak', reward: 400, test: () => bestStreak >= 200 },
    { id: 'lv15', name: 'Growing stronger', desc: 'Reach level 15 in one run', reward: 150, test: () => level >= 15 },
    { id: 'alpha', name: 'Tamer', desc: 'Capture a support Alpha', reward: 200, test: () => supports.length >= 1 },
    { id: 'items8', name: 'Collector', desc: 'Hold 8 different items', reward: 250, test: () => Object.keys(held_).length >= 8 },
    { id: 'boss', name: 'Boss down', desc: 'Defeat a boss', reward: 300, test: () => bossRef && bossRef.dead },
    { id: 'hard', name: 'Harder than hard', desc: 'Win on Hard or above', reward: 500, test: () => bossRef && bossRef.dead && diff >= 1 },
    { id: 'tot5k', name: 'Veteran', desc: 'Kill 5,000 enemies across all runs', reward: 500, test: () => meta.totals.kills >= 5000 },
  ];
  let achT = 0;
  function checkAch(force) {
    achT -= 1; if (!force && achT > 0) return; achT = 30;
    for (const a of ACH) if (!meta.ach[a.id] && a.test()) { meta.ach[a.id] = 1; meta.shards += a.reward; writeMeta(); toast('Achievement: ' + a.name + ' · +' + a.reward + ' Shards'); }
  }
  function drawAch() {
    $('labach').innerHTML = ACH.map(a => '<div class="pr"><span><b>' + (meta.ach[a.id] ? '✓ ' : '') + a.name + '</b><small>' + a.desc + '</small></span><span>' + (meta.ach[a.id] ? 'Done' : a.reward + ' Shards') + '</span></div>').join('');
  }
  function drawMaps() {
    $('maps').innerHTML = MAPS.map((m, i) => '<button class="sl pbt' + (i === mapIdx ? ' go' : '') + '" data-m="' + i + '"' + (i > meta.mapsUnlocked ? ' disabled title="Clear ' + MAPS[i - 1].name + ' to unlock"' : '') + '>' + m.name + (i > meta.mapsUnlocked ? ' (locked)' : '') + '</button>').join('');
    document.querySelectorAll('#maps [data-m]').forEach(b => b.onclick = () => { if (+b.dataset.m <= meta.mapsUnlocked) { mapIdx = +b.dataset.m; MAP = MAPS[mapIdx]; drawMaps(); } });
  }
  function drawDiffs() {
    $('diffs').innerHTML = DIFFS.map((d, i) => '<button class="sl pbt' + (i === diff ? ' go' : '') + '" data-d="' + i + '"' + (i > meta.diffUnlocked ? ' disabled title="Win on ' + DIFFS[i - 1].name + ' to unlock"' : '') + '>' + d.name + (i > meta.diffUnlocked ? ' (locked)' : i ? ' x' + d.shards + ' Shards' : '') + '</button>').join('');
    document.querySelectorAll('#diffs [data-d]').forEach(b => b.onclick = () => { if (+b.dataset.d <= meta.diffUnlocked) { diff = +b.dataset.d; drawDiffs(); } });
  }

  // ---------- Lab (permanent upgrades bought with Shards between runs) ----------
  const meta = (() => { const d = { krill: {}, skins: {}, skinSel: {}, shards: 0, lab: {}, unlockedItems: [], diffUnlocked: 0, mapsUnlocked: 0, ach: {}, totals: { kills: 0, runs: 0, wins: 0 } };
    try { const v = JSON.parse(localStorage.getItem('multiverseSurvivorsMeta')); if (v) Object.assign(d, v); } catch (e) {} return d; })();
  const writeMeta = () => { try { localStorage.setItem('multiverseSurvivorsMeta', JSON.stringify(meta)); } catch (e) {} };
  const LAB = [
    { id: 'training', name: 'Training', desc: '+5% damage per level', max: 5, cost: l => 100 + l * 120, fx: l => S.dmg += 0.05 * l },
    { id: 'stamina', name: 'Stamina', desc: '+10 max HP per level', max: 5, cost: l => 100 + l * 120, fx: l => { player.maxHp += 10 * l; player.hp += 10 * l; } },
    { id: 'agility', name: 'Agility', desc: '+4% move speed per level', max: 5, cost: l => 120 + l * 140, fx: l => S.move += 0.04 * l },
    { id: 'magnetism', name: 'Magnetism', desc: '+15% pickup range per level', max: 3, cost: l => 150 + l * 150, fx: l => S.pickup += 0.15 * l },
    { id: 'fortune', name: 'Fortune', desc: '+10% Gold and +5 luck per level', max: 5, cost: l => 150 + l * 170, fx: l => { S.lunaMul += 0.1 * l; S.luck += 5 * l; } },
    { id: 'wisdom', name: 'Wisdom', desc: '+8% XP per level', max: 5, cost: l => 150 + l * 170, fx: l => S.xpMul += 0.08 * l },
    { id: 'recovery', name: 'Recovery', desc: '+0.3 HP regen per level', max: 3, cost: l => 200 + l * 200, fx: l => S.regen += 0.3 * l },
    { id: 'support', name: 'Support team', desc: '+1 support Alpha slot', max: 1, cost: () => 1500, fx: l => S.supSlots += l },
    { id: 'slot4', name: 'Extra move slot', desc: 'Carry one more move (all 4 moves plus your basic)', max: 1, cost: () => 1200, fx: l => S.moveSlots += l },
  ];
  function applyLab() { for (const u of LAB) { const l = meta.lab[u.id] || 0; if (l) u.fx(l); } }
  function endRunRewards(won) {
    runOver = true; clearRunSave();
    const earned = Math.round((runTime / 6 + kills / 8 + level * 3 + (won ? 150 : 0) + (bossRef && bossRef.dead ? 50 : 0)) * DIFFS[diff].shards);
    meta.totals.kills += kills; meta.totals.runs++; if (won) meta.totals.wins++;
    if (fighter === 'Krillion') { meta.krill = meta.krill || {}; meta.krill.kills = (meta.krill.kills || 0) + kills; if (won) meta.krill.wins = (meta.krill.wins || 0) + 1; if (zone >= 2) meta.krill.zone3 = 1; meta.krill.streak = Math.max(meta.krill.streak || 0, bestStreak); checkSkinGoals(); }
    if (won && mode === 'normal' && diff === meta.diffUnlocked && diff < DIFFS.length - 1) { meta.diffUnlocked++; setTimeout(() => popup(DIFFS[diff + 1].name + ' difficulty unlocked!', '#ff9b40'), 600); }
    checkAch(true);
    const towerBonus = tower ? tower.shards : 0; if (tower && tower.floor > 1) postScore('tower', tower.floor - 1);
    meta.shards += earned + towerBonus; writeMeta();
    const t = (tower ? ' · Tower floor ' + tower.floor : '') + ' · +' + (earned + towerBonus) + ' Shards (' + meta.shards + ' total)';
    if (won) $('winstats').textContent += t; else $('stats').textContent += t;
  }
  // Archive: block items you don't want in chests or the merchant. 1 slot to start, buy more with Shards (max 5).
  const archiveSlotCost = () => 250 * (meta.archiveSlots || 1);
  function drawArchive() {
    meta.archive = meta.archive || []; meta.archiveSlots = meta.archiveSlots || 1;
    const avail = ITEMS.filter(i => !i.lab || meta.unlockedItems.includes(i.id));
    $('labarch').innerHTML = '<div class="pr"><span><b>Slots used: ' + meta.archive.length + ' / ' + meta.archiveSlots + '</b><small>Blocked items never show up in chests or at the merchant.</small></span>'
      + (meta.archiveSlots < 5 ? '<button class="kb" id="archbuy">+1 slot: ' + archiveSlotCost() + ' Shards</button>' : '<span>Max</span>') + '</div>'
      + avail.map(i => { const on = meta.archive.includes(i.id); return '<div class="pr"><span><b style="color:' + ['#cfc8ff', '#5ccf5a', '#3a8ee6', '#b46bff', '#f39c12'][i.r] + '">' + i.name + '</b><small>' + i.desc + '</small></span><button class="kb' + (on ? ' arch' : '') + '" data-ar="' + i.id + '">' + (on ? 'Blocked' : 'Block') + '</button></div>'; }).join('');
    const buy = $('archbuy'); if (buy) buy.onclick = () => { if (meta.shards < archiveSlotCost()) return toast('Not enough Shards'); meta.shards -= archiveSlotCost(); meta.archiveSlots++; writeMeta(); drawLab(); };
    $('labarch').querySelectorAll('[data-ar]').forEach(b => b.onclick = () => { const id = b.dataset.ar, k = meta.archive.indexOf(id);
      if (k >= 0) meta.archive.splice(k, 1); else if (meta.archive.length < meta.archiveSlots) meta.archive.push(id); else return toast('Archive full: buy another slot or unblock an item');
      writeMeta(); drawArchive(); });
  }
  function drawLab() {
    try { drawArchive(); } catch (e) {}
    $('labshards').textContent = meta.shards + ' Shards';
    $('labups').innerHTML = LAB.map(u => { const l = meta.lab[u.id] || 0, maxed = l >= u.max;
      return '<div class="pr"><span><b>' + u.name + '</b> <small>' + u.desc + '</small></span><span>Lv ' + l + '/' + u.max + ' <button class="kb" data-u="' + u.id + '"' + (maxed ? ' disabled' : '') + '>' + (maxed ? 'Max' : u.cost(l) + ' Shards') + '</button></span></div>'; }).join('');
    $('labitems').innerHTML = ITEMS.filter(i => i.lab).map(i => { const own = meta.unlockedItems.includes(i.id);
      return '<div class="pr">' + itemTile(i, 1) + '<span style="flex:1"><b style="color:' + RAR[i.r][1] + '">' + i.name + '</b><small>' + i.desc + '</small></span><button class="kb" data-it="' + i.id + '"' + (own ? ' disabled' : '') + '>' + (own ? 'Unlocked' : i.lab + ' Shards') + '</button></div>'; }).join('');
    document.querySelectorAll('#labups [data-u]').forEach(b => b.onclick = () => { const u = LAB.find(x => x.id === b.dataset.u), l = meta.lab[u.id] || 0;
      if (l >= u.max || meta.shards < u.cost(l)) return; meta.shards -= u.cost(l); meta.lab[u.id] = l + 1; writeMeta(); drawLab(); });
    document.querySelectorAll('#labitems [data-it]').forEach(b => b.onclick = () => { const i = itemById(b.dataset.it);
      if (meta.unlockedItems.includes(i.id) || meta.shards < i.lab) return; meta.shards -= i.lab; meta.unlockedItems.push(i.id); writeMeta(); drawLab(); });
  }
  // Testing: every map starts unlocked. Set TEST_ALL_MAPS to false for the real unlock order.
  const TEST_ALL_MAPS = false;
  if (TEST_ALL_MAPS) meta.mapsUnlocked = MAPS.length - 1;
  drawDiffs(); drawMaps();
  $('labbtn').onclick = () => { drawLab(); drawAch(); drawSkins(); $('lab').style.display = 'flex'; };
  $('labclose').onclick = () => $('lab').style.display = 'none';

  // ---------- Pause screen (Esc / P) ----------
  let pauseOpen = false, inGame = false;
  const fmtK = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n));
  function pct(v) { return Math.round(v * 100) + '%'; }
  function openPause() {
    if (pauseOpen || !inGame || player.dead || paused) return;
    pauseOpen = true; paused = true; document.exitPointerLock();
    const m = metaOf(fighter);
    $('pa-img').src = $('pimg').src; $('pa-name').textContent = fighter;
    $('pa-tag').textContent = m.tag; $('pa-sub').textContent = 'Paused · ' + MAP.name + ' zone ' + (zone + 1) + ' · ' + (mode === 'endless' ? 'Endless' : 'Normal');
    $('pa-hp').style.width = (player.hp / player.maxHp * 100) + '%'; $('pa-hpt').textContent = Math.ceil(player.hp) + '/' + player.maxHp;
    $('pa-xp').style.width = (xp / xpNeeded() * 100) + '%'; $('pa-xpt').textContent = xp + '/' + xpNeeded();
    $('pa-time').textContent = fmtTime(runTime); $('pa-kills').textContent = kills; $('pa-dmg').textContent = fmtK(totalDmg);
    // Skills
    const rows = [];
    if (SKILLS.passive) rows.push(['passive', 'Passive · ' + SKILLS.passive.name, SKILLS.passive.desc, 0, 0]);
    for (const k of MOVE_KEYS) { const sk = SKILLS[k]; if (sk) rows.push([k === 'skill0' ? 'basic' : k, sk.key + ' · ' + sk.name, sk.desc, S.lv[sk.id] || 0, sk.max]); }
    $('pa-skills').innerHTML = rows.map(r => '<div class="pr"><span><b>' + r[1] + '</b> <i class="sl ' + (SETTINGS.auto[r[0]] ? 'au' : 'mn') + '">' + (SETTINGS.auto[r[0]] ? 'Auto' : 'Manual') + '</i><small>' + r[2] + '</small></span><span>' + (r[4] ? (r[3] ? 'Lv ' + r[3] + '/' + r[4] : 'Locked') : '') + '</span></div>').join('');
    // Upgrades
    const ups = TONICS.filter(u => S.lv[u.id]);
    const its = Object.keys(held_);
    $('pa-upc').textContent = ups.length + ' Tonics · ' + its.length + ' items';
    $('pa-ups').innerHTML = ups.length ? ups.map(u => '<div class="pu cut"><b>' + u.name + '</b><small>Taken ' + S.lv[u.id] + '/' + u.max + ' · ' + u.what + '</small></div>').join('') : '<small>No upgrades yet. Level up to pick some.</small>';
    if (its.length) $('pa-ups').innerHTML = '<div class="pitems">' + its.map(id => itemTile(itemById(id), held_[id])).join('') + '</div>' + $('pa-ups').innerHTML;
    // Stats
    const g = (b, v, t) => '<div class="pr"><span>' + t + '</span><span' + (v > b ? ' class="up"' : '') + '>' + (typeof v === 'number' && b <= 2 ? pct(v) : v) + '</span></div>';
    $('pa-stats').innerHTML = '<small class="ph">Stats</small>' + STAT_NAMES.map(([k, l]) => g(statsOf(fighter)[k], stat(k), l)).join('') + g(0, S.luck || 0, 'Luck')
      + '<small class="ph">Attack</small>' + g(1, S.dmg, 'Damage') + g(1, S.atkSpd, 'Attack speed') + g(1, 1 + player.sanity / 100, 'Sanity bonus')
      + '<small class="ph">Defense</small>' + g(DEF.hp, player.maxHp, 'Max HP') + g(1, S.move, 'Move speed') + g(1, S.pickup, 'Pickup range');
    $('pause').style.display = 'flex'; $('settings').style.display = 'none';
  }
  function closePause() { if (!pauseOpen) return; pauseOpen = false; paused = false; $('pause').style.display = 'none'; clock.getDelta(); down.clear(); }
  addEventListener('keydown', e => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    if ($('settings').style.display === 'flex') { $('settings').style.display = 'none'; return; }
    pauseOpen ? closePause() : openPause();
  });
  // Esc while the mouse is captured only releases it, so treat losing the mouse as a pause.
  document.addEventListener('pointerlockchange', () => { if (!TOUCH && !document.pointerLockElement && inGame && !paused) openPause(); });
  $('pa-continue').onclick = closePause;
  $('pa-restart').onclick = () => { sessionStorage.setItem('multiverseQuickStart', JSON.stringify({ fighter, mode, diff, mapIdx })); location.reload(); };
  $('pa-menu').onclick = () => { runOver = true; clearRunSave(); location.reload(); }; // quitting ends the run
  $('pa-giveup').onclick = () => { closePause(); hurtPlayer(player.hp); };
  $('pausebtn').onclick = openPause;
  $('bagbtn').onclick = openBag;
  addEventListener('keydown', e => { if (e.code === 'KeyB' && inGame && !pauseOpen) { $('bag').style.display === 'flex' ? $('bagclose').onclick() : openBag(); } });
  $('pa-settings').onclick = () => {
    const names = {}; for (const k of MOVE_KEYS) if (SKILLS[k]) names[k === 'skill0' ? 'basic' : k] = SKILLS[k].key + ' · ' + SKILLS[k].name;
    $('set-auto').innerHTML = Object.keys(names).map(k => '<label class="pr"><span>' + names[k] + '</span><span><input type="checkbox" data-k="' + k + '"' + (SETTINGS.auto[k] ? ' checked' : '') + '> Auto</span></label>').join('');
    $('set-auto').innerHTML += '<label class="pr"><span>Auto-aim (T toggles in game)</span><span><input type="checkbox" id="set-aim"' + (SETTINGS.autoAim ? ' checked' : '') + '> On</span></label>';
    $('set-aim').onchange = () => { SETTINGS.autoAim = $('set-aim').checked; saveSettings(); };
    $('set-auto').querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { SETTINGS.auto[i.dataset.k] = i.checked; saveSettings(); });
    const kn = c => c.replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R-Shift').replace('Key', '').replace('Mouse0', 'Left click').replace('Mouse2', 'Right click');
    const acts = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', attack: 'Manual attack', parry: 'Parry', skill4: 'Move 3', skill5: 'Move 4', dodge: 'Dodge', jump: 'Jump (hold to glide)', slide: 'Slide', aim: 'Toggle auto-aim', interact: 'Interact', riftShard: 'Open rift (Rift Shard)', skill1: 'Skill Q', skill2: 'Skill E', skill3: 'Ultimate' };
    $('set-keys').innerHTML = Object.keys(acts).map(a => '<div class="pr"><span>' + acts[a] + '</span><button class="kb" data-a="' + a + '">' + KEYS[a].map(kn).join(' / ') + '</button></div>').join('');
    $('set-keys').querySelectorAll('.kb').forEach(b => b.onclick = () => {
      b.textContent = 'Press a key...';
      const h = ev => { ev.preventDefault(); ev.stopPropagation(); removeEventListener('keydown', h, true);
        if (ev.code !== 'Escape') { KEYS[b.dataset.a] = [ev.code, ...KEYS[b.dataset.a].slice(1)]; try { localStorage.setItem('multiverseSurvivorsKeys', JSON.stringify(KEYS)); } catch (e) {} }
        b.textContent = KEYS[b.dataset.a].map(kn).join(' / '); };
      addEventListener('keydown', h, true);
    });
    $('settings').style.display = 'flex';
  };
  $('set-close').onclick = () => $('settings').style.display = 'none';
  try { const k = JSON.parse(localStorage.getItem('multiverseSurvivorsKeys')); if (k) { for (const a in k) if (KEYS[a]) KEYS[a] = k[a]; if (!k.jump) KEYS.dodge = KEYS.dodge.filter(c => c !== 'Space'); KEYS.dodge = KEYS.dodge.filter(c => c !== 'KeyC'); if (!k.riftShard) KEYS.riftShard = ['KeyC']; } } catch (e) {}
  try { const q = JSON.parse(sessionStorage.getItem('multiverseQuickStart')); if (q) { sessionStorage.removeItem('multiverseQuickStart'); if (q.diff <= meta.diffUnlocked) { diff = q.diff; drawDiffs(); } if (q.mapIdx <= meta.mapsUnlocked) { mapIdx = q.mapIdx; MAP = MAPS[mapIdx]; drawMaps(); }
    const card = document.querySelector('.sn[data-n="' + q.fighter + '"]'); if (card) card.click();
    setTimeout(() => { const b = document.querySelector('.modebtn[data-mode="' + q.mode + '"]'); if (b) b.click(); }, 0); } } catch (e) {}
  $('helpbtn').onclick = () => { const h = $('help'); h.style.display = h.style.display === 'none' ? 'block' : 'none'; };
  refreshQuest();


  // ---------- Resume a solo run ----------
  // A solo run is saved every few seconds and whenever the page is closed or hidden. If the page reloads, the browser
  // closes or the connection drops, the home screen offers to pick the run back up (this browser only, solo runs only).
  const RUN_KEY = 'nexverseRun';
  let runOver = false, runSaveT = 5;
  function runSnapshot() {
    const Sx = {}; for (const k in S) if (k !== 'fused' && typeof S[k] !== 'function') Sx[k] = S[k];
    const fused = {}; for (const id in S.fused) { const f = S.fused[id]; fused[id] = { partner: f.partner && f.partner.id, name: f.name, kind: f.kind }; }
    return { v: 1, at: Date.now(), fighter, mapIdx, diff, mode, zone, runTime, zoneTime, kills, level, xp, coins, chestsOpened, riftShards,
      hp: player.hp, maxHp: player.maxHp, ult: player.ult, pos: [player.pos.x, player.pos.z], S: Sx, fused, held: Object.assign({}, held_),
      sup: supports.map(sp => [sp.name, sp.type, ALPHA_PASSIVES.indexOf(sp.passive)]),
      gW: !!(guardian && !guardian.dead), pO: portalOpen, pF: events.some(e => e.type === 'portal' && e.final), boss: !!(bossRef && !bossRef.dead), bS: bossSpawned,
      gD: goldenDone, fE: firstEliteDropped, tm: [alphaT, supplyT, merchantT], fz: forgeZone, ac: autocorrectUsed,
      lu: $('levelup').style.display === 'flex', en: enemies.filter(e => !e.elite && !e.boss && !e.dead).length,
      tower: tower && { floor: tower.floor, hp: tower.hp, spd: tower.spd, taken: tower.taken, heal: tower.heal, elites: tower.elites, cap: tower.cap, shards: tower.shards, curses: tower.curses.slice() },
      exped: exped && { bag: exped.bag } };
  }
  function saveRun() { if (!inGame || coop.started || runOver || player.dead) return; try { localStorage.setItem(RUN_KEY, JSON.stringify(runSnapshot())); } catch (e) {} }
  function clearRunSave() { try { localStorage.removeItem(RUN_KEY); } catch (e) {} }
  function loadRunSave() { try { const r = JSON.parse(localStorage.getItem(RUN_KEY)); return r && r.v === 1 && r.fighter && MAPS[r.mapIdx] ? r : null; } catch (e) { return null; } }
  addEventListener('pagehide', saveRun);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(); });
  function resumeRun(r) {
    $('resumem').style.display = 'none';
    chosen = r.fighter; mapIdx = r.mapIdx; MAP = MAPS[mapIdx]; diff = r.diff; runMode = r.mode;
    hideScreens(); document.querySelector('.modebtn[data-mode=' + r.mode + ']').onclick();
    if (r.mode === 'normal' && r.zone > 0) { clearZoneObjects(); zone = Math.min(r.zone, MAP.zones.length - 1); applyZone(); if (!inShrine()) { placeEvents(); placeAltar(); } }
    // stats, moves, items, companions
    Object.assign(S, r.S); S.fused = {};
    for (const id in r.fused) { const f = r.fused[id]; const partner = MOVE_KEYS.map(k => SKILLS[k]).find(sk => sk && sk.id === f.partner); if (partner) S.fused[id] = { partner, name: f.name, kind: f.kind }; }
    for (const k in held_) delete held_[k]; Object.assign(held_, r.held);
    for (const [nm, tp, pi] of r.sup || []) makeSupport(nm, tp, ALPHA_PASSIVES[pi] || ALPHA_PASSIVES[0], false);
    runTime = r.runTime; zoneTime = r.zoneTime; kills = r.kills; level = r.level; xp = r.xp; coins = r.coins; chestsOpened = r.chestsOpened; riftShards = r.riftShards;
    player.maxHp = r.maxHp; player.hp = Math.max(1, Math.min(r.maxHp, r.hp)); player.ult = r.ult || 0; player.iframeT = 2.5;
    firstEliteDropped = r.fE; [alphaT, supplyT, merchantT] = r.tm; forgeZone = r.fz; autocorrectUsed = r.ac;
    // where the map was at
    if (r.mode === 'normal') {
      goldenDone = r.gD;
      if (r.gW) wakeGuardian();
      else if (r.pO) { removeAltar(); bossSpawned = true; openPortal(r.pF); }
      else if (r.boss) { bossSpawned = false; zoneTime = BOSS_TIME; }
      else bossSpawned = r.bS;
    }
    if (r.tower) { Object.assign(tower, r.tower); towerFloor(); }
    else { player.pos.x = r.pos[0]; player.pos.z = r.pos[1]; }
    if (r.exped) { exped.bag = r.exped.bag; drawBag(); }
    if (!r.tower) for (let i = 0; i < Math.min(r.en || 0, 40); i++) spawnAroundPlayer(); // no free screen-clear by reloading
    setupHud(); renderItems(); renderSupports(); drawRiftChip();
    popup('RUN RESUMED', '#9fe8ff');
    if (r.lu) setTimeout(() => showLevelUp(), 400); // the level-up you hadn't picked yet
  }
  function offerResume() {
    const r = loadRunSave(); if (!r || inGame) return;
    const modeName = { normal: 'Classic', endless: 'Survival', tower: 'Tower', expedition: 'Expedition' }[r.mode] || r.mode;
    const where = r.mode === 'normal' ? 'Zone ' + (r.zone + 1) + ' of ' + MAPS[r.mapIdx].zones.length : r.mode === 'tower' && r.tower ? 'Floor ' + r.tower.floor : '';
    $('rsinfo').innerHTML = '<img src="' + charPortrait(r.fighter) + '"><div><b>' + esc(r.fighter) + '</b><span>' + esc(MAPS[r.mapIdx].name) + ' · ' + modeName + (where ? ' · ' + where : '') + '</span><span>Level ' + r.level + ' · ' + fmtTime(r.runTime) + ' · ' + r.kills + ' kills</span></div>';
    $('resumem').style.display = 'flex';
  }
  $('rsgo').onclick = () => { const r = loadRunSave(); if (r) resumeRun(r); else $('resumem').style.display = 'none'; };
  $('rsquit').onclick = () => { clearRunSave(); $('resumem').style.display = 'none'; };
  setTimeout(() => { try { offerResume(); } catch (e) { console.error('Resume failed', e); } }, 50);


  // ---------- First-time guide (PokeBonk-style chapters) ----------
  // Shows once, the first time someone opens the site. Esc or "Skip guide" closes it.
  const GKEY = (k, c) => '<span class="gkey" style="--kc:' + (c || '#6a7090') + '">' + k + '</span>';
  const gPort = (n, sz) => '<img class="gport" style="width:' + (sz || 64) + 'px;height:' + (sz || 64) + 'px" src="' + charPortrait(n) + '">';
  const gIco = h => '<i class="gico">' + h + '</i>';
  const gItem = id => gIco(itemIcon(id));
  const gTxt = t => gIco('<b>' + t + '</b>');
  const GUIDE = [
    ['First steps', '#e05a62', [
      ['Welcome to NeXverse!', 'A multiverse <b>survivor</b>: your fighter takes on ever-bigger hordes from other worlds. You move, dodge and decide how they grow stronger.',
        [[gTxt('&#8982;'), 'Your moves fire <b>on their own</b>: you just move, and aim if you want.'], [gItem('tome'), 'Level up, <b>pick cards</b> and get stronger mid-run.'], [gItem('crown'), 'Beat the <b>guardians</b> and the map\'s <b>shrine boss</b> to win.'], [gItem('coinpurse'), 'Every run gives rewards to upgrade outside of it.']],
        () => '<div class="gcenter">' + moveArt('basic_Krillion') + '</div>'],
      ['Controls', 'You\'re playing with <b>keyboard and mouse</b>. You can change any key in Settings.',
        [[gTxt('W'), '<b>WASD</b> to move and the <b>mouse</b> for the camera (click the game to lock the pointer).'], [gTxt('&#9251;'), '<b>Space</b> jumps (hold to glide), <b>Shift</b> slides and <b>L</b> dodges.'], [gTxt('F'), '<b>F</b> interacts: chests, altars, portals, captures.'], [gTxt('R'), '<b>R</b> is your Ultimate, <b>C</b> opens a rift and <b>Esc</b> pauses.']],
        () => '<div class="gkeys"><div>' + GKEY('W', '#3fbf7f') + '</div><div>' + GKEY('A', '#3fbf7f') + GKEY('S', '#3fbf7f') + GKEY('D', '#3fbf7f') + '</div><div>' + GKEY('Shift') + GKEY('Space', '#e05a62') + GKEY('F', '#f0a83a') + GKEY('R', '#a079ee') + GKEY('C') + '</div></div>'],
    ]],
    ['The run', '#2fae6e', [
      ['Zones, guardians and portal', 'A classic run is <b>3 zones</b> on a new map each time. Level up, get ready and wake the <b>guardian</b> at its altar.',
        [[gItem('crown'), 'Defeat the guardian to open the <b>portal</b> to the next zone.'], [gTxt('&#9733;'), 'After zone 3, the portal leads to the <b>shrine</b>: the final battle against the map\'s boss.'], [gTxt('!'), 'When time runs out, the guardian wakes up on its own.']],
        () => '<div class="gpath"><span style="--c:#3fbf7f">Zone 1</span><span style="--c:#f0a83a">Zone 2</span><span style="--c:#e05a62">Zone 3</span><span style="--c:#a079ee">Shrine</span></div>'],
      ['Experience and leveling up', 'Defeated enemies drop <b>XP shards</b>. When you level up you pick <b>one card</b>: a new move, a move upgrade or a <b>Tonic</b>.',
        [[gTxt('&#8635;'), '<b>Refresh</b> swaps out the cards.'], [gTxt('&#187;'), '<b>Skip</b> takes nothing.'], [gTxt('&#10005;'), '<b>Banish</b> removes a card for the rest of the run.'], [gTxt('1-3'), 'Pick with the mouse or with keys <b>1 to 3</b>.']],
        () => '<div class="gcards"><div style="--c:#5aa2ee">' + moveArt('plankton') + '<b>New move</b></div><div style="--c:#a079ee">' + moveArt('deepcut') + '<b>Upgrade</b></div><div style="--c:#72cc86">' + tonicArt('spa') + '<b>Tonic</b></div></div>'],
      ['Moves, Tonics and stats', 'You start with your basic move and fill the slots as you go. Each move levels up to <b>level 8</b>.',
        [[gTxt('6'), 'Six stats: <b>HP, Attack, Defense, Sp. Atk, Sp. Def, Speed</b>. Each move scales with one of them.'], [gIco(tonicArt('atk').replace(/class="cart[^"]*"/, 'class="gmini"')), '<b>Tonics</b> raise your stats. Rarer cards give more.'], [gTxt('8+8'), 'Two moves at level 8 can be fused at the <b>Nexus Forge</b>.']],
        () => '<div class="gcenter grow">' + tonicArt('hp') + tonicArt('atk') + tonicArt('spa') + tonicArt('spe') + '</div>'],
      ['Your Ultimate', 'Every fighter has an <b>Ultimate</b>, unlocked from the start. It charges as you deal damage.',
        [[gTxt('R'), 'When the round button is full, press <b>R</b>.'], [gTxt('&#8593;'), 'It can\'t be leveled: it grows with the <b>stat</b> it scales with.']],
        () => '<div class="gcenter">' + moveArt('krillion') + '</div>'],
      ['Types and statuses', 'Fighters, moves and enemies have <b>types</b>. Some moves leave <b>statuses</b> like Burn, Stun or Sleep.',
        [[gTxt('2x'), 'Hit an enemy with a type it\'s weak to for extra damage.'], [gTxt('&#9673;'), 'Each map\'s enemies have their own types: pick the right fighter.']],
        () => '<div class="gcenter grow">' + ['Water', 'Fire', 'Nature', 'Storm', 'Ice', 'Metal', 'Shadow', 'Star'].map(t => '<span class="gtype" style="background:' + TYPE_COLORS[t] + '">' + t + '</span>').join('') + '</div>'],
      ['Gold, chests and items', 'Enemies drop <b>Gold</b>. Open the map\'s <b>chests</b> for items that stay with you the whole run.',
        [[gItem('coinpurse'), 'Each chest gives one item: <b>Take</b> it or <b>Sell</b> it.'], [gItem('lens'), 'Items go from <b>Common</b> to <b>Legendary</b> and say how many you can stack.'], [gItem('whistle'), 'A <b>Merchant</b> shows up now and then to sell items.']],
        () => '<div class="gcenter grow">' + ['whetstone', 'boots', 'lens', 'charm', 'heart', 'crown'].map(i => '<span class="gitem">' + itemIcon(i) + '</span>').join('') + '</div>'],
      ['Alphas and companions', '<b>Alphas</b> are big, tough enemies. Beat one and you can <b>capture</b> it: it fights with you for the rest of the run.',
        [[gItem('collar'), 'Companions follow you and attack on their own.'], [gItem('whistle'), 'Some items make your companions stronger.']],
        () => '<div class="gcenter">' + gPort(fighter || 'Krillion', 90) + '</div>'],
      ['Rifts and the Nexus Forge', 'Earn <b>Rift Shards</b> on the map, then press <b>C</b> to open a <b>challenge rift</b> for big rewards.',
        [[gTxt('C'), 'Rifts are short challenges: survive, hunt or race.'], [gTxt('&#9881;'), 'The <b>Nexus Forge</b> fuses two level-8 moves into a stronger one.'], [gTxt('&#8986;'), 'Your run is <b>saved</b>: close the page and pick it up later.']],
        () => '<div class="gcenter"><span class="gportal"></span></div>'],
    ]],
    ['Game modes', '#7a5ae0', [
      ['Classic and Survival', '<b>Classic</b>: clear the zones and the shrine. <b>Survival</b>: no portals, a non-stop horde. How long can you last?',
        [[gTxt('&#9733;'), 'Winning a map unlocks the next one.'], [gTxt('&#9201;'), 'Survival has its own leaderboard, by time.']],
        () => '<div class="gpath"><span style="--c:#3fbf7f">Desert</span><span style="--c:#5aa2ee">Ocean</span><span style="--c:#a079ee">City</span></div>'],
      ['Tower and Expedition', '<b>Tower</b>: short floors with stacking curses. <b>Expedition</b>: grab loot and extract before the red night.',
        [[gTxt('&#9650;'), 'Each Tower floor adds a curse: how high can you climb?'], [gTxt('&#9790;'), 'In Expedition, the night comes at 8 minutes. Extract to keep your loot.']],
        () => '<div class="gcenter grow"><span class="gtype" style="background:#a079ee">Tower</span><span class="gtype" style="background:#e05a62">Expedition</span></div>'],
      ['Co-op', 'Play Classic or Survival with <b>up to 3 friends</b>, each with their own fighter, on the same map.',
        [[gTxt('#'), '<b>Host a room</b> and share the 4-letter code, or join a friend\'s.'], [gTxt('+'), 'Knocked down? A teammate <b>revives</b> you by standing next to you.'], [gTxt('XP'), 'Every kill gives XP to <b>everyone</b>.']],
        () => '<div class="gcenter grow">' + ['N', 'X', 'V', 'S'].map(k => GKEY(k, '#a079ee')).join('') + '</div>'],
    ]],
    ['Community', '#3a7be0', [
      ['Leaderboards and clans', 'The <b>leaderboard</b> ranks Tower climbs, Expeditions and map clears. Join a <b>clan</b> or start your own.',
        [[gItem('crown'), 'Your best runs show up with your clan tag.'], [gTxt('&#9873;'), 'Clans hold up to 20 members.']],
        () => '<div class="gcenter grow">' + gPort('Krillion', 70) + gPort('Noctia', 90) + '</div>'],
      ['You\'re ready!', 'You\'ll discover the rest as you play: each system explains itself the first time it shows up.',
        [[gTxt('&#9654;'), 'Start with a run on <b>Normal</b> in the Desert Ruins.'], [gItem('tome'), 'Make an <b>account</b> to keep your progress on any device.']],
        () => '<div class="gcenter">' + gPort(fighter || 'Krillion', 110) + '<span class="gluck">Good luck!</span></div>'],
    ]],
  ];
  const GPAGES = []; GUIDE.forEach(([name, col, pages], ci) => pages.forEach((pg, pi) => GPAGES.push({ ci, pi, n: pages.length, name, col, pg })));
  let gIdx = 0;
  function drawGuide() {
    const P = GPAGES[gIdx], [title, desc, rows, art] = P.pg;
    const el = $('guide'); el.style.setProperty('--gc', P.col);
    $('gtabs').innerHTML = GUIDE.map(([name, col], i) => '<span class="gtab' + (i === P.ci ? ' on' : '') + (i < P.ci ? ' done' : '') + '" style="--tc:' + col + '"><i>' + (i + 1) + '</i>' + (i === P.ci ? name : '') + '</span>').join('');
    $('gart').innerHTML = art();
    $('gtext').innerHTML = '<div class="ghead"><span>CHAPTER ' + (P.ci + 1) + ' · ' + P.name.toUpperCase() + '</span><em>' + (P.pi + 1) + '/' + P.n + '</em></div><h2>' + title + '</h2><p>' + desc + '</p>' + rows.map(([ic, t]) => '<div class="grow2">' + ic + '<span>' + t + '</span></div>').join('');
    $('gbar').innerHTML = GPAGES.map((q, i) => '<u style="' + (i <= gIdx ? 'background:' + q.col : '') + (i === gIdx ? ';flex:2' : '') + '"></u>').join('');
    $('gcount').textContent = (gIdx + 1) + ' / ' + GPAGES.length;
    $('gback').disabled = gIdx === 0;
    const last = gIdx === GPAGES.length - 1; $('gnext').textContent = last ? 'Let\'s play!' : 'Next'; $('gnext').classList.toggle('last', last);
  }
  function openGuide() { gIdx = 0; drawGuide(); $('guide').style.display = 'flex'; }
  function closeGuide() { $('guide').style.display = 'none'; try { localStorage.setItem('nxGuideDone', '1'); } catch (e) {} }
  $('gnext').onclick = () => { if (gIdx === GPAGES.length - 1) return closeGuide(); gIdx++; drawGuide(); };
  $('gback').onclick = () => { if (gIdx > 0) { gIdx--; drawGuide(); } };
  $('gskip').onclick = closeGuide;
  addEventListener('keydown', e => { if ($('guide').style.display !== 'flex') return; if (e.key === 'Escape') closeGuide(); else if (e.key === 'ArrowRight' || e.key === 'Enter') $('gnext').onclick(); else if (e.key === 'ArrowLeft') $('gback').onclick(); });
  if ($('helpbtn')) { const h = $('helpbtn').onclick; $('helpbtn').onclick = e => { if (!inGame) return openGuide(); if (h) h(e); }; }
  setTimeout(() => { try { if (!localStorage.getItem('nxGuideDone') && !loadRunSave()) openGuide(); } catch (e) {} }, 60);

  function loop() {
    const rdt = Math.min(clock.getDelta(), 0.05); if (slowT > 0) slowT -= rdt; const dt = rdt * (slowT > 0 ? 0.3 : 1);
    if (freezeT > 0) freezeT -= dt;
    else if (!paused || (coop.started && inGame)) { coopFrozen = paused; if (!player.dead || coopHostRun()) runSystems(dt); update(dt); coopFrozen = false; }
    else if (!inGame) { // main menu: slowly circle the world behind the menu
      camYaw += dt * 0.06; playerMesh.visible = false; shadow.visible = false;
      const px = player.pos.x, pz = player.pos.z, py = groundY(px, pz);
      camera.position.set(px + Math.sin(camYaw) * 16, py + 7, pz + Math.cos(camYaw) * 16); camera.lookAt(px, py + 1.5, pz);
      for (const m of swayMats) { m.uniforms.time.value = clock.elapsedTime; }
      updateWalkers(dt);
    }
    if (inGame) coopTick(rdt);
    if (inGame && !paused) { runSaveT -= rdt; if (runSaveT <= 0) { runSaveT = 5; saveRun(); } }
    if (inGame && !playerMesh.visible) { playerMesh.visible = true; shadow.visible = true; }
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();
})();
