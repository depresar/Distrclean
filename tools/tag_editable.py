"""Размечает страницы для админки: добавляет data-e="ключ" текстам, фото и видео.
Безопасно запускать повторно — уже размеченное не трогает. Форматирование файла сохраняется.
Запуск из корня сайта:  python3 tools/tag_editable.py index.html e  (затем другие страницы со своим префиксом)"""
import sys, re
from html.parser import HTMLParser

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
TEXT_TAGS = {'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'dt', 'dd', 'span', 'a', 'button', 'figcaption', 'b', 'strong', 'small', 'label', 'div'}
INLINE = {'b', 'strong', 'em', 'i', 'small', 'br', 'span'}
SKIP_TAGS = {'script', 'style', 'svg', 'head', 'template', 'noscript', 'input', 'textarea', 'select', 'option'}
SKIP_CLASS = {'cookie', 'footer__dev', 'search__close', 'round-btn', 'fab__btn', 'totop', 'search__results', 'form__sector', 'sectors', 'news', 'pmodal', 'nmodal', 'lightbox', 'preloader',
              'cat-filter', 'cat-count', 'burger', 'search__icon', 'dl__icon', 'offer__num', 'cat__arrow', 'sectors__counter'}
SKIP_ID = {'catalog-root'}


class Node:
    __slots__ = ('tag', 'attrs', 'start', 'tag_end', 'children', 'text', 'parent')

    def __init__(self, tag, attrs, start, tag_end, parent):
        self.tag, self.attrs, self.start, self.tag_end, self.parent = tag, dict(attrs), start, tag_end, parent
        self.children, self.text = [], ''


class Tree(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer('\n', src):
            self.lines.append(m.end())
        self.root = Node('#root', [], 0, 0, None)
        self.cur = self.root

    def off(self):
        ln, col = self.getpos()
        return self.lines[ln - 1] + col

    def handle_starttag(self, tag, attrs):
        start = self.off()
        raw = self.get_starttag_text()
        n = Node(tag, attrs, start, start + len(raw), self.cur)
        self.cur.children.append(n)
        if tag not in VOID and not raw.endswith('/>'):
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        start = self.off()
        raw = self.get_starttag_text()
        self.cur.children.append(Node(tag, attrs, start, start + len(raw), self.cur))

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is not self.root:
            self.cur = n.parent

    def handle_data(self, data):
        self.cur.text += data

    def handle_entityref(self, name):
        self.cur.text += '&' + name + ';'

    def handle_charref(self, name):
        self.cur.text += '&#' + name + ';'


def skipped(n):
    if n.tag in SKIP_TAGS:
        return True
    cls = set((n.attrs.get('class') or '').split())
    if cls & SKIP_CLASS or n.attrs.get('id') in SKIP_ID:
        return True
    if 'data-block' in n.attrs or 'data-news' in n.attrs or 'data-sectors' in n.attrs:
        return True
    return False


def has_tagged(n):
    return any('data-e' in c.attrs or has_tagged(c) for c in n.children)


def only_inline(n):
    for c in n.children:
        if c.tag == 'svg':
            continue
        if c.tag not in INLINE or 'data-e' in c.attrs or any(k.startswith('data-') for k in c.attrs):
            return False
        cls = (c.attrs.get('class') or '').split()
        if c.tag == 'span' and cls and cls != ['accent']:
            return False
        if not only_inline(c):
            return False
    return True


def direct_text(n):
    t = re.sub(r'&nbsp;|&#160;', ' ', n.text)
    return bool(t.strip())


def main(fn, prefix):
    src = open(fn, encoding='utf-8').read()
    tr = Tree(src)
    tr.feed(src)
    used = set(re.findall(r'data-e="([^"]+)"', src))
    counter = [0]
    inserts = []

    def new_key():
        while True:
            counter[0] += 1
            k = f'{prefix}{counter[0]}'
            if k not in used:
                used.add(k)
                return k

    def mark(n, key=None):
        if 'data-e' in n.attrs:
            return
        end = n.tag_end - (2 if src[n.tag_end - 2:n.tag_end] == '/>' else 1)
        inserts.append((end, f' data-e="{key or new_key()}"'))

    def walk(n, in_body):
        for c in n.children:
            if c.tag == 'body':
                walk(c, True)
                continue
            if not in_body:
                if c.tag == 'html':
                    walk(c, False)
                continue
            if skipped(c):
                continue
            if c.tag == 'img':
                mark(c)
                continue
            if c.tag == 'video' and 'hero__video' in (c.attrs.get('class') or ''):
                mark(c, 'hero-video')
                continue
            if 'data-e' in c.attrs:
                continue
            if c.tag in TEXT_TAGS and direct_text(c) and only_inline(c) and not has_tagged(c):
                mark(c)
                continue
            walk(c, in_body)

    walk(tr.root, False)
    for pos, txt in sorted(inserts, reverse=True):
        src = src[:pos] + txt + src[pos:]
    open(fn, 'w', encoding='utf-8').write(src)
    print(fn, 'новых меток:', len(inserts))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
