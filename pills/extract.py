"""The pictures of a .bin as PNG files: what "File .bin..." of the editor
and `python -m pills extract` do.

Only the pictures come out. A .bin is not turned back into a project: Pills
Maker is for making watchfaces of your own, and a face taken from a .bin
has to be built again in the editor (the pictures help to study it, or to
rebuild one of yours whose project is lost). This works with any .bin that
has the signature, also with blocks that Pills Maker does not understand.

The folder written:
    preview.png      the preview of the face, if it has one
    img_000.png ...  the single images, in the order of the file
    list_000/ ...    each image list (digits, icons, frames of an
        00.png ...   animation), its pictures in their order: copied as
                     it is into the images/ folder of a project, it is a
                     list there too
With more than one face, one sub-folder per face: face1, face2_aod,
face1_<style name> ... Identical pictures of a face are written once.
"""

import os

from . import container, images, png
from .i18n import tr


def _clean(name):
    out = "".join(c if c.isalnum() or c in "-_" else "_" for c in name)
    return out[:30].strip("_")


def aod_faces(c):
    """For each face, True if it is an AOD. Short face headers have no AOD
    flag: there the AOD is the last face."""
    n = len(c.faces)
    return [bool(f.aod) if c.long_faces else n > 1 and i == n - 1 for i, f in enumerate(c.faces)]


def face_folders(c):
    """The sub-folder of each face ("" when there is only one face)."""
    n = len(c.faces)
    if n == 1:
        return [""]
    out = []
    for i, (f, aod) in enumerate(zip(c.faces, aod_faces(c))):
        title = f.name.split(b"\0")[0].decode("utf-8", "replace") if f.name else ""
        label = "face%d" % (i + 1)
        if aod:
            label += "_aod"
        elif _clean(title):
            label += "_" + _clean(title)
        out.append(label)
    return out


def frame_name(k, n):
    """Name of picture k of a list of n: 00.png ... (three digits from 100 on,
    so that the order of the names is the order of the pictures)."""
    return "%0*d.png" % (max(2, len(str(n - 1))), k)


def scripts(c):
    """The files of the scripts section (5) of all the faces, as a list of
    names ([] = no scripts). A block is u24 length of the content, u8 length
    of the name, 16 zero bytes, the name ("lua/main.lua"), the content: a
    program in Lua, or a picture it uses. "?" for a name we cannot read."""
    names = []
    for f in c.faces:
        for e in f.sections[container.SCRIPTS]:
            raw = e.data[20:20 + e.data[3]] if len(e.data) > 20 else b""
            name = raw.decode("utf-8", "replace")
            names.append(name if name and name.isprintable() and "\ufffd" not in name else "?")
    return names


def script_facts(c):
    """What the warning says: [number of files, names], [] if no scripts."""
    names = scripts(c)
    if not names:
        return []
    # the programs first; with none recognised, the first names
    shown = sorted(set(n for n in names if n.lower().endswith(".lua"))) or sorted(set(names))
    return [len(names), ", ".join(shown[:5]) + (" ..." if len(shown) > 5 else "")]


def script_warning(c):
    """The warning about the scripts of a .bin, "" if there are none."""
    facts = script_facts(c)
    return tr("xwarn.scripts", *facts) if facts else ""


def extract(c, folder):
    """Container -> PNG files in folder. Returns a report:
    {"folder", "faces", "images", "lists", "frames", "previews", "warnings"}."""
    os.makedirs(folder, exist_ok=True)
    rep = {"folder": os.path.abspath(folder), "faces": len(c.faces), "images": 0,
           "lists": 0, "frames": 0, "previews": 0, "warnings": []}
    if script_warning(c):
        rep["warnings"].append(script_warning(c))

    def bad(face_no, what, e):
        rep["warnings"].append(tr("xwarn.picture", face_no, what, e))

    for i, (f, sub) in enumerate(zip(c.faces, face_folders(c))):
        d = os.path.join(folder, sub) if sub else folder
        os.makedirs(d, exist_ok=True)
        if f.preview is not None:
            try:
                png.write(os.path.join(d, "preview.png"),
                          images.decode_block(f.preview, False).frames[0].to_png())
                rep["previews"] += 1
            except Exception as e:  # noqa: a picture we cannot read: say so and go on
                bad(i + 1, "preview.png", e)
        seen = set()
        for e in f.sections[container.IMAGES]:
            if e.data in seen:
                continue
            name = "img_%03d.png" % len(seen)
            seen.add(e.data)
            try:
                png.write(os.path.join(d, name), images.decode_block(e.data, False).frames[0].to_png())
                rep["images"] += 1
            except Exception as ex:  # noqa
                bad(i + 1, name, ex)
        seen = set()
        for e in f.sections[container.LISTS]:
            if e.data in seen:
                continue
            name = "list_%03d" % len(seen)
            seen.add(e.data)
            try:
                frames = images.decode_block(e.data, True).frames
                os.makedirs(os.path.join(d, name), exist_ok=True)
                for k, fr in enumerate(frames):
                    png.write(os.path.join(d, name, frame_name(k, len(frames))), fr.to_png())
                rep["lists"] += 1
                rep["frames"] += len(frames)
            except Exception as ex:  # noqa
                bad(i + 1, name + "/", ex)
    return rep
