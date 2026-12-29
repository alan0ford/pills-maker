"""Projects: a folder with project.json and the PNG pictures.

    compile_project(folder)       project folder -> Container (then
                                  container.write() gives the .bin)

A .bin is never turned back into a project: Pills Maker makes watchfaces,
it does not take them apart (extract.py takes out the pictures only).

project.json, version 1 (all coordinates absolute, in pixels):

{
  "pills": 1,
  "name": "My face", "id": "123456789",
  "faces": [
    {"aod": false, "title": "style name", "preview": "images/preview_0.png",
     "elements": [ ...drawing order, bottom first... ],
     "slots": [ {"choices": [ {"label": {"en": "Steps", "it": "Passi"},
                               "app": 4, "preview": "...", "frame": "...",
                               "touch": [w, h], "elements": [...]} ]} ]}
  ]
}

Element types: image, animation, number, image_list, hand, arc, bar, jump,
row, slot (placeholder of a complication: "slot": n), system_widget.
A number with "band_font" is written by the band with its own font instead
of pictures (see BAND_FONT_SIZE below).
A picture is "images/name.png"; a list of pictures is a folder
"images/name/": its pictures in the order of their names, upper and lower
case alike and numbers by their value (2 before 10): see list_order().

Projects made from a .bin by Pills Maker 0.2 may also have fields that
the editor does not write: "bin" (bytes whose meaning is not known yet),
"package", "name_table", elements of type "raw", faces "verbatim" (blocks
not understood). They are still compiled as they are.
"""

import json
import os
import re
import struct
import traceback
import unicodedata
import zlib

from . import blocks, container, images, png
from .i18n import tr
from .catalog import data_code

PROJECT_FILE = "project.json"
ALIGN_NAMES = {0: "right", 1: "left", 2: "center"}
ALIGN_CODES = dict((v, k) for k, v in ALIGN_NAMES.items())
_DIGIT_RUN = re.compile(r"([0-9]+)")
MAX_FRAMES = 255            # the number of pictures of a list is one byte
SCREEN_W = 212

# Numbers in the band's own font (MiSans): "band_font" in a number element,
#   {"font": "misans" | "misansf", "color": "#rrggbb", "before": "", "after": "%",
#    "size": 18 (not in the editor), "arc": {"radius", "angle", "span", "reversed"}}
# The band writes the number: no pictures. Verified on the wrist on 09/12/2026
# (Band 10, tests TXT1-TXT5); the layout of the block is in blocks.encode_text.
# Size 18 as the official Band 10 faces: the line of text is 4/3 of the size
# high (baseline at 1 size from its top).
BAND_FONT_SIZE = 18
# data with decimals (distance, sleep): the format of the band for them ("%.1f"
# in the official Band 11 faces) has not been tried: not with the band font yet
DECIMAL_DATA = ("distance", "sleep_duration")


def band_font(el):
    """The band font settings of a number element, or None (pictures)."""
    bf = el.get("band_font") if el.get("type") == "number" else None
    return bf if isinstance(bf, dict) else None


def _band_size(bf):
    return bf.get("size", BAND_FONT_SIZE)


def _band_line(bf):
    """Height of the line of text: 4/3 of the size (wrist, TXT4 and TXT5)."""
    return int(round(_band_size(bf) * 4.0 / 3))


def text_box(el, lo=0):
    """A straight number in the band font, centred on X: the box the band centres
    it in, as wide as it can be without leaving the screen (or going left of the
    corner lo of a complication), and as high as a line. -> (w, h) or None."""
    bf = band_font(el)
    if bf is None or bf.get("arc") or el.get("align", "left") != "center":
        return None
    x = el.get("x", 0)
    half = min(x - lo, SCREEN_W - x)
    return (2 * half, _band_line(bf)) if half > 0 else (0, _band_line(bf))


def _block_x(el, lo=0):
    """Where the block of an element starts: X, but for a centred text in the
    band font the left side of its box."""
    box = text_box(el, lo)
    return el["x"] - box[0] // 2 if box else el["x"]


def _natural(name):
    parts = _DIGIT_RUN.split(name.lower())
    key = [(0, int(p), "") if i % 2 else (1, 0, p) for i, p in enumerate(parts) if p]
    return key, name


def list_order(names):
    """The pictures of a list folder, in their order: by name, upper and lower
    case alike, numbers by their value (img2 before img10), as file managers
    usually show them. The editor (server.resources) and the compiler use
    this same order."""
    return sorted(names, key=_natural)


class ProjectError(Exception):
    """A problem in the project. path: where it is (face, element, ...), outermost first."""

    def __init__(self, msg, path=None):
        Exception.__init__(self, msg)
        self.msg = msg
        self.path = list(path or [])

    def __str__(self):
        return (" › ".join(self.path) + ": " if self.path else "") + self.msg


