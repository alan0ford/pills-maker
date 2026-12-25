"""The .bin container: header, faces, sections of blocks.

This layer is lossless and knows nothing about what the blocks mean: it reads
a .bin into a Container and writes a Container back to bytes. Block contents
are decoded elsewhere (blocks.py, images.py).

Layout of a .bin (all integers little endian):

    header, 168 bytes
        +0   5A A5 34 12            signature
        +6   u8   1 with "long" face headers, else 0
        +16  u16  format: 0x0800 (every Band 10 file) or 0x0903 (new Band 11
                  official files, 12 sections: see n_sections)
        +22  u8   1 with "long" face headers, else 0
        +28  u16  number of faces
        +30  u16  4 = plain, 6 = has the settings (gear) menu
        +32  u32  offset of the preview image of the first face
        +40  id, ASCII, zero padded (64 bytes)
        +104 name, UTF-8, zero padded (64 bytes); FF FF FF FF = translated
             name: then +116 u32 offset and +120 u32 length of a name
             table (official files), kept as it is in Container.name_table
    face headers, 8 + 8*S bytes ("short") or 8 + 8*S + 72 ("long": + 68
    bytes of name + u32 AOD flag); long ones start with 00 00 00 80.
    S, the number of sections, is 10 (88/160 bytes, format 0x0800) or 12
    (104/176 bytes, format 0x0903, first seen on the Smart Band 11).
        +4   u32  offset of this face's preview image (0 = none)
        +8 + 8*t   u16 count, u16 0, u32 offset of the descriptor table of
                   section t, for t = 0..S-1
    then, for each face: its descriptor tables, then its data.

A descriptor is 16 bytes: +0 index (u24), +3 type (u8), +4 zero,
+8 u32 offset of the data, +12 u32 length.

Sections (t): 0 elements, 1 unknown, 2 images, 3 image lists, 4 animations,
5 scripts, 6 labels, 7 widgets, 8 groups, 9 type-9 blocks (choices, jumps,
rows), 10 and 11 unknown (format 0x0903 only, empty so far).
"""

import struct

SIGNATURE = b"\x5a\xa5\x34\x12"
HEADER_SIZE = 168
N_SECTIONS = 12                 # maximum

(ELEMENTS, UNKNOWN1, IMAGES, LISTS, ANIMS, SCRIPTS, LABELS, WIDGETS, GROUPS,
 T9, UNKNOWN10, UNKNOWN11) = range(12)
SECTION_NAMES = ["elements", "unknown1", "images", "lists", "anims", "scripts",
                 "labels", "widgets", "groups", "t9", "unknown10", "unknown11"]

# order in which the data of a face follows its descriptor tables
# (as written by the reference compiler; the preview goes between).
DATA_ORDER = [ELEMENTS, UNKNOWN1, ANIMS, WIDGETS, GROUPS, T9, LABELS, SCRIPTS,
              UNKNOWN10, UNKNOWN11, "preview", IMAGES, LISTS]

FORMAT_10 = 0x0800              # header +16: 10 sections
FORMAT_12 = 0x0903              # header +16: 12 sections


class BinError(Exception):
    pass


def u16(d, o):
    return struct.unpack_from("<H", d, o)[0]


def u32(d, o):
    return struct.unpack_from("<I", d, o)[0]


class Entry(object):
    """One block of a section: its descriptor fields and its data."""
    __slots__ = ("index", "type", "extra", "data")

    def __init__(self, index, type_, data, extra=b"\0\0\0\0"):
        self.index = index
        self.type = type_
        self.extra = extra          # descriptor bytes +4..+7, always zero so far
        self.data = data

    def __repr__(self):
        return "Entry(%d, %d, %d bytes)" % (self.index, self.type, len(self.data))


class Face(object):
    def __init__(self):
        self.flag = 0               # u32 at +0 (0x80000000 in long headers)
        self.name = b""             # long headers only (68 bytes)
        self.aod = 0                # long headers only
        self.preview = None         # bytes of the preview image block, or None
        self.sections = [[] for _ in range(N_SECTIONS)]   # unused ones stay empty


class Container(object):
    def __init__(self):
        self.header = bytearray(HEADER_SIZE)
        self.header[0:4] = SIGNATURE
        self.long_faces = False
        self.faces = []
        self.name_table = None      # bytes of the translated-name table, if any
        self.tail = b""             # bytes after the last block (should be none)
        self.layout = None          # read(): "reference" or "other"

    @property
    def n_sections(self):
        return 12 if u16(self.header, 16) >= 0x0900 else 10

    def face_size(self):
        n = 8 + 8 * self.n_sections
        return n + 72 if self.long_faces else n

    # header fields -------------------------------------------------------
    @property
    def gear(self):
        return u16(self.header, 30)

    @gear.setter
    def gear(self, v):
        struct.pack_into("<H", self.header, 30, v)

    @property
    def wf_id(self):
        return bytes(self.header[40:104]).split(b"\0")[0].decode("ascii", "replace")

    @property
    def name_raw(self):
        return bytes(self.header[104:168])


NO_PREVIEW = (0, 0xFFFFFFFF)            # both seen for "this face has no preview"


