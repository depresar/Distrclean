/* =========================================================
   Админка «Дистрклин» (свой код, без сторонних систем)
   - «Страница»: сайт открывается во фрейме. Текст — кликнуть и печатать. Фото и видео — кликнуть и заменить.
     Кнопки и ссылки — окно с текстом и адресом. Блоки (цифры, сертификаты, логотипы, PDF, отрасли,
     новости, товары) — окно с полями.
   - Вкладки «Товары», «Разделы», «Отрасли», «Новости», «Тексты», «Настройки».
   - «Опубликовать»: все изменения уходят в GitHub одним коммитом, сайт обновляется за 1–2 минуты.
   Как это устроено: на страницах размечены элементы атрибутом data-e (tools/tag_editable.py),
   блоки — data-block. Правки применяются прямо к исходным HTML-файлам, форматирование сохраняется.
   Данные товаров, новостей, отраслей и контактов — js/data/*.js.
   ========================================================= */
'use strict';

const REPO = 'depresar/Distrclean';
const BRANCH = 'site-v1';
const API = (new URLSearchParams(location.search).get('api') || 'https://api.github.com') + '/repos/' + REPO;
const PAGES = ['index.html', 'catalog.html', 'privacy.html', 'consent.html'];
const PAGE_NAMES = { 'index.html': 'Главная', 'catalog.html': 'Каталог', 'privacy.html': 'Политика ПД', 'consent.html': 'Согласие ПД' };
const DATA_FILES = { 'js/data/products.js': ['CATEGORIES', 'PRODUCTS'], 'js/data/news.js': ['NEWS'], 'js/data/sectors.js': ['SECTORS'], 'js/data/contacts.js': ['CONTACTS'] };
const IMG_MAX = 1600, IMG_Q = 0.84;
const VIDEO_WARN_MB = 40, VIDEO_MAX_MB = 95;
const TOKEN_KEY = 'dc-admin-token';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const escAttr = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const stamp = () => { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 7); };

let token = '';
let base = { pages: {}, data: {}, headers: {}, blocks: {}, seo: {} };
let draft = { data: {}, ops: {}, blocks: {}, seo: {} };
let overlay = {};                 // правки, опубликованные в этой сессии (пока сайт обновляется)
const pending = new Map();        // путь → Blob (новые файлы, ещё не опубликованные)
const previews = new Map();       // путь → blob: URL

/* ---------- Сообщения ---------- */
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

/* =========================================================
   GitHub API
   ========================================================= */
async function gh(path, opts = {}) {
  const r = await fetch(path.startsWith('http') ? path : API + path, {
    method: opts.method || 'GET', body: opts.body, cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
  if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
  return opts.raw ? r.text() : r.json();
}
const readRaw = (path) => gh('/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + BRANCH + '&t=' + Date.now(), { raw: true });
const b64text = (s) => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(bin); };
const b64blob = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });

async function commitFiles(files, message) {
  const ref = await gh('/git/ref/heads/' + BRANCH);
  const head = await gh('/git/commits/' + ref.object.sha);
  const tree = [];
  for (const f of files) {
    const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify(f.blob ? { content: await b64blob(f.blob), encoding: 'base64' } : { content: b64text(f.text), encoding: 'base64' }) });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
  const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [ref.object.sha] }) });
  await gh('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
}

/* =========================================================
   Файлы данных: window.NAME = {JSON};
   ========================================================= */
function parseData(text, names) {
  const out = {}, first = text.indexOf('window.');
  const header = first > 0 ? text.slice(0, first) : '';
  names.forEach((n, i) => {
    const a = text.indexOf('window.' + n + ' = ');
    if (a < 0) throw new Error('Нет ' + n);
    const from = a + ('window.' + n + ' = ').length;
    const next = i + 1 < names.length ? text.indexOf('\nwindow.' + names[i + 1] + ' = ', from) : text.length;
    const chunk = text.slice(from, next).trim().replace(/;$/, '');
    out[n] = JSON.parse(chunk);
  });
  return { header, values: out };
}
const buildData = (header, names, values) => header + names.map((n) => 'window.' + n + ' = ' + JSON.stringify(values[n], null, 1) + ';').join('\n') + '\n';

/* =========================================================
   Правки HTML-исходников по меткам data-e / data-block (без переформатирования)
   ========================================================= */
const VOID = /^(img|input|br|hr|meta|link|source|area|base|col|embed|track|wbr)$/i;
function findMarked(html, attr, key, from = 0) {
  const needle = attr + '="' + key + '"';
  const idx = html.indexOf(needle, from);
  if (idx < 0) return null;
  const open = html.lastIndexOf('<', idx);
  const tag = /^<([a-zA-Z0-9]+)/.exec(html.slice(open))[1].toLowerCase();
  const openEnd = html.indexOf('>', idx) + 1;
  if (VOID.test(tag)) return { open, openEnd, tag, closeStart: null, closeEnd: openEnd, idx };
  const re = new RegExp('<(/?)' + tag + '(?=[\\s>/])[^>]*>', 'gi');
  re.lastIndex = openEnd; let depth = 1, m;
  while ((m = re.exec(html))) {
    if (m[1]) { depth--; if (!depth) return { open, openEnd, tag, closeStart: m.index, closeEnd: m.index + m[0].length, idx }; }
    else if (!/\/>$/.test(m[0])) depth++;
  }
  return null;
}
function setAttrIn(openTag, name, value) {
  const re = new RegExp('(\\s' + name.replace(/[-]/g, '\\-') + '=")([^"]*)(")');
  if (re.test(openTag)) return openTag.replace(re, (_, a, __, c) => a + escAttr(value) + c);
  return openTag.replace(/\s*(\/?)>$/, (m, sl) => ' ' + name + '="' + escAttr(value) + '"' + (sl ? ' /' : '') + '>');
}
function applyMarked(html, attr, key, fn) {
  const needle = attr + '="' + key + '"';
  let pos = 0, el;
  while ((el = findMarked(html, attr, key, pos))) {
    html = fn(el, html);
    pos = html.indexOf(needle, el.open) + needle.length; // дальше — следующий элемент с тем же ключом
  }
  return html;
}
function applyOp(html, key, op) {
  return applyMarked(html, 'data-e', key, (el, h) => {
    let openTag = h.slice(el.open, el.openEnd);
    Object.entries(op.attrs || {}).forEach(([n, v]) => { openTag = setAttrIn(openTag, n, v); });
    if (op.html != null && el.closeStart != null) return h.slice(0, el.open) + openTag + op.html + h.slice(el.closeStart);
    return h.slice(0, el.open) + openTag + h.slice(el.openEnd);
  });
}
function applyBlock(html, name, inner) {
  return applyMarked(html, 'data-block', name, (el, h) => h.slice(0, el.openEnd) + inner + h.slice(el.closeStart));
}

/* =========================================================
   Текст: разметка **жирный**, [[акцент]], перенос строки
   ========================================================= */
function typograph(s) {
  for (let i = 0; i < 2; i++) s = s.replace(/(^|[\s(«"„])([А-Яа-яЁёA-Za-z]{1,2}|№)[ \t]+(?=\S)/g, '$1$2\u00a0');
  return s.replace(/[ \t]+—/g, '\u00a0—');
}
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
function markupToHtml(s, typo = true) {
  let t = escText(typo ? typograph(s.replace(/\r/g, '')) : s);
  t = t.replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').replace(/\[\[([\s\S]+?)\]\]/g, '<span class="accent">$1</span>');
  return t.replace(/\n/g, '<br>');
}
function htmlToMarkup(node) {
  let out = '';
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) out += n.nodeValue.replace(/\u00a0/g, ' ');
    else if (n.nodeType === 1) {
      const t = n.tagName.toLowerCase();
      if (t === 'svg') return;
      if (t === 'br') out += '\n';
      else if (t === 'b' || t === 'strong') out += '**' + htmlToMarkup(n) + '**';
      else if (t === 'span' && n.classList.contains('accent')) out += '[[' + htmlToMarkup(n) + ']]';
      else out += htmlToMarkup(n);
    }
  });
  return out;
}
const hasSvg = (el) => !!el.querySelector('svg');
const isPlain = (el) => !el.children.length && !/^(A|BUTTON|LABEL)$/.test(el.tagName);

/* Записать новый текст в элемент фрейма и в правки */
function setElementText(el, markup) {
  const key = el.dataset.e, doc = el.ownerDocument;
  if (hasSvg(el)) {
    // текст рядом с иконкой: меняем только текстовые узлы, иконку оставляем
    const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim());
    const tmp = doc.createElement('span'); tmp.innerHTML = markupToHtml(markup.trim());
    const frag = doc.createDocumentFragment(); [...tmp.childNodes].forEach((n) => frag.appendChild(n));
    if (texts.length) { el.insertBefore(frag, texts[0]); texts.forEach((n) => n.remove()); }
    else el.insertBefore(frag, el.querySelector('svg'));
    const svgBefore = el.firstElementChild && el.firstElementChild.tagName.toLowerCase() === 'svg';
    if (svgBefore && !/^\s/.test(el.childNodes[1] && el.childNodes[1].nodeValue || '')) { /* оставляем как есть */ }
  } else {
    el.innerHTML = markupToHtml(markup);
  }
  setOp(key, { html: el.innerHTML });
  syncSame(el);
}
function setOp(key, patch) {
  const op = draft.ops[key] = draft.ops[key] || {};
  if (patch.html != null) op.html = patch.html;
  if (patch.attrs) op.attrs = Object.assign(op.attrs || {}, patch.attrs);
  updateDirty();
}
/* на странице может быть несколько элементов с одним ключом (клоны бегущей ленты) */
function syncSame(el) {
  $$('[data-e="' + el.dataset.e + '"]', el.ownerDocument).forEach((x) => { if (x !== el) x.innerHTML = el.innerHTML; });
}

/* =========================================================
   Фото, видео, файлы
   ========================================================= */