# block field -> the field of the editor where the user changes it
_FIELD_LABEL = {
    "x": "f.pos", "y": "f.pos", "cx": "f.center", "cy": "f.center", "radius": "f.radius",
    "spacing": "f.spacing", "width": "f.width", "pivot_x": "f.pivot", "pivot_y": "f.pivot",
    "interval": "f.interval", "repeat": "f.repeat", "min": "f.minmax", "max": "f.minmax",
    "w": "f.size", "h": "f.size", "touch_w": "f.size", "touch_h": "f.size",
    "turn_value": "f.turn_value", "turn_angle": "f.turn_angle", "start": "f.start", "span": "f.span",
    "angle": "f.angle", "b2": "f.digits", "x1": "f.from", "y1": "f.from", "x2": "f.to", "y2": "f.to",
    "app": "f.app", "indicator_radius": "f.indicator_radius", "thresholds": "f.thresholds",
    "name": "f.name", "code": "f.code",
}


def _field_message(e):
    """blocks.FieldError -> a sentence the user understands."""
    key = _FIELD_LABEL.get(e.name)
    label = "%s (%s)" % (tr(key), e.name) if key else e.name
    v = e.value
    if isinstance(v, float) and not v.is_integer():
        return tr("cerr.not_whole", label, v)
    if e.range and isinstance(v, (int, float)) and not isinstance(v, bool):
        return tr("cerr.out_of_range", label, v, e.range[0], e.range[1])
    return tr("cerr.bad_value", label, repr(v))


def _short(rel):
    return rel.rstrip("/").split("/")[-1] if isinstance(rel, str) else ""


def _el_what(el):
    """'Digits, hour, at 124, 227' in the user's language."""
    t = el.get("type", "?")
    bits = [tr("type." + t)]
    what = el.get("data") or el.get("name") or _short(el.get("images") or el.get("image") or el.get("frames"))
    if what:
        bits.append(str(what))
    if "x" in el and "y" in el:
        bits.append(tr("cerr.at", el["x"], el["y"]))
    return ", ".join(bits)


def _el_label(el, n):
    """'element 3 (Digits, hour, at 124, 227)'."""
    return "%s (%s)" % (tr("cerr.element", n), _el_what(el))


def _round(v):
    """Halves away from zero (Python's round() goes to the even number: 300.5 -> 300)."""
    return int(v + 0.5) if v >= 0 else -int(-v + 0.5)


def _decideg(v):
    """Degrees -> tenths of a degree, as the file stores angles."""
    return int(round(float(v) * 10))


def _need(el, key):
    """A picture or list the element cannot do without."""
    v = el.get(key)
    if not v:
        raise ProjectError(tr("cerr.choose", tr("f." + key)))
    return v


def _face_label(face, n):
    return tr("cerr.face_aod", n) if face.get("aod") else tr("cerr.face", n)


def _located(where, fn, *args):
    """Run fn; any error comes out as a ProjectError that says where it happened."""
    try:
        return fn(*args)
    except ProjectError as e:
        e.path.insert(0, where)
        raise
    except blocks.FieldError as e:
        raise ProjectError(_field_message(e), [where])
    except KeyError as e:
        raise ProjectError(tr("cerr.missing_field", e.args[0] if e.args else "?"), [where])
    except Exception as e:  # noqa: a bug of Pills Maker: say where, details in the server window
        traceback.print_exc()
        raise ProjectError(tr("cerr.unexpected", type(e).__name__, e), [where])


def dumps(proj):
    """JSON with one element per line where possible: short lists of numbers
    and small objects stay on one line, so that the file is easy to read."""
    import re
    text = json.dumps(proj, ensure_ascii=False, indent=1)
    # lists of numbers or short strings on one line
    text = re.sub(r"\[\s*((?:-?[\d.]+|\"[^\"\n]{0,40}\"|null|true|false)"
                  r"(?:,\s*(?:-?[\d.]+|\"[^\"\n]{0,40}\"|null|true|false))*)\s*\]",
                  lambda m: "[" + re.sub(r",\s*", ", ", m.group(1)) + "]", text)
    return text + "\n"


def save(folder, proj):
    with open(os.path.join(folder, PROJECT_FILE), "w", encoding="utf-8") as fp:
        fp.write(dumps(proj))


# =====================================================================
# compile
# =====================================================================

def _has(proj, kind):
    for f in proj["faces"]:
        for el in f["elements"]:
            if el.get("type") == kind:
                return True
    return False


def _rule_gear(proj):
    normal = [f for f in proj["faces"] if not f.get("aod")]
    if len(normal) > 1 or _has(proj, "slot") or _has(proj, "system_widget"):
        return 6
    return 4


def _rule_long(proj):
    return _rule_gear(proj) == 6 or _has(proj, "row")


def _header(proj, long_faces, gear, n_faces):
    h = bytearray(container.HEADER_SIZE)
    h[0:4] = container.SIGNATURE
    fmt = int(proj.get("format", "0800"), 16)
    struct.pack_into("<H", h, 16, fmt)
    if long_faces:
        h[6] = 1
        h[22] = 1
    struct.pack_into("<HH", h, 28, n_faces, gear)
    ident = str(proj.get("id", "")).encode("ascii")[:63]
    h[40:40 + len(ident)] = ident
    if proj.get("name_table"):
        h[104:108] = b"\xff\xff\xff\xff"
    else:
        name = proj.get("name", "").encode("utf-8")[:63]
        h[104:104 + len(name)] = name
    return h


