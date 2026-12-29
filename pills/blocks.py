"""Decoding and encoding of the small blocks: elements, animations, widgets,
groups, type-9 blocks (choices, jumps, rows) and labels.

Each block becomes a dict with a "kind" and named fields; encode() turns it
back into bytes. Any byte that the field layout does not explain is kept in
"patch" ({offset: byte}), so that decode -> encode is always lossless and
the unexplained bytes are easy to spot.

References to other blocks are written in the file as a 3-byte index plus a
type byte (02 image, 03 list, 06 label, 07 widget, 09 type-9 block); here
they are plain integers, None when the four bytes are zero.

Field layouts: see docs/bin-format.md.
"""

import struct

KIND_BY_NIBBLE = {1: "digits", 2: "imagelist", 3: "hand", 4: "arc", 5: "bar"}
NIBBLE_BY_KIND = dict((v, k) for k, v in KIND_BY_NIBBLE.items())

# (field, offset, format)
#   u8 i8 u16 i16 u32 i32 : integers
#   code                  : 2 bytes, as a 4-digit hex string ("0821")
#   img list lbl wid t9   : 3-byte index + type byte 02/03/06/07/09
#   sN                    : N bytes of zero-padded UTF-8
#   hexN                  : N raw bytes, as hex
REF_TAG = {"img": 2, "list": 3, "lbl": 6, "wid": 7, "t9": 9}

ELEMENT = [("index", 0, "u24"), ("type", 3, "u8"), ("x", 4, "i16"), ("y", 6, "i16")]
ANIM = [("list", 0, "list"), ("interval", 6, "u16"), ("repeat", 8, "u16")]
WIDGET_HEAD = [("data", 0, "code"), ("b2", 2, "u8"), ("low", 3, "u8"),
               ("unit_rule", 4, "u8"), ("b5", 5, "u8"), ("param", 6, "u16")]
DIGITS = WIDGET_HEAD + [("images", 8, "list"), ("b12", 12, "u8"), ("spacing", 13, "i8"),
                        ("angle", 14, "u16"), ("unit", 16, "img")]
IMAGELIST = WIDGET_HEAD + [("images", 8, "list"), ("mode", 12, "u32")]
HAND = WIDGET_HEAD + [("image", 8, "img"), ("b16", 16, "u8"), ("turn_value", 17, "u8"),
                      ("pivot_x", 20, "i16"), ("pivot_y", 22, "i16"), ("turn_angle", 26, "u16")]
ARC = WIDGET_HEAD + [("texture", 8, "img"), ("background", 12, "img"), ("flags", 16, "u8"),
                     ("min", 24, "u8"), ("max", 25, "u8"),
                     ("cx", 28, "i16"), ("cy", 30, "i16"), ("start", 32, "i16"),
                     ("span", 34, "i16"), ("radius", 36, "u16"), ("width", 38, "u16")]
BAR = WIDGET_HEAD + [("texture", 8, "img"), ("background", 12, "img"), ("flags", 16, "u8"),
                     ("min", 24, "u8"), ("max", 25, "u8"),
                     ("x1", 28, "i16"), ("y1", 30, "i16"), ("x2", 32, "i16"),
                     ("y2", 34, "i16"), ("b36", 36, "u16"), ("width", 38, "u16")]
RANGE_EXTRA = [("min_data", 20, "code"), ("max_data", 24, "code"),
               ("indicator", 40, "img"), ("indicator_radius", 44, "u16")]
JUMP = [("name", 0, "s36"), ("image", 36, "img"), ("code", 40, "hex4"), ("image2", 48, "img")]
CHOICE_HEAD = [("label", 4, "lbl"), ("preview", 36, "img"), ("app", 42, "u16")]
ROW_HEAD = [("name", 0, "s40"), ("app", 42, "u16")]