function pickFiles(accept, multiple) {
  return new Promise((res) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept || 'image/*'; inp.multiple = !!multiple;
    inp.onchange = () => res([...inp.files]); inp.click();
  });
}
async function canvasOf(file, max) {
  let img;
  try { img = await createImageBitmap(file); } catch (e) {
    const err = new Error('format'); err.file = file.name; throw err;
  }
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function toBlob(c, q = IMG_Q) {
  let blob = await new Promise((r) => c.toBlob(r, 'image/webp', q)), ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); ext = 'jpg'; }
  return { blob, ext };
}
function addPending(path, blob) { pending.set(path, blob); previews.set(path, URL.createObjectURL(blob)); return path; }
/* Обычное фото → assets/img/uploads/… (SVG оставляем как есть) */
async function uploadImage(file, max = IMG_MAX, dir = 'assets/img/uploads') {
  try { return await uploadImage_(file, max, dir); } catch (e) {
    toast('Не получилось открыть «' + file.name + '». Сохраните фото как JPG или PNG и загрузите снова.', 9000); throw e;
  }
}
async function uploadImage_(file, max, dir) {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return addPending(dir + '/' + stamp() + '.svg', file);
  toast('Обрабатываем фото…', 1500);
  const { blob, ext } = await toBlob(await canvasOf(file, max));
  return addPending(dir + '/' + stamp() + '.' + ext, blob);
}
/* Фото товара: крупное (1000) + превью (480) с одним именем */
async function uploadProductImage(file) {
  try { return await uploadProductImage_(file); } catch (e) {
    toast('Не получилось открыть «' + file.name + '». Сохраните фото как JPG или PNG и загрузите снова.', 9000); return null;
  }
}
async function uploadProductImage_(file) {
  toast('Обрабатываем фото…', 1500);
  const name = 'u' + stamp();
  const big = await toBlob(await canvasOf(file, 1000)), sm = await toBlob(await canvasOf(file, 480), 0.8);
  if (big.ext !== 'webp') { toast('Браузер не умеет WebP — загрузите фото через Chrome, Safari или Firefox последней версии', 7000); return null; }
  addPending('assets/img/products/' + name + '.webp', big.blob); addPending('assets/img/products/' + name + '-sm.webp', sm.blob);
  return name;
}
/* Сертификат: крупно (1400) + превью (520) */
async function uploadPair(file, dir, bigMax, smMax) {
  const n = stamp();
  const big = await toBlob(await canvasOf(file, bigMax)), sm = await toBlob(await canvasOf(file, smMax), 0.8);
  return { full: addPending(dir + '/' + n + '.' + big.ext, big.blob), thumb: addPending(dir + '/' + n + '-sm.' + sm.ext, sm.blob) };
}
async function uploadAsIs(file, dir, exts) {
  const mb = file.size / 1048576;
  if (mb > VIDEO_MAX_MB) { toast('Файл ' + mb.toFixed(0) + ' МБ — слишком большой (максимум ' + VIDEO_MAX_MB + ' МБ). Сожмите его и загрузите снова.', 8000); return null; }
  if (mb > VIDEO_WARN_MB) toast('Файл ' + mb.toFixed(0) + ' МБ — сайт будет грузиться дольше. Лучше сжать до 10–20 МБ.', 7000);
  const ext = (file.name.split('.').pop() || exts[0]).toLowerCase();
  return addPending(dir + '/' + stamp() + '.' + (exts.includes(ext) ? ext : exts[0]), file);
}
const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp|svg)$/i.test(f.name);
const src = (p) => (!p ? '' : previews.get(p) || (/^(https?:|\/|blob:)/.test(p) ? p : '../' + p));
const prodImg = (p, sm = true) => src('assets/img/products/' + p.img + (sm ? '-sm' : '') + '.webp');

/* =========================================================
   Вход и загрузка
   ========================================================= */
async function login(t) {
  token = t;
  const repo = await gh('');
  if (!repo.permissions || !repo.permissions.push) { const e = new Error('no push'); e.status = 403; throw e; }
}
async function boot() {
  let saved = '';
  try { saved = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { /* без хранилища */ }
  if (saved) { try { await login(saved); return start(); } catch (e) { /* ключ устарел */ } }
  $('#login').hidden = false;
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = $('#token').value.trim(), err = $('#login-err'); err.hidden = true;
  try {
    await login(t);
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e2) { /* без хранилища */ }
    start();
  } catch (ex) {
    err.textContent = ex.status === 401 ? 'Ключ не подходит. Проверьте, что он скопирован целиком.'
      : ex.status === 403 || ex.status === 404 ? 'У этого ключа нет доступа к сайту. Нужен ключ с правом «Contents: Read and write» для репозитория Distrclean.'
      : 'Не удалось связаться с GitHub. Проверьте интернет и попробуйте ещё раз.';
    err.hidden = false;
  }
});

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  setStatus('Загрузка…');
  try {
    const pageTexts = await Promise.all(PAGES.map(readRaw));
    PAGES.forEach((p, i) => { base.pages[p] = pageTexts[i]; });
    const dataTexts = await Promise.all(Object.keys(DATA_FILES).map(readRaw));
    Object.keys(DATA_FILES).forEach((f, i) => {
      const { header, values } = parseData(dataTexts[i], DATA_FILES[f]);
      base.headers[f] = header; Object.assign(base.data, values);
    });
  } catch (e) { setStatus('Не удалось загрузить сайт'); toast('Ошибка загрузки: ' + e.message, 9000); return; }
  base.blocks = readBlocks(base.pages['index.html']);
  base.seo = {}; PAGES.forEach((p) => { base.seo[p] = readSeo(base.pages[p]); });
  draft = { data: clone(base.data), ops: {}, blocks: clone(base.blocks), seo: clone(base.seo) };
  loadFrame(); renderAll(); updateDirty();
  $('#undo').addEventListener('click', undo);
}

/* ---------- Состояние ---------- */
const snapshot = () => JSON.stringify([draft.data, draft.ops, draft.blocks, draft.seo]);
let baseSnap = '';
function isDirty() { return JSON.stringify([base.data, {}, base.blocks, base.seo]) !== snapshot(); }
function setStatus(text, cls) { const s = $('#status'); s.textContent = text; s.className = 'status' + (cls ? ' ' + cls : ''); }
/* Отмена: снимки черновика (до 40 шагов), Ctrl/⌘+Z или кнопка ↶ */
const history_ = []; let histTimer = null, restoring = false;
function pushHistory() {
  if (restoring) return;
  clearTimeout(histTimer);
  const save = () => {
    const snap = snapshot();
    if (history_[history_.length - 1] !== snap) { history_.push(snap); if (history_.length > 40) history_.shift(); }
    $('#undo').disabled = history_.length < 2;
  };
  // печатание текста склеиваем в один шаг, а нажатия кнопок — каждое отдельным шагом
  const ae = document.activeElement, fd = frameDoc(), fe = fd && fd.activeElement;
  const typing = (ae && ae.matches && ae.matches('input:not([type=checkbox]), textarea')) || (fe && fe.isContentEditable);
  if (typing) histTimer = setTimeout(save, 600); else save();
}
function undo() {
  clearTimeout(histTimer);
  if (snapshot() !== history_[history_.length - 1]) history_.push(snapshot());
  if (history_.length < 2) return toast('Отменять нечего');
  history_.pop();
  const [data, ops, blocks, seo] = JSON.parse(history_[history_.length - 1]);
  restoring = true; draft = { data, ops, blocks, seo }; sel.clear();
  loadFrame(); renderAll(); updateDirty(); restoring = false;
  $('#undo').disabled = history_.length < 2; toast('Отменено');
}
function updateDirty() {
  pushHistory();
  const d = isDirty(); $('#publish').disabled = !d;
  setStatus(d ? 'Есть неопубликованные изменения' : 'Всё опубликовано', d ? 'is-dirty' : '');
}
window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- Вкладки и меню ---------- */
$$('.tab').forEach((tb) => tb.addEventListener('click', () => {
  $$('.tab').forEach((x) => x.classList.toggle('is-active', x === tb));
  $$('.pane').forEach((p) => (p.hidden = p.dataset.pane !== tb.dataset.tab));
  if (tb.dataset.tab === 'texts') renderTexts();
}));
const openTab = (n) => $('.tab[data-tab="' + n + '"]').click();
$('#menu-btn').addEventListener('click', () => ($('#menu').hidden = !$('#menu').hidden));
document.addEventListener('click', (e) => { if (!e.target.closest('#menu, #menu-btn')) $('#menu').hidden = true; });
$('#logout').addEventListener('click', () => {
  if (isDirty() && !window.confirm('Есть неопубликованные изменения. Выйти без публикации?')) return;
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* без хранилища */ }
  location.reload();
});
$('#discard').addEventListener('click', () => {
  $('#menu').hidden = true;
  if (!isDirty()) return toast('Неопубликованных изменений нет');
  if (!window.confirm('Отменить все неопубликованные изменения?')) return;
  draft = { data: clone(base.data), ops: {}, blocks: clone(base.blocks), seo: clone(base.seo) };
  pending.clear(); loadFrame(); renderAll(); updateDirty(); toast('Изменения отменены');
});

/* =========================================================
   Блоки главной: цифры, метки, PDF, сертификаты, логотипы
   ========================================================= */
const BLOCKS = {
  tags: {
    title: 'Метки над заголовком',
    read: (box) => $$('li', box).map((li) => ({ text: li.textContent.trim() })),
    render: (items) => '\n        ' + items.map((i) => '<li>' + escText(i.text) + '</li>').join('') + '\n      ',
    fields: [['text', 'Текст метки']], blank: { text: 'Новая метка' }
  },
  stats: {
    title: 'Цифры на обложке',
    read: (box) => $$('.stats__item', box).map((it) => {
      const dt = $('dt', it), sp = $('[data-count]', dt), sm = $('small', dt);
      let prefix = '', after = '', seen = false;
      dt.childNodes.forEach((n) => { if (n === sp) { seen = true; return; } if (n === sm) return; if (n.nodeType === 3) { if (seen) after += n.nodeValue; else prefix += n.nodeValue; } });
      return { prefix: prefix.trim(), value: sp ? sp.dataset.count : '', decimals: sp ? Number(sp.dataset.decimals || 0) : 0, suffix: sm ? sm.textContent.trim() : after.trim(), small: !!sm, label: $('dd', it).textContent.trim() };
    }),
    render: (items) => '\n' + items.map((i) => {
      const v = Number(String(i.value).replace(',', '.')) || 0, dec = Number(i.decimals) || 0;
      const shown = v.toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '&nbsp;');
      const suf = i.suffix ? (i.small ? (i.prefix || /^\d/.test(i.suffix) ? ' ' : '') + '<small>' + escText(i.suffix) + '</small>' : escText(i.suffix)) : '';
      return '      <div class="stats__item">\n        <dt class="stats__num">' + escText(i.prefix || '') + '<span data-count="' + v + '"' + (dec ? ' data-decimals="' + dec + '"' : '') + '>' + shown + '</span>' + suf + '</dt>\n        <dd>' + escText(typograph(i.label || '')) + '</dd>\n      </div>\n';
    }).join('') + '    ',
    fields: [['prefix', 'Перед числом (например >)'], ['value', 'Число'], ['decimals', 'Знаков после запятой', 'number'], ['suffix', 'После числа (лет, %, +)'], ['small', 'После числа — мелким шрифтом', 'check'], ['label', 'Подпись', 'textarea']],
    blank: { prefix: '', value: '100', decimals: 0, suffix: '+', small: false, label: 'Подпись' }
  },
  downloads: {
    title: 'PDF-каталоги',
    read: (box) => $$('a.dl', box).map((a) => ({ href: a.getAttribute('href'), name: ($('.dl__name', a) || {}).textContent || '', meta: ($('.dl__meta', a) || {}).textContent || '' })),
    render: (items) => '\n' + items.map((i) => `        <li class="dl-row">
          <a class="dl" href="${escAttr(i.href)}" download>
            <span class="dl__icon" aria-hidden="true">PDF</span>
            <span class="dl__text"><span class="dl__name">${escText(i.name)}</span><span class="dl__meta">${escText(i.meta)}</span></span>
            <span class="dl__btn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          </a>
        </li>\n`).join('') + '      ',
    fields: [['name', 'Название'], ['meta', 'Подпись (о чём, страниц, размер)'], ['href', 'Ссылка на файл', 'pdf']],
    blank: { name: 'Новый каталог', meta: 'PDF', href: '' }
  },
  certs: {
    title: 'Дипломы и сертификаты',
    read: (box) => $$('figure.cert', box).map((f) => ({ full: $('button', f).dataset.full, thumb: $('img', f).getAttribute('src'), alt: $('img', f).alt, caption: ($('figcaption', f) || {}).textContent || '' })),
    render: (items) => '\n' + items.map((i) => `        <figure class="cert"><button class="cert__frame" type="button" data-full="${escAttr(i.full)}" aria-label="Открыть: ${escAttr(i.alt)}"><img src="${escAttr(i.thumb)}" alt="${escAttr(i.alt)}" loading="lazy"></button><figcaption>${escText(i.caption)}</figcaption></figure>\n`).join('') + '      ',
    fields: [['photo', 'Скан', 'cert'], ['caption', 'Подпись под сертификатом'], ['alt', 'Описание для поисковиков']],
    blank: { full: '', thumb: '', alt: 'Сертификат', caption: 'Новый сертификат' }
  },
  partners: {
    title: 'Логотипы партнёров',
    read: (box) => $$('.logo-card img', box).map((im) => ({ src: im.getAttribute('src'), alt: im.alt })),
    render: (items) => '\n' + items.map((i) => `        <span class="logo-card"><img src="${escAttr(i.src)}" alt="${escAttr(i.alt)}"></span>\n`).join('') + '      ',
    fields: [['src', 'Логотип (лучше PNG с прозрачным фоном)', 'logo'], ['alt', 'Название партнёра']],
    blank: { src: '', alt: 'Партнёр' }
  }
};
function readBlocks(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = {};
  Object.keys(BLOCKS).forEach((k) => { const box = $('[data-block="' + k + '"]', doc); if (box) out[k] = BLOCKS[k].read(box); });
  return out;
}