# pictures that the editor makes by itself when the project is saved
AUTO_PICTURE = re.compile(r"^images/(preview_\d+|slot_\d+[A-Z]+(\d+|_frame))\.png$")


class _Loader(object):
    """Reads and encodes the pictures of a project, once each."""

    def __init__(self, folder):
        self.folder = folder
        self.cache = {}

    def _path(self, rel):
        p = os.path.join(self.folder, rel)
        if not os.path.exists(p):
            msg = tr("cerr.missing_picture", rel)
            if AUTO_PICTURE.match(rel.replace("\\", "/")):
                msg += " " + tr("cerr.missing_auto")    # a preview or a frame: saving makes it again
            raise ProjectError(msg)
        return p

    def gone(self, rel):
        """A picture of the editor (preview or frame) that is not in the folder."""
        return bool(AUTO_PICTURE.match(rel.replace("\\", "/"))) and \
            not os.path.exists(os.path.join(self.folder, rel))

    def read(self, rel, name=None):
        """One PNG of the project (name: a picture inside the list folder rel)."""
        path = os.path.join(self._path(rel), name) if name else self._path(rel)
        try:
            return png.read(path)
        except (png.PNGError, zlib.error, struct.error, IndexError, ValueError) as e:
            raise ProjectError(tr("cerr.bad_png", rel + (name or ""), e))

    def image(self, rel):
        key = ("i", rel)
        if key not in self.cache:
            frames = images.frames_from_pngs([self.read(rel)])
            self.cache[key] = images.encode_block(images.ImageBlock(frames, False))
        return self.cache[key]

    def count(self, rel):
        """How many pictures there are in a list folder."""
        return sum(n.lower().endswith(".png") for n in os.listdir(self._path(rel)))

    def list(self, rel):
        key = ("l", rel)
        if key not in self.cache:
            d = self._path(rel)
            names = list_order(n for n in os.listdir(d) if n.lower().endswith(".png"))
            if not names:
                raise ProjectError(tr("cerr.empty_list", rel))
            if len(names) > MAX_FRAMES:
                raise ProjectError(tr("cerr.list_255", rel, len(names), MAX_FRAMES))
            pngs = [self.read(rel, n) for n in names]
            # the file has one width and one height for the whole list
            w, h = pngs[0].width, pngs[0].height
            odd = ["%s %d×%d" % (n, p.width, p.height) for n, p in zip(names, pngs)
                   if (p.width, p.height) != (w, h)]
            if odd:
                more = " …" if len(odd) > 4 else ""
                raise ProjectError(tr("cerr.list_sizes", rel, names[0], w, h, ", ".join(odd[:4]) + more))
            frames = images.frames_from_pngs(pngs)
            self.cache[key] = images.encode_block(images.ImageBlock(frames, True))
        return self.cache[key]