def _get(d, off, fmt):
    if fmt == "u8":
        return d[off]
    if fmt == "i8":
        return struct.unpack_from("<b", d, off)[0]
    if fmt == "u16":
        return struct.unpack_from("<H", d, off)[0]
    if fmt == "i16":
        return struct.unpack_from("<h", d, off)[0]
    if fmt == "u24":
        return d[off] | d[off + 1] << 8 | d[off + 2] << 16
    if fmt == "u32":
        return struct.unpack_from("<I", d, off)[0]
    if fmt == "i32":
        return struct.unpack_from("<i", d, off)[0]
    if fmt == "code":
        return d[off:off + 2].hex().upper()
    if fmt in REF_TAG:
        if d[off:off + 4] == b"\0\0\0\0":
            return None
        return d[off] | d[off + 1] << 8 | d[off + 2] << 16
    if fmt.startswith("s"):
        return d[off:off + int(fmt[1:])].split(b"\0")[0].decode("utf-8", "replace")
    if fmt.startswith("hex"):
        return d[off:off + int(fmt[3:])].hex()
    raise ValueError(fmt)


def _put(b, off, fmt, v):
    if fmt == "u8":
        b[off] = v & 255
    elif fmt == "i8":
        struct.pack_into("<b", b, off, v)
    elif fmt == "u16":
        struct.pack_into("<H", b, off, v)
    elif fmt == "i16":
        struct.pack_into("<h", b, off, v)
    elif fmt == "u24":
        b[off:off + 3] = struct.pack("<I", v)[:3]
    elif fmt == "u32":
        struct.pack_into("<I", b, off, v)
    elif fmt == "i32":
        struct.pack_into("<i", b, off, v)
    elif fmt == "code":
        b[off:off + 2] = bytes.fromhex(v)
    elif fmt in REF_TAG:
        if v is None:
            b[off:off + 4] = b"\0\0\0\0"
        else:
            b[off:off + 3] = struct.pack("<I", v)[:3]
            b[off + 3] = REF_TAG[fmt]
    elif fmt.startswith("s"):
        n = int(fmt[1:])
        raw = v.encode("utf-8")[:n]
        b[off:off + n] = raw + bytes(n - len(raw))
    elif fmt.startswith("hex"):
        n = int(fmt[3:])
        b[off:off + n] = bytes.fromhex(v)
    else:
        raise ValueError(fmt)


def _fields(d, spec):
    return dict((name, _get(d, off, fmt)) for name, off, fmt in spec)


# allowed range of the numeric formats
RANGES = {"u8": (0, 255), "i8": (-128, 127), "u16": (0, 65535), "i16": (-32768, 32767),
          "u24": (0, 0xFFFFFF), "u32": (0, 0xFFFFFFFF), "i32": (-0x80000000, 0x7FFFFFFF),
          "u10": (0, 0x3FF)}         # u10: the sides of the box of a Text (see encode_text)


class FieldError(ValueError):
    """A value that does not fit its field of the block: name, value, format."""

    def __init__(self, name, value, fmt):
        self.name, self.value, self.fmt = name, value, fmt
        ValueError.__init__(self, "%s = %r does not fit (%s)" % (name, value, fmt))

    @property
    def range(self):
        return RANGES.get(self.fmt)


def _fill(b, spec, obj):
    for name, off, fmt in spec:
        v = obj.get(name)
        if v is None and fmt not in REF_TAG:
            continue
        if fmt in RANGES:
            if isinstance(v, float) and v.is_integer():
                v = int(v)
            lo, hi = RANGES[fmt]
            if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
                raise FieldError(name, v, fmt)
        try:
            _put(b, off, fmt, v)
        except (struct.error, TypeError, ValueError, OverflowError, AttributeError):
            raise FieldError(name, v, fmt)


def _finish(obj, original, encoder):
    """Record in obj["patch"] the bytes that encode() does not reproduce."""
    obj.pop("patch", None)
    out = encoder(obj)
    if out != original:
        if len(out) != len(original):
            return {"kind": "raw", "hex": original.hex(), "was": obj.get("kind")}
        obj["patch"] = dict((i, original[i]) for i in range(len(original))
                            if out[i] != original[i])
    return obj


def _apply_patch(b, obj):
    for k, v in (obj.get("patch") or {}).items():
        b[int(k)] = v
    return bytes(b)


# --- elements and animations -------------------------------------------------

def decode_element(d):
    o = _fields(d, ELEMENT)
    o["kind"] = "element"
    return _finish(o, d, encode_element)


def encode_element(o):
    b = bytearray(16)
    _fill(b, ELEMENT, o)
    return _apply_patch(b, o)


