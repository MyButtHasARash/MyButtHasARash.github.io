import {ME, esc, svg, files, page, write} from './build.js';
const API = 'https://api.github.com', REPO = `/repos/${ME}/${ME}.github.io`;
const AUTHOR = {name: ME, email: '96846415+MyButtHasARash@users.noreply.github.com'};
const $ = id => document.getElementById(id);
const copy = x => JSON.parse(JSON.stringify(x));

let key = '';                 // Kept in memory only: other pages at this address could read browser storage.
let site, mods, saved, blob;  // blob: id of the mods.json these edits started from
let repos = [], busy = false;
const shots = new Map();      // new pictures: name -> data URL
const rels = new Map();       // repo -> promise of its releases

class Fail extends Error { constructor(status, text) { super(text); this.status = status; } }
async function api(path, method = 'GET', body, auth = true) {
  let r;
  try {
    r = await fetch(API + path, {method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: {Accept: 'application/vnd.github+json', ...(auth && {Authorization: `Bearer ${key}`}), ...(body && {'Content-Type': 'application/json'})}});
  } catch { throw new Fail(0, 'Could not reach GitHub. Check your connection and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const why = r.status === 401 ? 'GitHub did not accept the key. It may be wrong or expired.'
    : r.status === 403 && method !== 'GET' ? 'This key cannot save. It needs Contents set to Read and write for MyButtHasARash.github.io.'
    : j.message || 'unknown error';
  throw new Fail(r.status, `${why} (GitHub ${r.status})`);
}
const utf8 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
const read = async (file, ref) => { const f = await api(`${REPO}/contents/${file}?ref=${ref}`); return {text: utf8(f.content), sha: f.sha}; };
const head = async () => (await api(`${REPO}/git/ref/heads/main`)).object.sha;

const full = m => `${m.owner || ME}/${m.repo}`;
function releases(m) {
  const id = full(m);
  if (!rels.has(id)) {
    const path = `/repos/${id}/releases?per_page=100`;
    const p = api(path).catch(e => e.status === 403 || e.status === 404 ? api(path, 'GET', null, false) : Promise.reject(e));
    p.catch(() => rels.delete(id));
    rels.set(id, p);
  }
  return rels.get(id);
}

async function load() {
  const at = await head();
  const [m, s] = await Promise.all([read('mods.json', at), read('site.json', at)]);
  mods = JSON.parse(m.text); saved = copy(mods); blob = m.sha; site = JSON.parse(s.text);
  shots.clear();
}

$('make').href = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'My mods page', description: 'Lets the editor save MyButtHasARash.github.io', target_name: ME, expires_in: '366', contents: 'write'});
$('login').addEventListener('submit', async e => {
  e.preventDefault();
  $('go').disabled = true; $('loginerr').hidden = true;
  key = $('key').value.trim();
  try {
    if ((await api('/user')).login !== ME) throw new Error('That key belongs to another GitHub account.');
    await load();
    repos = await api(`/users/${ME}/repos?per_page=100&sort=pushed`);
    $('key').value = ''; $('signin').remove(); $('app').hidden = false;
    draw();
  } catch (x) { key = ''; $('loginerr').textContent = x.message; $('loginerr').hidden = false; }
  $('go') && ($('go').disabled = false);
});

