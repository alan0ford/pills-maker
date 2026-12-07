"""The manual (a Markdown file of docs/) as a web page, for the "?" button of
the editor. The server reads it from the disk, so it works offline and it is
always the manual of the version in use.

A small Markdown reader, enough for our own documents: headings (with the
same anchors as GitHub), paragraphs, lists (also nested), tables, code
blocks, **bold**, *italic*, `code` and [links](url). Standard library only.
"""

import html
import re

CSS = """
body{margin:0;background:#1e1f22;color:#e6e6e6;font:15px/1.55 system-ui,"Segoe UI",Arial,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 28px 60px}
h1{font-size:26px;margin:.2em 0 .6em}
h2{font-size:20px;margin:1.6em 0 .5em;padding-bottom:4px;border-bottom:1px solid #3a3b41}
h3{font-size:16px;margin:1.3em 0 .4em}
a{color:#5aa9ff}
code{background:#2d2e33;border-radius:4px;padding:1px 5px;font:13px Consolas,"Courier New",monospace}
pre{background:#26272b;border:1px solid #3a3b41;border-radius:6px;padding:10px 14px;overflow:auto}
pre code{background:none;padding:0}
table{border-collapse:collapse;margin:.8em 0;font-size:14px}
th,td{border:1px solid #3a3b41;padding:5px 9px;text-align:left;vertical-align:top}
th{background:#2d2e33}
li{margin:.15em 0}
strong{color:#fff}
"""

PAGE = ('<!DOCTYPE html>\n<html lang="%s"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>%s</title><link rel="icon" href="/web/favicon.png"><style>%s</style></head>'
        '<body><main>\n%s\n</main></body></html>\n')

ITEM = re.compile(r"(\s*)([-*+]|\d+[.)]) (.*)")


def slug(text):
    """The anchor of a heading, as GitHub makes it: "1. Avvio" -> "1-avvio"."""
    s = re.sub(r"<[^>]*>", "", text).strip().lower()
    s = re.sub(r"[^\w\- ]", "", s)
    return s.replace(" ", "-")


def _link(m):
    text, url = m.group(1), m.group(2)
    attr = ' target="_blank" rel="noopener"' if re.match(r"https?://", url) else ""
    return '<a href="%s"%s>%s</a>' % (url.replace('"', "%22"), attr, text)


def _emphasis(s):
    s = html.escape(s, quote=False)
    s = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", _link, s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])", r"<em>\1</em>", s)
    # a bare address becomes a link too (not the ones already inside a link)
    s = re.sub(r'(?<![">\w/])(https?://[^\s<]*[^\s<.,;:)])', r'<a href="\1">\1</a>', s)
    return s


def inline(s):
    """One line of text -> HTML. `code` is set aside first, so that its content
    stays as it is (and **`bold code`** works too)."""
    codes = []

    def keep(m):
        codes.append("<code>%s</code>" % html.escape(m.group(1), quote=False))
        return "\x00%d\x00" % (len(codes) - 1)
    s = _emphasis(re.sub(r"`([^`]+)`", keep, s))
    return re.sub("\x00(\\d+)\x00", lambda m: codes[int(m.group(1))], s)


def _table(rows):
    cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows]
    head, body = None, cells
    if len(cells) > 1 and all(re.match(r"^:?-{3,}:?$", c) for c in cells[1]):
        head, body = cells[0], cells[2:]
    out = ["<table>"]
    if head:
        out.append("<tr>%s</tr>" % "".join("<th>%s</th>" % inline(c) for c in head))
    for r in body:
        out.append("<tr>%s</tr>" % "".join("<td>%s</td>" % inline(c) for c in r))
    out.append("</table>")
    return "".join(out)


def _list(lines):
    """Lines of a list (items and their continuation lines) -> nested <ul>/<ol>."""
    items = []
    for line in lines:
        m = ITEM.match(line)
        if m:
            items.append([len(m.group(1).expandtabs(4)), m.group(2)[0].isdigit(), m.group(3)])
        else:
            items[-1][2] += " " + line.strip()
    out, stack = [], []
    for indent, ordered, text in items:
        tag = "ol" if ordered else "ul"
        while stack and indent < stack[-1][0]:
            out.append("</li></%s>" % stack.pop()[1])
        if stack and indent == stack[-1][0]:
            out.append("</li>")
        else:
            out.append("<%s>" % tag)
            stack.append((indent, tag))
        out.append("<li>" + inline(text))
    while stack:
        out.append("</li></%s>" % stack.pop()[1])
    return "".join(out)


def to_html(text):
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    out, para, i = [], [], 0

    def flush():
        if para:
            out.append("<p>%s</p>" % inline(" ".join(x.strip() for x in para)))
            del para[:]

    while i < len(lines):
        line = lines[i]
        if line.lstrip().startswith("```"):
            flush()
            code, i = [], i + 1
            while i < len(lines) and not lines[i].lstrip().startswith("```"):
                code.append(lines[i])
                i += 1
            out.append("<pre><code>%s</code></pre>" % html.escape("\n".join(code), quote=False))
        elif re.match(r"#{1,6} ", line):
            flush()
            level = len(line) - len(line.lstrip("#"))
            title = inline(line[level:].strip())
            out.append('<h%d id="%s">%s</h%d>' % (level, slug(title), title, level))
        elif re.match(r"\s*(-{3,}|\*{3,})\s*$", line):
            flush()
            out.append("<hr>")
        elif line.startswith("|"):
            flush()
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append(lines[i])
                i += 1
            out.append(_table(rows))
            continue
        elif ITEM.match(line):
            flush()
            block = []
            while i < len(lines) and lines[i].strip() and (ITEM.match(lines[i]) or lines[i][:1].isspace()):
                block.append(lines[i])
                i += 1
            out.append(_list(block))
            continue
        elif not line.strip():
            flush()
        else:
            para.append(line)
        i += 1
    flush()
    return "\n".join(out)


def page(text, fallback_title, lang="en"):
    """A whole HTML page from the Markdown text."""
    body = to_html(text)
    m = re.search(r"<h1[^>]*>(.*?)</h1>", body)
    title = re.sub(r"<[^>]*>", "", m.group(1)) if m else html.escape(fallback_title)
    return PAGE % (lang, title, CSS, body)