function openBlock(name) {
  const B = BLOCKS[name], items = draft.blocks[name]; if (!B || !items) return;
  const render = () => {
    $('#m-body').innerHTML = '<div class="items" id="bl-items">' + items.map((it, i) => `<div class="item" draggable="true" data-i="${i}"><div class="item__fields">${B.fields.map(([k, l, t]) => blockField(it, i, k, l, t)).join('')}</div>
      <div style="display:grid;gap:4px"><button class="icon-btn" data-up="${i}" title="Выше">↑</button><button class="icon-btn" data-dn="${i}" title="Ниже">↓</button><button class="icon-btn" data-bdel="${i}" title="Удалить">✕</button></div></div>`).join('') +
      '</div><button class="add-link" id="bl-add">+ Добавить</button>' + (name === 'certs' ? '<p class="hint">Скан сжимается автоматически: крупная версия открывается по клику на сайте, маленькая — в ленте.</p>' : '');
  };
  openModal(B.title, '', '<span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>', () => applyBlockToFrame(name));
  render();
  const body = $('#m-body');
  body.oninput = body.onchange = (e) => {
    const el = e.target; if (el.dataset.bi == null) return;
    items[+el.dataset.bi][el.dataset.bk] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) || 0 : el.value;
    updateDirty();
  };
  body.onclick = async (e) => {
    const t = e.target, i = (a) => +t.closest('[' + a + ']').getAttribute(a);
    if (t.closest('#bl-add')) { items.push(clone(B.blank)); render(); updateDirty(); return; }
    if (t.closest('[data-bdel]')) { if (window.confirm('Удалить?')) { items.splice(i('data-bdel'), 1); render(); updateDirty(); } return; }
    if (t.closest('[data-up]')) { const k = i('data-up'); if (k > 0) { items.splice(k - 1, 0, items.splice(k, 1)[0]); render(); updateDirty(); } return; }
    if (t.closest('[data-dn]')) { const k = i('data-dn'); if (k < items.length - 1) { items.splice(k + 1, 0, items.splice(k, 1)[0]); render(); updateDirty(); } return; }
    const up = t.closest('[data-upload]'); if (!up) return;
    const k = +up.dataset.upload, kind = up.dataset.kind, it = items[k];
    if (kind === 'pdf') { const [f] = await pickFiles('application/pdf'); if (!f) return; const p = await uploadAsIs(f, 'assets/pdf', ['pdf']); if (p) { it.href = p; toast('PDF добавлен'); } }
    if (kind === 'cert') { const [f] = await pickFiles('image/*'); if (!f) return; toast('Обрабатываем скан…', 1500); Object.assign(it, await uploadPair(f, 'assets/img/certificates', 1400, 520)); }
    if (kind === 'logo') { const [f] = await pickFiles('image/*'); if (!f) return; it.src = await uploadImage(f, 600, 'assets/img/partners'); }
    render(); updateDirty();
  };
  $('#m-ok').onclick = closeModal;
}
function blockField(it, i, k, l, t) {
  if (t === 'check') return `<label class="check"><input type="checkbox" data-bi="${i}" data-bk="${k}" ${it[k] ? 'checked' : ''}> ${l}</label>`;
  if (t === 'textarea') return `<label class="field"><span>${l}</span><textarea data-bi="${i}" data-bk="${k}" rows="2">${esc(it[k])}</textarea></label>`;
  if (t === 'pdf') return `<div class="field"><span>${l}</span><div class="media-row"><input data-bi="${i}" data-bk="${k}" value="${esc(it[k])}" style="flex:1;min-width:200px;padding:9px 11px;border:1px solid var(--line);border-radius:8px"><button class="btn btn--ghost" data-upload="${i}" data-kind="pdf">Загрузить PDF</button></div><span class="mini">Можно вставить ссылку (например, на GitHub Releases для файлов больше 90 МБ) или загрузить файл.</span></div>`;
  if (t === 'cert') return `<div class="field"><span>${l}</span><div class="media-row"><img class="cover contain" src="${src(it.thumb)}" alt="" style="width:90px"><button class="btn btn--ghost" data-upload="${i}" data-kind="cert">Заменить скан</button></div></div>`;
  if (t === 'logo') return `<div class="field"><span>${l}</span><div class="media-row"><img class="cover contain" src="${src(it.src)}" alt="" style="width:120px;aspect-ratio:2/1"><button class="btn btn--ghost" data-upload="${i}" data-kind="logo">Заменить логотип</button></div></div>`;
  return `<label class="field"><span>${l}</span><input data-bi="${i}" data-bk="${k}" ${t === 'number' ? 'type="number" min="0" max="3"' : ''} value="${esc(it[k])}"></label>`;
}
function applyBlockToFrame(name) {
  const d = frameDoc(); if (!d) return;
  const box = $('[data-block="' + name + '"]', d); if (!box) return;
  box.innerHTML = BLOCKS[name].render(draft.blocks[name]);
  if (name === 'partners') { const tr = box.parentNode; $$('.marquee__group', tr).forEach((g) => { if (g !== box) g.innerHTML = box.innerHTML + box.innerHTML; }); }
  fixPreviews(d);
}

/* =========================================================
   SEO: заголовок и описание страниц
   ========================================================= */
