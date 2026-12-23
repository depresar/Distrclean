"""Базовое SEO для всех страниц: canonical, Open Graph, иконки, разметка Schema.org,
товары каталога прямо в HTML (чтобы их видели поисковики), sitemap.xml и robots.txt.
Запуск из корня сайта после правок: python3 tools/seo.py"""
import json, re, html, datetime

SITE = 'https://distrclean.ru'
OG_IMG = SITE + '/assets/img/og-image.jpg'
TODAY = datetime.date.today().isoformat()
# Коды подтверждения прав (Яндекс Вебмастер, Google Search Console) — впишите, когда выдадут
VERIFY = {'yandex-verification': '', 'google-site-verification': ''}

def load_contacts():
    s = open('js/data/contacts.js', encoding='utf-8').read()
    return json.loads(s[s.index('window.CONTACTS = ') + 18:s.rindex(';')])

PAGES = {
    'index.html':   {'path': '/',             'priority': '1.0', 'freq': 'weekly'},
    'catalog.html': {'path': '/catalog.html', 'priority': '0.9', 'freq': 'weekly'},
    'privacy.html': {'path': '/privacy.html', 'priority': '0.2', 'freq': 'yearly'},
    'consent.html': {'path': '/consent.html', 'priority': '0.2', 'freq': 'yearly'},
}

ORG = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    'name': 'Дистрклин',
    'legalName': 'ООО «Дистрклин»',
    'url': SITE + '/',
    'logo': SITE + '/assets/img/logo.svg',
    'image': OG_IMG,
    'description': 'Профессиональная химия, системы дозирования и сервис для ЛПУ, HoReCa, пищевых производств, прачечных и химчисток. Снижаем расходы на химию до 30%.',
    'telephone': '',
    'email': '',
    'address': {
        '@type': 'PostalAddress',
        'streetAddress': 'ул. Владимирская, д. 10А, ком. 1',
        'addressLocality': 'Егорьевск',
        'addressRegion': 'Московская область',
        'postalCode': '140305',
        'addressCountry': 'RU',
    },
    'areaServed': 'RU',
    'sameAs': [],
}
_C = load_contacts()
_d = re.sub(r'\D', '', _C.get('phone', ''))
ORG['telephone'] = f'+{_d[0]}-{_d[1:4]}-{_d[4:7]}-{_d[7:9]}-{_d[9:]}' if len(_d) == 11 else _C.get('phone', '')
ORG['email'] = _C.get('email', '')
ORG['sameAs'] = [u for u in (_C.get('max'), _C.get('avito'), _C.get('telegram')) if u]
ORG['contactPoint'] = {'@type': 'ContactPoint', 'telephone': ORG['telephone'], 'email': ORG['email'], 'contactType': 'sales', 'areaServed': 'RU', 'availableLanguage': 'ru'}
WEBSITE = {'@context': 'https://schema.org', '@type': 'WebSite', 'name': 'Дистрклин', 'url': SITE + '/', 'inLanguage': 'ru-RU',
           'potentialAction': {'@type': 'SearchAction', 'target': SITE + '/catalog.html?q={search_term_string}', 'query-input': 'required name=search_term_string'}}
CRUMB_NAMES = {'catalog.html': 'Каталог продукции', 'privacy.html': 'Политика обработки персональных данных', 'consent.html': 'Согласие на обработку персональных данных'}


def load_products():
    s = open('js/data/products.js', encoding='utf-8').read()
    cats = json.loads(re.search(r'window\.CATEGORIES = (\[.*?\]);', s, re.S).group(1))
    i = s.index('window.PRODUCTS = ') + len('window.PRODUCTS = ')
    prods = [p for p in json.loads(s[i:s.rindex(';')]) if not p.get('hidden')]
    return cats, prods


def esc(t):
    return html.escape(str(t), quote=True)


def price(p):
    if not p.get('price'):
        return 'Цена по запросу'
    return f"{p['price']:,}".replace(',', ' ') + ' ₽'


def card(p, catname):
    """Та же разметка, что рисует js/catalog.js — скрипт потом просто перерисует её."""
    return ('<article class="pcard">'
            f'<button type="button" class="pcard__link" data-open="{p["id"]}" aria-label="Подробнее: {esc(p["name"])}"></button>'
            '<div class="pcard__img">' + ('<span class="pbadge">Новинка</span>' if p.get('isNew') else '') +
            f'<img src="assets/img/products/{p["img"]}-sm.webp" alt="{esc(p["name"])}" loading="lazy" width="480" height="480"></div>'
            '<div class="pcard__body">'
            f'<span class="pcard__brand">{esc(catname)}</span>'
            f'<h3 class="pcard__name">{esc(p["name"])}</h3>' +
            (f'<p class="pcard__desc">{esc(p["desc"])}</p>' if p.get('desc') else '') +
            f'<div class="pcard__foot"><span class="pcard__price{"" if p.get("price") else " is-request"}">{price(p)}</span>'
            '<span class="pcard__more" aria-hidden="true">Подробнее</span></div>'
            '</div></article>')