def decode_anim(d):
    o = _fields(d, ANIM)
    o["kind"] = "anim"
    return _finish(o, d, encode_anim)


def encode_anim(o):
    b = bytearray(12)
    _fill(b, ANIM, o)
    return _apply_patch(b, o)


# --- widgets -------------------------------------------------------------------

def _widget_spec(kind, length):
    if kind == "digits":
        return DIGITS
    if kind == "imagelist":
        return IMAGELIST
    if kind == "hand":
        return HAND
    if kind in ("arc", "bar"):
        spec = ARC if kind == "arc" else BAR
        if length == 52:
            spec = spec + RANGE_EXTRA
        return spec
    return None


def decode_widget(d):
    kind = KIND_BY_NIBBLE.get(d[3] >> 4)
    spec = _widget_spec(kind, len(d))
    if spec is None:
        return {"kind": "raw", "hex": d.hex()}
    o = _fields(d, spec)
    o["kind"] = kind
    o["low"] = d[3] & 15
    o["length"] = len(d)
    if kind == "imagelist":
        n = (len(d) - 16) // 4
        o["thresholds"] = list(struct.unpack_from("<%di" % n, d, 16))
    return _finish(o, d, encode_widget)


def encode_widget(o):
    if o["kind"] == "raw":
        return bytes.fromhex(o["hex"])
    length = o.get("length")
    if o["kind"] == "imagelist":
        length = 16 + 4 * len(o["thresholds"])
    elif length is None:
        length = 52 if o.get("min_data") else (32 if o["kind"] == "hand" else
                                               (20 if o["kind"] == "digits" else 40))
    b = bytearray(length)
    _fill(b, _widget_spec(o["kind"], length), o)
    b[3] = NIBBLE_BY_KIND[o["kind"]] << 4 | (o.get("low", 0) & 15)
    if o["kind"] == "imagelist":
        struct.pack_into("<%di" % len(o["thresholds"]), b, 16, *o["thresholds"])
    return _apply_patch(b, o)


# --- Text: a number written by the band with its own font -----------------------
# The font of the band's menus (MiSans), as in the official faces 120917353403
# and 353510 (Band 10), 429585 and 429925 (Band 11). A widget block of 48 + n
# bytes; the nibble at +3 is 0, so decode_widget() keeps it as "raw":
#   +8..+10  colour B, G, R (+11 = 0)
#   +12      size in px (verified on the wrist from 18 to 96)
#   +13      font: 0x43 misans (letters, digits, symbols), 0x44 misansf (digits
#            and symbols only)
#   +16      flags: 0x08 always, +0x01 centred, +0x40 along an arc
#   +20      straight: u32 box, width in bits 8-17 and height in bits 18-27
#            (0x3FF = automatic); along an arc: u32 radius, then
#   +24/+26  i16 start and i16 span in tenths of a degree (0 = 12 o'clock,
#            clockwise; a negative span = text upside down, anticlockwise)
#   +44      u8 length of the format, +45 u8 number of data, then the format
#            (UTF-8, printf style: "%d%%") and the data codes, 2 bytes each.
# Verified on the wrist on 09/12/2026 (Band 10, tests TXT1-TXT5).
TEXT_FONTS = {"misans": 0x43, "misansf": 0x44}
TEXT_AUTO = 0x3FF


def encode_text(color, size, font, fmt, codes, centred=False, box=None, arc=None):
    """color: (r, g, b); size: px; font: "misans" or "misansf"; fmt: printf
    format; codes: data codes ("0841"); box: (w, h) of a straight text (None =
    automatic); arc: (radius, start, span) with the angles in tenths of a degree."""
    b = bytearray(44)
    r, g, bl = color
    b[8:11] = bytes((bl, g, r))
    _fill(b, [("size", 12, "u8")], {"size": size})
    b[13] = TEXT_FONTS[font]
    b[16] = 0x08 | (0x01 if centred else 0) | (0x40 if arc else 0)
    if arc:
        _fill(b, [("radius", 20, "u32"), ("start", 24, "i16"), ("span", 26, "i16")],
              {"radius": arc[0], "start": arc[1], "span": arc[2]})
    else:
        w, h = box or (TEXT_AUTO, TEXT_AUTO)
        for name, v in (("w", w), ("h", h)):
            if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= TEXT_AUTO:
                raise FieldError(name, v, "u10")
        struct.pack_into("<I", b, 20, w << 8 | h << 18)
    raw = fmt.encode("utf-8")
    if len(raw) > 255:
        raise FieldError("format", fmt, "u8")
    b += bytes((len(raw), len(codes), 0, 0)) + raw
    for c in codes:
        b += bytes.fromhex(c)
    return bytes(b)