class _FaceCompiler(object):
    def __init__(self, face, loader, warn, wide=False):
        self.wide = wide      # format 0x0903: wider choices, rows and groups
        self.face = face
        self.L = loader
        self.warn = self.say
        self._warn = warn
        self.path = []        # where we are, for the warnings
        self.f = container.Face()
        self.secs = self.f.sections
        self.paths = {}       # (section, path) -> index

    def _add(self, sec, data, type_=None, index=None):
        lst = self.secs[sec]
        j = len(lst)
        lst.append(container.Entry(j if index is None else index,
                                   sec if type_ is None else type_, data))
        return j

    def img(self, rel):
        if rel is None:
            return None
        key = (container.IMAGES, rel)
        if key not in self.paths:
            self.paths[key] = self._add(container.IMAGES, self.L.image(rel))
        return self.paths[key]

    def lst(self, rel):
        if rel is None:
            return None
        key = (container.LISTS, rel)
        if key not in self.paths:
            self.paths[key] = self._add(container.LISTS, self.L.list(rel))
        return self.paths[key]

    def blank(self, w, h):
        """A transparent picture w×h (one block for each size, shared)."""
        key = (container.IMAGES, None, w, h)
        if key not in self.paths:
            frame = images.Frame(images.PAL8, w, h, bytes(1024 + w * h))
            self.paths[key] = self._add(container.IMAGES,
                                        images.encode_block(images.ImageBlock([frame], False)))
        return self.paths[key]

    def spacer(self, n, row):
        """"Space before" a piece of a row: a transparent picture n px long along
        the row (4 px across), placed by the band like any other piece. (The
        official files and the Band 10 Maker use a nested group of their own,
        n px wide, holding a 4×4 transparent picture: e.g. 120917346949.)"""
        if isinstance(n, bool) or not isinstance(n, (int, float)) or n != int(n) or not 0 < n <= 520:
            raise ProjectError(tr("cerr.space_before", n))
        n = int(n)
        return self.blank(4, n) if row.get("flags", 0) & 1 else self.blank(n, 4)

    def label(self, lab):
        if lab is None:
            return None
        if "bin" in lab:
            data = bytes.fromhex(lab["bin"]["hex"])
        else:
            texts = dict((k, v) for k, v in lab.items() if not k.startswith("_"))
            mask = lab.get("_mask")
            if mask is None:
                mask = (1 << len(blocks.LANGUAGES)) - 1
            fallback = texts.get("en") or next(iter(texts.values()), "")
            pairs = []
            for b in range(32):
                if mask >> b & 1:
                    lang = blocks.LANGUAGES[b] if b < len(blocks.LANGUAGES) else "bit%d" % b
                    pairs.append([lang, texts.get(lang, fallback)])
            data = blocks.encode_label({"kind": "label", "mask": mask, "texts": pairs})
        n = len(self.secs[container.LABELS]) + 1
        self._add(container.LABELS, data, index=n)
        return n

    def code(self, name):
        try:
            if not isinstance(name, str):
                raise KeyError(name)
            code, status = data_code(name)
        except KeyError:
            raise ProjectError(tr("cerr.unknown_data", name))
        if status is None:
            # a code the band may not know can make it reboot in a loop
            raise ProjectError(tr("cerr.data_not_in_catalog", code))
        if status == "unverified":
            self.warn(tr("cwarn.data_untested", name, code))
        return code

    # --- elements --------------------------------------------------------
    def at(self, where, fn, *args):
        """fn inside 'where': errors and warnings say where they happened."""
        self.path.append(where)
        try:
            return _located(where, fn, *args)
        finally:
            self.path.pop()

    def say(self, msg):
        self._warn(" › ".join(self.path) + ": " + msg if self.path else msg)

    def element(self, el, lo=0):
        """-> (type, index) of the block for this element. lo: the left side of
        the complication it is in (0 on the face)."""
        t = el["type"]
        if band_font(el) is not None:
            return 7, self._add(container.WIDGETS, self.text(el, lo))
        if t == "image":
            return 2, self.img(_need(el, "image"))
        if t == "image_list_static":
            return 3, self.lst(_need(el, "images"))
        if t == "animation":
            o = {"kind": "anim", "list": self.lst(_need(el, "frames")), "interval": el.get("interval", 100),
                 "repeat": el.get("repeat", 0)}
            o.update(el.get("bin", {}))
            return 4, self._add(container.ANIMS, blocks.encode_anim(o))
        if t in ("number", "image_list", "hand", "arc", "bar"):
            return 7, self._add(container.WIDGETS, blocks.encode_widget(self.widget(el)))
        if t == "jump":
            img = self.img(_need(el, "image"))
            o = {"kind": "jump", "name": el.get("name", ""), "code": el["code"], "image": img,
                 "image2": self.img(el["image2"]) if el.get("image2") else img}
            if el.get("bin", {}).get("patch"):
                o["patch"] = el["bin"]["patch"]
            return 9, self._add(container.T9, blocks.encode_t9(o, self.wide))
        if t == "row":
            children = []
            for k, ch in enumerate(el["children"]):
                where = tr("cerr.child", k + 1, _el_what(ch))
                if ch.get("space_before"):
                    children.append({"type": 2, "pad": 0,
                                     "index": self.at(where, self.spacer, ch["space_before"], el)})
                if (band_font(ch) or {}).get("arc"):
                    raise ProjectError(tr("cerr.text_arc_row"), [where])
                if ch.get("type") == "number" and ch.get("align", "left") not in ("left", 1):
                    # in a row the band places the piece: its digits are aligned left in every
                    # official file, and the editor draws them so. Aligned right, the band drew
                    # the whole row about 24 px to the left (Band 11, 07/12/2026)
                    ch = dict(ch, align="left")
                ct, ci = self.at(where, self.element, ch)
                children.append({"type": ct, "index": ci, "pad": ch.get("bin", {}).get("pad", 0)})
            if (el.get("app", 0x5000) >> 12) != 5:
                self.warn(tr("cwarn.row_app", "0x%04X" % el["app"]))
            o = {"kind": "row", "name": el.get("name", ""), "app": el.get("app", 0x5000),
                 "w": el.get("w", 0), "h": el.get("h", 0), "flags": el.get("flags", 0),
                 "children": children}
            if el.get("bin", {}).get("patch"):
                o["patch"] = el["bin"]["patch"]
            return 9, self._add(container.T9, blocks.encode_t9(o, self.wide))
        if t == "raw":
            sec = container.SECTION_NAMES.index(el["section"])
            typ = {"widgets": 7, "t9": 9, "anims": 4, "groups": 8}[el["section"]]
            return typ, self._add(sec, bytes.fromhex(el["hex"]))
        raise ProjectError(tr("cerr.type_here", tr("type." + str(t))))

    def widget(self, el):
        t = el["type"]
        o = {}
        o.update(dict((k, v) for k, v in el.get("bin", {}).items() if k != "low_high"))
        o["data"] = self.code(el["data"])
        if el.get("unit_rule"):
            o["unit_rule"] = el["unit_rule"]
        if el.get("param"):
            o["param"] = el["param"]
        if t == "number":
            align = el.get("align", "left")
            low = ALIGN_CODES.get(align, align if isinstance(align, int) else 1)
            low |= 4 if el.get("zeros") else 0
            low |= el.get("bin", {}).get("low_high", 0)
            o.update({"kind": "digits", "b2": el.get("digits", 1), "low": low,
                      "images": self.lst(_need(el, "images")), "spacing": el.get("spacing", 0),
                      "angle": _decideg(el.get("angle", 0)) % 3600,
                      "unit": self.img(el.get("unit"))})
        elif t == "image_list":
            thr = el.get("thresholds") or []
            for k, v in enumerate(thr):
                if isinstance(v, bool) or not isinstance(v, (int, float)) or v != int(v):
                    raise ProjectError(tr("cerr.threshold", k + 1, repr(v)))
                if not -0x80000000 <= v <= 0x7FFFFFFF:
                    raise ProjectError(tr("cerr.threshold", k + 1, v))
            count = self.L.count(_need(el, "images"))
            if count != len(thr):
                self.warn(tr("cwarn.thresholds", el["images"], count, len(thr)))
            o.update({"kind": "imagelist", "images": self.lst(_need(el, "images")),
                      "thresholds": [int(v) for v in thr], "mode": el.get("mode", 0x200)})
        elif t == "hand":
            px, py = el.get("pivot", [0, 0])
            # update interval in ms: 1000 in the faces whose second hand was seen working
            # on the wrist (Rotate, Rotate2); it used to be left at 0
            o.setdefault("param", 1000)
            o.update({"kind": "hand", "image": self.img(_need(el, "image")), "pivot_x": px, "pivot_y": py,
                      "turn_value": el.get("turn_value", 60),
                      "turn_angle": _decideg(el.get("turn_angle", 360))})
        elif t in ("arc", "bar"):
            o.update({"kind": t, "texture": self.img(_need(el, "texture")),
                      "background": self.img(el.get("background")),
                      "flags": el.get("flags", 1), "width": el.get("width", 1)})
            if el.get("min_data"):
                o.update({"min_data": self.code(el["min_data"]), "max_data": self.code(el["max_data"]),
                          "indicator": self.img(el.get("indicator")),
                          "indicator_radius": el.get("indicator_radius", 0), "length": 52})
                if o["indicator"] is None:
                    self.warn(tr("cwarn.no_indicator"))
            else:
                o.update({"min": el.get("min", 0), "max": el.get("max", 100), "length": 40})
                if o["max"] > 255 or o["min"] > 255:
                    raise ProjectError(tr("cerr.minmax_255", o["min"], o["max"]))
            if t == "arc":
                cx, cy = el.get("center", [0, 0])
                o.update({"cx": cx, "cy": cy, "start": _decideg(el.get("start", 0)),
                          "span": _decideg(el.get("span", 360)), "radius": el.get("radius", 0)})
            else:
                (x1, y1), (x2, y2) = el.get("from", [0, 0]), el.get("to", [0, 0])
                o.update({"x1": x1, "y1": y1, "x2": x2, "y2": y2})
        if "low" in el.get("bin", {}) and t != "number":
            o["low"] = el["bin"]["low"]
        return o

    def text(self, el, lo=0):
        """A number written by the band with its own font: the Text block."""
        bf = band_font(el)
        code = self.code(el["data"])
        if el["data"] in DECIMAL_DATA:
            raise ProjectError(tr("cerr.text_decimal", el["data"]))
        font = bf.get("font", "misans")
        if font not in blocks.TEXT_FONTS:
            raise ProjectError(tr("cerr.text_font", font))
        color = bf.get("color", "#ffffff")
        if not isinstance(color, str) or not re.match(r"^#[0-9a-fA-F]{6}$", color):
            raise ProjectError(tr("cerr.text_color", color))
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        size = _band_size(bf)
        if isinstance(size, bool) or not isinstance(size, int) or not 1 <= size <= 255:
            raise ProjectError(tr("cerr.out_of_range", tr("f.band_size") + " (size)", size, 1, 255))
        # the format: what comes before and after is written as it is ("%" doubled)
        spec = "%d"
        n = el.get("digits", 1)
        if el.get("zeros") and isinstance(n, int) and not isinstance(n, bool) and 1 < n <= 9:
            spec = "%%0%dd" % n
        before, after = str(bf.get("before", "")), str(bf.get("after", ""))
        fmt = before.replace("%", "%%") + spec + after.replace("%", "%%")
        if len(fmt.encode("utf-8")) > 255:
            raise ProjectError(tr("cerr.text_long", len(fmt.encode("utf-8"))))
        for key in ("angle", "unit", "unit_rule"):
            if el.get(key):
                self.warn(tr("cwarn.text_ignored", tr("f." + key)))
        if font == "misansf" and any(unicodedata.category(ch).startswith("L") and ch != "\u00b5"
                                     for ch in before + after):
            # misansf has no letters: the band draws an empty box (wrist, TXT2)
            self.warn(tr("cwarn.text_letters"))
        align = el.get("align", "left")
        if align not in ("left", "center"):
            self.warn(tr("cwarn.text_right"))
            align = "left"
        arc = bf.get("arc")
        if arc:
            radius = arc.get("radius", 0)
            if isinstance(radius, float) and radius.is_integer():
                radius = int(radius)
            if isinstance(radius, bool) or not isinstance(radius, int) or radius < 0:
                raise ProjectError(tr("cerr.not_whole", tr("f.radius") + " (radius)", radius))
            span = abs(float(arc.get("span", 180)))
            if not 0 < span <= 360:
                raise ProjectError(tr("cerr.text_span", arc.get("span")))
            if arc.get("reversed"):
                span = -span
            angle = float(arc.get("angle", 0))
            # centred: the band centres the text in the middle of start ... start + span
            start = angle - span / 2 if align == "center" else angle
            while start > 180:                           # -180 ... 180 (the official files: -64, -117)
                start -= 360
            while start < -180:
                start += 360
            return blocks.encode_text(rgb, size, font, fmt, [code], align == "center",
                                      arc=(radius, _decideg(start), _decideg(span)))
        box = text_box(dict(el, align=align), lo)
        if box and box[0] <= 0:
            raise ProjectError(tr("cerr.text_edge", el.get("x"), lo))
        return blocks.encode_text(rgb, size, font, fmt, [code], align == "center", box=box)

    def choice(self, ch, sx, sy, fit=None):
        items = []
        for k, el in enumerate(ch.get("elements", [])):
            where = _el_label(el, k + 1)
            typ, idx = self.at(where, self.element, el, sx)
            x, y = _block_x(el, sx) - sx, el["y"] - sy
            if x < 0 or y < 0:
                # fit: the corner that suits every element of every choice of the slot
                fx, fy = fit or (min(sx, el["x"]), min(sy, el["y"]))
                raise ProjectError(tr("cerr.choice_outside", sx, sy, el["x"], el["y"], fx, fy), [where])
            items.append({"x": x, "y": y, "index": idx, "type": typ})
        o = {"kind": "choice", "label": self.label(ch.get("label")), "app": ch.get("app", 4),
             "preview": self.img(ch.get("preview")), "frame": self.img(ch.get("frame")),
             "items": items}
        if ch.get("touch"):
            o["touch_w"], o["touch_h"] = ch["touch"]
        elif o["app"] != 4:
            raise ProjectError(tr("cerr.choice_touch"))
        if ch.get("bin", {}).get("patch"):
            o["patch"] = ch["bin"]["patch"]
        return self._add(container.T9, blocks.encode_t9(o, self.wide))

    def _place(self, el, typ, idx):
        """One element of the face: its block, then its position."""
        if typ is None:
            typ, idx = self.element(el)
        o = {"kind": "element", "index": idx, "type": typ, "x": _block_x(el), "y": el["y"]}
        if el.get("bin", {}).get("element_patch"):
            o["patch"] = el["bin"]["element_patch"]
        self._add(container.ELEMENTS, blocks.encode_element(o), type_=0)

    def run(self, long_faces):
        face = self.face
        f = self.f
        f.aod = 1 if (face.get("aod") and long_faces) else 0
        f.flag = face.get("bin", {}).get("flag", 0x80000000 if long_faces else 0)
        f.name = face.get("title", "").encode("utf-8")
        rel = face.get("preview")
        # the editor makes no preview for the AOD: one of its own that is gone is not needed
        if rel and not (face.get("aod") and self.L.gone(rel)):
            f.preview = self.at(tr("cerr.preview"), self.L.image, rel)
        if "verbatim" in face:
            for name, rows in face["verbatim"].items():
                t = container.SECTION_NAMES.index(name)
                for row in rows:
                    if t == container.IMAGES:
                        data = self.L.image(row[2])
                    elif t == container.LISTS:
                        data = self.L.list(row[2])
                    else:
                        data = bytes.fromhex(row[2])
                    extra = bytes.fromhex(row[3]) if len(row) > 3 else b"\0\0\0\0"
                    self.secs[t].append(container.Entry(row[0], row[1], data, extra))
            return f
        slots = face.get("slots", [])
        # placeholders: their position is the origin of the slot
        origin = {}
        for el in face["elements"]:
            if el["type"] == "slot":
                origin[el["slot"]] = (el["x"], el["y"])
        groups = []
        for n, slot in enumerate(slots):
            shown = slot.get("shown", n + 1)          # its number in the editor (_link_aod)
            if n not in origin:
                raise ProjectError(tr("cerr.slot_placeholder", shown))
            sx, sy = origin[n]
            starts = [(e["x"], e["y"]) for c in slot["choices"] for e in c.get("elements", [])]
            fit = (min([sx] + [a for a, b in starts]), min([sy] + [b for a, b in starts]))
            items = [self.at(tr("cerr.choice", shown, m + 1), self.choice, ch, sx, sy, fit)
                     for m, ch in enumerate(slot["choices"])]
            groups.append(blocks.encode_group({"kind": "choices", "items": items,
                                               "slot_id": slot.get("id", n + 1)}, self.wide))
        for g in groups:
            self._add(container.GROUPS, g)
        for n_el, el in enumerate(face["elements"]):
            t = el["type"]
            if t == "slot":
                typ, idx = 8, el["slot"]
            elif t == "system_widget":
                typ, idx = 8, self._add(container.GROUPS, bytes.fromhex(el["hex"]))
            else:
                typ, idx = None, None
            self.at(_el_label(el, n_el + 1), self._place, el, typ, idx)
        for name, rows in face.get("bin", {}).items():
            if name in container.SECTION_NAMES:
                sec = container.SECTION_NAMES.index(name)
                for idx, typ, hx in rows:
                    self.secs[sec].append(container.Entry(idx, typ, bytes.fromhex(hx)))
        return f