function readSeo(html) {
  const t = /<title>([\s\S]*?)<\/title>/.exec(html), d = /<meta name="description" content="([^"]*)"/.exec(html);
  const un = (s) => new DOMParser().parseFromString('<p>' + s + '</p>', 'text/html').body.textContent;
  return { title: t ? un(t[1]) : '', desc: d ? un(d[1]) : '' };
}
function applySeo(html, seo) {
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + escText(seo.title) + '</title>');
  html = html.replace(/(<meta name="description" content=")[^"]*(")/, '$1' + escAttr(seo.desc) + '$2');
  html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, '$1' + escAttr(seo.title) + '$2');
  html = html.replace(/(<meta property="og:description" content=")[^"]*(")/, '$1' + escAttr(seo.desc) + '$2');
  return html;
}

/* =========================================================
   Каталог: статическая копия товаров в catalog.html (для поисковиков)
   ========================================================= */
const priceText = (p) => (!p.price ? 'Цена по запросу' : Number(p.price).toLocaleString('ru-RU').replace(/\u202f|\s/g, '\u00a0') + '\u00a0₽');
function catalogStatic(cats, prods) {
  const names = {}; cats.forEach((c) => { names[c.id] = c.name; });
  return cats.map((c) => {
    const items = prods.filter((p) => p.cat === c.id && !p.hidden); if (!items.length) return '';
    return `<section class="pgroup" id="${c.id}"><div class="pgroup__head"><h2 class="h3">${esc(c.name)}</h2><p>${esc(c.desc)}</p></div><div class="pgrid">` + items.map((p) =>
      '<article class="pcard">' + `<button type="button" class="pcard__link" data-open="${p.id}" aria-label="Подробнее: ${esc(p.name)}"></button>` +
      '<div class="pcard__img">' + (p.isNew ? '<span class="pbadge">Новинка</span>' : '') + `<img src="assets/img/products/${p.img}-sm.webp" alt="${esc(p.name)}" loading="lazy" width="480" height="480"></div>` +
      `<div class="pcard__body"><span class="pcard__brand">${esc(names[p.cat])}</span><h3 class="pcard__name">${esc(p.name)}</h3>` +
      (p.desc ? `<p class="pcard__desc">${esc(p.desc)}</p>` : '') +
      `<div class="pcard__foot"><span class="pcard__price${p.price ? '' : ' is-request'}">${priceText(p)}</span><span class="pcard__more" aria-hidden="true">Подробнее</span></div></div></article>`).join('') + '</div></section>';
  }).filter(Boolean).join('\n');
}
function catalogLd(cats, prods) {
  const names = {}; cats.forEach((c) => { names[c.id] = c.name; });
  const SITE = 'https://distrclean.ru';
  return { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Каталог продукции Дистрклин', itemListElement: prods.filter((p) => !p.hidden).map((p, n) => {
    const item = { '@type': 'Product', name: p.name, image: SITE + '/assets/img/products/' + p.img + '.webp', brand: { '@type': 'Brand', name: names[p.cat].split(' — ')[0] }, url: SITE + '/catalog.html#p-' + p.id };
    if (p.desc) item.description = p.desc;
    if (p.price) item.offers = { '@type': 'Offer', price: p.price, priceCurrency: 'RUB', availability: 'https://schema.org/InStock' };
    return { '@type': 'ListItem', position: n + 1, item };
  }) };
}
function matchClose(html, tag, openEnd) {
  const re = new RegExp('<(/?)' + tag + '(?=[\\s>/])[^>]*>', 'gi'); re.lastIndex = openEnd; let depth = 1, m;
  while ((m = re.exec(html))) { if (m[1]) { if (!--depth) return m.index; } else if (!/\/>$/.test(m[0])) depth++; }
  return -1;
}
function applyCatalog(html, cats, prods) {
  const OPEN = '<div id="catalog-root">', a = html.indexOf(OPEN);
  if (a >= 0) { const end = matchClose(html, 'div', a + OPEN.length); if (end > 0) html = html.slice(0, a + OPEN.length) + catalogStatic(cats, prods) + html.slice(end); }
  return html.replace(/<script type="application\/ld\+json">\{"@context": ?"https:\/\/schema\.org", ?"@type": ?"ItemList"[\s\S]*?<\/script>/,
    () => '<script type="application/ld+json">' + JSON.stringify(catalogLd(cats, prods)).replace(/<\//g, '<\\/') + '</script>');
}

/* =========================================================
   Контакты: телефон и почта меняются по всем страницам сразу
   ========================================================= */
const digits = (p) => String(p || '').replace(/\D/g, '');
function phoneFormats(p) {
  const d = digits(p); if (d.length !== 11) return null;
  return { tel: 'tel:+' + d, show: '+' + d[0] + ' (' + d.slice(1, 4) + ') ' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9), ld: '+' + d[0] + '-' + d.slice(1, 4) + '-' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9) };
}
function applyContacts(text) {
  const o = base.data.CONTACTS, n = draft.data.CONTACTS;
  const po = phoneFormats(o.phone), pn = phoneFormats(n.phone);
  if (po && pn && po.tel !== pn.tel) { text = text.split(po.tel).join(pn.tel).split(po.show).join(pn.show).split(po.ld).join(pn.ld); }
  if (o.email && n.email && o.email !== n.email) text = text.split(o.email).join(n.email);
  return text;
}

/* =========================================================
   Страница: сайт во фрейме, правка кликом
   ========================================================= */
const frame = $('#frame');
const frameDoc = () => { try { return frame.contentDocument; } catch (e) { return null; } };
window.__dcFrameData = () => clone(draft.data);
let curPage = 'index.html';
function loadFrame() { frame.src = '../' + curPage + '?edit=1&t=' + Date.now(); }
$('#page-select').addEventListener('change', (e) => { curPage = e.target.value; loadFrame(); });
$$('#device button').forEach((b) => b.addEventListener('click', () => {
  $$('#device button').forEach((x) => x.classList.toggle('is-active', x === b));
  $('#stage').classList.toggle('is-mobile', b.dataset.device === 'mobile');
}));

const FRAME_CSS = `
  .preloader, .cookie, .fab, .totop { display: none !important; }
  html.is-loading { overflow: auto !important; }
  .reveal { opacity: 1 !important; transform: none !important; }
  .marquee__track { animation-play-state: paused !important; }
  html { scroll-behavior: auto !important; }
  [data-e] { outline: 1px dashed transparent; outline-offset: 3px; transition: outline-color .15s, background .15s; border-radius: 3px; }
  [data-e]:hover { outline-color: #E46F2E; background: rgba(228,111,46,.08); cursor: text; }
  [data-e][data-pop]:hover, img[data-e]:hover { cursor: pointer; }
  [data-e]:focus { outline: 2px solid #E46F2E; background: rgba(228,111,46,.12); }
  img[data-e]:hover { outline: 3px solid #E46F2E; outline-offset: -3px; }
  [data-e]:empty::before { content: '＋ впишите'; color: #E46F2E; opacity: .7; }
  .legal__req p { display: block !important; } /* пустые ИНН/ОГРН в редакторе видны, на сайте скрыты */
  .legal__val { display: inline-block; min-width: 140px; }
  [data-block], .sectors, .ncard, .pcard, .pgroup__head, .hero { cursor: pointer; }
  [data-block]:hover, .sectors:hover, .ncard:hover, .pcard:hover, .pgroup__head:hover { outline: 2px dashed #E46F2E; outline-offset: 6px; border-radius: 12px; }
  .dc-tip { position: fixed; z-index: 99999; background: #16233F; color: #fff; font: 500 12px/1.3 Rubik, Arial, sans-serif; padding: 6px 10px; border-radius: 6px; pointer-events: none; }
`;

frame.addEventListener('load', () => {
  const d = frameDoc(); if (!d || !d.body) return;
  const st = d.createElement('style'); st.textContent = FRAME_CSS; d.head.appendChild(st);
  // правки этой сессии (опубликованные и нет) — поверх того, что отдал сайт
  [overlay, draft.ops].forEach((ops) => Object.entries(ops).forEach(([k, op]) => $$('[data-e="' + k + '"]', d).forEach((el) => applyOpDom(el, op))));
  if (curPage === 'index.html') Object.keys(draft.blocks).forEach((b) => { if (JSON.stringify(draft.blocks[b]) !== JSON.stringify(readBlocks(base.pages['index.html'])[b])) applyBlockToFrame(b); });
  $$('[data-e]', d).forEach((el) => {
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO') return;
    if (isPlain(el)) el.setAttribute('contenteditable', 'plaintext-only'); else el.dataset.pop = '1';
  });
  fixPreviews(d);
  new MutationObserver(() => fixPreviews(d)).observe(d.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'poster'] });
  setupFrame(d);
});
function applyOpDom(el, op) {
  if (op.html != null) el.innerHTML = op.html;
  Object.entries(op.attrs || {}).forEach(([n, v]) => el.setAttribute(n, v));
}
/* неопубликованные фото и видео показываем из памяти браузера */
function fixPreviews(d) {
  if (!previews.size) return;
  $$('img, video', d).forEach((el) => {
    ['src', 'poster'].forEach((a) => {
      const v = el.getAttribute(a); if (!v || v.startsWith('blob:')) return;
      const p = v.replace(/^(\.\.\/|\/)/, '').replace(location.origin + '/', '').split('?')[0];
      const key = [...previews.keys()].find((k) => p.endsWith(k));
      if (key) el.setAttribute(a, previews.get(key));
    });
  });
}

function setupFrame(d) {
  let tip = null;
  const showTip = (e, text) => {
    if (!tip) { tip = d.createElement('div'); tip.className = 'dc-tip'; d.body.appendChild(tip); }
    tip.textContent = text; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; tip.hidden = false;
  };
  const what = (t) => {
    const b = t.closest('[data-block]'); if (b) return ['block', b.dataset.block];
    const e = t.closest('[data-e]');
    if (e) return e.tagName === 'IMG' ? ['img', e] : e.tagName === 'VIDEO' ? ['video', e] : e.dataset.pop ? ['pop', e] : ['text', e];
    if (t.closest('.sectors')) return ['sectors'];
    const nc = t.closest('.ncard'); if (nc) return ['news', $('[data-news-open]', nc).dataset.newsOpen];
    const pc = t.closest('.pcard'); if (pc) return ['product', $('[data-open]', pc).dataset.open];
    const ph = t.closest('.pgroup__head'); if (ph) return ['category', ph.parentNode.id];
    if (t.closest('.hero') && !t.closest('a, button')) return ['hero'];
    return null;
  };
  const LABEL = { block: 'Изменить блок', img: 'Заменить фото', video: 'Заменить видео', pop: 'Изменить текст и ссылку', text: 'Кликните и печатайте', sectors: 'Редактировать отрасли', news: 'Редактировать новость', product: 'Редактировать товар', category: 'Редактировать раздел', hero: 'Видео на обложке' };
  d.addEventListener('mousemove', (e) => { const w = what(e.target); if (w) showTip(e, w[0] === 'block' ? 'Изменить: ' + BLOCKS[w[1]].title.toLowerCase() : LABEL[w[0]]); else if (tip) tip.hidden = true; });
  d.addEventListener('mouseleave', () => { if (tip) tip.hidden = true; });

  d.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[contenteditable]')) { if (t.closest('a')) e.preventDefault(); return; }
    const w = what(t);
    // вкладки отраслей и стрелки слайдера на сайте работают как обычно
    if (t.closest('.round-btn, .cat-chip, .sectors__tabs .tab, .burger, [data-search-open]') && !t.closest('[data-e]')) { return; }
    e.preventDefault(); e.stopPropagation();
    if (!w) return;
    const [kind, x] = w;
    if (kind === 'block') return openBlock(x);
    if (kind === 'img') return openImage(x);
    if (kind === 'video' || kind === 'hero') return openHeroVideo();
    if (kind === 'pop') return openTextPopup(x);
    if (kind === 'sectors') { const i = $$('.sectors__tabs .tab', d).findIndex((b) => b.getAttribute('aria-selected') === 'true'); return openSector(Math.max(0, i)); }
    if (kind === 'news') return openNews(x);
    if (kind === 'product') return openProduct(x);
    if (kind === 'category') return openCategory(x);
  }, true);
  d.addEventListener('submit', (e) => e.preventDefault(), true);

  d.addEventListener('input', (e) => {
    const el = e.target.closest && e.target.closest('[contenteditable]'); if (!el) return;
    setOp(el.dataset.e, { html: escText(el.textContent) });
  });
  d.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('[contenteditable]');
    if (el && e.key === 'Enter') { e.preventDefault(); el.blur(); }
  });
  d.addEventListener('focusout', (e) => {
    const el = e.target.closest && e.target.closest('[contenteditable]'); if (!el || !draft.ops[el.dataset.e]) return;
    const html = escText(typograph(el.textContent.replace(/\s+/g, ' ').trim()));
    el.innerHTML = html; setOp(el.dataset.e, { html }); syncSame(el);
  });
}

/* ---------- Окно текста/ссылки ---------- */
function openTextPopup(el) {
  const isLink = el.tagName === 'A';
  const mk = htmlToMarkup(el).replace(/\s+\n/g, '\n').trim();
  openModal(isLink ? 'Кнопка или ссылка' : 'Текст',
    fld('Текст', '_t', mk, 'textarea', 'rows="3"') +
    (isLink ? fld('Куда ведёт (адрес)', '_h', el.getAttribute('href') || '', 'text', 'placeholder="https://… или #contact"') +
      '<p class="hint">Внутри сайта: #contact — форма, #catalog — каталог, catalog.html — страница каталога. Телефон: tel:+79251234567, почта: mailto:имя@домен.ru</p>' : '') +
    '<p class="hint">**жирный**, [[оранжевый акцент]], новая строка — Enter. Неразрывные пробелы после коротких слов расставятся сами.</p><div class="preview-html" id="pv"></div>',
    '<span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>');
  const ta = $('[data-k="_t"]'), hr = $('[data-k="_h"]'), pv = $('#pv');
  const upd = () => { pv.innerHTML = markupToHtml(ta.value); };
  upd(); ta.focus();
  ta.addEventListener('input', () => { setElementText(el, ta.value); upd(); });
  if (hr) hr.addEventListener('input', () => { el.setAttribute('href', hr.value); setOp(el.dataset.e, { attrs: { href: hr.value } }); });
  $('#m-ok').onclick = closeModal;
}

