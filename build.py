"""Rebuilds index.html from mods.json and the GitHub releases. Needs Python and a signed-in gh.
Run it after a release, then commit and push index.html."""
import json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html import escape
from pathlib import Path

ME = "MyButtHasARash"
ROOT = Path(__file__).parent
ICONS = {
"wide":'<path d="M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3"/>',
"save":'<path d="M4 4h13l3 3v13H4zM8 4v5h7V4M7 20v-7h10v7"/>',
"skip":'<path d="M4 5l7 7-7 7zM12 5l7 7-7 7zM21 5v14"/>',
"lang":'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
"cabinet":'<path d="M5 3h14v18H5zM5 9h14M5 15h14M10 6h4M10 12h4M10 18h4"/>',
"cloud":'<path d="M7 15a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500 1.500A3.300 3.300 0 0 1 17 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
"shield":'<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/>',
"walk":'<circle cx="13" cy="4" r="1.800"/><path d="M12 8l-1 6 4 3 1 4M11 14l-2 7M12 8l-4 2-1 3M12 8l3 3 3 1"/>',
"image":'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.500" cy="9.500" r="1.500"/><path d="M4 18l6-5 3 2.500 4-4.500 4 4"/>',
"dogtag":'<rect x="7" y="8" width="10" height="14" rx="4"/><circle cx="12" cy="11" r="1"/><path d="M12 10C12 5 8 3 4 3M12 10c0-5 4-7 8-7M10 15h4M10 18h4"/>',
"dice":'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01" stroke-width="2.600"/>',
"swap":'<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
"torch":'<path d="M3 10h8l4-3v10l-4-3H3zM18 12h3M18 7l2-2M18 17l2 2"/>',
"bolt":'<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
"gear":'<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500M9 12l2.200 2.200L15 10"/>',
"moon":'<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>'}

def svg(p, c=""):
    return f'<svg class="{c}" viewBox="0 0 24 24" aria-hidden="true">{p}</svg>'

def releases(m):
    r = subprocess.run(["gh", "api", f"repos/{m.get('owner', ME)}/{m['repo']}/releases?per_page=100"], capture_output=True)
    if r.returncode: sys.exit(f"{m['repo']}: {r.stderr.decode()}")
    return json.loads(r.stdout)

def files(m, rels):
    """Newest file for SPT 5.0 and 4.1. A pre-release is used only when nothing else exists."""
    out = {}
    rels = sorted((r for r in rels if not r["draft"]), key=lambda r: r["published_at"], reverse=True)
    for r in sorted(rels, key=lambda r: r["prerelease"]):
        for a in r["assets"]:
            s = re.search(r"SPT(\d\.\d)", a["name"])
            spt = m.get("spt") or (s[1] if s else "4.1")
            v = re.search(r"\d+(\.\d+)+", a["name"])
            if spt in ("5.0", "4.1") and a["name"].endswith(".zip"):
                out.setdefault(spt, dict(url=a["browser_download_url"], v=v[0] if v else r["tag_name"],
                                         day=r["published_at"][:10], pre=r["prerelease"], mb=a["size"] / 1048576))
    return out

GROUPS = {"raid": "In the raid", "looting": "Looting", "inventory": "Gear and inventory", "menus": "Menus and loading screens",
          "looks": "Looks and unlocks", "money": "Traders and money"}

def card(m, f):
    url = f"https://github.com/{m.get('owner', ME)}/{m['repo']}"
    name = escape(m["name"])
    day = date.fromisoformat(max(x["day"] for x in f.values()))
    if m.get("pic"):
        top = f'<div class="pic {m.get("fit", "")}"><img src="img/{m["pic"]}.webp" loading="lazy" alt="{name} in game"></div>'
    else:
        top = f'<div class="pic ico">{svg(ICONS[m["icon"]])}</div>'
    btn = "".join(f'<a class="dl v{s[0]}" href="{escape(f[s]["url"])}" title="{f[s]["mb"]:.{0 if f[s]["mb"] > 10 else 2}f} MB" aria-label="Download {name} {f[s]["v"]} for SPT {s}">'
                  f'{svg(DOWN)}<b>SPT {s}</b><span>{f[s]["v"]}</span></a>' for s in ("5.0", "4.1") if s in f)
    pre = '<span class="pre">Pre-release</span>' if any(x["pre"] for x in f.values()) else ""
    note = f'<p class="note"><b>Needs</b> {m["needs"]}</p>' if m.get("needs") else ""
    if m.get("warn"): note += f'<p class="note">{escape(m["warn"])}</p>'
    words = escape(f'{m["name"]} {m["tag"]} {m["about"]} {m["repo"]}'.lower())
    return f'''<article class="mod" id="{m["repo"].lower()}" data-s="{" ".join(f)}" data-w="{words}">
{top}<div class="in"><h3>{name}{pre}</h3><p class="tagline">{escape(m["tag"])}</p>{note}<div class="get">{btn}</div>
<details><summary>More about it</summary><p>{escape(m["about"])}</p><p class="small">{" and ".join(m["kind"]).capitalize()} mod, updated {day.day} {day:%B %Y}</p><nav><a href="{url}">Source</a><a href="{url}/issues">Report a bug</a><a href="{url}/releases">All versions</a></nav></details></div>
</article>'''

DOWN = '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>'
mods = json.loads((ROOT / "mods.json").read_text(encoding="utf-8"))
with ThreadPoolExecutor(6) as p: found = list(p.map(lambda m: files(m, releases(m)), mods))
for m, f in zip(mods, found):
    if not f: sys.exit(f"{m['repo']}: no 4.1 or 5.0 file found")
    print(f"{m['name']:28}", {s: x["v"] + (" pre" if x["pre"] else "") for s, x in f.items()})
body, menu = "", ""
for g, title in GROUPS.items():
    cards = [card(m, f) for m, f in zip(mods, found) if m["group"] == g]
    menu += f'<a href="#{g}">{title}<span>{len(cards)}</span></a>'
    body += f'<section id="{g}"><h2>{title}</h2><div class="grid">{"".join(cards)}</div></section>\n'
html = (ROOT / "template.html").read_text(encoding="utf-8")
html = html.replace("{{COUNT}}", str(len(mods))).replace("{{MENU}}", menu).replace("{{MODS}}", body)
(ROOT / "index.html").write_text(html, encoding="utf-8", newline="\n")
