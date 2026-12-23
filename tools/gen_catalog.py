"""Собирает catalog.html из шапки/подвала главной. Запуск из корня сайта: python3 tools/gen_catalog.py, затем python3 tools/seo.py"""
import re
s=open('index.html',encoding='utf-8').read()
FAB=s[s.index('<!-- Плавающая кнопка'):s.index('<div class="nmodal"')]
head=s[:s.index('<main>')]
foot=s[s.index('<!-- ============ ПОДВАЛ'):s.index('<div class="cookie"')]
dls=s[s.index('<div class="downloads" id="downloads">'):s.index('<!-- ============ О КОМПАНИИ')]
dls=dls[:dls.rindex('</div>')]; dls=dls[:dls.rindex('</div>')]
fix=lambda t: re.sub(r'href="#(about|offer|clients|awards|news|contact|top|sector-\d)"', r'href="index.html#\1"', t).replace('href="#catalog"','href="catalog.html"').replace('href="#downloads"','href="#downloads"')
head=fix(head).replace('<title>Дистрклин — умная химия и системы дозирования</title>','<title>Каталог продукции — Дистрклин</title>')
head=head.replace('<meta name="description" content="','<meta name="description" content="Каталог Дистрклин: профессиональная химия Novelhim, Ecolab, Дезоксид, A1 Pro, дозирующее оборудование Seko, комбо-наборы. ',1)
head=head.replace('href="catalog.html">Каталог</a>','href="catalog.html" aria-current="page">Каталог</a>')
page=head+'''<main class="page-catalog">
<section class="catalog-hero">
  <div class="container">
    <nav class="crumbs" aria-label="Хлебные крошки"><a href="index.html">Главная</a><span>/</span><span>Каталог</span></nav>
    <div class="catalog-hero__row">
      <div>
        <h1 class="h2">Каталог продукции</h1>
        <p class="catalog-hero__lead">Профессиональная химия, дозирующее оборудование и&nbsp;готовые наборы. Цены и&nbsp;наличие уточняйте у&nbsp;менеджера&nbsp;— подберём решение под ваш объект.</p>
      </div>
      <a class="btn btn--outline" href="#downloads">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        PDF-каталоги
      </a>
    </div>
  </div>
</section>

<div class="cat-toolbar">
  <div class="container cat-toolbar__inner">
    <label class="cat-search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input class="cat-search__input" type="search" placeholder="Найти в каталоге" aria-label="Поиск по каталогу" autocomplete="off">
    </label>
    <div class="cat-filter" role="group" aria-label="Разделы каталога"></div>
    <span class="cat-count" aria-live="polite"></span>
  </div>
</div>

<section class="catalog-list">
  <div class="container">
    <div id="catalog-root"></div>
    '''+dls+'''</div>
  </div>
</section>

<div class="pmodal" hidden role="dialog" aria-modal="true" aria-labelledby="pmodal-title">
  <div class="pmodal__box">
    <button class="pmodal__close" type="button" aria-label="Закрыть">×</button>
    <div class="pmodal__body"></div>
  </div>
</div>
</main>
'''+fix(foot)+FAB+'''<script src="js/data/products.js"></script>
<script src="js/data/contacts.js"></script>
<script src="js/edit-bridge.js"></script>
<script src="js/search.js"></script>
<script src="js/catalog.js"></script>
<script src="js/fab.js"></script>
<script src="js/snow.js"></script>
<script src="js/metrika.js"></script>
<script>
var b=document.querySelector('.burger'),m=document.getElementById('mobile-menu');
b.addEventListener('click',function(){var o=m.hidden;m.hidden=!o;b.setAttribute('aria-expanded',String(o));});
m.addEventListener('click',function(e){if(e.target.closest('a')){m.hidden=true;b.setAttribute('aria-expanded','false');}});
window.addEventListener('scroll',function(){document.querySelector('.header').classList.toggle('is-scrolled',scrollY>20)},{passive:true});
</script>
</body>
</html>
'''
open('catalog.html','w',encoding='utf-8').write(page)