def read(data):
    """bytes -> Container. Raises BinError, also when an offset of a damaged
    or unknown file points outside it."""
    try:
        return _read(bytes(data))
    except (struct.error, IndexError):
        raise BinError("damaged or unknown file: an offset points outside it")


def _read(d):
    if len(d) < HEADER_SIZE + 88 or d[:4] != SIGNATURE:
        raise BinError("not a watchface: missing signature 5A A5 34 12")
    c = Container()
    c.header = bytearray(d[:HEADER_SIZE])
    n_faces = u16(d, 28)
    c.long_faces = d[HEADER_SIZE:HEADER_SIZE + 4] == b"\0\0\0\x80"
    step, ns = c.face_size(), c.n_sections
    end = 0
    for i in range(n_faces):
        h = HEADER_SIZE + i * step
        f = Face()
        f.flag = u32(d, h)
        if c.long_faces:
            f.name = d[h + 8 + 8 * ns:h + 76 + 8 * ns]
            f.aod = u32(d, h + 76 + 8 * ns)
        pv = u32(d, h + 4)
        if pv not in NO_PREVIEW:
            f.preview = d[pv:pv + 12 + u32(d, pv + 8)]
            end = max(end, pv + len(f.preview))
        for t in range(ns):
            n, o = u16(d, h + 8 + 8 * t), u32(d, h + 12 + 8 * t)
            if u16(d, h + 10 + 8 * t):
                raise BinError("face at %d: count of section %d above 65535" % (h, t))
            for j in range(n):
                p = o + 16 * j
                idx = d[p] | d[p + 1] << 8 | d[p + 2] << 16
                off, ln = u32(d, p + 8), u32(d, p + 12)
                if off + ln > len(d):
                    raise BinError("block %d of section %d points outside the file" % (j, t))
                f.sections[t].append(Entry(idx, d[p + 3], d[off:off + ln], d[p + 4:p + 8]))
                end = max(end, off + ln, p + 16)
        c.faces.append(f)
    if d[104:108] == b"\xff\xff\xff\xff":
        o, ln = u32(d, 116), u32(d, 120)
        c.name_table = d[o:o + ln]
        end = max(end, o + ln)
    c.tail = d[end:]
    c.layout = "reference" if write(c) == d else "other"
    return c


def same(a, b):
    """True if two containers hold the same blocks (layout aside)."""
    if a.long_faces != b.long_faces or len(a.faces) != len(b.faces):
        return False
    ha, hb = bytearray(a.header), bytearray(b.header)
    for h in (ha, hb):
        h[32:36] = bytes(4)                 # preview offset
        if h[104:108] == b"\xff\xff\xff\xff":
            h[116:120] = bytes(4)           # name table offset
    if ha != hb or a.name_table != b.name_table:
        return False
    for fa, fb in zip(a.faces, b.faces):
        if (fa.flag, fa.name, fa.aod, fa.preview) != (fb.flag, fb.name, fb.aod, fb.preview):
            return False
        for sa, sb in zip(fa.sections, fb.sections):
            if [(e.index, e.type, e.extra, e.data) for e in sa] != \
               [(e.index, e.type, e.extra, e.data) for e in sb]:
                return False
    return True


def write(c):
    """Container -> bytes, with the layout of the reference compiler:
    header, face headers, then for each face its tables and its data.
    Identical blocks inside the same section of a face are stored once."""
    step, ns = c.face_size(), c.n_sections
    out = bytearray(c.header)
    face_hdr_at = []
    for _ in c.faces:
        face_hdr_at.append(len(out))
        out += bytes(step)
    if c.name_table is not None:
        struct.pack_into("<II", out, 116, len(out), len(c.name_table))
        out += c.name_table
    first_preview = 0
    for f, h in zip(c.faces, face_hdr_at):
        hdr = bytearray(step)
        struct.pack_into("<I", hdr, 0, f.flag)
        if c.long_faces:
            hdr[8 + 8 * ns:76 + 8 * ns] = (f.name + bytes(68))[:68]
            struct.pack_into("<I", hdr, 76 + 8 * ns, f.aod)
        # descriptor tables
        tables = []
        for t in range(ns):
            n = len(f.sections[t])
            struct.pack_into("<HHI", hdr, 8 + 8 * t, n, 0, len(out))
            tables.append(len(out))
            out += bytes(16 * n)
        # data
        places = {}
        for what in DATA_ORDER:
            if what != "preview" and what >= ns:
                continue
            if what == "preview":
                if f.preview is not None:
                    struct.pack_into("<I", hdr, 4, len(out))
                    if not first_preview:
                        first_preview = len(out)
                    out += f.preview
                continue
            seen = {}
            for j, e in enumerate(f.sections[what]):
                if e.data in seen:
                    off = seen[e.data]
                else:
                    off = len(out)
                    seen[e.data] = off
                    out += e.data
                places[(what, j)] = off
        for t in range(ns):
            for j, e in enumerate(f.sections[t]):
                p = tables[t] + 16 * j
                out[p:p + 3] = struct.pack("<I", e.index)[:3]
                out[p + 3] = e.type
                out[p + 4:p + 8] = e.extra
                struct.pack_into("<II", out, p + 8, places[(t, j)], len(e.data))
        out[h:h + step] = hdr
    struct.pack_into("<I", out, 32, first_preview)
    out += c.tail
    return bytes(out)