def catalog_static(cats, prods):
    names = {c['id']: c['name'] for c in cats}
    out = []
    for c in cats:
        items = [p for p in prods if p['cat'] == c['id']]
        if not items:
            continue
        out.append(f'<section class="pgroup" id="{c["id"]}"><div class="pgroup__head"><h2 class="h3">{esc(c["name"])}</h2><p>{esc(c["desc"])}</p></div>'
                   '<div class="pgrid">' + ''.join(card(p, names[p['cat']]) for p in items) + '</div></section>')
    return '\n'.join(out)


def catalog_ld(cats, prods):
    names = {c['id']: c['name'] for c in cats}
    items = []
    for n, p in enumerate(prods, 1):
        prod = {'@type': 'Product', 'name': p['name'], 'image': f"{SITE}/assets/img/products/{p['img']}.webp",
                'brand': {'@type': 'Brand', 'name': names[p['cat']].split(' — ')[0]},
                'url': f"{SITE}/catalog.html#p-{p['id']}"}
        if p.get('desc'):
            prod['description'] = p['desc']
        if p.get('price'):
            prod['offers'] = {'@type': 'Offer', 'price': p['price'], 'priceCurrency': 'RUB', 'availability': 'https://schema.org/InStock'}
        items.append({'@type': 'ListItem', 'position': n, 'item': prod})
    return {'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'Каталог продукции Дистрклин', 'itemListElement': items}


def seo_block(fn, title, desc):
    url = SITE + PAGES[fn]['path']
    t, d = esc(title), esc(desc)
    lines = [
        '<!-- SEO -->',
        f'<link rel="canonical" href="{url}">',
        '<meta name="robots" content="index, follow">',
        '<meta name="googlebot" content="index, follow, max-image-preview:large">',
        '<link rel="icon" href="favicon.ico" sizes="any">',
        '<link rel="icon" type="image/png" sizes="120x120" href="assets/img/favicon-120.png">',
        '<link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">',
        '<link rel="sitemap" type="application/xml" href="sitemap.xml">',
        '<meta property="og:type" content="website">',
        '<meta property="og:locale" content="ru_RU">',
        '<meta property="og:site_name" content="Дистрклин">',
        f'<meta property="og:title" content="{t}">',
        f'<meta property="og:description" content="{d}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{OG_IMG}">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="Дистрклин — профессиональная химия и системы дозирования">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{t}">',
        f'<meta name="twitter:description" content="{d}">',
        f'<meta name="twitter:image" content="{OG_IMG}">',
    ] + [f'<meta name="{k}" content="{esc(v)}">' for k, v in VERIFY.items() if v]
    if fn == 'index.html':
        lines.append('<script type="application/ld+json">' + json.dumps(ORG, ensure_ascii=False) + '</script>')
        lines.append('<script type="application/ld+json">' + json.dumps(WEBSITE, ensure_ascii=False) + '</script>')
    if fn in CRUMB_NAMES:
        bc = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Главная', 'item': SITE + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': CRUMB_NAMES[fn], 'item': url}]}
        lines.append('<script type="application/ld+json">' + json.dumps(bc, ensure_ascii=False) + '</script>')
    if fn == 'catalog.html':
        cats, prods = load_products()
        lines.append('<script type="application/ld+json">' + json.dumps(catalog_ld(cats, prods), ensure_ascii=False) + '</script>')
    lines.append('<!-- /SEO -->')
    return '\n'.join(lines)


for fn in PAGES:
    s = open(fn, encoding='utf-8').read()
    s = re.sub(r'\n?<!-- SEO -->.*?<!-- /SEO -->', '', s, flags=re.S)
    title = re.search(r'<title>(.*?)</title>', s).group(1)
    desc = re.search(r'<meta name="description" content="(.*?)">', s).group(1)
    s = s.replace('</head>', seo_block(fn, html.unescape(title), html.unescape(desc)) + '\n</head>', 1)
    if fn == 'catalog.html':
        cats, prods = load_products()
        s = re.sub(r'<div id="catalog-root">.*?</div>\n(\s*)<div class="downloads"',
                   lambda m: '<div id="catalog-root">' + catalog_static(cats, prods) + '</div>\n' + m.group(1) + '<div class="downloads"',
                   s, count=1, flags=re.S)
    open(fn, 'w', encoding='utf-8').write(s)
    print('ok', fn)

sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for fn, m in PAGES.items():
    sm.append(f'  <url><loc>{SITE}{m["path"]}</loc><lastmod>{TODAY}</lastmod><changefreq>{m["freq"]}</changefreq><priority>{m["priority"]}</priority></url>')
sm.append('</urlset>')
open('sitemap.xml', 'w', encoding='utf-8').write('\n'.join(sm) + '\n')
open('robots.txt', 'w', encoding='utf-8').write(
    'User-agent: *\nAllow: /\nDisallow: /_source/\nDisallow: /tools/\nDisallow: /admin/\nDisallow: /*?edit=1\n\n'
    '# Яндекс: не считать дублями страницы с рекламными метками и служебными параметрами\n'
    'User-agent: Yandex\nAllow: /\nDisallow: /_source/\nDisallow: /tools/\nDisallow: /admin/\nDisallow: /*?edit=1\n'
    'Clean-param: utm_source&utm_medium&utm_campaign&utm_content&utm_term&yclid&gclid&ysclid&from&t /\n\n'
    f'Sitemap: {SITE}/sitemap.xml\n')
print('ok sitemap.xml robots.txt')
