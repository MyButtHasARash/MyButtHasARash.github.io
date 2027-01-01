// Builds index.html in the browser for the editor. build.py does the same job from the command line:
// a change to one must be made in the other, and both must write the same index.html.
export const ME = 'MyButtHasARash';
const DOWN = '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>';
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;'}[c]));
export const svg = p => `<svg class="" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
// Plain text, with links written as [name](https://...).
const needs = t => esc(t).replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');

// Newest file for SPT 5.0 and 4.1. A pre-release is used only when nothing else exists.
export function files(m, rels) {
  const out = {};
  const list = rels.filter(r => !r.draft)
    .sort((a, b) => a.published_at < b.published_at ? 1 : a.published_at > b.published_at ? -1 : 0)
    .sort((a, b) => a.prerelease - b.prerelease);
  for (const r of list) for (const a of r.assets) {
    const spt = m.spt || a.name.match(/SPT(\d\.\d)/)?.[1] || '4.1';
    if ((spt === '5.0' || spt === '4.1') && a.name.endsWith('.zip') && !out[spt])
      out[spt] = {url: a.browser_download_url, v: a.name.match(/\d+(\.\d+)+/)?.[0] || r.tag_name,
                  day: r.published_at.slice(0, 10), pre: r.prerelease, mb: a.size / 1048576};
  }
  return out;
}

function card(m, f, site) {
  const url = `https://github.com/${m.owner || ME}/${m.repo}`, name = esc(m.name);
  const have = ['5.0', '4.1'].filter(s => f[s]);
  const [y, mo, d] = have.map(s => f[s].day).sort().at(-1).split('-').map(Number);
  const top = m.pic
    ? `<div class="pic ${m.fit || ''}"><img src="img/${m.pic}.webp" loading="lazy" alt="${name} in game"></div>`
    : `<div class="pic ico">${svg(site.icons[m.icon])}</div>`;
  const btn = have.map(s => `<a class="dl v${s[0]}" href="${esc(f[s].url)}" title="${f[s].mb.toFixed(f[s].mb > 10 ? 0 : 2)} MB" aria-label="Download ${name} ${esc(f[s].v)} for SPT ${s}">${svg(DOWN)}<b>SPT ${s}</b><span>${esc(f[s].v)}</span></a>`).join('');
  const pre = have.some(s => f[s].pre) ? '<span class="pre">Pre-release</span>' : '';
  let note = m.needs ? `<p class="note"><b>Needs</b> ${needs(m.needs)}</p>` : '';
  if (m.warn) note += `<p class="note">${esc(m.warn)}</p>`;
  const by = m.credit ? `<p class="by">${needs(m.credit)}</p>` : '';
  const words = esc(`${m.name} ${m.tag} ${m.about} ${m.repo}`.toLowerCase());
  const kind = m.kind.join(' and ');
  return `<article class="mod" id="${m.repo.toLowerCase()}" data-s="${Object.keys(f).join(' ')}" data-w="${words}">
${top}<div class="in"><h3>${name}${pre}</h3><p class="tagline">${esc(m.tag)}</p>${by}${note}<div class="get">${btn}</div>
<details><summary>More about it</summary><p>${esc(m.about)}</p><p class="small">${kind[0].toUpperCase() + kind.slice(1)} mod, updated ${d} ${MONTHS[mo - 1]} ${y}</p><nav><a href="${url}">Source</a><a href="${url}/issues">Report a bug</a><a href="${url}/releases">All versions</a></nav></details></div>
</article>`;
}

// found: Map from mod to the result of files().
export function page(mods, found, site, template) {
  const shown = mods.filter(m => !m.hidden);
  let body = '', menu = '';
  for (const [g, title] of Object.entries(site.groups)) {
    const cards = shown.filter(m => m.group === g).map(m => card(m, found.get(m), site));
    if (!cards.length) continue;
    menu += `<a href="#${g}">${title}<span>${cards.length}</span></a>`;
    body += `<section id="${g}"><h2>${title}</h2><div class="grid">${cards.join('')}</div></section>\n`;
  }
  return template.replaceAll('{{COUNT}}', () => shown.length).replaceAll('{{MENU}}', () => menu).replaceAll('{{MODS}}', () => body);
}

const val = v => Array.isArray(v) ? `[${v.map(x => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v);
export const write = mods => '[\n' + mods.map(m => `{${Object.entries(m).map(([k, v]) => `${JSON.stringify(k)}: ${val(v)}`).join(', ')}}`).join(',\n') + '\n]\n';
