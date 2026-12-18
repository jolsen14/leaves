(() => {
'use strict';
const KEY = 'leaves.v1';
const COLORS = { happy: '#fbbf24', relaxed: '#3fb950', social: '#58a6ff', relieved: '#a5d6ff', guilty: '#f78166', regretful: '#c2564d', anxious: '#db61a2', tired: '#8b949e', bored: '#8b949e', stressed: '#f0883e', lonely: '#a371f7', excited: '#56d4dd', fine: '#6e7681' };
const GOOD = ['happy', 'relaxed', 'social', 'relieved'];
const BEFORE = ['bored', 'stressed', 'anxious', 'lonely', 'tired', 'excited', 'fine'];
const AFTER = ['happy', 'relaxed', 'social', 'relieved', 'anxious', 'guilty', 'regretful', 'tired'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- storage ----------
const blank = () => ({ v: 1, setup: false, name: '', target: 10, uses: [], demo: false, stash: null, deleted: {}, su: 0, auth: null, lastSync: 0 });
let S;
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
  return blank();
}
// Change tracking for sync: stamp edited uses, record deletions, stamp settings.
let seen = {}, seenSet = '';
const body = (u) => JSON.stringify([u.d, u.t, u.before || '', u.after || '', u.note || '', u.ctx || '']);
function snap() { seen = {}; S.uses.forEach((u) => { seen[u.id] = body(u); }); seenSet = S.name + '|' + S.target; }
function stamp() {
  if (S.demo) return;
  const now = Date.now(), ids = {};
  S.uses.forEach((u) => { ids[u.id] = 1; if (seen[u.id] !== body(u)) { u.u = now; delete S.deleted[u.id]; } });
  Object.keys(seen).forEach((id) => { if (!ids[id]) S.deleted[id] = now; });
  if (seenSet !== S.name + '|' + S.target) S.su = now;
  snap();
}
function save() {
  stamp();
  if (typeof Sync !== 'undefined') Sync.soon();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save on this device.'); }
}
S = load();
S.deleted = S.deleted || {};
snap();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => localDate(new Date());
const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const ms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const days = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
const addDays = (s, n) => new Date(ms(s) + n * 86400000).toISOString().slice(0, 10);
const dt = (s) => new Date(ms(s));
const short = (s) => MON[dt(s).getUTCMonth()] + ' ' + dt(s).getUTCDate();
const long = (s) => DOW[dt(s).getUTCDay()] + ', ' + short(s);
const time12 = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return ((h + 11) % 12 + 1) + ':' + pad(m) + (h < 12 ? ' AM' : ' PM'); };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- derived data ----------
function events() {
  const list = S.uses.slice().sort((a, b) => (a.d + a.t < b.d + b.t ? -1 : 1));
  return list.map((u, i) => Object.assign({}, u, { gap: i === 0 ? null : days(list[i - 1].d, u.d) }));
}
function count(list, key) {
  const m = {};
  list.forEach((e) => { if (e[key]) m[e[key]] = (m[e[key]] || 0) + 1; });
  return Object.keys(m).map((k) => ({ key: k, name: cap(k), n: m[k] })).sort((a, b) => b.n - a.n);
}
function metrics() {
  const ev = events();
  const T = S.target;
  const t = today();
  const last = ev[ev.length - 1];
  const gaps = ev.filter((e) => e.gap !== null).map((e) => e.gap);
  const last10 = gaps.slice(-10);
  const avg = last10.length ? last10.reduce((a, b) => a + b, 0) / last10.length : null;
  const since = last ? Math.max(0, days(last.d, t)) : null;
  let wait = null;
  if (last) {
    const prev = gaps.slice(-9);
    const sum = prev.reduce((a, b) => a + b, 0);
    const need = Math.max(0, Math.ceil(T * (prev.length + 1) - sum));
    if (since >= need) {
      wait = { lead: 'You are past the mark.', date: 'A use today', tail: 'would keep your average at ' + ((sum + since) / (prev.length + 1)).toFixed(1) + ' days.' };
    } else {
      wait = { lead: 'Hold off until', date: long(addDays(last.d, need)), tail: prev.length ? 'and your last-' + (prev.length + 1) + ' average reaches ' + T + ' days.' : 'to make a ' + T + '-day gap.' };
    }
  }
  const in90 = ev.filter((e) => days(e.d, t) <= 90);
  return { ev, T, t, last, gaps, avg, since, wait, in90 };
}

// ---------- UI state ----------
let tab = (location.hash || '').slice(1);
if (!['overview', 'history', 'feelings', 'goals'].includes(tab)) tab = 'overview';
let fwin = '90d';
let sheet = null; // {id?, d, t, before, after, note, ctx, confirmDel}
let lastUndo = null;
let confirmErase = false;
let authSheet = null; // {mode:'in'|'up'|'forgot'|'reset', email, msg, busy, token}
let pendingWho = false;
const $ = (id) => document.getElementById(id);

function render() {
  document.querySelectorAll('nav [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const titles = { overview: 'Overview', history: 'History', feelings: 'Feelings', goals: 'Goals and settings' };
  $('title').textContent = titles[tab];
  $('sub').textContent = (S.name || 'Leaves') + ' · goal ' + S.target + ' days between uses';
  const m = metrics();
  let h = S.demo ? '<div class="banner"><span>Showing demo data. Your own log is set aside.</span><button data-act="exitDemo">Exit demo</button></div>' : '';
  h += ({ overview, history, feelings, goals })[tab](m);
  $('main').innerHTML = h;
  renderLayer();
}

function emptyState() {
  return '<div class="card empty"><img src="icons/icon-192.png" alt=""><h2>Nothing logged yet</h2>' +
    '<span class="mute small">When you use, tap <b>Log a use</b>. Leaves counts the days between uses and how each one made you feel.</span>' +
    '<button class="btn" data-act="demo">Explore with demo data</button></div>';
}

function overview(m) {
  if (!m.last) return emptyState();
  const T = m.T;
  let h = '<div class="card"><div style="display:flex;align-items:baseline;gap:10px"><span class="mono big" style="color:' + (m.since >= T ? 'var(--acc)' : 'var(--ink)') + '">' + m.since + '</span>' +
    '<span style="font-size:16px;font-weight:600">' + (m.since === 1 ? 'day' : 'days') + ' since last use</span></div>' +
    '<span class="small mute">Last: ' + long(m.last.d) + (m.last.t ? ' at ' + time12(m.last.t) : '') + (m.last.after ? ' · felt ' + esc(m.last.after) : '') + '</span>' +
    '<div class="hint">' + m.wait.lead + ' <b>' + m.wait.date + '</b> ' + m.wait.tail + '</div></div>';
  const avgTxt = m.avg === null ? '–' : m.avg.toFixed(1);
  h += '<div class="stats">' +
    '<div class="stat"><span class="tiny mute">Avg gap, last 10</span><span class="v mono" style="color:' + (m.avg !== null && m.avg >= T ? 'var(--acc)' : 'var(--ink)') + '">' + avgTxt + '<small>/' + T + '</small></span></div>' +
    '<div class="stat"><span class="tiny mute">Uses, 90 days</span><span class="v mono">' + m.in90.length + '</span></div>' +
    '<div class="stat"><span class="tiny mute">Longest gap</span><span class="v mono">' + (m.gaps.length ? Math.max(...m.gaps) + '<small> d</small>' : '–') + '</span></div></div>';
  // gap bars
  const recent = m.ev.slice(-12).filter((e) => e.gap !== null);
  const H = 96, top = Math.max(T * 1.5, m.since, ...recent.map((e) => e.gap), 1);
  const px = (g) => Math.max(3, Math.round((Math.min(g, top) / top) * (H - 16)));
  let bars = recent.map((e) => '<div class="col"><span class="mono">' + e.gap + '</span><i style="height:' + px(e.gap) + 'px;background:' + (e.gap >= T ? 'var(--acc)' : 'var(--bar)') + '"></i></div>').join('');
  bars += '<div class="col"><span class="mono" style="color:var(--acc)">' + m.since + '</span><i style="height:' + px(m.since) + 'px;border:2px dashed var(--acc);border-bottom:0"></i></div>';
  h += '<div class="card"><div class="row"><h2>Days between uses</h2><span class="tiny mute legend">' + T + '-day goal</span></div>' +
    '<div class="chart" style="height:' + H + 'px"><div class="goal" style="bottom:' + px(T) + 'px"></div>' + bars + '</div>' +
    '<div class="row tiny mute mono"><span>' + (recent[0] ? short(recent[0].d) : '') + '</span><span>' + (recent.length ? recent.length + ' most recent gaps' : 'Gaps show after your second use') + '</span><span style="color:var(--acc)">now</span></div></div>';
  // feelings strip
  const f90 = count(m.in90, 'after');
  if (f90.length) {
    h += '<div class="card"><div class="row"><h2>How it made you feel</h2><span class="tiny mute">last 90 days</span></div>' +
      '<div class="strip">' + f90.map((f) => '<div style="flex-grow:' + f.n + ';background:' + (COLORS[f.key] || '#8b949e') + '"></div>').join('') + '</div>' +
      '<div class="keys">' + f90.map((f) => '<span><span class="dot" style="background:' + (COLORS[f.key] || '#8b949e') + '"></span>' + esc(f.name) + ' ' + f.n + '</span>').join('') + '</div></div>';
  }
  h += '<div class="list"><h2 style="margin:6px 0 0;font-size:15px">Recent uses</h2>' + m.ev.slice(-3).reverse().map(item).join('') +
    '<button class="link" data-tab="history">See all ' + m.ev.length + (m.ev.length === 1 ? ' use' : ' uses') + '</button></div>';
  return h;
}

function item(e) {
  const T = S.target;
  const gapTxt = e.gap === null ? 'First log' : e.gap === 0 ? 'Same day' : e.gap + '-day gap';
  const feel = e.before || e.after ? '<span class="small"><span class="dot" style="background:' + (COLORS[e.after] || '#8b949e') + '"></span>' + (e.before && e.after ? esc(e.before) + ' → ' + esc(e.after) : e.after ? 'felt ' + esc(e.after) : 'before: ' + esc(e.before)) + '</span>' : '';
  const sub = [e.ctx ? cap(e.ctx) : '', e.note ? '“' + e.note + '”' : ''].filter(Boolean).join(' · ');
  return '<button class="item" data-edit="' + esc(e.id) + '"><span class="when"><span class="mono small">' + short(e.d) + '</span><span class="mono tiny mute">' + time12(e.t) + '</span></span>' +
    '<span class="body"><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="pill' + (e.gap !== null && e.gap >= T ? ' ok' : '') + '">' + gapTxt + '</span>' + feel + '</span>' +
    (sub ? '<span class="tiny mute">' + esc(sub) + '</span>' : '') + '</span></button>';
}

function history(m) {
  if (!m.last) return emptyState();
  const mg = Math.max(1, Math.floor(30 / m.T));
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    months.push({ key, label: MON[d.getMonth()].charAt(0), n: m.ev.filter((e) => e.d.startsWith(key)).length });
  }
  const H = 92, top = Math.max(mg * 2, ...months.map((x) => x.n), 1);
  const px = (n) => Math.max(2, Math.round((n / top) * (H - 16)));
  let h = '<div class="card"><div class="row"><h2>Uses per month</h2><span class="tiny mute legend">' + mg + ' or fewer fits</span></div>' +
    '<div class="chart" style="height:' + H + 'px;gap:4px"><div class="goal" style="bottom:' + px(mg) + 'px"></div>' +
    months.map((x) => '<div class="col"><span class="mono">' + x.n + '</span><i style="height:' + px(x.n) + 'px;background:' + (x.n <= mg ? 'var(--acc)' : 'var(--bar)') + '"></i></div>').join('') + '</div>' +
    '<div style="display:flex;gap:4px">' + months.map((x) => '<span class="mono tiny mute" style="flex:1;text-align:center">' + x.label + '</span>').join('') + '</div></div>';
  const groups = {};
  m.ev.slice().reverse().forEach((e) => { (groups[e.d.slice(0, 7)] = groups[e.d.slice(0, 7)] || []).push(e); });
  h += '<div class="list">' + Object.keys(groups).sort().reverse().map((k) => {
    const l = groups[k];
    return '<div class="group"><span>' + MON[+k.slice(5) - 1] + ' ' + k.slice(0, 4) + '</span><span>' + l.length + (l.length === 1 ? ' use' : ' uses') + '</span></div>' + l.map(item).join('');
  }).join('') + '</div><p class="tiny mute" style="text-align:center">Tap a use to edit or delete it.</p>';
  return h;
}

function feelings(m) {
  if (!m.last) return emptyState();
  const wl = fwin === '90d' ? m.in90 : m.ev;
  let h = '<div class="seg">' + [['90d', 'Last 90 days'], ['all', 'All time']].map(([k, l]) => '<button data-win="' + k + '" class="' + (k === fwin ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  const withGap = m.ev.filter((e) => e.gap !== null && e.after);
  const longW = withGap.filter((e) => e.gap >= m.T), shortW = withGap.filter((e) => e.gap < m.T);
  const pct = (l) => Math.round((100 * l.filter((e) => GOOD.includes(e.after)).length) / l.length);
  h += '<div class="card"><span class="small mute">Does waiting help?</span>';
  if (longW.length >= 2 && shortW.length >= 2) {
    h += '<span style="font-size:16px;line-height:1.45">After waits of <b>' + m.T + '+ days</b> you felt good <b style="color:var(--acc)">' + pct(longW) + '%</b> of the time, vs <b>' + pct(shortW) + '%</b> after shorter waits.</span>';
  } else {
    h += '<span style="font-size:15px">Log a few more uses, some after long waits and some after short ones, and Leaves will compare how you felt.</span>';
  }
  h += '</div>';
  const fa = count(wl, 'after'), maxF = Math.max(1, ...fa.map((f) => f.n));
  h += '<div class="card"><h2>Feeling after · ' + wl.length + (wl.length === 1 ? ' use' : ' uses') + '</h2>' +
    (fa.length ? fa.map((f) => '<div class="hbar"><span class="n">' + esc(f.name) + '</span><span class="t"><i style="width:' + Math.round((f.n / maxF) * 100) + '%;background:' + (COLORS[f.key] || '#8b949e') + '"></i></span><span class="c mono">' + f.n + '</span></div>').join('') : '<span class="small mute">No feelings logged in this period.</span>') + '</div>';
  const fb = count(wl, 'before').slice(0, 6);
  const pairs = {};
  wl.forEach((e) => { if (e.before && e.after) { const k = cap(e.before) + ' → ' + e.after; pairs[k] = (pairs[k] || 0) + 1; } });
  const pl = Object.keys(pairs).map((k) => ({ name: k, n: pairs[k] })).sort((a, b) => b.n - a.n).slice(0, 6);
  const mini = (title, list) => '<div class="card" style="padding:12px"><h2 style="font-size:14px">' + title + '</h2>' +
    (list.length ? list.map((f) => '<div class="row small"><span>' + esc(f.name) + '</span><span class="mono mute">' + f.n + '</span></div>').join('') : '<span class="small mute">Nothing yet</span>') + '</div>';
  h += '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">' + mini('Feeling before', fb) + mini('Most common shifts', pl) + '</div>';
  return h;
}

function goals(m) {
  const mg = Math.max(1, Math.floor(30 / S.target));
  let h = '<div class="card"><h2>Days between uses goal</h2><div class="stepper">' +
    '<button class="sq" data-act="dec" aria-label="Fewer days">−</button>' +
    '<div style="display:flex;flex-direction:column;align-items:center"><span class="mono" style="font-size:38px;font-weight:600;color:var(--acc)">' + S.target + '</span><span class="small mute">days, on average</span></div>' +
    '<button class="sq" data-act="inc" aria-label="More days">+</button></div>' +
    '<span class="small mute">Averaged over your last 10 gaps. That is about ' + mg + (mg === 1 ? ' use' : ' uses') + ' a month.' + (m.avg !== null ? ' Your current average is ' + m.avg.toFixed(1) + ' days.' : '') + '</span></div>';
  h += '<div class="card"><label class="small" for="vname" style="font-weight:600">What are you tracking?</label>' +
    '<input id="vname" class="text" maxlength="40" placeholder="For example: drinking" value="' + esc(S.name) + '" autocomplete="off"></div>';
  h += syncCard();
  h += '<div class="card" style="gap:0;padding-block:4px">' +
    '<button class="setting" data-act="export"><span>Export my data as CSV</span><span class="mute">›</span></button>' +
    '<button class="setting" data-act="import"><span>Import a CSV backup</span><span class="mute">›</span></button>' +
    (S.demo ? '<button class="setting" data-act="exitDemo"><span>Exit demo and return to my log</span><span class="mute">›</span></button>'
      : '<button class="setting" data-act="demo"><span>Explore with demo data</span><span class="mute">›</span></button>') +
    '<button class="setting danger" data-act="erase"><span>' + (confirmErase ? 'Tap again to erase everything' : 'Erase all my data') + '</span><span>' + (confirmErase ? '!' : '') + '</span></button></div>';
  h += '<p class="tiny mute" style="line-height:1.5;padding:0 4px">' + (S.auth ? 'Your log is saved on this device and in your private Leaves account. Only you can read it after signing in.' : 'Your log stays on this device only. Sign in to back it up and sync it, or export a CSV now and then, since deleting the app from your home screen deletes its data.') + '</p>';
  return h;
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
}
function syncCard() {
  if (!S.auth) {
    return '<div class="card"><h2>Sync across devices</h2><span class="small mute">Sign in to keep your log backed up and the same on your phone and other devices.</span>' +
      '<button class="btn primary" data-act="auth">Sign in or create account</button></div>';
  }
  const st = S.demo ? 'Paused while showing demo data.' : (Sync.status || (S.lastSync ? 'Synced ' + ago(S.lastSync) : 'Not synced yet'));
  return '<div class="card" style="gap:0;padding-block:8px 4px"><div style="display:flex;flex-direction:column;gap:2px;padding-bottom:8px"><h2>Sync</h2>' +
    '<span class="small">Signed in as ' + esc(S.auth.email || 'your account') + '</span><span class="small mute">' + esc(st) + '</span></div>' +
    '<button class="setting" data-act="syncNow"><span>Sync now</span><span class="mute">›</span></button>' +
    '<button class="setting" data-act="signOut"><span>Sign out</span><span class="mute">›</span></button></div>';
}

// ---------- layer: sheet, setup, toast ----------
let toastTimer = null, toastMsg = null;
function toast(msg, undo) {
  toastMsg = { msg, undo: !!undo };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastMsg = null; lastUndo = null; renderLayer(); }, 6000);
  renderLayer();
}
function renderLayer() {
  let h = '';
  if (!S.setup) {
    h += '<div class="full"><img src="icons/icon-192.png" alt=""><h1>Leaves</h1>' +
      '<span class="mute" style="font-size:16px">Space out the things you want less of. Log each use and how it made you feel, and Leaves tracks the days in between.</span>' +
      '<label class="small" for="sname" style="font-weight:600">What are you tracking?</label>' +
      '<input id="sname" class="text" maxlength="40" placeholder="For example: drinking" autocomplete="off" value="' + esc(S.name) + '">' +
      '<div class="small" style="font-weight:600">Goal: days between uses, on average</div>' +
      '<div class="stepper"><button class="sq" data-act="dec" aria-label="Fewer days">−</button><span class="mono" style="font-size:34px;font-weight:600;color:var(--acc)">' + S.target + '</span><button class="sq" data-act="inc" aria-label="More days">+</button></div>' +
      '<button class="btn primary" data-act="start">Start tracking</button>' +
      '<button class="link" style="text-align:center" data-act="auth">Already use Leaves? Sign in</button>' +
      '<button class="link" style="text-align:center;margin-top:-12px" data-act="demoStart">Or look around with demo data</button></div>';
  }
  if (sheet) {
    const s = sheet;
    const chips = (list, sel, key) => list.map((n) => '<button class="chip' + (n === sel ? ' on' : '') + '" data-chip="' + key + '" data-v="' + n + '" aria-pressed="' + (n === sel) + '">' + cap(n) + '</button>').join('');
    let gapNote = '';
    const ev = events().filter((e) => e.id !== s.id && e.d + e.t <= s.d + s.t);
    if (ev.length) gapNote = days(ev[ev.length - 1].d, s.d) + '-day gap';
    h += '<div class="scrim" data-act="closeBg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shT">' +
      '<div class="row"><h3 id="shT">' + (s.id ? 'Edit use' : 'Log a use') + '</h3><span class="small mute">' + gapNote + '</span></div>' +
      '<div class="when2"><input type="date" id="fd" class="text" value="' + s.d + '" max="' + today() + '" aria-label="Date"><input type="time" id="ft" class="text" value="' + s.t + '" aria-label="Time"></div>' +
      '<span class="lab">How were you feeling before?</span><div class="chips">' + chips(BEFORE, s.before, 'before') + '</div>' +
      '<span class="lab">How did it make you feel?</span><div class="chips">' + chips(AFTER, s.after, 'after') + '</div>' +
      '<label class="lab" style="display:flex;flex-direction:column;gap:6px">Note (optional)<input type="text" id="fn" class="text" maxlength="200" placeholder="What was going on?" value="' + esc(s.note) + '"></label>' +
      '<div class="actions">' + (s.id ? '<button class="btn danger" data-act="del">' + (s.confirmDel ? 'Confirm' : 'Delete') + '</button>' : '<button class="btn" data-act="close">Cancel</button>') +
      '<button class="btn primary" data-act="saveUse">Save</button></div></div></div>';
  }
  if (authSheet) {
    const a = authSheet;
    const titles = { in: 'Sign in', up: 'Create account', forgot: 'Reset password', reset: 'Set a new password' };
    const go = { in: 'Sign in', up: 'Create account', forgot: 'Send reset link', reset: 'Save password' };
    h += '<div class="scrim" data-act="authBg" style="z-index:45"><form class="sheet" id="authForm" role="dialog" aria-modal="true" aria-labelledby="auT">' +
      '<h3 id="auT">' + titles[a.mode] + '</h3>' +
      (a.mode === 'in' || a.mode === 'up' ? '<span class="small mute">Your log is stored in a private account that only you can read.</span>' : '') +
      (a.mode !== 'reset' ? '<label class="lab" style="display:flex;flex-direction:column;gap:6px">Email<input id="aemail" class="text" type="email" autocomplete="username" inputmode="email" autocapitalize="off" value="' + esc(a.email) + '"></label>' : '<input id="aemail" type="hidden" value="x">') +
      (a.mode !== 'forgot' ? '<label class="lab" style="display:flex;flex-direction:column;gap:6px">Password<input id="apass" class="text" type="password" minlength="8" autocomplete="' + (a.mode === 'in' ? 'current-password' : 'new-password') + '"></label>' : '') +
      (a.msg ? '<div class="hint" role="alert">' + esc(a.msg) + '</div>' : '') +
      '<div class="actions"><button type="button" class="btn" data-act="authClose">Cancel</button><button type="submit" class="btn primary"' + (a.busy ? ' disabled' : '') + '>' + (a.busy ? 'Working…' : go[a.mode]) + '</button></div>' +
      (a.mode === 'in' ? '<div class="row"><button type="button" class="link" data-act="authMode" data-m="up">Create an account</button><button type="button" class="link" data-act="authMode" data-m="forgot">Forgot password?</button></div>' : '') +
      (a.mode === 'up' || a.mode === 'forgot' ? '<button type="button" class="link" data-act="authMode" data-m="in">I already have an account</button>' : '') +
      '</form></div>';
  }
  if (toastMsg) h += '<div class="toast" role="status"><span>' + esc(toastMsg.msg) + '</span>' + (toastMsg.undo ? '<button data-act="undo">Undo</button>' : '') + '</div>';
  const layer = $('layer');
  const focusId = document.activeElement && document.activeElement.id;
  layer.innerHTML = h;
  if (focusId && $(focusId) && layer.contains($(focusId))) $(focusId).focus();
}
function readSheet() {
  if (!sheet) return;
  if ($('fd') && $('fd').value) sheet.d = $('fd').value;
  if ($('ft')) sheet.t = $('ft').value;
  if ($('fn')) sheet.note = $('fn').value;
}


// ---------- account and sync (Supabase, plain REST) ----------
// Leaves shares a Supabase project with Prepper Inventory. Its tables live in the `leaves` schema,
// and sign-in is shared; the project's row-level security only lets accounts with the Leaves app in.
const SB_URL = 'https://nennevullfiolqgtwbge.supabase.co';
const SB_KEY = 'sb_publishable_O3pYrhygDlftxZhTrSsG3A_MMN2eE1-';
const SB_SCHEMA = 'leaves';
function rawSave() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
async function sbFetch(path, opts, token) {
  opts = opts || {};
  const headers = Object.assign({ apikey: SB_KEY, 'Content-Type': 'application/json' }, opts.headers || {});
  if (path.indexOf('/rest/v1/') === 0) { headers['Accept-Profile'] = SB_SCHEMA; headers['Content-Profile'] = SB_SCHEMA; }
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(SB_URL + path, Object.assign({}, opts, { headers }));
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!res.ok) { const err = new Error((data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + res.status)); err.status = res.status; throw err; }
  return data;
}
function setSession(d) {
  S.setup = true;
  S.auth = { at: d.access_token, rt: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, uid: d.user && d.user.id, email: d.user && d.user.email };
  rawSave();
}
const Sync = {
  status: '', busy: false, timer: null,
  soon() { clearTimeout(this.timer); if (S.auth && !S.demo) this.timer = setTimeout(() => this.run(), 1500); },
  async token() {
    if (!S.auth) throw new Error('Signed out');
    if (Date.now() < S.auth.exp - 60000) return S.auth.at;
    try {
      setSession(await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: S.auth.rt }) }));
    } catch (e) {
      if (e.status === 400 || e.status === 401) { S.auth = null; rawSave(); render(); toast('Please sign in again to keep syncing.'); }
      throw e;
    }
    return S.auth.at;
  },
  async run() {
    if (!S.auth || S.demo || this.busy) return;
    if (!navigator.onLine) { this.status = 'Offline. Changes will sync when you reconnect.'; return; }
    this.busy = true; this.status = 'Syncing…'; if (tab === 'goals') render();
    try {
      const tk = await this.token();
      const uid = S.auth.uid;
      const [rows, sets] = await Promise.all([
        sbFetch('/rest/v1/uses?select=*', {}, tk),
        sbFetch('/rest/v1/settings?select=*', {}, tk)
      ]);
      const local = {}; S.uses.forEach((u) => { local[u.id] = u; });
      const remote = {};
      rows.forEach((r) => {
        const ru = Date.parse(r.updated_at); remote[r.id] = ru;
        const l = local[r.id];
        if (r.deleted) {
          if (l && (l.u || 0) <= ru) { delete local[r.id]; S.deleted[r.id] = Math.max(S.deleted[r.id] || 0, ru); }
          else if (!l) S.deleted[r.id] = Math.max(S.deleted[r.id] || 0, ru);
        } else {
          const dl = S.deleted[r.id];
          if (dl && dl >= ru) return;
          if (!l || (l.u || 0) < ru) { local[r.id] = { id: r.id, d: r.d, t: r.t, before: r.before, after: r.after, note: r.note, ctx: r.ctx, u: ru }; delete S.deleted[r.id]; }
        }
      });
      S.uses = Object.keys(local).map((k) => local[k]);
      const push = [];
      const now = Date.now();
      S.uses.forEach((u) => {
        if (!(u.id in remote) || (u.u || 0) > remote[u.id]) {
          if (!u.u) u.u = now;
          push.push({ user_id: uid, id: u.id, d: u.d, t: u.t || '', before: u.before || '', after: u.after || '', note: u.note || '', ctx: u.ctx || '', deleted: false, updated_at: new Date(u.u).toISOString() });
        }
      });
      Object.keys(S.deleted).forEach((id) => {
        const ts = S.deleted[id];
        if (!(id in remote) || ts > remote[id]) push.push({ user_id: uid, id, d: '1970-01-01', t: '', before: '', after: '', note: '', ctx: '', deleted: true, updated_at: new Date(ts).toISOString() });
      });
      if (push.length) await sbFetch('/rest/v1/uses?on_conflict=user_id,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(push) }, tk);
      const rs = sets[0], rsu = rs ? Date.parse(rs.updated_at) : 0;
      if (rs && rsu > (S.su || 0)) { S.name = rs.name; S.target = rs.target; S.su = rsu; }
      else if ((S.su || 0) > rsu) {
        await sbFetch('/rest/v1/settings?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, name: S.name, target: S.target, updated_at: new Date(S.su).toISOString() }) }, tk);
      }
      if (S.uses.length || S.name) S.setup = true;
      S.lastSync = Date.now(); this.status = '';
      snap(); rawSave();
    } catch (e) {
      this.status = 'Sync failed: ' + e.message;
    } finally {
      this.busy = false; render();
    }
  }
};
async function authSubmit() {
  const a = authSheet;
  a.email = $('aemail').value.trim(); const pw = $('apass') ? $('apass').value : '';
  if (!a.email || (a.mode !== 'forgot' && pw.length < 8)) { a.msg = a.mode === 'forgot' ? 'Enter your email.' : 'Enter your email and a password of at least 8 characters.'; renderLayer(); return; }
  a.busy = true; a.msg = ''; renderLayer();
  try {
    if (a.mode === 'in') {
      setSession(await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: a.email, password: pw }) }));
      authSheet = null; render(); toast('Signed in. Syncing your log.'); Sync.run();
    } else if (a.mode === 'up') {
      const d = await sbFetch('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email: a.email, password: pw, data: { app: 'leaves' } }) });
      if (d && d.access_token) { setSession(d); authSheet = null; render(); toast('Account created. Syncing your log.'); Sync.run(); return; }
      a.mode = 'in'; a.msg = 'Check your email and tap the confirm link. Then come back here and sign in.';
    } else if (a.mode === 'forgot') {
      await sbFetch('/auth/v1/recover', { method: 'POST', body: JSON.stringify({ email: a.email, redirect_to: location.origin + location.pathname }) });
      a.mode = 'in'; a.msg = 'If that email has an account, a reset link is on its way. It opens in Safari, where you can set a new password.';
    } else if (a.mode === 'reset') {
      await sbFetch('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: pw }) }, a.token);
      authSheet = null; render(); toast('Password updated. Sign in with it in the Leaves app.'); return;
    }
  } catch (e) {
    a.msg = /invalid login/i.test(e.message) ? 'That email and password don’t match.' : /not confirmed/i.test(e.message) ? 'Confirm your email first, using the link we sent.' : e.message;
  }
  a.busy = false; if (authSheet) renderLayer();
}
function signOut() {
  const at = S.auth && S.auth.at;
  S.auth = null; S.lastSync = 0; rawSave(); render(); toast('Signed out. Your log stays on this device.');
  if (at) sbFetch('/auth/v1/logout', { method: 'POST' }, at).catch(() => {});
}
// Links from Supabase emails (confirm or reset) land here with tokens in the hash.
(function readAuthHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('access_token') && !h.get('error_description')) return;
  window.history.replaceState(null, '', location.pathname);
  if (h.get('error_description')) { setTimeout(() => toast(h.get('error_description')), 300); return; }
  if (h.get('type') === 'recovery') { authSheet = { mode: 'reset', email: '', msg: '', token: h.get('access_token') }; return; }
  setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: +h.get('expires_in') || 3600, user: null });
  pendingWho = true;
})();