/* ---------- Окно фото ---------- */
function openImage(img) {
  const key = img.dataset.e;
  openModal('Фото', `<div class="media-row"><img class="cover contain" id="im-pv" src="${img.src}" alt="" style="width:260px;aspect-ratio:auto;max-height:260px"><div class="media-box">
      <button class="btn btn--dark" id="im-up">Заменить фото</button><span class="mini">Фото сожмётся автоматически. SVG загружается как есть.</span></div></div>
    ${fld('Описание для поисковиков (alt)', '_alt', img.getAttribute('alt') || '')}`,
    '<span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>');
  $('#im-up').onclick = async () => {
    const [f] = await pickFiles('image/*'); if (!f) return;
    const p = await uploadImage(f, /logo/.test(img.getAttribute('src')) ? 800 : IMG_MAX);
    $$('[data-e="' + key + '"]', img.ownerDocument).forEach((x) => { x.setAttribute('src', previews.get(p)); x.removeAttribute('srcset'); });
    $('#im-pv').src = previews.get(p); setOp(key, { attrs: { src: p } }); toast('Фото заменено. Не забудьте «Опубликовать».');
  };
  $('[data-k="_alt"]').addEventListener('input', (e) => { $$('[data-e="' + key + '"]', img.ownerDocument).forEach((x) => x.setAttribute('alt', e.target.value)); setOp(key, { attrs: { alt: e.target.value } }); });
  $('#m-ok').onclick = closeModal;
}

/* ---------- Видео на обложке ---------- */
function openHeroVideo() {
  if (curPage !== 'index.html') return;
  const v = $('video[data-e="hero-video"]', frameDoc()); if (!v) return;
  const cur = { 'data-desktop': v.dataset.desktop, 'data-mobile': v.dataset.mobile, 'data-poster': v.dataset.poster || v.getAttribute('poster'), 'data-poster-mobile': v.dataset.posterMobile };
  const box = (a, label, kind) => `<div class="media-box"><span class="mini"><b>${label}</b></span>` + (kind === 'video'
    ? `<video src="${src(cur[a])}" muted playsinline controls></video>` : `<img class="cover wide" src="${src(cur[a])}" alt="">`) +
    `<button class="btn btn--ghost" data-hv="${a}" data-kind="${kind}">Заменить</button></div>`;
  openModal('Видео на обложке', `<div class="media-row">${box('data-desktop', 'Видео для компьютера (горизонтальное)', 'video')}${box('data-poster', 'Картинка, пока видео грузится', 'img')}</div>
    <div class="media-row">${box('data-mobile', 'Видео для телефона (вертикальное)', 'video')}${box('data-poster-mobile', 'Картинка для телефона', 'img')}</div>
    <p class="hint">Видео без звука, 10–20 секунд, до 10–15 МБ — тогда обложка быстро грузится. Сжать можно бесплатно на сайтах вроде freeconvert.com/video-compressor.</p>`,
    '<span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>');
  $('#m-body').onclick = async (e) => {
    const b = e.target.closest('[data-hv]'); if (!b) return;
    const [f] = await pickFiles(b.dataset.kind === 'video' ? 'video/mp4,video/webm,video/*' : 'image/*'); if (!f) return;
    const p = b.dataset.kind === 'video' ? await uploadAsIs(f, 'assets/video/uploads', ['mp4', 'webm', 'mov']) : await uploadImage(f, 1920);
    if (!p) return;
    const attrs = { [b.dataset.hv]: p }; if (b.dataset.hv === 'data-poster') attrs.poster = p;
    setOp('hero-video', { attrs }); Object.entries(attrs).forEach(([n, val]) => v.setAttribute(n, val)); fixPreviews(frameDoc());
    const media = b.parentNode.querySelector('video, img'); media.src = previews.get(p);
    toast('Заменено. Не забудьте «Опубликовать».');
  };
  $('#m-ok').onclick = closeModal;
}

/* =========================================================
   Окно (общий конструктор полей)
   ========================================================= */
let onModalClose = null;
function openModal(title, bodyHtml, footHtml, onClose) {
  $('#m-title').textContent = title; $('#m-body').innerHTML = bodyHtml; $('#m-foot').innerHTML = footHtml || '';
  $('#m-body').onclick = null; $('#m-body').oninput = null; $('#m-body').onchange = null;
  $('#modal').hidden = false; onModalClose = onClose || null; modalKeys = null;
}
function closeModal() {
  if ($('#modal').hidden) return;
  $('#modal').hidden = true; const cb = onModalClose; onModalClose = null;
  if (cb) cb(); renderLists(); updateDirty();
}
$('#m-close').addEventListener('click', closeModal);
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
let modalKeys = null;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
  if (!$('#modal').hidden && modalKeys) modalKeys(e);
  // Ctrl+S / Cmd+S — опубликовать
  const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !typing && $('#modal').hidden) { e.preventDefault(); undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' || (e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); if (!$('#publish').disabled) $('#publish').click(); }
});

const fld = (label, name, val, type = 'text', extra = '') => type === 'textarea'
  ? `<label class="field"><span>${label}</span><textarea data-k="${name}" ${extra}>${esc(val)}</textarea></label>`
  : `<label class="field"><span>${label}</span><input data-k="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`;
