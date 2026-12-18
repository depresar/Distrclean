/* Дистрклин — страница каталога: фильтр по разделам, поиск, карточки, окно товара */
(function () {
  'use strict';

  var P = (window.PRODUCTS || []).filter(function (p) { return !p.hidden; }); // hidden — скрыт в админке
  var CATS = window.CATEGORIES || [];
  var root = document.getElementById('catalog-root');
  var chipsEl = document.querySelector('.cat-filter');
  var input = document.querySelector('.cat-search__input');
  var countEl = document.querySelector('.cat-count');
  var current = 'all';

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return s.toLowerCase().replace(/ё/g, 'е'); };
  var stem = function (w) { return w.length > 5 ? w.slice(0, w.length - 2) : w; };
  var price = function (p) { return p ? p.toLocaleString('ru-RU').replace(/ | /g, ' ') + ' ₽' : 'Цена по запросу'; };
  var catName = {}; CATS.forEach(function (c) { catName[c.id] = c.name; });
  P.forEach(function (p) { p._hay = norm(p.name + ' ' + p.desc + ' ' + catName[p.cat]); });

  /* Фильтр-кнопки */
  var chipHtml = '<button type="button" class="cat-chip" data-cat="all">Все товары <span>' + P.length + '</span></button>';
  CATS.forEach(function (c) {
    var n = P.filter(function (p) { return p.cat === c.id; }).length;
    chipHtml += '<button type="button" class="cat-chip" data-cat="' + c.id + '">' + esc(c.short || c.name) + ' <span>' + n + '</span></button>';
  });
  chipsEl.innerHTML = chipHtml;

  function card(p) {
    return '<article class="pcard">' +
      '<button type="button" class="pcard__link" data-open="' + p.id + '" aria-label="Подробнее: ' + esc(p.name) + '"></button>' +
      '<div class="pcard__img">' + (p.isNew ? '<span class="pbadge">Новинка</span>' : '') + '<img src="assets/img/products/' + p.img + '-sm.webp" alt="' + esc(p.name) + '" loading="lazy" width="480" height="480"></div>' +
      '<div class="pcard__body">' +
        '<span class="pcard__brand">' + esc(catName[p.cat]) + '</span>' +
        '<h3 class="pcard__name">' + esc(p.name) + '</h3>' +
        (p.desc ? '<p class="pcard__desc">' + esc(p.desc) + '</p>' : '') +
        '<div class="pcard__foot"><span class="pcard__price' + (p.price ? '' : ' is-request') + '">' + price(p.price) + '</span><span class="pcard__more" aria-hidden="true">Подробнее</span></div>' +
      '</div></article>';
  }

  function render() {
    var words = norm(input.value.trim()).split(/\s+/).filter(function (w) { return w.length > 1; }).map(stem);
    var list = P.filter(function (p) {
      return (current === 'all' || p.cat === current) && words.every(function (w) { return p._hay.indexOf(w) !== -1; });
    });
    var html = '';
    CATS.forEach(function (c) {
      var items = list.filter(function (p) { return p.cat === c.id; });
      if (!items.length) return;
      html += '<section class="pgroup" id="' + c.id + '">' +
        '<div class="pgroup__head"><h2 class="h3">' + esc(c.name) + '</h2><p>' + esc(c.desc) + '</p></div>' +
        '<div class="pgrid">' + items.map(card).join('') + '</div></section>';
    });
    if (!html) {
      html = '<div class="pempty"><p class="h3">Ничего не нашлось</p><p>Попробуйте другой запрос или <a href="index.html#contact">оставьте заявку</a> — подберём продукт под вашу задачу.</p></div>';
    }
    root.innerHTML = html;
    countEl.textContent = list.length + ' ' + plural(list.length, ['товар', 'товара', 'товаров']);
    chipsEl.querySelectorAll('.cat-chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.cat === current)); });
  }
  function plural(n, f) { n = Math.abs(n) % 100; var n1 = n % 10; if (n > 10 && n < 20) return f[2]; if (n1 > 1 && n1 < 5) return f[1]; if (n1 === 1) return f[0]; return f[2]; }

  chipsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.cat-chip'); if (!b) return;
    current = b.dataset.cat; render(); scrollToList();
    history.replaceState(null, '', current === 'all' ? location.pathname : '#' + current);
  });
  input.addEventListener('input', render);

  /* Окно товара */
  var modal = document.querySelector('.pmodal');
  var mBody = modal.querySelector('.pmodal__body');
  var lastFocus = null;
  // Галерея товара: первое фото — обложка, остальные — миниатюрами и стрелками
  function gallery(p) {
    var imgs = (p.images && p.images.length ? p.images : [p.img]).filter(Boolean);
    var big = function (n) { return 'assets/img/products/' + n + '.webp'; };
    var many = imgs.length > 1;
    return '<div class="pmodal__img' + (many ? ' has-gallery' : '') + '">' +
      '<div class="pgal__main"><img src="' + big(imgs[0]) + '" alt="' + esc(p.name) + '" data-gal-main>' +
      (many ? '<button type="button" class="pgal__nav pgal__nav--prev" data-gal-step="-1" aria-label="Предыдущее фото">‹</button><button type="button" class="pgal__nav pgal__nav--next" data-gal-step="1" aria-label="Следующее фото">›</button>' : '') +
      '</div>' +
      (many ? '<div class="pgal__thumbs">' + imgs.map(function (n, i) {
        return '<button type="button" class="pgal__thumb' + (i ? '' : ' is-active') + '" data-gal="' + i + '" data-src="' + big(n) + '" aria-label="Фото ' + (i + 1) + '"><img src="assets/img/products/' + n + '-sm.webp" alt="" loading="lazy"></button>';
      }).join('') + '</div>' : '') + '</div>';
  }
  function galleryGo(i) {
    var th = mBody.querySelectorAll('.pgal__thumb'); if (!th.length) return;
    i = (i + th.length) % th.length;
    th.forEach(function (t, k) { t.classList.toggle('is-active', k === i); });
    mBody.querySelector('[data-gal-main]').src = th[i].dataset.src;
  }
  modal.addEventListener('click', function (e) {
    var t = e.target.closest('[data-gal]'); if (t) return galleryGo(+t.dataset.gal);
    var s = e.target.closest('[data-gal-step]');
    if (s) { var cur = [].indexOf.call(mBody.querySelectorAll('.pgal__thumb'), mBody.querySelector('.pgal__thumb.is-active')); galleryGo(cur + +s.dataset.galStep); }
  });
  document.addEventListener('keydown', function (e) {
    if (modal.hidden || !mBody.querySelector('.pgal__thumb')) return;
    var cur = [].indexOf.call(mBody.querySelectorAll('.pgal__thumb'), mBody.querySelector('.pgal__thumb.is-active'));
    if (e.key === 'ArrowRight') galleryGo(cur + 1); if (e.key === 'ArrowLeft') galleryGo(cur - 1);
  });

  function openProduct(id) {
    var p = P.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    lastFocus = document.activeElement;
    mBody.innerHTML =
      gallery(p) +
      '<div class="pmodal__info">' + (p.isNew ? '<span class="pbadge pbadge--inline">Новинка</span>' : '') +
        '<span class="pcard__brand">' + esc(catName[p.cat]) + '</span>' +
        '<h2 class="pmodal__name" id="pmodal-title">' + esc(p.name) + '</h2>' +
        (p.desc ? '<p class="pmodal__desc">' + esc(p.desc) + '</p>' : '<p class="pmodal__desc">Состав и комплектацию набора уточнит менеджер — подберём под ваш объект и объёмы.</p>') +
        '<p class="pmodal__price' + (p.price ? '' : ' is-request') + '">' + price(p.price) + '</p>' +
        '<div class="pmodal__actions">' +
          '<a class="btn btn--primary" href="index.html?product=' + encodeURIComponent(p.name) + '#contact">' + (p.price ? 'Заказать' : 'Запросить цену') + '</a>' +
          '<a class="btn btn--outline" href="tel:+79251733345">+7 (925) 173-33-45</a>' +
        '</div>' +
      '</div>';
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    modal.querySelector('.pmodal__close').focus();
    history.replaceState(null, '', '#p-' + id);
  }
  function closeProduct() {
    modal.hidden = true;
    document.documentElement.classList.remove('modal-open');
    history.replaceState(null, '', current === 'all' ? location.pathname : '#' + current);
    if (lastFocus) lastFocus.focus();
  }
  root.addEventListener('click', function (e) { var b = e.target.closest('[data-open]'); if (b) openProduct(b.dataset.open); });
  modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('.pmodal__close')) closeProduct(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeProduct(); });

  /* Переходы по ссылкам: #seko — раздел, #p-<товар> — окно товара, ?q= — поиск */
  // Подкручиваем к началу списка, только если пользователь уже пролистал ниже него
  function scrollToList() {
    var top = document.getElementById('catalog-root').getBoundingClientRect().top;
    if (top < 170) window.scrollTo({ top: Math.max(0, top + window.scrollY - 170) });
  }
  function fromUrl() {
    var h = location.hash.slice(1);
    var q = new URLSearchParams(location.search).get('q');
    if (q) input.value = q;
    if (CATS.some(function (c) { return c.id === h; })) { current = h; }
    render();
    if (h.indexOf('p-') === 0) openProduct(h.slice(2));
  }
  window.addEventListener('hashchange', function () {
    var h = location.hash.slice(1);
    if (h.indexOf('p-') === 0) openProduct(h.slice(2));
    else if (CATS.some(function (c) { return c.id === h; })) { current = h; input.value = ''; render(); }
  });
  // Страница всегда открывается с самого верха
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  fromUrl();
  window.scrollTo(0, 0);
  // Разделы теперь есть прямо в HTML, и браузер сам прыгает к #seko и т.п. — возвращаем страницу наверх
  var toTop = function () { if (!location.hash || location.hash.indexOf('#p-') === 0 || CATS.some(function (c) { return '#' + c.id === location.hash; })) window.scrollTo(0, 0); };
  window.addEventListener('load', function () { toTop(); setTimeout(toTop, 0); requestAnimationFrame(toTop); });
})();
