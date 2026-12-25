"""The local server of the editor.

The page (web/index.html) does all the graphic work in the browser; this
server reads and writes the project folders, serves their pictures,
compiles, tells what a .bin contains and extracts its pictures (a .bin is
never turned into a project), and opens the system's file dialogs (a
browser cannot). For "Digits from a font" (web/font.html) it reads the font
file and writes the pictures that the page draws.

It listens on 127.0.0.1 only, and accepts commands only from its own page
(custom header X-Pills, which a page from another site cannot send without
a permission that this server never gives).

    python -m pills.server [port]
"""

import base64
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

from . import __version__, container, extract, manual, project
from .i18n import available, set_language, tr

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")
LANG = os.path.join(ROOT, "lang")
CATALOG = os.path.join(ROOT, "pills", "catalog")
DOCS = os.path.join(ROOT, "docs")
CONFIG = os.path.join(os.path.expanduser("~"), ".pills-maker.json")
CLIP = os.path.join(os.path.expanduser("~"), ".pills-maker-clipboard.json")
PICTURE_KEYS = ("image", "image2", "unit", "texture", "background", "indicator", "images", "frames")
FONT_EXT = (".ttf", ".otf")         # "Digits from a font": the font files it reads
FONT_MAX = 40 * 1024 * 1024
PORT = 8770
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".png": "image/png", ".json": "application/json",
         ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml"}
BAD_NAME_CHARS = '\\/:*?"<>|'


# --- configuration ---------------------------------------------------------