const chk = (label, name, on) => `<label class="check"><input type="checkbox" data-k="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
function bindFields(root, obj, onChange) {
  $$('[data-k]', root).forEach((el) => {
    const [key, kind] = el.dataset.k.split(':'); if (key.startsWith('_')) return;
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (kind === 'num0') v = el.value === '' ? undefined : Number(el.value);
      if (kind === 'not') v = !el.checked;
      if (v === undefined || v === false && kind === 'opt') delete obj[key]; else obj[key] = v;
      if (onChange) onChange(key); updateDirty();
    });
  });
}
function refreshFrameData() { loadFrame(); }

/* =========================================================
   Товары
   ========================================================= */
let pFilter = 'all', pStatus = '', pSearch = '';
const sel = new Set();          // выделенные товары (id)
let lastClicked = null;          // для выделения диапазона с Shift
const cats = () => draft.data.CATEGORIES;
const prods = () => draft.data.PRODUCTS;
const catName = (id) => (cats().find((c) => c.id === id) || {}).name || '—';
const photos = (p) => (p.images && p.images.length ? p.images.slice() : [p.img]).filter(Boolean);
function setPhotos(p, list) {
  list = list.filter(Boolean);
  p.img = list[0] || '';
  if (list.length > 1) p.images = list; else delete p.images;
}
const STATUS = { hidden: ['Скрытые', (p) => p.hidden], isNew: ['Новинки', (p) => p.isNew], nophoto: ['Без фото', (p) => !p.img], noprice: ['Без цены', (p) => !p.price] };
function visibleProducts() {
  const q = pSearch.toLowerCase();
  return prods().map((p, i) => ({ p, i })).filter(({ p }) => (pFilter === 'all' || p.cat === pFilter) && (!pStatus || STATUS[pStatus][1](p)) &&
    (!q || (p.name + ' ' + (p.desc || '') + ' ' + (p.keys || '')).toLowerCase().includes(q)));
}
function renderProducts() {
  [...sel].forEach((id) => { if (!prods().some((p) => p.id === id)) sel.delete(id); });
  $('#p-filters').innerHTML = [['all', 'Все (' + prods().length + ')']].concat(cats().map((c) => [c.id, (c.short || c.name) + ' (' + prods().filter((p) => p.cat === c.id).length + ')']))
    .map(([id, n]) => `<button data-f="${esc(id)}" class="${pFilter === id ? 'is-active' : ''}">${esc(n)}</button>`).join('') +
    '<span class="filters__sep"></span>' + Object.entries(STATUS).map(([k, [n, f]]) => `<button data-st="${k}" class="${pStatus === k ? 'is-active' : ''}">${n} (${prods().filter(f).length})</button>`).join('');
  const list = visibleProducts();
  $('#p-grid').innerHTML = list.map(({ p, i }) => `<div class="pcard${sel.has(p.id) ? ' is-sel' : ''}" draggable="true" data-i="${i}" data-id="${esc(p.id)}">
      <label class="pcard__check" title="Выделить (Shift — диапазон)"><input type="checkbox" data-sel ${sel.has(p.id) ? 'checked' : ''}></label>
      <div class="pcard__quick"><button data-q="hidden" title="${p.hidden ? 'Показать на сайте' : 'Скрыть с сайта'}">${p.hidden ? '🙈' : '👁'}</button><button data-q="isNew" class="${p.isNew ? 'is-on' : ''}" title="Плашка «Новинка»">★</button></div>
      ${p.hidden ? '<span class="badge badge--hidden">скрыт</span>' : ''}${p.isNew ? '<span class="badge badge--new">новинка</span>' : ''}
      ${p.img ? `<img class="contain" src="${prodImg(p)}" alt="" loading="lazy">` : '<div class="pcard__nophoto">нет фото</div>'}
      ${photos(p).length > 1 ? `<span class="pcard__count">${photos(p).length} фото</span>` : ''}
      <div class="pcard__body"><span class="pcard__name">${esc(p.name)}</span>
      <span class="pcard__meta">${esc(catName(p.cat))}</span><span class="pcard__price">${esc(priceText(p))}</span></div></div>`).join('') || '<p class="hint">Товаров не найдено.</p>';
  renderBulk(list);
}
function renderBulk(list) {
  const bar = $('#p-bulk'), n = sel.size;
  $('#p-selall').textContent = list.length && list.every(({ p }) => sel.has(p.id)) ? 'Снять выделение' : 'Выбрать все' + (list.length ? ' (' + list.length + ')' : '');
  bar.hidden = !n; if (!n) return;
  bar.innerHTML = `<b>Выбрано: ${n}</b>
    <button class="btn btn--ghost" data-b="show">Показать на сайте</button><button class="btn btn--ghost" data-b="hide">Скрыть</button>
    <button class="btn btn--ghost" data-b="new">★ Новинка</button><button class="btn btn--ghost" data-b="unnew">Убрать «Новинку»</button>
    <label class="bulk__f">В раздел <select data-b-cat><option value="">—</option>${cats().map((c) => `<option value="${esc(c.id)}">${esc(c.short || c.name)}</option>`).join('')}</select></label>
    <label class="bulk__f">Цена <input type="number" min="0" step="10" placeholder="₽" data-b-price><button class="btn btn--ghost" data-b="price">OK</button></label>
    <label class="bulk__f">Цена ± <input type="number" step="1" placeholder="%" data-b-pct><button class="btn btn--ghost" data-b="pct">OK</button></label>
    <button class="btn btn--danger" data-b="del">Удалить</button><button class="icon-btn" data-b="clear" title="Снять выделение">✕</button>`;
}
function bulk(fn, msg) { prods().forEach((p) => { if (sel.has(p.id)) fn(p); }); renderLists(); updateDirty(); if (msg) toast(msg); }
$('#p-bulk').addEventListener('click', (e) => {
  const b = e.target.closest('[data-b]'); if (!b) return; const n = sel.size;
  const act = b.dataset.b;
  if (act === 'show') bulk((p) => delete p.hidden, 'Показаны на сайте: ' + n);
  if (act === 'hide') bulk((p) => (p.hidden = true), 'Скрыты: ' + n);
  if (act === 'new') bulk((p) => (p.isNew = true), '«Новинка» у ' + n);
  if (act === 'unnew') bulk((p) => delete p.isNew, '«Новинка» снята у ' + n);
  if (act === 'price') { const v = Number($('[data-b-price]').value); bulk((p) => { if (v > 0) p.price = v; else delete p.price; }, v > 0 ? 'Цена ' + v + ' ₽ у ' + n : 'Цена убрана у ' + n); }
  if (act === 'pct') {
    const k = Number($('[data-b-pct]').value); if (!k) return toast('Впишите процент, например 10 или -5');
    let skipped = 0; bulk((p) => { if (p.price) p.price = Math.round(p.price * (1 + k / 100) / 10) * 10; else skipped++; });
    toast('Цены изменены на ' + k + '%' + (skipped ? '. Без цены (пропущены): ' + skipped : ''));
  }
  if (act === 'del') { if (!window.confirm('Удалить выбранные товары (' + n + ')? Если они временно закончились — лучше «Скрыть».')) return; draft.data.PRODUCTS = prods().filter((p) => !sel.has(p.id)); sel.clear(); renderLists(); updateDirty(); toast('Удалено: ' + n); }
  if (act === 'clear') { sel.clear(); renderProducts(); }
});
$('#p-bulk').addEventListener('change', (e) => {
  const c = e.target.closest('[data-b-cat]'); if (!c || !c.value) return;
  const n = sel.size; bulk((p) => (p.cat = c.value), 'Перенесено в «' + catName(c.value) + '»: ' + n);
});
$('#p-selall').addEventListener('click', () => {
  const list = visibleProducts(), all = list.length && list.every(({ p }) => sel.has(p.id));
  list.forEach(({ p }) => (all ? sel.delete(p.id) : sel.add(p.id))); renderProducts();
});
$('#p-filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]'); if (b) { pFilter = b.dataset.f; renderProducts(); }
  const st = e.target.closest('[data-st]'); if (st) { pStatus = pStatus === st.dataset.st ? '' : st.dataset.st; renderProducts(); }
});
$('#p-search').addEventListener('input', (e) => { pSearch = e.target.value; renderProducts(); });
$('#p-grid').addEventListener('click', (e) => {
  const c = e.target.closest('.pcard'); if (!c) return;
  const p = prods()[+c.dataset.i];
  const q = e.target.closest('[data-q]');
  if (q) { e.preventDefault(); if (p[q.dataset.q]) delete p[q.dataset.q]; else p[q.dataset.q] = true; renderLists(); updateDirty(); return; }
  if (e.target.closest('.pcard__check') || e.metaKey || e.ctrlKey || e.shiftKey) {
    if (e.target.matches('input[data-sel]') === false) e.preventDefault();
    const ids = visibleProducts().map(({ p: x }) => x.id);
    if (e.shiftKey && lastClicked && ids.includes(lastClicked)) {
      const [a, b] = [ids.indexOf(lastClicked), ids.indexOf(p.id)].sort((x, y) => x - y);
      ids.slice(a, b + 1).forEach((id) => sel.add(id));
    } else if (sel.has(p.id)) sel.delete(p.id); else sel.add(p.id);
    lastClicked = p.id; renderProducts(); return;
  }
  openProduct(p.id);
});
dragSort($('#p-grid'), '.pcard', () => prods());
$('#p-add').addEventListener('click', () => {
  const id = 'p' + stamp();
  prods().unshift({ id, cat: pFilter !== 'all' ? pFilter : cats()[0].id, name: 'Новый товар', desc: '', img: '', hidden: true });
  renderProducts(); openProduct(id);
  toast('Товар создан скрытым. Заполните поля, добавьте фото и отметьте «Показывать на сайте».', 7000);
});

/* «Из фото»: каждое фото — новый скрытый товар. Название берётся из имени файла,
   «Название Описание_ текст» — разделяется на название и описание (как в архиве с товарами). */
function nameFromFile(fn) {
  let t = fn.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const m = t.split(/\s*Описание\s*/i);
  return { name: (m[0] || 'Новый товар').trim(), desc: (m[1] || '').trim().replace(/^[:—-]\s*/, '') };
}
async function addFromPhotos(files) {
  files = files.filter(isImg); if (!files.length) return;
  const cat = pFilter !== 'all' ? pFilter : cats()[0].id, made = [];
  for (let i = 0; i < files.length; i++) {
    toast('Обрабатываем фото ' + (i + 1) + ' из ' + files.length + '…', 60000);
    const n = await uploadProductImage(files[i]); if (!n) continue;
    const { name, desc } = nameFromFile(files[i].name);
    const p = { id: 'p' + stamp(), cat, name, desc, img: n, hidden: true }; prods().unshift(p); made.push(p.id);
  }
  sel.clear(); made.forEach((id) => sel.add(id)); renderLists(); updateDirty();
  toast('Добавлено товаров: ' + made.length + '. Они скрыты и выделены — проверьте названия и нажмите «Показать на сайте».', 9000);
}
$('#p-fromphotos').addEventListener('click', async () => addFromPhotos(await pickFiles('image/*', true)));
$('#p-grid').addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('#p-grid').classList.add('is-drop'); } });
$('#p-grid').addEventListener('dragleave', () => $('#p-grid').classList.remove('is-drop'));
$('#p-grid').addEventListener('drop', (e) => { $('#p-grid').classList.remove('is-drop'); if (e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); addFromPhotos([...e.dataTransfer.files]); } }, true);

/* Галерея фото в окне товара: перетаскивание, удаление, добавление (кнопкой или бросить файлы) */
function productPhotos(box, p) {
  const render = () => {
    const list = photos(p);
    box.innerHTML = list.map((n, i) => `<div class="thumb" draggable="true" data-i="${i}"><img src="${src('assets/img/products/' + n + '-sm.webp')}" alt="">` +
      (i === 0 ? '<span class="thumb__tag">обложка</span>' : `<button class="thumb__hover" data-cover="${i}" title="Сделать обложкой">★</button>`) +
      `<button class="thumb__x" data-del="${i}" title="Удалить">✕</button></div>`).join('') +
      '<button class="thumb thumb--add" data-addph>+ Добавить фото<br><small>или перетащите сюда</small></button>';
  };
  const add = async (files) => { for (const f of files.filter(isImg)) { const n = await uploadProductImage(f); if (n) setPhotos(p, photos(p).concat(n)); } render(); renderProducts(); updateDirty(); };
  render();
  let dragI = null;
  box.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]'), cv = e.target.closest('[data-cover]');
    if (del) { const l = photos(p); l.splice(+del.dataset.del, 1); setPhotos(p, l); render(); renderProducts(); updateDirty(); return; }
    if (cv) { const l = photos(p); l.unshift(l.splice(+cv.dataset.cover, 1)[0]); setPhotos(p, l); render(); renderProducts(); updateDirty(); return; }
    if (e.target.closest('[data-addph]')) add(await pickFiles('image/*', true));
  });
  box.addEventListener('dragstart', (e) => { const th = e.target.closest('.thumb[data-i]'); if (th) dragI = +th.dataset.i; });
  box.addEventListener('dragover', (e) => { e.preventDefault(); $$('.thumb', box).forEach((x) => x.classList.remove('is-over', 'is-drop')); const th = e.target.closest('.thumb'); if (th) th.classList.add(th.dataset.i ? 'is-over' : 'is-drop'); });
  box.addEventListener('drop', (e) => {
    e.preventDefault(); $$('.thumb', box).forEach((x) => x.classList.remove('is-over', 'is-drop'));
    if (e.dataTransfer.files && e.dataTransfer.files.length) return add([...e.dataTransfer.files]);
    const th = e.target.closest('.thumb[data-i]');
    if (dragI != null && th) { const l = photos(p); const [m] = l.splice(dragI, 1); l.splice(+th.dataset.i, 0, m); setPhotos(p, l); render(); renderProducts(); updateDirty(); }
    dragI = null;
  });
}
function openProduct(id) {
  const p = prods().find((x) => x.id === id); if (!p) return toast('Товар не найден');
  const opts = cats().map((c) => `<option value="${esc(c.id)}" ${c.id === p.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const nav = visibleProducts().map(({ p: x }) => x.id), k = nav.indexOf(p.id);
  openModal(p.name || 'Товар', `
    <div class="field"><span>Фото — первое будет обложкой; порядок — перетаскиванием; ★ — сделать обложкой. Лучше квадратные, на белом фоне.</span><div class="thumbs" id="pr-photos"></div></div>
    <div class="row">${fld('Название', 'name', p.name)}<label class="field"><span>Раздел</span><select data-k="cat">${opts}</select></label></div>
    ${fld('Цена, ₽ (пусто — «Цена по запросу»)', 'price:num0', p.price || '', 'number', 'min="0" step="10"')}
    ${fld('Описание', 'desc', p.desc || '', 'textarea', 'rows="5"')}
    ${fld('Дополнительные слова для поиска (через пробел)', 'keys', p.keys || '')}
    <div class="media-row">${chk('Показывать на сайте', 'hidden:not', !p.hidden)}${chk('Плашка «Новинка»', 'isNew:opt', !!p.isNew)}</div>`,
    '<button class="btn btn--danger" id="m-del">Удалить</button><button class="btn btn--ghost" id="m-dup">Дублировать</button><span class="spacer"></span>' +
    (nav.length > 1 && k >= 0 ? `<button class="btn btn--ghost" id="m-prev" ${k ? '' : 'disabled'} title="Предыдущий товар (Alt+←)">‹</button><span class="mini">${k + 1} / ${nav.length}</span><button class="btn btn--ghost" id="m-next" ${k < nav.length - 1 ? '' : 'disabled'} title="Следующий товар (Alt+→)">›</button>` : '') +
    '<button class="btn btn--dark" id="m-ok">Готово</button>',
    () => { if (curPage === 'catalog.html') refreshFrameData(); });
  const body = $('#m-body');
  bindFields(body, p, (key) => { if (key === 'name') $('#m-title').textContent = p.name || 'Товар'; if (key === 'hidden' && !p.hidden) delete p.hidden; if (key === 'keys' && !p.keys) delete p.keys; renderProducts(); });
  productPhotos($('#pr-photos'), p);
  const go = (d) => { const nid = nav[k + d]; if (!nid) return; closeModal(); openProduct(nid); };
  if ($('#m-prev')) { $('#m-prev').onclick = () => go(-1); $('#m-next').onclick = () => go(1); }
  modalKeys = (e) => { if (e.altKey && e.key === 'ArrowLeft') go(-1); if (e.altKey && e.key === 'ArrowRight') go(1); };
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить «' + p.name + '»? Если товар временно закончился — лучше снять галочку «Показывать на сайте».')) return; prods().splice(prods().indexOf(p), 1); closeModal(); };
  $('#m-dup').onclick = () => { const c = clone(p); c.id = 'p' + stamp(); c.name = p.name + ' (копия)'; c.hidden = true; prods().splice(prods().indexOf(p) + 1, 0, c); closeModal(); openProduct(c.id); toast('Копия создана скрытой'); };
}