def load(folder):
    with open(os.path.join(folder, PROJECT_FILE), encoding="utf-8") as fp:
        return json.load(fp)


# fields that the .bin stores as whole numbers (pixels, sizes). Angles may have decimals.
_WHOLE_FIELDS = {"x", "y", "w", "h", "center", "radius", "width", "spacing"}


def _round_whole(proj, warn):
    """Half pixels (e.g. 227.5, left by old versions of the editor) -> whole pixels, with a warning."""
    def fix(v, where, key):
        if isinstance(v, float) and not v.is_integer():
            r = _round(v)
            name = tr(_FIELD_LABEL.get(key, "")) if key in _FIELD_LABEL else key
            warn("%s: %s" % (" › ".join(where), tr("cwarn.rounded", "%s (%s)" % (name, key), v, r)))
            return r
        return int(v) if isinstance(v, float) else v

    def element(el, where):
        for k, v in list(el.items()):
            if k in _WHOLE_FIELDS:
                el[k] = [fix(x, where, k) for x in v] if isinstance(v, list) else fix(v, where, k)
        for m, ch in enumerate(el.get("children", [])):
            element(ch, where + [tr("cerr.child", m + 1, _el_what(ch))])

    for i, face in enumerate(proj.get("faces", [])):
        fw = [_face_label(face, i + 1)]
        for n, el in enumerate(face.get("elements", [])):
            element(el, fw + [_el_label(el, n + 1)])
        for n, slot in enumerate(face.get("slots", [])):
            for m, ch in enumerate(slot.get("choices", [])):
                for k, el in enumerate(ch.get("elements", [])):
                    element(el, fw + [tr("cerr.choice", n + 1, m + 1), _el_label(el, k + 1)])