const dirty = () => write(mods) !== write(saved);
const art = m => m.pic ? `<img alt="" src="${shots.get(m.pic) || `img/${esc(m.pic)}.webp`}">` : svg(site.icons[m.icon]);
function say(t) { $('state').textContent = t; }
function draw(msg) {
  const row = (m, i) => {
    const old = saved.find(x => full(x) === full(m)), same = old && write([old]) === write([m]);
    const acts = m.hidden ? `<button data-a="back">Put back</button><button data-a="drop">Delete</button>`
      : `<button class="mv" data-a="up" aria-label="Move ${esc(m.name)} up">↑</button><button class="mv" data-a="down" aria-label="Move ${esc(m.name)} down">↓</button><button data-a="edit">Edit</button><button data-a="hide">Remove</button>`;
    return `<div class="row${same ? '' : ' new'}" data-i="${i}"><div class="th ${m.pic ? esc(m.fit || '') : ''}">${art(m)}</div><div><b>${esc(m.name)}</b><span class="dim">${esc(m.tag)}</span></div><div class="acts">${acts}</div></div>`;
  };
  const block = (title, test) => { const r = mods.map((m, i) => test(m) ? row(m, i) : '').join(''); return r && `<section><h2>${title}</h2>${r}</section>`; };
  $('list').innerHTML = Object.entries(site.groups).map(([g, t]) => block(esc(t), m => !m.hidden && m.group === g)).join('')
    + block('Not on the page', m => m.hidden);
  $('sum').textContent = `${mods.filter(m => !m.hidden).length} mods on the page`;
  const d = dirty();
  say(msg || (d ? 'You have unsaved changes.' : 'Everything is saved.'));
  $('undo').disabled = !d || busy; $('preview').disabled = busy; $('save').disabled = $('add').disabled = busy;
  $('save').textContent = d ? 'Save and publish' : 'Refresh downloads';
  $('list').inert = busy;
}
$('list').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.closest('.row').dataset.i, m = mods[i], a = b.dataset.a;
  if (a === 'edit') return open(m);
  if (a === 'hide') m.hidden = true;
  if (a === 'back') delete m.hidden;
  if (a === 'drop') { if (!confirm(`Delete ${m.name} and its text from the list? The mod's own repository is not touched.`)) return; mods.splice(i, 1); }
  if (a === 'up' || a === 'down') {
    const step = a === 'up' ? -1 : 1; let j = i + step;
    while (mods[j] && (mods[j].hidden || mods[j].group !== m.group)) j += step;
    if (!mods[j]) return;
    mods.splice(i, 1); mods.splice(j, 0, m);
  }
  draw();
  if (a === 'up' || a === 'down') $('list').querySelector(`[data-i="${mods.indexOf(m)}"] [data-a=${a}]`).focus();
});
$('undo').addEventListener('click', () => { if (confirm('Discard all unsaved changes?')) { mods = copy(saved); shots.clear(); draw(); } });
addEventListener('beforeunload', e => { if (mods && (dirty() || busy)) e.preventDefault(); });