/* =========================================================
   Разделы каталога
   ========================================================= */
function renderCategories() {
  $('#c-list').innerHTML = cats().map((c, i) => `<div class="rcard" draggable="true" data-i="${i}"><p>${esc(c.name)}</p><span>товаров: ${prods().filter((p) => p.cat === c.id).length}</span><span style="grid-column:1/-1">${esc(c.desc)}</span></div>`).join('');
}
$('#c-list').addEventListener('click', (e) => { const c = e.target.closest('.rcard'); if (c) openCategory(cats()[+c.dataset.i].id); });
dragSort($('#c-list'), '.rcard', () => cats());
$('#c-add').addEventListener('click', () => { const id = 'c' + Date.now().toString(36).slice(-5); cats().push({ id, name: 'Новый раздел', desc: '' }); renderLists(); openCategory(id); });
function openCategory(id) {
  const c = cats().find((x) => x.id === id); if (!c) return;
  openModal(c.name || 'Раздел', `${fld('Название', 'name', c.name)}${fld('Короткое название для кнопки-фильтра (необязательно)', 'short', c.short || '')}
    ${fld('Подзаголовок раздела', 'desc', c.desc || '', 'textarea', 'rows="2"')}
    <p class="mini">Адрес раздела: catalog.html#${esc(c.id)}</p>`,
    '<button class="btn btn--danger" id="m-del">Удалить раздел</button><span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>',
    () => { if (curPage === 'catalog.html') refreshFrameData(); });
  bindFields($('#m-body'), c, (k) => { if (k === 'short' && !c.short) delete c.short; });
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => {
    const n = prods().filter((p) => p.cat === c.id).length;
    if (n) return toast('В разделе есть товары (' + n + '). Сначала перенесите их в другой раздел.', 6000);
    if (!window.confirm('Удалить раздел «' + c.name + '»?')) return; cats().splice(cats().indexOf(c), 1); closeModal();
  };
}

/* =========================================================
   Отрасли
   ========================================================= */
const secs = () => draft.data.SECTORS;
function renderSectors() {
  $('#s-list').innerHTML = secs().map((s, i) => `<div class="rcard" draggable="true" data-i="${i}"><p>${esc(s.short)} — ${esc(s.title)}</p><span>пунктов: ${(s.items || []).length}</span></div>`).join('');
}
$('#s-list').addEventListener('click', (e) => { const c = e.target.closest('.rcard'); if (c) openSector(+c.dataset.i); });
dragSort($('#s-list'), '.rcard', () => secs());
$('#s-add').addEventListener('click', () => { secs().push({ title: 'Новая отрасль', short: 'Новая отрасль', video: '', poster: '', items: [{ title: 'Пункт', text: 'описание' }] }); renderLists(); openSector(secs().length - 1); });
function itemsEditor(box, list, a = 'title', b = 'text', la = 'Заголовок', lb = 'Текст') {
  const render = () => {
    box.innerHTML = list.map((t, i) => `<div class="item"><div class="item__fields"><input data-ti="${i}" data-tf="${a}" value="${esc(t[a])}" placeholder="${la}"><textarea data-ti="${i}" data-tf="${b}" rows="2" placeholder="${lb}">${esc(t[b])}</textarea></div>
      <div style="display:grid;gap:4px"><button class="icon-btn" data-tup="${i}">↑</button><button class="icon-btn" data-tdel="${i}" title="Удалить">✕</button></div></div>`).join('') + '<button class="add-link" data-tadd>+ Добавить пункт</button>';
    $$('input, textarea', box).forEach((el) => { el.style.cssText = 'width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:#fff'; });
  };
  render();
  box.addEventListener('input', (e) => { const el = e.target; if (el.dataset.ti == null) return; list[+el.dataset.ti][el.dataset.tf] = el.value; updateDirty(); });
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-tadd]')) { list.push({ [a]: '', [b]: '' }); render(); updateDirty(); }
    const d = e.target.closest('[data-tdel]'); if (d) { list.splice(+d.dataset.tdel, 1); render(); updateDirty(); }
    const u = e.target.closest('[data-tup]'); if (u && +u.dataset.tup > 0) { const k = +u.dataset.tup; list.splice(k - 1, 0, list.splice(k, 1)[0]); render(); updateDirty(); }
  });
}
function openSector(i) {
  const s = secs()[i]; if (!s) return; s.items = s.items || [];
  openModal(s.short || 'Отрасль', `
    <div class="row">${fld('Название во вкладке', 'short', s.short)}${fld('Заголовок', 'title', s.title)}</div>
    <div class="media-row"><div class="media-box"><span class="mini"><b>Видео</b> (без звука, до 10–15 МБ)</span><video id="sv-v" src="${src(s.video)}" muted playsinline controls></video><button class="btn btn--ghost" id="sv-vup">Заменить видео</button></div>
      <div class="media-box"><span class="mini"><b>Картинка, пока видео грузится</b></span><img class="cover wide" id="sv-p" src="${src(s.poster)}" alt=""><button class="btn btn--ghost" id="sv-pup">Заменить картинку</button></div></div>
    <div class="field"><span>Пункты (жирное начало и текст)</span><div class="items" id="sv-items"></div></div>`,
    '<button class="btn btn--danger" id="m-del">Удалить отрасль</button><span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>',
    () => { if (curPage === 'index.html') refreshFrameData(); });
  const body = $('#m-body'); bindFields(body, s);
  itemsEditor($('#sv-items'), s.items);
  $('#sv-vup').onclick = async () => { const [f] = await pickFiles('video/mp4,video/webm,video/*'); if (!f) return; const p = await uploadAsIs(f, 'assets/video/uploads', ['mp4', 'webm', 'mov']); if (!p) return; s.video = p; $('#sv-v').src = previews.get(p); updateDirty(); };
  $('#sv-pup').onclick = async () => { const [f] = await pickFiles('image/*'); if (!f) return; s.poster = await uploadImage(f, 1280); $('#sv-p').src = src(s.poster); updateDirty(); };
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить отрасль «' + s.short + '»?')) return; secs().splice(secs().indexOf(s), 1); closeModal(); };
}

/* =========================================================
   Новости
   ========================================================= */
const news = () => draft.data.NEWS;
function renderNews() {
  $('#n-list').innerHTML = news().map((n, i) => `<div class="rcard" draggable="true" data-i="${i}"><p>${esc(n.title)}</p><span>${esc(n.tag || '')}${n.video ? ' · видео' : ''}${i < 3 ? ' · на главной' : ''}</span></div>`).join('') || '<p class="hint">Новостей пока нет.</p>';
}
$('#n-list').addEventListener('click', (e) => { const c = e.target.closest('.rcard'); if (c) openNews(news()[+c.dataset.i].id); });
dragSort($('#n-list'), '.rcard', () => news());
$('#n-add').addEventListener('click', () => { const id = 'n' + stamp(); news().unshift({ id, tag: 'Новости', title: 'Новая новость', poster: '', text: ['Текст новости'] }); renderLists(); openNews(id); });
function openNews(id) {
  const n = news().find((x) => x.id === id); if (!n) return;
  const cmp = n.compare || ['', ''];
  openModal('Новость', `
    <div class="row">${fld('Метка (Выставка, Кейс, Новинка…)', 'tag', n.tag || '')}${fld('Заголовок', 'title', n.title || '')}</div>
    <div class="media-row">
      <div class="media-box"><span class="mini"><b>Обложка</b></span><img class="cover wide" id="nw-p" src="${src(n.poster)}" alt=""><button class="btn btn--ghost" id="nw-pup">Заменить обложку</button></div>
      <div class="media-box"><span class="mini"><b>Видео</b> (необязательно, со звуком можно)</span><video id="nw-v" src="${src(n.video || '')}" playsinline controls ${n.video ? '' : 'hidden'}></video>
        <div class="media-row"><button class="btn btn--ghost" id="nw-vup">${n.video ? 'Заменить видео' : 'Добавить видео'}</button>${n.video ? '<button class="btn btn--danger" id="nw-vdel">Убрать</button>' : ''}</div></div></div>
    <label class="field"><span>Текст — абзацы разделяйте пустой строкой</span><textarea id="nw-text" rows="10">${esc((n.text || []).join('\n\n'))}</textarea></label>
    <details class="en"><summary>Фото «До / После» внутри новости (необязательно)</summary>
      <div class="media-row"><div class="media-box"><span class="mini">До</span><img class="cover" id="nw-c0" src="${src(cmp[0])}" alt="" style="width:120px"><button class="btn btn--ghost" data-cmp="0">Выбрать</button></div>
        <div class="media-box"><span class="mini">После</span><img class="cover" id="nw-c1" src="${src(cmp[1])}" alt="" style="width:120px"><button class="btn btn--ghost" data-cmp="1">Выбрать</button></div></div>
      ${fld('После какого абзаца показать (1, 2, 3…)', '_ca', (n.compareAfter || 0) + 1, 'number', 'min="1"')}
      <button class="btn btn--danger" id="nw-cdel">Убрать «До / После»</button></details>`,
    '<button class="btn btn--danger" id="m-del">Удалить новость</button><span class="spacer"></span><button class="btn btn--dark" id="m-ok">Готово</button>',
    () => { if (curPage === 'index.html') refreshFrameData(); });
  const body = $('#m-body'); bindFields(body, n);
  $('#nw-text').addEventListener('input', (e) => { n.text = e.target.value.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean); updateDirty(); });
  $('#nw-pup').onclick = async () => { const [f] = await pickFiles('image/*'); if (!f) return; n.poster = await uploadImage(f, 1400, 'assets/news'); $('#nw-p').src = src(n.poster); updateDirty(); };
  $('#nw-vup').onclick = async () => { const [f] = await pickFiles('video/mp4,video/webm,video/*'); if (!f) return; const p = await uploadAsIs(f, 'assets/news', ['mp4', 'webm', 'mov']); if (!p) return; n.video = p; closeModal(); openNews(n.id); updateDirty(); };
  if ($('#nw-vdel')) $('#nw-vdel').onclick = () => { delete n.video; closeModal(); openNews(n.id); updateDirty(); };
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cmp]'); if (!b) return;
    const [f] = await pickFiles('image/*'); if (!f) return;
    n.compare = n.compare || ['', '']; n.compare[+b.dataset.cmp] = await uploadImage(f, 900, 'assets/news');
    if (n.compareAfter == null) n.compareAfter = 0;
    $('#nw-c' + b.dataset.cmp).src = src(n.compare[+b.dataset.cmp]); updateDirty();
  });
  $('[data-k="_ca"]').addEventListener('input', (e) => { n.compareAfter = Math.max(0, (Number(e.target.value) || 1) - 1); updateDirty(); });
  $('#nw-cdel').onclick = () => { delete n.compare; delete n.compareAfter; $('#nw-c0').src = ''; $('#nw-c1').src = ''; updateDirty(); };
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить новость?')) return; news().splice(news().indexOf(n), 1); closeModal(); };
}