def _rotate_png(img, deg, pivot):
    """Picture turned by deg degrees (clockwise, as on the screen) around pivot.
    -> (PNG, new pivot): the canvas grows so that nothing is cut off."""
    import math
    w, h = img.width, img.height
    src = img.to_rgba()
    px, py = pivot
    r = 0.0
    for y in range(h):
        row = y * w * 4
        for x in range(w):
            if src[row + x * 4 + 3]:
                r = max(r, math.hypot(x + 0.5 - px, y + 0.5 - py))
    c = int(math.ceil(r)) + 1
    n = 2 * c
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    # premultiplied, for clean edges
    pre = []
    for i in range(0, len(src), 4):
        al = src[i + 3] / 255.0
        pre.append((src[i] * al, src[i + 1] * al, src[i + 2] * al, src[i + 3]))

    def at(x, y):
        if 0 <= x < w and 0 <= y < h:
            return pre[y * w + x]
        return (0.0, 0.0, 0.0, 0.0)

    out = bytearray(n * n * 4)
    for v in range(n):
        for u in range(n):
            dx, dy = u + 0.5 - c, v + 0.5 - c
            sx = dx * ca + dy * sa + px - 0.5      # inverse rotation
            sy = -dx * sa + dy * ca + py - 0.5
            x0, y0 = int(math.floor(sx)), int(math.floor(sy))
            fx, fy = sx - x0, sy - y0
            q = [0.0, 0.0, 0.0, 0.0]
            for (xx, yy, wt) in ((x0, y0, (1 - fx) * (1 - fy)), (x0 + 1, y0, fx * (1 - fy)),
                                 (x0, y0 + 1, (1 - fx) * fy), (x0 + 1, y0 + 1, fx * fy)):
                if wt:
                    p4 = at(xx, yy)
                    for k in range(4):
                        q[k] += p4[k] * wt
            al = q[3]
            if al < 0.5:
                continue
            o = (v * n + u) * 4
            out[o:o + 4] = bytes((min(255, int(q[0] / al * 255 + 0.5)), min(255, int(q[1] / al * 255 + 0.5)),
                                  min(255, int(q[2] / al * 255 + 0.5)), min(255, int(al + 0.5))))
    return png.PNG(n, n, rgba=bytes(out)), (c, c)


