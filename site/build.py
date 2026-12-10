#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
build.py — 静的サイト生成（依存: markdown のみ）

  python site/build.py            → site/dist/ に出力
  python site/build.py --check    → 生成せず検証のみ（tool.json 必須項目・related の存在・guide.md の見出し）

構成:
  site/config.json            サイト設定（名前・URL・広告/解析ID）
  site/tools/<slug>/          tool.json / body.html / script.js / guide.md   （TOOL_SPEC.md 参照）
  site/pages/<name>.md        固定ページ（先頭に "# タイトル"、2行目に "description: ..."）
  site/templates/base.html    共通レイアウト
  site/assets/                css / js / favicon
  site/root/                  サイト直下にそのまま置くファイル（google 所有権確認 html、ads.txt など）
  site/data/affiliate_links.json  {"key": {"url": "...", "label": "..."}}   guide.md 内の {{aff:key}} を置換
"""
import argparse, datetime, html, json, os, re, shutil, subprocess, sys

import markdown
from urllib.parse import quote

sys.stdout.reconfigure(encoding="utf-8")
SITE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(SITE, "dist")


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(s)


SHOP = {}
RAKUTEN = {}
A8 = {}
AMAZON = {}
GLOBALS = {}  # 全ページ共通の差し込み（shop_footer など）。main() で設定


def render(tpl, **kw):
    kw = {**GLOBALS, **kw}
    return re.sub(r"\{\{(\w+)\}\}", lambda m: str(kw.get(m.group(1), "")), tpl)


def load_shop():
    p = os.path.join(SITE, "data", "shop.json")
    return json.loads(read(p)) if os.path.exists(p) else {}


def load_rakuten():
    p = os.path.join(SITE, "data", "rakuten.json")
    return json.loads(read(p)) if os.path.exists(p) else {}


def rakuten_box(rk, slug):
    """楽天市場の検索結果へのアフィリエイトリンク（PR 表記）。data/rakuten.json の tool_map にあるツールだけ。"""
    m = rk.get("tool_map", {}).get(slug)
    if not m or not rk.get("afid"):
        return ""
    lis = []
    for q, label in m["items"]:
        u = "https://search.rakuten.co.jp/search/mall/%s/" % quote(q)
        href = "https://hb.afl.rakuten.co.jp/hgc/%s/?pc=%s" % (rk["afid"], quote(u, safe=""))
        lis.append('<li><a href="%s" rel="sponsored nofollow noopener" target="_blank">%s</a></li>' % (html.escape(href), html.escape(label)))
    return ('<aside class="shop-box pr-box"><h2><span class="pr-label">PR</span>%s（楽天市場）</h2>'
            '<p class="hint">楽天アフィリエイトのリンクです。楽天市場の検索結果が開きます。</p>'
            '<ul>%s</ul></aside>' % (html.escape(m["heading"]), "".join(lis)))


def load_a8():
    p = os.path.join(SITE, "data", "a8.json")
    return json.loads(read(p)) if os.path.exists(p) else {}


def a8_box(a8, slug):
    """A8.net のテキストリンク（PR 表記・計測用 1x1 画像つき）。data/a8.json の tool_map にあるツールだけ。"""
    g = a8.get("groups", {}).get(a8.get("tool_map", {}).get(slug, ""))
    if not g:
        return ""
    lis = []
    for key in g["items"]:
        pr = a8.get("programs", {}).get(key)
        if not pr or not pr.get("mat"):
            continue
        lis.append('<li><a href="https://px.a8.net/svt/ejp?a8mat=%s" rel="sponsored nofollow noopener" target="_blank">%s</a>'
                   '<img border="0" width="1" height="1" src="https://%s.a8.net/0.gif?a8mat=%s" alt="" loading="lazy"> — %s</li>'
                   % (pr["mat"], html.escape(pr["label"]), pr["img"], pr["mat"], html.escape(pr["note"])))
    if not lis:
        return ""
    return ('<aside class="shop-box pr-box"><h2><span class="pr-label">PR</span>%s</h2>'
            '<p class="hint">A8.net のアフィリエイトリンクです。このページのツールはサーバーがなくても使えます。</p>'
            '<ul>%s</ul></aside>' % (html.escape(g["heading"]), "".join(lis)))


def load_amazon():
    p = os.path.join(SITE, "data", "amazon.json")
    return json.loads(read(p)) if os.path.exists(p) else {}


def amazon_box(az, t):
    """Amazon の書籍検索へのリンク（PR 表記）。個別指定 → カテゴリ既定の順。"""
    items = az.get("tool_map", {}).get(t["slug"]) or az.get("category_map", {}).get(t.get("category", ""))
    if not items or not az.get("tag"):
        return ""
    lis = "".join('<li><a href="https://www.amazon.co.jp/s?k=%s&amp;i=stripbooks&amp;tag=%s" rel="sponsored nofollow noopener" target="_blank">%s</a></li>'
                  % (quote(q), quote(az["tag"]), html.escape(label)) for q, label in items)
    return ('<aside class="shop-box pr-box"><h2><span class="pr-label">PR</span>もっと詳しく知りたいときの本（Amazon）</h2>'
            '<p class="hint">Amazon の書籍の検索結果が開きます。Amazonのアソシエイトとして、エンジニアの道具箱は適格販売により収入を得ています。</p>'
            '<ul>%s</ul></aside>' % lis)


def pr_inline(t):
    """ツール直下の控えめな1行PR導線（楽天またはAmazon検索のみ。A8の1x1計測画像重複は避ける）。"""
    slug = t["slug"]
    m = RAKUTEN.get("tool_map", {}).get(slug)
    if m and RAKUTEN.get("afid"):
        links = []
        for q, label in m["items"][:3]:
            u = "https://search.rakuten.co.jp/search/mall/%s/" % quote(q)
            href = "https://hb.afl.rakuten.co.jp/hgc/%s/?pc=%s" % (RAKUTEN["afid"], quote(u, safe=""))
            links.append('<a href="%s" rel="sponsored nofollow noopener" target="_blank">%s</a>' % (html.escape(href), html.escape(label)))
        return ('<div class="pr-inline"><span class="pr-label">PR</span><span class="pr-head">%s（楽天）:</span> %s</div>'
                % (html.escape(m["heading"]), " · ".join(links)))
    items = AMAZON.get("tool_map", {}).get(slug) or AMAZON.get("category_map", {}).get(t.get("category", ""))
    if items and AMAZON.get("tag"):
        links = [
            '<a href="https://www.amazon.co.jp/s?k=%s&amp;i=stripbooks&amp;tag=%s" rel="sponsored nofollow noopener" target="_blank">%s</a>'
            % (quote(q), quote(AMAZON["tag"]), html.escape(label))
            for q, label in items[:2]
        ]
        return '<div class="pr-inline"><span class="pr-label">PR</span><span class="pr-head">関連する技術書（Amazon）:</span> %s</div>' % " · ".join(links)
    return ""


def pr_boxes(t, limit=2):
    """解説末尾の PR・ショップ枠。収益が先に立って見えないよう最大2つ（2026-10-05 AdSense 不承認を受けて）。"""
    boxes = [rakuten_box(RAKUTEN, t["slug"]), a8_box(A8, t["slug"]), shop_box(SHOP, t["slug"]), amazon_box(AMAZON, t)]
    return "\n".join([b for b in boxes if b][:limit])


PR_NOTICE = ('<p class="hint pr-notice"><span class="pr-label">PR</span>このページには広告（アフィリエイトリンク）が含まれます。'
             'リンク先で購入や申し込みがあると、運営者に紹介料が入ることがあります。判定や計算の結果は広告とは関係なく決まります。</p>')

CAT_DESC = {
    "network": "サブネット・CIDR・IPv6・MTU など、ネットワーク設計と切り分けで使う計算。",
    "linux": "パーミッション・cron・systemd・rsync など、Linux サーバーの設定とコマンド作り。",
    "dev": "JSON・YAML・SQL・Base64 など、開発中のデータ変換と確認。",
    "security": "証明書・暗号スイート・ハッシュ・パスワードなど、セキュリティまわりの確認。",
    "time": "和暦・年齢・学年・タイムゾーン・営業日など、日付と時刻の計算。",
    "text": "文字数・文字コード・全角半角・正規表現など、文字と文章の処理。",
    "life": "年齢・学年・和暦・干支・七五三や厄年など、家族の行事と手続きで調べる早見表。",
}
LIFE_CATS = ("life",)  # トップで「仕事の道具」と分けて見せるカテゴリ
POPULAR = ["subnet-calculator", "mtu-mss-calculator", "ascii-unicode-table", "uptime-sla", "timezone-converter", "bandwidth-calc"]


def shop_box(shop, slug):
    """運営者の BOOTH テンプレートを、関連するツールの解説末尾に最大2件。URL 未確定の商品は出さない。"""
    items = [shop.get("items", {}).get(k) for k in shop.get("tool_map", {}).get(slug, [])]
    items = [it for it in items if it and it.get("url")][:2]
    if not items:
        return ""
    lis = []
    for it in items:
        free = (' ／ <a href="%s" rel="noopener" target="_blank">無料版</a>' % html.escape(it["free_url"])) if it.get("free_url") else ""
        lis.append('<li><a href="%s" rel="noopener" target="_blank">%s（Excel）</a>%s</li>' % (html.escape(it["url"]), html.escape(it["title"]), free))
    return ('<aside class="shop-box"><h2>この作業で使える Excel テンプレート</h2>'
            '<p class="hint">運営者が制作・販売しているテンプレートです（BOOTH・「%s」）。無料版もあります。</p>'
            '<ul>%s</ul></aside>' % (html.escape(shop.get("shop_name", "")), "".join(lis)))


def md(text, aff):
    text = re.sub(r"\{\{aff:(\w+)\}\}", lambda m: aff_link(aff, m.group(1)), text)
    return markdown.markdown(text, extensions=["tables", "fenced_code", "sane_lists"])


def aff_link(aff, key):
    a = aff.get(key)
    if not a or not a.get("url"):
        return ""
    return '<a href="%s" rel="sponsored noopener" target="_blank">%s</a>' % (html.escape(a["url"]), html.escape(a.get("label", key)))


def load_tools(cfg):
    tools = []
    tdir = os.path.join(SITE, "tools")
    for slug in sorted(os.listdir(tdir)):
        d = os.path.join(tdir, slug)
        if not os.path.isdir(d) or not os.path.exists(os.path.join(d, "tool.json")):
            continue
        meta = json.loads(read(os.path.join(d, "tool.json")))
        meta.setdefault("slug", slug)
        meta["_dir"] = d
        for k in ("title", "description", "category", "keywords"):
            if k not in meta:
                raise SystemExit(f"[{slug}] tool.json に {k} がない")
        if meta["category"] not in cfg["categories"]:
            raise SystemExit(f"[{slug}] category '{meta['category']}' は config.json に無い")
        for fn in ("body.html", "script.js", "guide.md"):
            if not os.path.exists(os.path.join(d, fn)):
                raise SystemExit(f"[{slug}] {fn} がない")
        tools.append(meta)
    return tools


def nav_html(cfg, root):
    return "".join('<a href="%stools/#%s">%s</a>' % (root, k, v) for k, v in cfg["categories"].items())


def card(t, root):
    kw = " ".join([t["title"], t.get("short_title", ""), t["slug"], t["_catname"]] + list(t.get("keywords", []))).lower()
    return ('<li class="card" data-kw="%s"><span class="cat">%s</span><a class="t" href="%stools/%s/">%s</a><p>%s</p></li>'
            % (html.escape(kw), html.escape(t["_catname"]), root, t["slug"], html.escape(t["title"]), html.escape(t["description"][:80] + ("…" if len(t["description"]) > 80 else ""))))


def analytics_html(cfg):
    out = []
    if cfg.get("ga4_id"):
        g = cfg["ga4_id"]
        out.append('<script async src="https://www.googletagmanager.com/gtag/js?id=%s"></script>'
                   '<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config","%s");</script>' % (g, g))
    if cfg.get("cloudflare_analytics_token"):
        out.append('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "%s"}\'></script>' % cfg["cloudflare_analytics_token"])
    return "\n".join(out)


def adsense_head(cfg):
    c = cfg.get("adsense_client")
    if not c:
        return ""
    return '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=%s" crossorigin="anonymous"></script>' % c


def ad_slot(cfg, slot_name):
    c = cfg.get("adsense_client")
    slot = cfg.get("adsense_slots", {}).get(slot_name, "")
    if not c or not slot:
        # client 未設定、またはスロット ID 未発行（審査中・自動広告のみ運用）は空枠（レイアウトを変えない）
        return '<div class="ad" data-slot="%s"></div>' % slot_name
    return ('<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="%s" data-ad-slot="%s" '
            'data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>'
            % (c, slot))


def tool_page(t, tools_by_slug, cfg, base, aff):
    root = "../../"
    url = f"{cfg['base_url']}/tools/{t['slug']}/"
    body = read(os.path.join(t["_dir"], "body.html"))
    if t.get("prerender"):
        # JS で描く表を、ビルド時に HTML として埋め込む（検索エンジンが文字として読めるように。JS は読み込み後に同じ内容で描き直す）
        pid = t["prerender"]
        r = subprocess.run(["node", os.path.join(SITE, "prerender.js"), os.path.join(t["_dir"], "script.js"), pid],
                           capture_output=True, text=True, encoding="utf-8")
        if r.returncode != 0 or not r.stdout.strip():
            sys.exit(f"prerender failed: {t['slug']}: {r.stderr[:300]}")
        tag = f'<div id="{pid}"></div>'
        if tag not in body:
            sys.exit(f"prerender target not found: {t['slug']} {tag}")
        body = body.replace(tag, f'<div id="{pid}">{r.stdout}</div>', 1)
    guide = md(read(os.path.join(t["_dir"], "guide.md")), aff)
    related = [tools_by_slug[s] for s in t.get("related", []) if s in tools_by_slug]
    # 同カテゴリから補充（最大6）
    for o in tools_by_slug.values():
        if len(related) >= 6:
            break
        if o["slug"] != t["slug"] and o["category"] == t["category"] and o not in related:
            related.append(o)
    rel_html = "".join('<li><a href="../%s/">%s</a></li>' % (r["slug"], html.escape(r.get("short_title", r["title"]))) for r in related)
    faqs = re.findall(r"<h3>Q\.\s*(.*?)</h3>\s*<p>A\.\s*(.*?)</p>", guide, flags=re.S)
    jsonld = [{
        "@context": "https://schema.org", "@type": "SoftwareApplication", "name": t["title"],
        "applicationCategory": "UtilitiesApplication", "operatingSystem": "Web", "url": url,
        "description": t["description"], "offers": {"@type": "Offer", "price": "0", "priceCurrency": "JPY"},
        "inLanguage": "ja"}]
    if faqs:
        jsonld.append({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": re.sub("<[^>]+>", "", q), "acceptedAnswer": {"@type": "Answer", "text": re.sub("<[^>]+>", "", a)}} for q, a in faqs]})
    jsonld.append({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": cfg["site_name"], "item": cfg["base_url"] + "/"},
        {"@type": "ListItem", "position": 2, "name": "ツール一覧", "item": cfg["base_url"] + "/tools/"},
        {"@type": "ListItem", "position": 3, "name": t["title"], "item": url}]})
    content = f"""