def load_config():
    try:
        with open(CONFIG, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_config(cfg):
    with open(CONFIG, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=1)


def remember(path):
    cfg = load_config()
    rec = [p for p in cfg.get("recent", []) if p != path and os.path.isdir(p)]
    cfg["recent"] = [path] + rec[:11]
    save_config(cfg)


def recent_fonts():
    return [p for p in load_config().get("fonts", []) if os.path.isfile(p)]


def remember_font(path):
    cfg = load_config()
    rec = [p for p in cfg.get("fonts", []) if p != path and os.path.isfile(p)]
    cfg["fonts"] = [path] + rec[:9]
    save_config(cfg)


# --- project folders -----------------------------------------------------------

def png_size(path):
    try:
        with open(path, "rb") as f:
            head = f.read(24)
    except OSError:
        return 0, 0
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return 0, 0
    return int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")


def resources(folder):
    """The pictures of a project: single images and lists (sub-folders)."""
    base = os.path.join(folder, "images")
    singles, lists = [], []
    if not os.path.isdir(base):
        return {"images": singles, "lists": lists}
    for name in sorted(os.listdir(base), key=str.lower):
        p = os.path.join(base, name)
        if os.path.isdir(p):
            # the order of the compiler (project.list_order)
            frames = project.list_order(n for n in os.listdir(p) if n.lower().endswith(".png"))
            w, h = png_size(os.path.join(p, frames[0])) if frames else (0, 0)
            # every size found: more than one and the list does not compile
            sizes = []
            for n in frames:
                s = "%d×%d" % png_size(os.path.join(p, n))
                if s not in sizes:
                    sizes.append(s)
            lists.append({"path": "images/%s/" % name, "frames": frames, "w": w, "h": h, "sizes": sizes})
        elif name.lower().endswith(".png"):
            w, h = png_size(p)
            singles.append({"path": "images/" + name, "w": w, "h": h,
                            "bytes": os.path.getsize(p)})
    return {"images": singles, "lists": lists}


def safe_rel(folder, rel):
    """A path inside the project folder, or ValueError."""
    full = os.path.abspath(os.path.join(folder, rel))
    if os.path.commonpath([full, os.path.abspath(folder)]) != os.path.abspath(folder):
        raise ValueError(tr("srv.outside", rel))
    return full


def open_project(folder):
    folder = os.path.abspath(folder)
    if not os.path.isfile(os.path.join(folder, project.PROJECT_FILE)):
        raise ValueError(tr("srv.noproject", project.PROJECT_FILE, folder))
    remember(folder)
    return {"path": folder, "project": project.load(folder), "resources": resources(folder)}


def folder_name(name):
    clean = "".join("_" if c in BAD_NAME_CHARS else c for c in (name or "")).strip(" .")
    return clean or "NewFace"


def new_project(root, name):
    folder = os.path.join(os.path.abspath(root), folder_name(name))
    if os.path.exists(os.path.join(folder, project.PROJECT_FILE)):
        raise ValueError(tr("srv.exists", folder))
    os.makedirs(os.path.join(folder, "images"), exist_ok=True)
    import random
    proj = {"pills": 1, "name": name, "id": str(random.randint(100000000, 999999999)),
            "faces": [{"aod": False, "elements": []}, {"aod": True, "elements": []}]}
    project.save(folder, proj)
    return open_project(folder)


def write_png(folder, rel, b64):
    full = safe_rel(folder, rel)
    if not full.lower().endswith(".png"):
        raise ValueError(tr("srv.onlypng"))
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(base64.b64decode(b64))


def read_font(path):
    """The bytes of a font file for "Digits from a font" (the page draws with
    it; nothing of the font goes into the project but the pictures)."""
    path = os.path.abspath(path)
    if os.path.splitext(path)[1].lower() not in FONT_EXT:
        raise ValueError(tr("srv.fontext"))
    if not os.path.isfile(path):
        raise ValueError(tr("srv.notfound", path))
    if os.path.getsize(path) > FONT_MAX:
        raise ValueError(tr("srv.fontbig", FONT_MAX // (1024 * 1024)))
    with open(path, "rb") as f:
        data = f.read()
    remember_font(path)
    return {"path": path, "name": os.path.basename(path), "b64": base64.b64encode(data).decode("ascii"),
            "fonts": recent_fonts()}


def font_images(folder, files, lists, replace=False):
    """Writes the pictures made by "Digits from a font".

    files: {"images/...png": base64}; lists: the list folders among them
    ("images/name/"). Without replace, if one of them is already there
    nothing is written and the answer is {"conflicts": [...]}; with replace,
    the PNG files of those list folders are deleted first (a list must not
    keep old pictures), and the single pictures are overwritten."""
    folder = os.path.abspath(folder)
    if not os.path.isfile(os.path.join(folder, project.PROJECT_FILE)):
        raise ValueError(tr("srv.noproject", project.PROJECT_FILE, folder))
    if not files:
        raise ValueError(tr("srv.nopictures"))
    lists = ["%s/" % rel.rstrip("/") for rel in (lists or [])]
    for rel in list(files) + lists:
        if not rel.startswith("images/") or ".." in rel.split("/"):
            raise ValueError(tr("srv.outside", rel))
        safe_rel(folder, rel)
    conflicts = [rel for rel in lists if os.path.isdir(safe_rel(folder, rel))]
    conflicts += [rel for rel in files if not any(rel.startswith(d) for d in lists)
                  and os.path.exists(safe_rel(folder, rel))]
    if conflicts and not replace:
        return {"conflicts": conflicts}
    for rel in lists:
        d = safe_rel(folder, rel)
        if os.path.isdir(d):
            for n in os.listdir(d):
                if n.lower().endswith(".png") and os.path.isfile(os.path.join(d, n)):
                    os.remove(os.path.join(d, n))
    for rel, b64 in files.items():
        write_png(folder, rel, b64)
    return {"written": len(files), "resources": resources(folder)}


def make_list(folder, name, frames):
    """Copies some single images into a new list folder images/name/00.png..."""
    if not frames:
        raise ValueError(tr("srv.nopictures"))
    dest_rel = "images/%s/" % folder_name(name)
    dest = safe_rel(folder, dest_rel)
    if os.path.exists(dest):
        raise ValueError(tr("srv.listexists", dest_rel))
    os.makedirs(dest)
    for k, rel in enumerate(frames):
        shutil.copyfile(safe_rel(folder, rel), os.path.join(dest, extract.frame_name(k, len(frames))))
    return dest_rel


# --- clipboard between windows ------------------------------------------------

def clip_copy(folder, elements):
    with open(CLIP, "w", encoding="utf-8") as f:
        json.dump({"source": os.path.abspath(folder), "elements": elements}, f, ensure_ascii=False)


def _same(a, b):
    if os.path.isdir(a) and os.path.isdir(b):
        na, nb = sorted(os.listdir(a)), sorted(os.listdir(b))
        return na == nb and all(_same(os.path.join(a, n), os.path.join(b, n)) for n in na)
    if os.path.isfile(a) and os.path.isfile(b):
        with open(a, "rb") as fa, open(b, "rb") as fb:
            return fa.read() == fb.read()
    return False


def clip_paste(folder):
    """The copied elements, with their pictures copied into this project
    (renamed if a different picture with the same name is already there)."""
    try:
        with open(CLIP, encoding="utf-8") as f:
            clip = json.load(f)
    except (OSError, ValueError):
        return {"elements": [], "copied": 0, "resources": resources(folder)}
    src_root, dst_root = clip["source"], os.path.abspath(folder)
    renamed, copied = {}, [0]

    def bring(rel):
        if src_root == dst_root or rel in renamed:
            return renamed.get(rel, rel)
        src = safe_rel(src_root, rel)
        if not os.path.exists(src):
            renamed[rel] = rel
            return rel
        is_dir = rel.endswith("/")
        base = rel.rstrip("/")
        stem, ext = (base, "") if is_dir else os.path.splitext(base)
        new, n = rel, 1
        while True:
            dst = safe_rel(dst_root, new)
            if not os.path.exists(dst):
                os.makedirs(os.path.dirname(dst.rstrip("/\\")), exist_ok=True)
                if is_dir:
                    shutil.copytree(src, dst)
                else:
                    shutil.copyfile(src, dst)
                copied[0] += 1
                break
            if _same(src, dst):
                break
            n += 1
            new = "%s_%d%s%s" % (stem, n, ext, "/" if is_dir else "")
        renamed[rel] = new
        return new

    def walk(els):
        for el in els:
            for k in PICTURE_KEYS:
                if isinstance(el.get(k), str):
                    el[k] = bring(el[k])
            if el.get("children"):
                walk(el["children"])

    els = clip.get("elements", [])
    walk(els)
    return {"elements": els, "copied": copied[0], "resources": resources(dst_root)}


def save(folder, proj, pngs):
    for rel, b64 in (pngs or {}).items():
        write_png(folder, rel, b64)
    tmp = os.path.join(folder, project.PROJECT_FILE + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(project.dumps(proj))
    os.replace(tmp, os.path.join(folder, project.PROJECT_FILE))


def compile_folder(folder, dest=None):
    c, warnings = project.compile_project(folder)
    data = container.write(c)
    dest = dest or os.path.abspath(folder).rstrip("\\/") + ".bin"
    with open(dest, "wb") as f:
        f.write(data)
    return {"bin": dest, "bytes": len(data), "warnings": warnings}


def extract_bin(path, dest):
    """The pictures of a .bin as PNG files in the folder dest (see extract.py)."""
    c = container.read(open(path, "rb").read())
    dest = os.path.abspath(dest)
    if os.path.isfile(os.path.join(dest, project.PROJECT_FILE)):
        raise ValueError(tr("bin.err.project", dest))
    return extract.extract(c, dest)


def bin_info(path):
    d = open(path, "rb").read()
    c = container.read(d)
    faces = []
    for f, aod in zip(c.faces, extract.aod_faces(c)):
        s = f.sections
        faces.append({"aod": aod, "elements": len(s[0]), "images": len(s[2]),
                      "lists": len(s[3]), "widgets": len(s[7]), "groups": len(s[8]), "t9": len(s[9])})
    name = c.name_raw.split(b"\0")[0].decode("utf-8", "replace") if c.name_table is None else ""
    return {"name": name, "id": c.wf_id, "bytes": len(d), "gear": c.gear,
            "format": "%04X" % int.from_bytes(bytes(c.header[16:18]), "little"), "faces": faces,
            "scripts": extract.script_facts(c)}


# --- system dialogs (tkinter must run in the main thread) ------------------

DIALOGS = queue.Queue()


def in_main_thread(fn, *args):
    done = threading.Event()
    res = {}

    def job():
        try:
            res["v"] = fn(*args)
        except Exception as e:  # noqa
            res["e"] = str(e)
        done.set()

    DIALOGS.put(job)
    done.wait(600)
    if "e" in res:
        raise ValueError(res["e"])
    return res.get("v")


def _tk_dialog(kind, title, types=None):
    try:
        import tkinter
        from tkinter import filedialog
    except ImportError:
        return None
    root = tkinter.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    root.update()
    try:
        if kind == "folder":
            r = filedialog.askdirectory(title=title, parent=root)
        elif kind == "save":
            r = filedialog.asksaveasfilename(title=title, filetypes=types, parent=root,
                                             defaultextension=".bin")
        elif kind == "files":
            r = filedialog.askopenfilenames(title=title, filetypes=types, parent=root)
            r = list(r)
        else:
            r = filedialog.askopenfilename(title=title, filetypes=types, parent=root)
    finally:
        root.destroy()
    if isinstance(r, list):
        return [p.replace("/", os.sep) for p in r]
    return (r or "").replace("/", os.sep)


def open_in_system(path):
    if not os.path.exists(path):
        raise ValueError(tr("srv.notfound", path))
    if sys.platform.startswith("win"):
        os.startfile(path)  # noqa
    elif sys.platform == "darwin":
        subprocess.Popen(["open", path])
    else:
        subprocess.Popen(["xdg-open", path])


# --- HTTP --------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version = "PillsMaker/" + __version__

    def log_message(self, fmt, *args):
        pass

    def _send(self, body, ctype, code=200):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(json.dumps(obj, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8", code)

    def _file(self, path):
        try:
            with open(path, "rb") as f:
                body = f.read()
        except OSError:
            return self.send_error(404)
        self._send(body, TYPES.get(os.path.splitext(path)[1].lower(), "application/octet-stream"))

    def _manual(self, name):
        """A Markdown file of docs/ as a page: the "?" button of the editor."""
        if not re.match(r"^[A-Za-z0-9_-]+\.md$", name):
            return self.send_error(404)
        try:
            with open(os.path.join(DOCS, name), encoding="utf-8") as f:
                text = f.read()
        except OSError:
            return self.send_error(404)
        body = manual.page(text, name, "it" if name == "manuale.md" else "en")
        self._send(body.encode("utf-8"), TYPES[".html"])

    def _host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def do_GET(self):
        if not self._host_ok():
            return self.send_error(403)
        u = urlparse(self.path)
        p = unquote(u.path)
        if p in ("/", "/index.html"):
            return self._file(os.path.join(WEB, "index.html"))
        if p.startswith("/web/"):
            return self._file(safe_rel(WEB, p[5:]))
        if p.startswith("/lang/"):
            return self._file(safe_rel(LANG, p[6:]))
        if p.startswith("/catalog/"):
            return self._file(safe_rel(CATALOG, p[9:]))
        if p == "/manual" or p.startswith("/manual/"):
            return self._manual(p[8:] or "manual.md")
        if p == "/proj":
            q = parse_qs(u.query)
            try:
                return self._file(safe_rel(q["p"][0], q["f"][0]))
            except (KeyError, ValueError):
                return self.send_error(404)
        self.send_error(404)

    def do_POST(self):
        if not self._host_ok() or self.headers.get("X-Pills") != "1":
            return self.send_error(403)
        u = urlparse(self.path)
        set_language(load_config().get("lang") or "en")   # messages in the language of the editor
        try:
            n = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
            return self._json(self.api(u.path, req))
        except (KeyError, ValueError, OSError, container.BinError, project.ProjectError) as e:
            return self._json({"error": str(e)}, 400)
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            return self._json({"error": tr("srv.unexpected", e)}, 500)

    def api(self, path, r):
        if path == "/api/state":
            cfg = load_config()
            return {"version": __version__, "recent": [p for p in cfg.get("recent", []) if os.path.isdir(p)],
                    "languages": available(), "lang": cfg.get("lang"), "settings": cfg.get("settings", {}),
                    "fonts": recent_fonts()}
        if path == "/api/settings":
            cfg = load_config()
            if "lang" in r:
                cfg["lang"] = r["lang"]
            if "settings" in r:
                cfg["settings"] = r["settings"]
            save_config(cfg)
            return {"ok": True}
        if path == "/api/open":
            return open_project(r["path"])
        if path == "/api/new":
            return new_project(r["root"], r["name"])
        if path == "/api/resources":
            return resources(r["path"])
        if path == "/api/save":
            save(r["path"], r["project"], r.get("pngs"))
            return {"ok": True, "resources": resources(r["path"])}
        if path == "/api/png":
            for rel, b64 in r["files"].items():
                write_png(r["path"], rel, b64)
            return resources(r["path"])
        if path == "/api/make-list":
            rel = make_list(r["path"], r["name"], r["frames"])
            return {"list": rel, "resources": resources(r["path"])}
        if path == "/api/font":
            return read_font(r["path"])
        if path == "/api/font-images":
            return font_images(r["path"], r["files"], r.get("lists"), bool(r.get("replace")))
        if path == "/api/clip-copy":
            clip_copy(r["path"], r["elements"])
            return {"ok": True}
        if path == "/api/clip-paste":
            return clip_paste(r["path"])
        if path == "/api/compile":
            if "project" in r:
                save(r["path"], r["project"], r.get("pngs"))
            return compile_folder(r["path"], r.get("dest"))
        if path == "/api/bin-info":
            return bin_info(r["path"])
        if path == "/api/extract-bin":
            return extract_bin(r["path"], r["dest"])
        if path == "/api/choose":
            kind = r.get("kind", "folder")
            types = [tuple(t) for t in r.get("types", [])] or None
            res = in_main_thread(_tk_dialog, kind, r.get("title", ""), types)
            if res is None:
                raise ValueError(tr("srv.notk"))
            return {"path": res}
        if path == "/api/show":
            open_in_system(os.path.abspath(r["path"]))
            return {"ok": True}
        raise ValueError("unknown command %s" % path)


def main(argv):
    port = int(argv[0]) if argv else PORT
    url = "http://127.0.0.1:%d/" % port
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:
        print("\n  Pills Maker seems to be running already on %s: opening a new tab." % url)
        print("  (If not, another program uses port %d: start with  python -m pills.server %d)"
              % (port, port + 1))
        webbrowser.open(url)
        return
    print("\n  Pills Maker %s" % __version__)
    print("  Open on %s   (close this window to stop it)\n" % url)
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        while True:
            try:
                job = DIALOGS.get(timeout=0.5)
            except queue.Empty:
                continue
            job()
    except KeyboardInterrupt:
        pass
    srv.shutdown()


if __name__ == "__main__":
    main(sys.argv[1:])