/* =========================================================
   Тексты: все тексты текущей страницы списком
   ========================================================= */
function renderTexts() {
  const d = frameDoc(); $('#t-page').textContent = PAGE_NAMES[curPage];
  if (!d || !d.body) { $('#t-form').innerHTML = '<p class="hint">Страница ещё загружается…</p>'; return; }
  const seen = new Set(), groups = [];
  $$('[data-e]', d).forEach((el) => {
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || seen.has(el.dataset.e)) return; seen.add(el.dataset.e);
    const sec = el.closest('section, header, footer, .fab, .search-panel, .mobile-menu, article');
    const name = !sec ? 'Прочее' : sec.matches('header') ? 'Шапка' : sec.matches('footer') ? 'Подвал' : sec.matches('.fab') ? 'Плавающая кнопка' : sec.matches('.search-panel') ? 'Поиск' : sec.matches('.mobile-menu') ? 'Мобильное меню'
      : (($('h1, h2', sec) || {}).textContent || sec.getAttribute('aria-label') || 'Блок').trim().slice(0, 60);
    let g = groups.find((x) => x.name === name); if (!g) groups.push(g = { name, els: [] });
    g.els.push(el);
  });
  $('#t-form').innerHTML = groups.map((g, gi) => `<div class="group tgroup"><h3>${esc(g.name)}</h3>` + g.els.map((el) => {
    const v = htmlToMarkup(el).replace(/\s+\n/g, '\n').trim(), long = v.length > 70 || v.includes('\n');
    return `<label class="field"><span>${el.tagName === 'A' ? 'Ссылка: ' + esc(el.getAttribute('href') || '') : el.tagName.toLowerCase()}</span>` +
      (long ? `<textarea data-te="${esc(el.dataset.e)}" rows="3">${esc(v)}</textarea>` : `<input data-te="${esc(el.dataset.e)}" value="${esc(v)}">`) + '</label>';
  }).join('') + '</div>').join('');
}
$('#t-form').addEventListener('input', (e) => {
  const k = e.target.dataset.te; if (!k) return;
  const el = $('[data-e="' + k + '"]', frameDoc()); if (el) setElementText(el, e.target.value);
});

/* =========================================================
   Настройки: контакты и SEO
   ========================================================= */
function renderSettings() {
  const C = draft.data.CONTACTS;
  $('#set-form').innerHTML = `
    <div class="group" data-obj="contacts"><h3>Контакты</h3>
      <p class="hint">Телефон и почта заменятся сразу на всех страницах (шапка, подвал, форма, документы). Ссылки на Telegram, MAX и Авито — во всех кнопках сайта.</p>
      <div class="row">${fld('Телефон', 'phone', C.phone || '', 'text', 'placeholder="+79251733345"')}${fld('Почта', 'email', C.email || '')}</div>
      <div class="row">${fld('Telegram (ссылка)', 'telegram', C.telegram || '')}${fld('MAX (ссылка на канал или чат)', 'max', C.max || '')}</div>
      ${fld('Авито (ссылка на профиль)', 'avito', C.avito || '')}</div>
    <div class="group" data-obj="metrika"><h3>Яндекс Метрика</h3>
      ${fld('Номер счётчика (только цифры, из metrika.yandex.ru)', 'metrika', C.metrika || '', 'text', 'inputmode="numeric" id="set-metrika" placeholder="например, 12345678"')}
      <p class="hint">Счётчик и цели (заявка, звонок, мессенджеры, Авито, PDF, просмотр товара) подключатся сами на всех страницах. Пусто — Метрика выключена.</p></div>
    <div class="group" data-obj="season"><h3>Оформление</h3>
      <label class="check"><input type="checkbox" id="set-snow" ${C.snow !== false ? 'checked' : ''}> Снег на сайте (падающие снежинки на всех страницах)</label>
      <p class="hint">После праздников снимите галочку и нажмите «Опубликовать».</p></div>
    <div class="group"><h3>Видео и фото</h3>
      <p class="hint">Видео на обложке — кликните на обложку на вкладке «Страница» или нажмите кнопку.</p>
      <div class="media-row"><button class="btn btn--ghost" id="set-hero">Видео на обложке</button><button class="btn btn--ghost" data-blk="certs">Сертификаты</button><button class="btn btn--ghost" data-blk="partners">Логотипы партнёров</button><button class="btn btn--ghost" data-blk="downloads">PDF-каталоги</button><button class="btn btn--ghost" data-blk="stats">Цифры на обложке</button><button class="btn btn--ghost" data-blk="tags">Метки на обложке</button></div></div>
    <div class="group" data-obj="seo"><h3>SEO — как страницы выглядят в Яндексе и Google</h3>
      <p class="hint">Заголовок — до 60–70 символов, описание — до 160. Эти же тексты видны в превью ссылки в мессенджерах.</p>
      ${PAGES.map((p) => `<div class="item"><div class="item__fields"><b>${PAGE_NAMES[p]}</b>${fld('Заголовок', p + '|title', draft.seo[p].title)}${fld('Описание', p + '|desc', draft.seo[p].desc, 'textarea', 'rows="2"')}</div></div>`).join('')}</div>
    <div class="group"><h3>Реквизиты компании</h3>
      <p class="hint">ИНН, ОГРН, адрес и название в документах правятся прямо на странице: вкладка «Страница» → выберите «Политика обработки ПД» или «Согласие» и кликните на текст. Пустые ИНН/ОГРН на сайте не показываются.</p></div>`;
  const cBox = $('[data-obj="contacts"]');
  $$('[data-k]', cBox).forEach((el) => el.addEventListener('input', () => { C[el.dataset.k] = el.value.trim(); updateDirty(); }));
  $('#set-metrika').addEventListener('input', (e) => { C.metrika = e.target.value.replace(/\D/g, ''); updateDirty(); });
  $('#set-snow').addEventListener('change', (e) => { C.snow = e.target.checked; updateDirty(); });
  $$('[data-obj="seo"] [data-k]').forEach((el) => el.addEventListener('input', () => { const [p, f] = el.dataset.k.split('|'); draft.seo[p][f] = el.value; updateDirty(); }));
  $('#set-hero').onclick = () => { if (curPage !== 'index.html') { curPage = 'index.html'; $('#page-select').value = curPage; loadFrame(); setTimeout(openHeroVideo, 1500); } else openHeroVideo(); };
  $$('[data-blk]').forEach((b) => (b.onclick = () => openBlock(b.dataset.blk)));
}

/* ---------- Перетаскивание карточек ---------- */
function dragSort(box, sel, getArr) {
  let from = null;
  box.addEventListener('dragstart', (e) => { const c = e.target.closest(sel); if (c) { from = +c.dataset.i; c.classList.add('is-drag'); } });
  box.addEventListener('dragend', () => { $$(sel, box).forEach((c) => c.classList.remove('is-drag', 'is-over')); from = null; });
  box.addEventListener('dragover', (e) => { e.preventDefault(); $$(sel, box).forEach((c) => c.classList.remove('is-over')); const c = e.target.closest(sel); if (c) c.classList.add('is-over'); });
  box.addEventListener('drop', (e) => {
    e.preventDefault(); const c = e.target.closest(sel); if (from == null || !c) return;
    const arr = getArr(), to = +c.dataset.i; const [m] = arr.splice(from, 1); arr.splice(to, 0, m); from = null; renderLists(); updateDirty();
  });
}
function renderLists() { renderProducts(); renderCategories(); renderSectors(); renderNews(); }
function renderAll() { renderLists(); renderSettings(); }

/* =========================================================
   Публикация
   ========================================================= */
function buildOutputs() {
  const out = {};
  const dataChanged = (n) => JSON.stringify(base.data[n]) !== JSON.stringify(draft.data[n]);
  PAGES.forEach((p) => {
    let t = base.pages[p];
    Object.entries(draft.ops).forEach(([k, op]) => { if (t.includes('data-e="' + k + '"')) t = applyOp(t, k, op); });
    if (p === 'index.html') Object.keys(draft.blocks).forEach((b) => { if (JSON.stringify(draft.blocks[b]) !== JSON.stringify(base.blocks[b])) t = applyBlock(t, b, BLOCKS[b].render(draft.blocks[b])); });
    if (JSON.stringify(draft.seo[p]) !== JSON.stringify(base.seo[p])) t = applySeo(t, draft.seo[p]);
    if (p === 'catalog.html' && (dataChanged('PRODUCTS') || dataChanged('CATEGORIES'))) t = applyCatalog(t, draft.data.CATEGORIES, draft.data.PRODUCTS);
    t = applyContacts(t);
    if (t !== base.pages[p]) out[p] = t;
  });
  Object.entries(DATA_FILES).forEach(([f, names]) => {
    if (names.some(dataChanged)) out[f] = buildData(base.headers[f], names, draft.data);
  });
  return out;
}
$('#publish').addEventListener('click', async () => {
  const fd = frameDoc(); if (fd && fd.activeElement && fd.activeElement.blur) fd.activeElement.blur();
  const outs = buildOutputs(), files = Object.entries(outs).map(([path, text]) => ({ path, text }));
  const all = Object.values(outs).join('\n');
  const usedPath = (p) => all.includes(p) || (/^assets\/img\/products\//.test(p) && all.includes('"' + p.replace(/^assets\/img\/products\//, '').replace(/(-sm)?\.webp$/, '') + '"'));
  for (const [p, blob] of pending) if (usedPath(p)) files.push({ path: p, blob });
  if (!files.length) { draft.ops = {}; return updateDirty(); }
  const btn = $('#publish'); btn.disabled = true; setStatus('Публикуем…');
  try {
    const names = files.map((f) => f.blob ? 'файл' : f.path.replace('js/data/', '').replace('.html', '')).filter((v, i, a) => a.indexOf(v) === i);
    await commitFiles(files, 'Админка: ' + names.join(', '));
    Object.assign(overlay, draft.ops);
    Object.entries(outs).forEach(([p, t]) => { if (base.pages[p] != null) base.pages[p] = t; });
    base.data = clone(draft.data); base.blocks = clone(draft.blocks); base.seo = clone(draft.seo); draft.ops = {};
    for (const p of [...pending.keys()]) if (usedPath(p)) pending.delete(p);
    setStatus('Опубликовано — на сайте через 1–2 минуты', 'is-ok'); btn.disabled = true;
    toast('Готово! Изменения появятся на сайте через 1–2 минуты.', 6000);
  } catch (e) {
    updateDirty();
    toast(e.status === 409 || e.status === 422 ? 'Сайт только что изменили в другом окне. Обновите страницу админки и повторите правку.'
      : 'Не удалось опубликовать (' + e.message + '). Проверьте интернет и попробуйте ещё раз.', 9000);
  }
});

window.__dcTest = { buildOutputs, draft: () => draft, base: () => base, markupToHtml, htmlToMarkup, applyOp, applyBlock, findMarked };
boot();