def _rotate_hands(proj, L):
    """Hands with "rotate": the compiler turns their picture (the band has no start angle)."""
    def fix(el):
        rot = el.get("rotate") or 0
        if el.get("type") != "hand" or abs(rot) < 0.05 or not el.get("image"):
            return
        px, py = el.get("pivot", [0, 0])
        key = "%s@rot%.1f@%d,%d" % (el["image"], rot, px, py)
        if ("i", key) not in L.cache:
            img, (cx, cy) = _rotate_png(L.read(el["image"]), rot, (px, py))
            L.cache[("i", key)] = images.encode_block(images.ImageBlock(images.frames_from_pngs([img]), False))
            L.cache[("pivot", key)] = (cx, cy)
        cx, cy = L.cache[("pivot", key)]
        el["image"] = key
        el["x"] = el.get("x", 0) + px - cx
        el["y"] = el.get("y", 0) + py - cy
        el["pivot"] = [cx, cy]

    for face in proj.get("faces", []):
        for el in face.get("elements", []):
            fix(el)
        for slot in face.get("slots", []):
            for ch in slot.get("choices", []):
                for el in ch.get("elements", []):
                    fix(el)


# The largest official watchfaces we have (their resource.bin, measured on
# 7/12/2026): Band 10, 32 files from 110 KB to 4008 KB (the largest is
# 120917349043); Band 11, 5 files from 280 KB to 6864 KB (120917429585).
# Whether the band takes a larger file is not known: only a warning.
LARGEST_OFFICIAL_BAND10 = 4104482
LARGEST_OFFICIAL_BAND11 = 7028715