<h1>{html.escape(t['title'])}</h1>
<p class="lead">{html.escape(t['description'])}</p>
{PR_NOTICE if t.get('pr_notice') else ''}
<section class="tool" id="tool">
{body}
</section>
{pr_inline(t)}
{ad_slot(cfg, 'under_tool')}
<article class="guide">
{guide}
{pr_boxes(t)}
<h2>関連ツール</h2>
<ul class="related">{rel_html}</ul>
<p class="updated">最終更新・根拠の確認日: {html.escape(t.get('checked', t.get('updated', '')))} · カテゴリ: <a href="../#{t['category']}">{html.escape(t['_catname'])}</a></p>
</article>
{ad_slot(cfg, 'bottom')}
"""
    page = render(base, page_title=f"{t['title']} | {cfg['site_name']}", description=t["description"], canonical=url,
                  site_name=cfg["site_name"], tagline=cfg["tagline"], root=root, nav=nav_html(cfg, root),
                  breadcrumb=f'<p class="breadcrumb"><a href="{root}">ホーム</a> › <a href="../">ツール一覧</a> › {html.escape(t["short_title"] if "short_title" in t else t["title"])}</p>',
                  content=content, jsonld="\n".join('<script type="application/ld+json">%s</script>' % json.dumps(j, ensure_ascii=False) for j in jsonld),
                  analytics=analytics_html(cfg), adsense_head=adsense_head(cfg), scripts='<script src="script.js"></script>')
    write(os.path.join(DIST, "tools", t["slug"], "index.html"), page)
    shutil.copy(os.path.join(t["_dir"], "script.js"), os.path.join(DIST, "tools", t["slug"], "script.js"))


def static_page(name, cfg, base, aff, tools):
    src = os.path.join(SITE, "pages", name + ".md")
    text = read(src)
    lines = text.split("\n")
    title = lines[0].lstrip("# ").strip()
    desc = ""
    if len(lines) > 1 and lines[1].startswith("description:"):
        desc = lines[1].split(":", 1)[1].strip()
        body_md = "\n".join(lines[2:])
    else:
        body_md = "\n".join(lines[1:])
    body_md = body_md.replace("{{tool_count}}", str(len(tools)))
    root = "../"
    url = f"{cfg['base_url']}/{name}/"
    content = f"<h1>{html.escape(title)}</h1>\n" + md(body_md, aff)
    page = render(base, page_title=f"{title} | {cfg['site_name']}", description=desc or title, canonical=url,
                  site_name=cfg["site_name"], tagline=cfg["tagline"], root=root, nav=nav_html(cfg, root),
                  breadcrumb=f'<p class="breadcrumb"><a href="{root}">ホーム</a> › {html.escape(title)}</p>',
                  content=content, jsonld="", analytics=analytics_html(cfg), adsense_head=adsense_head(cfg), scripts="")
    write(os.path.join(DIST, name, "index.html"), page)


def index_pages(tools, cfg, base):
    # ツール一覧（カテゴリ別）
    root = "../"
    sections = []
    for k, v in cfg["categories"].items():
        ts = [t for t in tools if t["category"] == k]
        if not ts:
            continue
        sections.append(f'<h2 id="{k}">{html.escape(v)}</h2>\n<ul class="cards">' + "".join(card(t, root) for t in ts) + "</ul>")
    search = ('<div class="field" style="margin:0 0 18px"><label for="tool-search">ツールを探す</label>'
              '<input type="text" id="tool-search" placeholder="例: cron、サブネット、JSON、日付…" autocomplete="off"></div>'
              '<p class="hint" id="tool-search-empty" hidden>該当するツールがありません。</p>')
    content = f"<h1>ツール一覧（{len(tools)}件）</h1><p class=\"lead\">{html.escape(cfg['tagline'])}</p>\n" + search + "\n".join(sections)
    page = render(base, page_title=f"ツール一覧 | {cfg['site_name']}", description=f"{cfg['site_name']}の全ツール一覧。{cfg['tagline']}",
                  canonical=cfg["base_url"] + "/tools/", site_name=cfg["site_name"], tagline=cfg["tagline"], root=root, nav=nav_html(cfg, root),
                  breadcrumb=f'<p class="breadcrumb"><a href="{root}">ホーム</a> › ツール一覧</p>', content=content, jsonld="",
                  analytics=analytics_html(cfg), adsense_head=adsense_head(cfg), scripts="")
    write(os.path.join(DIST, "tools", "index.html"), page)
    # トップ
    root = "./"
    newest = sorted(tools, key=lambda t: t.get("updated", ""), reverse=True)[:12]
    by_slug = {t["slug"]: t for t in tools}
    popular = [by_slug[x] for x in POPULAR if x in by_slug]
    cats = "".join('<li><a href="tools/#%s">%s</a>（%d件）— %s</li>' % (k, html.escape(v), sum(1 for t in tools if t["category"] == k), html.escape(CAT_DESC.get(k, "")))
                   for k, v in cfg["categories"].items() if k not in LIFE_CATS and any(t["category"] == k for t in tools))
    life = [t for t in tools if t["category"] in LIFE_CATS]
    newest_work = [t for t in newest if t["category"] not in LIFE_CATS]
    content = (f"<h1>{html.escape(cfg['site_name'])}</h1><p class=\"lead\">{html.escape(cfg['tagline'])}</p>"
               "<p>インフラエンジニア歴15年の個人が運営しています。サブネットの境界やパーミッションの数字、和暦と西暦の換算のように、"
               "現場で何度も調べ直してきた計算をまとめました。各ツールの解説には計算の根拠（RFC・法令・公式資料）と、"
               "実際に入力した計算例、よくある間違いを書いています。入力した内容はブラウザの外に送られません。</p>"
               f'<h2>仕事の道具（カテゴリから探す）</h2><ul>{cats}</ul>'
               + (f'<h2>よく使われているツール</h2><ul class="cards">' + "".join(card(t, root) for t in popular) + "</ul>" if popular else "")
               + f'<h2>新しく追加したツール</h2><ul class="cards">' + "".join(card(t, root) for t in newest_work[:6]) + "</ul>"
               + (f'<h2 id="life">暮らしの早見表（{len(life)}件）</h2>'
                  '<p>和暦と西暦の換算を作るうちに、年齢や学年、七五三・厄年の年を調べる人が多いことが分かりました。'
                  'どれも生年月日と年度の数え方だけで決まる計算なので、仕事の道具とは棚を分けて置いています。</p>'
                  '<ul class="cards">' + "".join(card(t, root) for t in life) + "</ul>" if life else "")
               + f'<p><a href="tools/">すべてのツールを見る（{len(tools)}件）→</a></p>'
               '<p><a href="about/">このサイトについて（運営者・方針・誤りの報告）</a></p>')
    jsonld = {"@context": "https://schema.org", "@type": "WebSite", "name": cfg["site_name"], "url": cfg["base_url"] + "/", "inLanguage": "ja"}
    page = render(base, page_title=f"{cfg['site_name']} — {cfg['tagline'][:40]}", description=cfg["tagline"], canonical=cfg["base_url"] + "/",
                  site_name=cfg["site_name"], tagline=cfg["tagline"], root=root, nav=nav_html(cfg, root), breadcrumb="", content=content,
                  jsonld='<script type="application/ld+json">%s</script>' % json.dumps(jsonld, ensure_ascii=False),
                  analytics=analytics_html(cfg), adsense_head=adsense_head(cfg), scripts="")
    write(os.path.join(DIST, "index.html"), page)


def not_found_page(cfg, base, tools):
    root = "/"
    content = ('<h1>ページが見つかりません</h1><p class="lead">URL が変わったか、削除された可能性があります。</p>'
               '<p><a href="/tools/">ツール一覧へ</a> · <a href="/">トップへ</a></p>'
               '<h2>よく使われるツール</h2><ul class="cards">' + "".join(card(t, root) for t in tools[:6]) + "</ul>")
    page = render(base, page_title=f"ページが見つかりません | {cfg['site_name']}", description="404 Not Found", canonical=cfg["base_url"] + "/404.html",
                  site_name=cfg["site_name"], tagline=cfg["tagline"], root=root, nav=nav_html(cfg, root), breadcrumb="", content=content,
                  jsonld="", analytics=analytics_html(cfg), adsense_head="", scripts="")
    write(os.path.join(DIST, "404.html"), page)


def llms_txt(tools, cfg):
    """llms.txt（https://llmstxt.org 形式）。効果は小さいという調査があるので、自動生成で置くだけ。"""
    lines = [f"# {cfg['site_name']}", "", f"> {cfg['tagline']}", "",
             "すべてのツールはブラウザ内で動作し、入力はサーバーへ送信されません。各ページに計算の根拠（RFC・法令・公式ドキュメント名）とよくある間違いを載せています。",
             "AI での利用条件は RSL（/license.xml）を参照してください。回答での参照は出典表示とリンクを条件に許可、学習は禁止です。", ""]
    for k, v in cfg["categories"].items():
        ts = [t for t in tools if t["category"] == k]
        if not ts:
            continue
        lines.append(f"## {v}")
        lines += [f"- [{t['title']}]({cfg['base_url']}/tools/{t['slug']}/): {t['description']}" for t in ts]
        lines.append("")
    write(os.path.join(DIST, "llms.txt"), "\n".join(lines))


