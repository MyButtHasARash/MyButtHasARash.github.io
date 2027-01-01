"""Rebuilds index.html from mods.json and the GitHub releases. Needs Python and a signed-in gh.
Run it after a release, then commit and push index.html. The editor (edit.html) does the same job with
build.js: a change to one must be made in the other, and both must write the same index.html."""
import json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html import escape
from pathlib import Path

ME = "MyButtHasARash"
ROOT = Path(__file__).parent
SITE = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
GROUPS, ICONS = SITE["groups"], SITE["icons"]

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

def needs(t):
    """Plain text, with links written as [name](https://...)."""
    return re.sub(r"\[([^\]]+)\]\((https://[^\s)]+)\)", r'<a href="\2">\1</a>', escape(t))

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
    note = f'<p class="note"><b>Needs</b> {needs(m["needs"])}</p>' if m.get("needs") else ""
    if m.get("warn"): note += f'<p class="note">{escape(m["warn"])}</p>'
    by = f'<p class="by">{needs(m["credit"])}</p>' if m.get("credit") else ""
    words = escape(f'{m["name"]} {m["tag"]} {m["about"]} {m["repo"]}'.lower())
    return f'''<article class="mod" id="{m["repo"].lower()}" data-s="{" ".join(f)}" data-w="{words}">
{top}<div class="in"><h3>{name}{pre}</h3><p class="tagline">{escape(m["tag"])}</p>{by}{note}<div class="get">{btn}</div>
<details><summary>More about it</summary><p>{escape(m["about"])}</p><p class="small">{" and ".join(m["kind"]).capitalize()} mod, updated {day.day} {day:%B %Y}</p><nav><a href="{url}">Source</a><a href="{url}/issues">Report a bug</a><a href="{url}/releases">All versions</a></nav></details></div>
</article>'''

DOWN = '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>'
mods = [m for m in json.loads((ROOT / "mods.json").read_text(encoding="utf-8")) if not m.get("hidden")]
with ThreadPoolExecutor(6) as p: found = list(p.map(lambda m: files(m, releases(m)), mods))
for m, f in zip(mods, found):
    if not f: sys.exit(f"{m['repo']}: no 4.1 or 5.0 file found")
    print(f"{m['name']:28}", {s: x["v"] + (" pre" if x["pre"] else "") for s, x in f.items()})
body, menu = "", ""
for g, title in GROUPS.items():
    cards = [card(m, f) for m, f in zip(mods, found) if m["group"] == g]
    if not cards: continue
    menu += f'<a href="#{g}">{title}<span>{len(cards)}</span></a>'
    body += f'<section id="{g}"><h2>{title}</h2><div class="grid">{"".join(cards)}</div></section>\n'
html = (ROOT / "template.html").read_text(encoding="utf-8")
html = html.replace("{{COUNT}}", str(len(mods))).replace("{{MENU}}", menu).replace("{{MODS}}", body)
(ROOT / "index.html").write_text(html, encoding="utf-8", newline="\n")