def _kb(n):
    return int(round(n / 1024.0))


def size_warnings(n):
    """Warnings about a .bin of n bytes (none, or one)."""
    if n > LARGEST_OFFICIAL_BAND11:
        return [tr("cwarn.size_b11", _kb(n), _kb(LARGEST_OFFICIAL_BAND11))]
    if n > LARGEST_OFFICIAL_BAND10:
        return [tr("cwarn.size_b10", _kb(n), _kb(LARGEST_OFFICIAL_BAND10))]
    return []


def _link_aod(proj):
    """Complications of the AOD. Each one repeats one of the face ("follows": its number
    there, from 0) and the band shows in the AOD the choice picked for the face: verified on
    the wrist on the Band 11, 29/12/2026, format 0x0800 (Rotate2_AOD_0800). No official
    0x0800 file does it, and how the band pairs the two is not known: here the .bin is
    given the shape of that test, the repeated complications first and in the same order on
    the face and in the AOD, with the same names, menu pictures and number of choices."""
    normal = [f for f in proj["faces"] if not f.get("aod")]
    for i, aod in enumerate(proj["faces"]):
        if not aod.get("aod") or "verbatim" in aod or not aod.get("slots"):
            continue
        where = [_face_label(aod, i + 1)]
        if len(normal) != 1:
            raise ProjectError(tr("cerr.aod_styles"), where)       # not tried on the wrist
        face = normal[0]
        slots, first = face.get("slots", []), []
        for n, s in enumerate(aod["slots"]):
            k = s.get("follows")
            if isinstance(k, bool) or not isinstance(k, int) or not 0 <= k < len(slots) or k in first:
                raise ProjectError(tr("cerr.aod_link", n + 1), where)
            if len(s["choices"]) != len(slots[k]["choices"]):
                raise ProjectError(tr("cerr.aod_choices", k + 1, len(s["choices"]),
                                      len(slots[k]["choices"])), where)
            first.append(k)
            s["shown"] = k + 1                                     # its number in the messages
            for ch, src in zip(s["choices"], slots[k]["choices"]):
                ch.pop("touch", None)
                ch["app"] = 4
                for key in ("label", "preview", "frame"):
                    ch.pop(key, None)
                    if src.get(key):
                        ch[key] = src[key]
        order = first + [k for k in range(len(slots)) if k not in first]
        for k, s in enumerate(slots):
            s["shown"] = k + 1
        face["slots"] = [slots[k] for k in order]
        for el in face["elements"]:
            if el.get("type") == "slot":
                el["slot"] = order.index(el["slot"])


def compile_project(folder, proj=None):
    """Project folder -> (Container, warnings)."""
    if proj is None:
        proj = load(folder)
    else:
        proj = json.loads(json.dumps(proj))   # the caller's project stays as it is
    warnings = []

    def warn(msg):
        if msg not in warnings:
            warnings.append(msg)

    _round_whole(proj, warn)
    _link_aod(proj)

    pkg = proj.get("package", {})
    long_faces = pkg.get("long_faces", _rule_long(proj))
    gear = pkg.get("gear", _rule_gear(proj))
    c = container.Container()
    c.long_faces = long_faces
    h = _header(proj, long_faces, gear, len(proj["faces"]))
    for k, v in pkg.get("header_patch", {}).items():
        h[int(k)] = v
    c.header = h
    if proj.get("name_table"):
        c.name_table = bytes.fromhex(proj["name_table"])
    if pkg.get("tail"):
        c.tail = bytes.fromhex(pkg["tail"])
    L = _Loader(folder)
    _rotate_hands(proj, L)
    for n, face in enumerate(proj["faces"]):
        if face.get("aod") and not face.get("elements") and not face.get("verbatim"):
            # the band takes the file but does not show the face (Band 11, 29/11/2026)
            # or restarts when it goes to AOD (Band 10, 29/10/2026)
            raise ProjectError(tr("cerr.aod_empty"), [_face_label(face, n + 1)])
        wide = int(proj.get("format", "0800"), 16) >= 0x0900
        fc = _FaceCompiler(face, L, warn, wide)
        fc.path = [_face_label(face, n + 1)]
        c.faces.append(_located(fc.path[0], fc.run, long_faces))
    for msg in size_warnings(len(container.write(c))):
        warn(msg)
    return c, warnings