def sitemap(tools, pages, cfg):
    today = datetime.date.today().isoformat()
    urls = [(cfg["base_url"] + "/", today, "1.0"), (cfg["base_url"] + "/tools/", today, "0.9")]
    urls += [(f"{cfg['base_url']}/tools/{t['slug']}/", t.get("updated", today), "0.8") for t in tools]
    urls += [(f"{cfg['base_url']}/{p}/", today, "0.3") for p in pages]
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(
        f"  <url><loc>{html.escape(u)}</loc><lastmod>{d}</lastmod><priority>{p}</priority></url>\n" for u, d, p in urls) + "</urlset>\n"
    write(os.path.join(DIST, "sitemap.xml"), xml)
    lic = f"License: {cfg['base_url']}/license.xml\n" if os.path.exists(os.path.join(SITE, "root", "license.xml")) else ""
    write(os.path.join(DIST, "robots.txt"), f"User-agent: *\nAllow: /\n{lic}Sitemap: {cfg['base_url']}/sitemap.xml\n")
    host = re.sub(r"^https?://", "", cfg["base_url"]).strip("/")
    if host and "localhost" not in host and "example.com" not in host:
        write(os.path.join(DIST, "CNAME"), host + "\n")  # GitHub Pages カスタムドメイン


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    cfg = json.loads(read(os.path.join(SITE, "config.json")))
    aff_path = os.path.join(SITE, "data", "affiliate_links.json")
    aff = json.loads(read(aff_path)) if os.path.exists(aff_path) else {}
    global SHOP, RAKUTEN, A8, AMAZON
    SHOP = load_shop()
    RAKUTEN = load_rakuten()
    A8 = load_a8()
    AMAZON = load_amazon()
    if SHOP.get("shop_url"):
        GLOBALS["shop_footer"] = (' · <a href="%s" rel="noopener" target="_blank">運営者のテンプレートショップ（BOOTH）</a>'
                                  % html.escape(SHOP["shop_url"]))
    tools = load_tools(cfg)
    by = {t["slug"]: t for t in tools}
    for t in tools:
        t["_catname"] = cfg["categories"][t["category"]]
        for r in t.get("related", []):
            if r not in by:
                print(f"  note: [{t['slug']}] related '{r}' は未作成（無視）")
        g = read(os.path.join(t["_dir"], "guide.md"))
        for h in ("## 使い方", "## よくある質問"):
            if h not in g:
                print(f"  WARN: [{t['slug']}] guide.md に '{h}' がない")
    if a.check:
        print(f"check OK: {len(tools)} tools")
        return
    if os.path.exists(DIST):
        shutil.rmtree(DIST, ignore_errors=True)  # OneDrive/ロック中でも止めない（上書きで更新される）
    shutil.copytree(os.path.join(SITE, "assets"), os.path.join(DIST, "assets"), dirs_exist_ok=True)
    root_dir = os.path.join(SITE, "root")  # サイト直下に置くファイル（所有権確認・ads.txt 等）
    if os.path.isdir(root_dir):
        shutil.copytree(root_dir, DIST, dirs_exist_ok=True)
    base = read(os.path.join(SITE, "templates", "base.html"))
    for t in tools:
        tool_page(t, by, cfg, base, aff)
    pages = [f[:-3] for f in sorted(os.listdir(os.path.join(SITE, "pages"))) if f.endswith(".md")]
    for p in pages:
        static_page(p, cfg, base, aff, tools)
    index_pages(tools, cfg, base)
    not_found_page(cfg, base, tools)
    sitemap(tools, pages, cfg)
    llms_txt(tools, cfg)
    print(f"built: {len(tools)} tools, {len(pages)} pages → {DIST}")


if __name__ == "__main__":
    main()