# --- groups (type 8) -------------------------------------------------------------

SYSTEM_WIDGET_MARK = 0x30


# Format 0x0800: u32 n, then n references to type 9 choices.
# Format 0x0903 ("wide", official Band 11 files): u16 n, u16 2, the n
# references, u32 4, u32 slot id as an ASCII digit ("1", "2"...).
def decode_group(d, wide=False):
    if len(d) == 12 and d[2] == SYSTEM_WIDGET_MARK:
        return {"kind": "system_widget", "hex": d.hex()}
    if wide:
        n = struct.unpack_from("<H", d, 0)[0]
        if len(d) != 12 + 4 * n:
            return {"kind": "raw", "hex": d.hex()}
        o = {"kind": "choices", "items": [_get(d, 4 + 4 * i, "t9") for i in range(n)],
             "slot_id": d[4 + 4 * n + 4] - 0x30}
        return _finish(o, d, lambda x: encode_group(x, True))
    n = struct.unpack_from("<I", d, 0)[0]
    if len(d) != 4 + 4 * n:
        return {"kind": "raw", "hex": d.hex()}
    o = {"kind": "choices", "items": [_get(d, 4 + 4 * i, "t9") for i in range(n)]}
    return _finish(o, d, encode_group)


def encode_group(o, wide=False):
    if o["kind"] in ("raw", "system_widget"):
        return bytes.fromhex(o["hex"])
    n = len(o["items"])
    if wide:
        b = bytearray(12 + 4 * n)
        struct.pack_into("<HH", b, 0, n, 2)
        struct.pack_into("<II", b, 4 + 4 * n, 4, 0x30 + o.get("slot_id", 1))
    else:
        b = bytearray(4 + 4 * n)
        struct.pack_into("<I", b, 0, n)
    for i, v in enumerate(o["items"]):
        _put(b, 4 + 4 * i, "t9", v)
    return _apply_patch(b, o)


# --- type 9: choices, jumps, rows ------------------------------------------------

# In format 0x0903 ("wide") every element of a choice and every child of a
# row takes 12 bytes instead of 8: a u32 (always 0 so far) follows.
def decode_t9(d, wide=False):
    step = 12 if wide else 8
    enc = (lambda x: encode_t9(x, True)) if wide else encode_t9
    if d[:4] == b"\xff\xff\xff\xff":
        o = _fields(d, CHOICE_HEAD)
        o["kind"] = "choice"
        n = struct.unpack_from("<H", d, 40)[0]
        o["items"] = []
        p = 44
        for _ in range(n):
            x, y = struct.unpack_from("<HH", d, p)
            o["items"].append({"x": x, "y": y, "index": _get(d, p + 4, "u24"), "type": d[p + 7]})
            p += step
        o["frame"] = _get(d, p, "img")
        p += 4
        if p + 4 <= len(d):
            o["touch_h"], o["touch_w"] = struct.unpack_from("<HH", d, p)
        return _finish(o, d, enc)
    n = struct.unpack_from("<H", d, 40)[0]
    if len(d) != 52 and len(d) == 52 + step * n:
        o = _fields(d, ROW_HEAD)
        o["kind"] = "row"
        o["children"] = []
        for i in range(n):
            p = 44 + step * i
            o["children"].append({"index": _get(d, p + 4, "u24"), "type": d[p + 7],
                                  "pad": _get(d, p, "u32")})
        p = 44 + step * n
        o["h"], o["w"], o["flags"] = struct.unpack_from("<HHI", d, p)
        return _finish(o, d, enc)
    if len(d) == 52:
        o = _fields(d, JUMP)
        o["kind"] = "jump"
        return _finish(o, d, enc)
    return {"kind": "raw", "hex": d.hex()}