// ---- Add and edit ----
let cur, look, was;
function paint() {
  $('shot').className = look.pic ? look.fit || '' : ''; $('shot').innerHTML = art(look);
  $('fitbox').hidden = $('noart').hidden = !look.pic;
  for (const b of $('icons').children) b.setAttribute('aria-pressed', !look.pic && b.dataset.k === look.icon);
}
function err(t) { $('formerr').textContent = t; $('formerr').hidden = !t; }
function chosen() {
  const v = $('repo').value === '?' ? $('other').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '') : $('repo').value;
  const p = v.match(/^([\w-]+)\/([\w.-]+)$/);
  return p && (p[1] === ME ? {repo: p[2]} : {repo: p[2], owner: p[1]});
}
async function look4(m) {
  $('found').textContent = 'Looking for downloads...'; was = m;
  let t;
  try {
    const f = files(m, await releases(m)), v = ['5.0', '4.1'].filter(s => f[s]).map(s => `${f[s].v} for SPT ${s}`);
    t = v.length ? `Found ${v.join(' and ')}.` : 'No 5.0 or 4.1 zip in its releases yet, so it cannot go on the page.';
  } catch (e) { t = e.status === 404 ? 'GitHub has no such public repository.' : e.message; }
  if (was === m) $('found').textContent = t;
}
function open(m) {
  cur = m; look = m ? {pic: m.pic, fit: m.fit, icon: m.icon || 'gear'} : {icon: 'gear'}; err('');
  $('form').reset(); $('pick').hidden = !!m; $('otherbox').hidden = true; $('found').textContent = '';
  $('dt').textContent = m ? `Edit ${m.name}` : 'Add a mod';
  $('group').innerHTML = Object.entries(site.groups).map(([g, t]) => `<option value="${g}">${esc(t)}</option>`).join('');
  $('icons').innerHTML = Object.entries(site.icons).map(([k, p]) => `<button type="button" data-k="${k}" aria-label="${k}">${svg(p)}</button>`).join('');
  if (m) {
    for (const k of ['name', 'tag', 'about', 'group', 'credit', 'needs', 'warn']) $(k).value = m[k] || '';
    for (const k of ['client', 'server']) $(k).checked = m.kind.includes(k);
    look4(m);
  } else {
    const on = new Set(mods.map(full));
    $('repo').innerHTML = '<option value="">Choose one</option>' + repos.filter(r => !r.private && !on.has(r.full_name) && r.name !== `${ME}.github.io`)
      .map(r => `<option value="${esc(r.full_name)}">${esc(r.name)}</option>`).join('') + '<option value="?">Another account’s repository</option>';
    $('client').checked = true;
  }
  $('fit').value = look.fit || ''; paint(); $('dlg').showModal();
}
$('add').addEventListener('click', () => open());
$('repo').addEventListener('change', () => {
  const o = $('repo').value === '?'; $('otherbox').hidden = !o;
  const c = chosen(); $('found').textContent = ''; was = null; if (o || !c) return;
  const r = repos.find(x => x.name === c.repo);
  $('name').value = c.repo.replace(/[-_]+/g, ' ').trim(); $('about').value = r?.description || ''; look4(c);
});
$('other').addEventListener('change', () => { const c = chosen(); if (c) look4(c); else $('found').textContent = 'Write it as Owner/Repository.'; });
$('icons').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { look = {icon: b.dataset.k}; $('file').value = ''; paint(); } });
$('noart').addEventListener('click', () => { look = {icon: look.icon || 'gear'}; $('file').value = ''; paint(); });
$('fit').addEventListener('change', () => { look.fit = $('fit').value; paint(); });
$('file').addEventListener('change', async () => {
  const f = $('file').files[0]; if (!f) return; err('');
  try {
    const im = await createImageBitmap(f), k = Math.min(1, 1100 / im.width, 900 / im.height), c = document.createElement('canvas');
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/webp', .82);
    if (!url.startsWith('data:image/webp')) return err('This browser cannot save pictures in the right format. Use Chrome, Edge or Firefox.');
    const pic = 'up-' + Date.now().toString(36);
    shots.set(pic, url); look = {...look, pic, fit: $('fit').value}; paint();
  } catch { err('That file could not be opened as a picture.'); }
});
$('cancel').addEventListener('click', () => $('dlg').close());
$('form').addEventListener('submit', async e => {
  e.preventDefault(); err('');
  const kind = ['client', 'server'].filter(k => $(k).checked);
  if (!kind.length) return err('Tick Client, Server or both.');
  const c = cur || chosen();
  if (!c) return err('Choose a repository first.');
  if (!cur) {
    if (mods.some(m => m.repo.toLowerCase() === c.repo.toLowerCase())) return err('That mod is already in the list.');
    $('ok').disabled = true;
    try { if (!Object.keys(files(c, await releases(c))).length) return err('It has no release with a 5.0 or 4.1 zip yet. Make the release on GitHub first.'); }
    catch (x) { return err(x.status === 404 ? 'GitHub has no such public repository.' : x.message); }
    finally { $('ok').disabled = false; }
  }
  const m = cur || {...c};
  for (const k of ['name', 'tag', 'about', 'group', 'credit', 'needs', 'warn']) { const v = $(k).value.trim().replace(/\s+/g, ' '); if (v) m[k] = v; else delete m[k]; }
  if (!m.name || !m.tag || !m.about) return err('Name, one line and about cannot be empty.');
  m.kind = kind;
  if (look.pic) { m.pic = look.pic; delete m.icon; if (look.fit) m.fit = look.fit; else delete m.fit; }
  else { m.icon = look.icon; delete m.pic; delete m.fit; }
  if (!cur) mods.push(m);
  $('dlg').close(); draw();
  [...$('list').querySelectorAll('.row')].find(r => mods[r.dataset.i] === m)?.scrollIntoView({block: 'center'});
});