// ---------- actions ----------
function loadDemo() {
  const D = window.LEAVES_DEMO;
  if (!D) { toast('Demo data is not available offline yet.'); return; }
  const shift = days(D.end, today());
  S.stash = { uses: S.uses, name: S.name, target: S.target };
  S.uses = D.uses.map((r, i) => ({ id: 'demo' + i, d: addDays(r[0], shift), t: r[1], before: r[2], after: r[3], note: r[4], ctx: r[5] }));
  S.name = D.name; S.target = 10; S.demo = true; S.setup = true;
  snap(); save(); tab = 'overview'; render();
}
function exitDemo() {
  const st = S.stash || { uses: [], name: '', target: 10 };
  S.uses = st.uses; S.name = st.name; S.target = st.target; S.demo = false; S.stash = null; snap();
  if (!S.name && !S.uses.length) S.setup = false;
  save(); render();
}
function csvCell(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCsv() {
  const rows = [['date', 'time', 'gap_days', 'feeling_before', 'feeling_after', 'note', 'context', 'vice_name', 'target_gap_days']];
  events().forEach((e) => rows.push([e.d, e.t, e.gap == null ? '' : e.gap, e.before, e.after, e.note, e.ctx, S.name, S.target]));
  const text = rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  const name = 'leaves-' + today() + '.csv';
  const file = new File([text], name, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Leaves backup' }).catch(() => {});
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
}
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function importCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) { toast('That file has no rows to import.'); return; }
  const hd = rows[0].map((x) => x.trim().toLowerCase());
  const ix = (k) => hd.indexOf(k);
  if (ix('date') < 0) { toast('Could not find a date column in that file.'); return; }
  const wasEmpty = !S.uses.length;
  const seen = new Set(S.uses.map((u) => u.d + u.t));
  let added = 0;
  rows.slice(1).forEach((r) => {
    const g = (k) => (ix(k) >= 0 ? (r[ix(k)] || '').trim() : '');
    const d = g('date'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const t = /^\d{1,2}:\d{2}/.test(g('time')) ? g('time').slice(0, 5).padStart(5, '0') : '';
    if (seen.has(d + t)) return;
    seen.add(d + t);
    S.uses.push({ id: uid(), d, t, before: g('feeling_before').toLowerCase(), after: g('feeling_after').toLowerCase(), note: g('note'), ctx: g('context') });
    added++;
  });
  const tg = parseInt(rows[1][ix('target_gap_days')], 10);
  if (ix('target_gap_days') >= 0 && tg >= 1 && tg <= 60 && wasEmpty) S.target = tg;
  if (!S.name && ix('vice_name') >= 0) S.name = (rows[1][ix('vice_name')] || '').trim();
  S.setup = true; save(); render();
  toast(added ? 'Imported ' + added + (added === 1 ? ' use.' : ' uses.') : 'Nothing new to import.');
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-tab],[data-act],[data-edit],[data-chip],[data-win]');
  if (!el) return;
  if ((el.dataset.act === 'closeBg' || el.dataset.act === 'authBg') && ev.target !== el) return;
  if (el.dataset.tab) { tab = el.dataset.tab; confirmErase = false; window.history.replaceState(null, '', '#' + tab); render(); $('main').scrollTop = 0; return; }
  if (el.dataset.win) { fwin = el.dataset.win; render(); return; }
  if (el.dataset.edit) {
    const u = S.uses.find((x) => x.id === el.dataset.edit); if (!u) return;
    sheet = { id: u.id, d: u.d, t: u.t, before: u.before, after: u.after, note: u.note || '', ctx: u.ctx || '' };
    renderLayer(); return;
  }
  if (el.dataset.chip) { readSheet(); const k = el.dataset.chip; sheet[k] = sheet[k] === el.dataset.v ? '' : el.dataset.v; renderLayer(); return; }
  const a = el.dataset.act;
  if (a === 'log') { sheet = { d: today(), t: nowTime(), before: '', after: '', note: '', ctx: '' }; toastMsg = null; renderLayer(); }
  else if (a === 'close' || a === 'closeBg') { sheet = null; renderLayer(); }
  else if (a === 'saveUse') {
    readSheet();
    if (sheet.d > today()) sheet.d = today();
    const rec = { id: sheet.id || uid(), d: sheet.d, t: sheet.t, before: sheet.before, after: sheet.after, note: sheet.note.trim(), ctx: sheet.ctx };
    if (sheet.id) {
      const i = S.uses.findIndex((x) => x.id === sheet.id);
      lastUndo = { type: 'edit', prev: S.uses[i] }; S.uses[i] = rec;
      sheet = null; save(); render(); toast('Use updated.', true);
    } else {
      S.uses.push(rec); lastUndo = { type: 'add', id: rec.id };
      sheet = null; save(); tab = 'overview'; render();
      const e = events().find((x) => x.id === rec.id);
      toast('Logged' + (e.gap !== null ? ', ' + e.gap + '-day gap' : '') + (rec.after ? ', felt ' + rec.after : '') + '.', true);
    }
  }
  else if (a === 'del') {
    if (!sheet.confirmDel) { readSheet(); sheet.confirmDel = true; renderLayer(); return; }
    const i = S.uses.findIndex((x) => x.id === sheet.id);
    lastUndo = { type: 'del', prev: S.uses[i] }; S.uses.splice(i, 1);
    sheet = null; save(); render(); toast('Use deleted.', true);
  }
  else if (a === 'undo' && lastUndo) {
    const u = lastUndo;
    if (u.type === 'add') S.uses = S.uses.filter((x) => x.id !== u.id);
    else if (u.type === 'del') S.uses.push(u.prev);
    else if (u.type === 'edit') S.uses = S.uses.map((x) => (x.id === u.prev.id ? u.prev : x));
    lastUndo = null; toastMsg = null; save(); render();
  }
  else if (a === 'dec' || a === 'inc') {
    if ($('sname')) S.name = $('sname').value.trim();
    S.target = Math.min(60, Math.max(1, S.target + (a === 'inc' ? 1 : -1))); save(); render();
  }
  else if (a === 'start') { S.name = $('sname').value.trim(); S.setup = true; save(); render(); }
  else if (a === 'demoStart' || a === 'demo') loadDemo();
  else if (a === 'exitDemo') exitDemo();
  else if (a === 'auth') { authSheet = { mode: 'in', email: (S.auth && S.auth.email) || '', msg: '' }; renderLayer(); }
  else if (a === 'authClose' || a === 'authBg') { authSheet = null; renderLayer(); }
  else if (a === 'authMode') { const em = $('aemail') ? $('aemail').value : authSheet.email; authSheet = { mode: el.dataset.m, email: em, msg: '' }; renderLayer(); }
  else if (a === 'syncNow') Sync.run();
  else if (a === 'signOut') signOut();
  else if (a === 'export') exportCsv();
  else if (a === 'import') $('importFile').click();
  else if (a === 'erase') {
    if (!confirmErase) { confirmErase = true; render(); return; }
    if (S.demo) exitDemo();
    S.uses = []; S.name = ''; S.setup = false; confirmErase = false; save(); tab = 'overview'; render();
  }
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'vname') { S.name = ev.target.value.trim(); save(); render(); }
  if (ev.target.id === 'importFile' && ev.target.files[0]) {
    ev.target.files[0].text().then(importCsv).catch(() => toast('Could not read that file.'));
    ev.target.value = '';
  }
});
document.addEventListener('submit', (ev) => { if (ev.target.id === 'authForm') { ev.preventDefault(); if (!authSheet.busy) authSubmit(); } });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sheet) { sheet = null; renderLayer(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); Sync.run(); } });
window.addEventListener('online', () => Sync.run());
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['overview', 'history', 'feelings', 'goals'].includes(h)) { tab = h; render(); } });

// demo data loads lazily so a first launch stays light
const ds = document.createElement('script'); ds.src = 'demo.js'; document.head.appendChild(ds);
render();
if (pendingWho && S.auth) {
  sbFetch('/auth/v1/user', {}, S.auth.at).then((u) => { S.auth.uid = u.id; S.auth.email = u.email; rawSave(); toast('Email confirmed and signed in.'); Sync.run(); }).catch(() => { S.auth = null; rawSave(); render(); });
} else if (S.auth) Sync.run();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