def encode_t9(o, wide=False):
    step = 12 if wide else 8
    k = o["kind"]
    if k == "raw":
        return bytes.fromhex(o["hex"])
    if k == "choice":
        n = len(o["items"])
        tail = 4 if o.get("touch_w") is not None else 0
        b = bytearray(44 + step * n + 4 + tail)
        b[0:4] = b"\xff\xff\xff\xff"
        _fill(b, CHOICE_HEAD, o)
        struct.pack_into("<H", b, 40, n)
        p = 44
        for it in o["items"]:
            struct.pack_into("<HH", b, p, it["x"], it["y"])
            _put(b, p + 4, "u24", it["index"])
            b[p + 7] = it["type"]
            p += step
        _put(b, p, "img", o.get("frame"))
        p += 4
        if tail:
            # height first, as in the rows: 120917347681 has w="198" h="126" in its
            # manifest and 126, 198 here (written the other way round until 29/12/2026)
            struct.pack_into("<HH", b, p, o["touch_h"], o["touch_w"])
        return _apply_patch(b, o)
    if k == "row":
        n = len(o["children"])
        b = bytearray(52 + step * n)
        _fill(b, ROW_HEAD, o)
        struct.pack_into("<H", b, 40, n)
        for i, c in enumerate(o["children"]):
            p = 44 + step * i
            struct.pack_into("<I", b, p, c.get("pad", 0))
            _put(b, p + 4, "u24", c["index"])
            b[p + 7] = c["type"]
        struct.pack_into("<HHI", b, 44 + step * n, o["h"], o["w"], o["flags"])
        return _apply_patch(b, o)
    if k == "jump":
        b = bytearray(52)
        _fill(b, JUMP, o)
        return _apply_patch(b, o)
    raise ValueError(k)


# --- labels (type 6) -----------------------------------------------------------------

# bit order of the language mask
LANGUAGES = ["en", "zh", "zh_TW", "ja", "es", "fr", "de", "ru", "pt_BR", "pt", "it",
             "ko", "tr", "nl", "th", "sv", "da", "vi", "nb", "pl", "fi", "id", "el",
             "ro", "cs", "uk", "hu", "sk", "zh_HK", "he", "ar"]


def decode_label(d):
    mask = struct.unpack_from("<I", d, 0)[0]
    bits = [i for i in range(32) if mask >> i & 1]
    p = 8
    lens = []
    for _ in bits:
        lens.append(struct.unpack_from("<I", d, p)[0])
        p += 4
    texts = []
    for ln in lens:
        texts.append(d[p:p + ln].decode("utf-8", "replace"))
        p += ln
    o = {"kind": "label", "mask": mask,
         "texts": [[LANGUAGES[b] if b < len(LANGUAGES) else "bit%d" % b, t]
                   for b, t in zip(bits, texts)]}
    return _finish(o, d, encode_label)


def encode_label(o):
    mask = o["mask"]
    bits = [i for i in range(32) if mask >> i & 1]
    raw = [t.encode("utf-8") for _, t in o["texts"]]
    if len(raw) != len(bits):
        raise ValueError("label: %d texts for %d language bits" % (len(raw), len(bits)))
    b = bytearray(struct.pack("<II", mask, 0))
    for r in raw:
        b += struct.pack("<I", len(r))
    for r in raw:
        b += r
    return _apply_patch(b, o)


# --- dispatch ------------------------------------------------------------------

DECODERS = {0: decode_element, 4: decode_anim, 6: decode_label, 7: decode_widget,
            8: decode_group, 9: decode_t9}
ENCODERS = {0: encode_element, 4: encode_anim, 6: encode_label, 7: encode_widget,
            8: encode_group, 9: encode_t9}


def decode(section, data, wide=False):
    """wide: the file has format 0x0903 (see decode_group, decode_t9)."""
    dec = DECODERS.get(section)
    if dec is None:
        return {"kind": "raw", "hex": data.hex()}
    try:
        if section in (8, 9):
            return dec(data, wide)
        return dec(data)
    except (struct.error, IndexError, ValueError, UnicodeError):
        return {"kind": "raw", "hex": data.hex()}


def encode(section, obj, wide=False):
    if obj.get("kind") == "raw":
        return bytes.fromhex(obj["hex"])
    if section in (8, 9):
        return ENCODERS[section](obj, wide)
    return ENCODERS[section](obj)