// ---- Preview and save ----
async function build(at) {
  const shown = mods.filter(m => !m.hidden), found = new Map(), todo = [...shown];
  if (!shown.length) throw new Error('Keep at least one mod on the page.');
  const template = (await read('template.html', at)).text;
  await Promise.all(Array.from({length: 6}, async () => {
    for (let m; m = todo.shift();) {
      let f; try { f = files(m, await releases(m)); } catch (e) { throw new Error(`${m.name}: ${e.message}`); }
      if (!Object.keys(f).length) throw new Error(`${m.name} has no 5.0 or 4.1 zip in its releases. Remove it from the page or fix its release.`);
      found.set(m, f);
      say(`Checking downloads, ${found.size} of ${shown.length}...`);
    }
  }));
  return page(mods, found, site, template);
}
async function work(job) {
  if (busy) return; busy = true; draw('Working...');
  let msg; try { msg = await job(); } catch (e) { msg = e.message; }
  busy = false; draw(msg);
}
$('preview').addEventListener('click', () => work(async () => {
  let html = await build(await head());
  for (const [n, u] of shots) html = html.replaceAll(`img/${n}.webp`, u);
  $('frame').srcdoc = html; $('pv').showModal();
}));
$('pvx').addEventListener('click', () => $('pv').close());
$('save').addEventListener('click', () => work(async () => {
  rels.clear();
  const at = await head();
  if ((await read('mods.json', at)).sha !== blob) throw new Error('The list was changed somewhere else since you opened this. Nothing was saved. Reload the page and make your changes again.');
  const html = await build(at), now = copy(mods);
  say('Saving...');
  const file = (path, content) => ({path, mode: '100644', type: 'blob', content});
  const tree = [file('mods.json', write(now)), file('index.html', html)];
  for (const pic of new Set(now.map(m => m.pic).filter(p => shots.has(p)))) {
    const b = await api(`${REPO}/git/blobs`, 'POST', {encoding: 'base64', content: shots.get(pic).split(',')[1]});
    tree.push({path: `img/${pic}.webp`, mode: '100644', type: 'blob', sha: b.sha});
  }
  const base = (await api(`${REPO}/git/commits/${at}`)).tree.sha;
  const t = await api(`${REPO}/git/trees`, 'POST', {base_tree: base, tree});
  if (t.sha === base) return 'Nothing new: the page already has the latest downloads.';
  const message = dirty() ? 'Update the mod list' : 'Refresh downloads';
  const c = await api(`${REPO}/git/commits`, 'POST', {message, tree: t.sha, parents: [at], author: AUTHOR, committer: AUTHOR});
  try { await api(`${REPO}/git/refs/heads/main`, 'PATCH', {sha: c.sha, force: false}); }
  catch (e) { throw e.status === 422 ? new Error('The page changed while saving. Nothing was saved. Try again.') : e; }
  saved = now; blob = (await read('mods.json', c.sha)).sha;
  live(html);
  return 'Saved. The page updates in a minute or two.';
}));
let waiting = 0;
async function live(html) {
  const me = ++waiting;
  for (let i = 0; i < 30 && me === waiting; i++) {
    await new Promise(r => setTimeout(r, 10000));
    const t = await fetch(`index.html?${Date.now()}`, {cache: 'no-store'}).then(r => r.text()).catch(() => '');
    if (t === html && me === waiting) { if (!busy && !dirty()) say('Your changes are live.'); return; }
  }
}
