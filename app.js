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
const blank = () => ({ v: 1, setup: false, name: '', target: 10, uses: [], demo: false, stash: null });
let S;
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
  return blank();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save on this device.'); }
}
S = load();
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
    '<div class="stat"><span class="tiny mute">Avg gap, last 10</span><span class="v mono" style="color:' + (m.avg !== null && m.avg >= T ? 'var(--acc)' : 'var(--ink)') + '">' + avgTxt + '<small> / ' + T + ' d</small></span></div>' +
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
  h += '<div class="card" style="gap:0;padding-block:4px">' +
    '<button class="setting" data-act="export"><span>Export my data as CSV</span><span class="mute">›</span></button>' +
    '<button class="setting" data-act="import"><span>Import a CSV backup</span><span class="mute">›</span></button>' +
    (S.demo ? '<button class="setting" data-act="exitDemo"><span>Exit demo and return to my log</span><span class="mute">›</span></button>'
      : '<button class="setting" data-act="demo"><span>Explore with demo data</span><span class="mute">›</span></button>') +
    '<button class="setting danger" data-act="erase"><span>' + (confirmErase ? 'Tap again to erase everything' : 'Erase all my data') + '</span><span>' + (confirmErase ? '!' : '') + '</span></button></div>';
  h += '<p class="tiny mute" style="line-height:1.5;padding:0 4px">Your log stays on this iPhone only. Nothing is sent anywhere. Export a backup now and then, since deleting the app from your home screen deletes its data.</p>';
  return h;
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
      '<button class="link" style="text-align:center" data-act="demoStart">Or look around with demo data</button></div>';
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

// ---------- actions ----------
function loadDemo() {
  const D = window.LEAVES_DEMO;
  if (!D) { toast('Demo data is not available offline yet.'); return; }
  const shift = days(D.end, today());
  S.stash = { uses: S.uses, name: S.name, target: S.target };
  S.uses = D.uses.map((r, i) => ({ id: 'demo' + i, d: addDays(r[0], shift), t: r[1], before: r[2], after: r[3], note: r[4], ctx: r[5] }));
  S.name = D.name; S.target = 10; S.demo = true; S.setup = true;
  save(); tab = 'overview'; render();
}
function exitDemo() {
  const st = S.stash || { uses: [], name: '', target: 10 };
  S.uses = st.uses; S.name = st.name; S.target = st.target; S.demo = false; S.stash = null;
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
  if (el.dataset.act === 'closeBg' && ev.target !== el) return;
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
  else if (a === 'export') exportCsv();
  else if (a === 'import') $('importFile').click();
  else if (a === 'erase') {
    if (!confirmErase) { confirmErase = true; render(); return; }
    const keepTarget = S.target; S = blank(); S.target = keepTarget; confirmErase = false; save(); tab = 'overview'; render();
  }
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'vname') { S.name = ev.target.value.trim(); save(); render(); }
  if (ev.target.id === 'importFile' && ev.target.files[0]) {
    ev.target.files[0].text().then(importCsv).catch(() => toast('Could not read that file.'));
    ev.target.value = '';
  }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sheet) { sheet = null; renderLayer(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['overview', 'history', 'feelings', 'goals'].includes(h)) { tab = h; render(); } });

// demo data loads lazily so a first launch stays light
const ds = document.createElement('script'); ds.src = 'demo.js'; document.head.appendChild(ds);
render();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
