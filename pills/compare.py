"""Do two .bin files show the same watchface?

resolve() turns a container into nested plain data where every reference
(index of an image, widget, label...) is replaced by what it points to, and
pictures by the hash of their pixels. Two files are equivalent when their
resolved forms are equal: they may still differ in the numbering of the
blocks and in where the blocks are stored.
"""

import hashlib

from . import blocks, container, images

REF_FIELDS_IMG = ("unit", "image", "image2", "texture", "background", "indicator", "preview", "frame")
REF_FIELDS_LIST = ("images", "list")


def _pixels(data, is_list):
    blk = images.decode_block(data, is_list)
    h = hashlib.sha1()
    for fr in blk.frames:
        h.update(bytes([fr.fmt]) + fr.width.to_bytes(2, "little") + fr.height.to_bytes(2, "little"))
        h.update(fr.to_png().to_rgba())
    return ("list" if is_list else "img", h.hexdigest()[:16])


class _Resolver(object):
    def __init__(self, face, wide=False):
        self.f = face
        self.dec = {}
        for t in (container.ELEMENTS, container.ANIMS, container.LABELS, container.WIDGETS,
                  container.GROUPS, container.T9):
            self.dec[t] = [blocks.decode(t, e.data, wide) for e in face.sections[t]]
        self.pos = [dict((e.index, j) for j, e in enumerate(sec)) for sec in face.sections]
        self.labels = dict((e.index, o) for e, o in zip(face.sections[container.LABELS],
                                                        self.dec[container.LABELS]))

    def img(self, i):
        if i is None:
            return None
        if i not in self.pos[container.IMAGES]:
            return ("missing image", i)
        return _pixels(self.f.sections[container.IMAGES][self.pos[container.IMAGES][i]].data, False)

    def lst(self, i):
        if i is None:
            return None
        if i not in self.pos[container.LISTS]:
            return ("missing list", i)
        return _pixels(self.f.sections[container.LISTS][self.pos[container.LISTS][i]].data, True)

    def block(self, sec, i):
        j = self.pos[sec].get(i)
        if j is None:
            return {"kind": "missing", "index": i}
        return self.dec[sec][j]

    def clean(self, o):
        o = dict(o)
        if o.get("kind") in ("raw", "missing"):
            return o
        for k in REF_FIELDS_IMG:
            if k in o and isinstance(o[k], int):
                o[k] = self.img(o[k])
        for k in REF_FIELDS_LIST:
            if k in o and isinstance(o[k], int):
                o[k] = self.lst(o[k])
        if "label" in o and isinstance(o["label"], int):
            lab = self.labels.get(o["label"])
            o["label"] = lab
        return o

    def ref(self, typ, idx):
        if typ == 2:
            return self.img(idx)
        if typ == 3:
            return self.lst(idx)
        if typ == 4:
            return ("anim", self.clean(self.block(container.ANIMS, idx)))
        if typ == 7:
            return ("widget", self.clean(self.block(container.WIDGETS, idx)))
        if typ == 8:
            g = self.block(container.GROUPS, idx)
            if g["kind"] == "choices":
                return ("group", idx, [self.ref(9, i) for i in g["items"]])
            return ("group", idx, g)
        if typ == 9:
            o = self.clean(self.block(container.T9, idx))
            if o["kind"] in ("raw", "missing"):
                return ("t9", o)
            if o["kind"] == "row":
                o["children"] = [(self.ref(c["type"], c["index"]), c.get("pad")) for c in o["children"]]
            if o["kind"] == "choice":
                o["items"] = [(it["x"], it["y"], self.ref(it["type"], it["index"])) for it in o["items"]]
            return ("t9", o)
        return ("?", typ, idx)

    def run(self):
        els = []
        if any(o["kind"] == "raw" for t in self.dec for o in self.dec[t]):
            # not fully understood: compare block by block, pictures by pixels
            secs = []
            for t, sec in enumerate(self.f.sections):
                rows = []
                for e in sec:
                    if t in (container.IMAGES, container.LISTS):
                        body = _pixels(e.data, t == container.LISTS)
                    else:
                        body = e.data
                    rows.append((e.index, e.type, e.extra, body))
                secs.append(rows)
            pv = _pixels(self.f.preview, False) if self.f.preview else None
            return {"flag": self.f.flag, "name": self.f.name, "aod": self.f.aod, "preview": pv,
                    "verbatim": secs}
        for e in self.dec[container.ELEMENTS]:
            els.append((e["x"], e["y"], self.ref(e["type"], e["index"]), e.get("patch")))
        other = dict((container.SECTION_NAMES[t], [(e.index, e.type, e.data) for e in self.f.sections[t]])
                     for t in (container.UNKNOWN1, container.SCRIPTS, container.UNKNOWN10,
                               container.UNKNOWN11))
        pv = _pixels(self.f.preview, False) if self.f.preview else None
        return {"flag": self.f.flag, "name": self.f.name, "aod": self.f.aod, "preview": pv,
                "elements": els, "other": other,
                "n_labels": len(self.f.sections[container.LABELS])}


def resolve(c):
    h = bytearray(c.header)
    h[32:36] = bytes(4)
    if h[104:108] == b"\xff\xff\xff\xff":
        h[116:120] = bytes(4)
    return {"header": bytes(h), "long": c.long_faces, "name_table": c.name_table,
            "faces": [_Resolver(f, container.u16(c.header, 16) >= 0x0900).run() for f in c.faces]}


def differences(a, b, path="", out=None, limit=20):
    """List of paths where two resolved forms differ."""
    if out is None:
        out = []
    if len(out) >= limit:
        return out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b), key=str):
            differences(a.get(k), b.get(k), "%s.%s" % (path, k), out, limit)
    elif isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            differences(x, y, "%s[%d]" % (path, i), out, limit)
    elif a != b:
        out.append("%s: %r != %r" % (path, str(a)[:120], str(b)[:120]))
    return out


def equivalent(a, b):
    return resolve(a) == resolve(b)
