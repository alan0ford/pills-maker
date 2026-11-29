"""Translations of the interface.

Each language is a plain text file in lang/: lang/en.txt, lang/it.txt ...
One line per text:   key = text
Lines starting with # are comments. In the text, {0}, {1} ... are replaced
by values (numbers, names); \\n is a new line. A key missing in a language
falls back to English, then to the key itself.

To add a language: copy lang/en.txt to lang/xx.txt (xx = language code,
for example fr or de), translate the part after "=", put your name in the
header, and choose the language in the program.
"""

import os

LANG_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lang")
_cache = {}
_current = ["en"]


def load(code):
    if code not in _cache:
        texts = {}
        path = os.path.join(LANG_DIR, code + ".txt")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                for line in f:
                    line = line.rstrip("\n")
                    if not line.strip() or line.lstrip().startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    texts[k.strip()] = v.strip().replace("\\n", "\n")
        _cache[code] = texts
    return _cache[code]


def available():
    """[(code, language name)] of the files in lang/."""
    out = []
    for n in sorted(os.listdir(LANG_DIR)):
        if n.endswith(".txt"):
            code = n[:-4]
            out.append((code, load(code).get("language.name", code)))
    return out


def set_language(code):
    _current[0] = code


def tr(key, *args):
    text = load(_current[0]).get(key) or load("en").get(key) or key
    try:
        return text.format(*args)
    except (IndexError, KeyError, ValueError):
        return text
