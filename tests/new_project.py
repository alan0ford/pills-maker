"""A project written from scratch, with every kind of element, must compile,
read back with the right blocks, and give back its pictures (extract).
It needs no files: the pictures are made here. Also the writing of the
pictures of "Digits from a font" (server side).

    python tests/new_project.py
"""
import base64
import json
import os
import shutil
import struct
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from pills import blocks, container, extract, png, project  # noqa: E402


def square(w, h, rgba):
    return png.PNG(w, h, rgba=bytes(rgba) * (w * h))


def write(d, rel, img):
    path = os.path.join(d, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    png.write(path, img)


def make_pictures(d):
    write(d, "images/bg.png", square(212, 520, (10, 20, 30, 255)))
    grad = bytearray()                      # many colours: must become 32 bit
    for y in range(40):
        for x in range(40):
            grad += bytes((x * 6, y * 6, (x * y) % 256, 255))
    write(d, "images/grad.png", png.PNG(40, 40, rgba=bytes(grad)))
    for k in range(12):                     # 0-9, minus, decimal point
        name = "%d.png" % k if k < 10 else ("dt_meno.png" if k == 10 else "dt_virgola.png")
        write(d, "images/digits/" + name, square(20, 30, (255, 20 * k, 0, 255)))
    for k in range(3):
        write(d, "images/weather/%02d.png" % k, square(30, 30, (0, 80 * k, 255, 255)))
    for k in range(12):                     # 1..12, not padded: 2 before 10
        write(d, "images/anim/%d.png" % (k + 1), square(16, 16, (k * 20, 0, 0, 255)))
    hand = bytearray(8 * 60 * 4)            # a hand pointing up, pivot at the bottom
    for y in range(52):
        for x in range(2, 6):
            hand[(y * 8 + x) * 4:(y * 8 + x) * 4 + 4] = bytes((255, 255, 255, 255))
    write(d, "images/hand.png", png.PNG(8, 60, rgba=bytes(hand)))
    write(d, "images/unit.png", square(10, 30, (200, 200, 200, 255)))
    write(d, "images/dot.png", square(6, 6, (255, 255, 0, 255)))
    write(d, "images/slash.png", square(8, 30, (90, 90, 90, 255)))
    write(d, "images/icon.png", square(24, 24, (0, 255, 0, 255)))


PROJECT = {"pills": 1, "id": "123456789", "name": "Test", "faces": [
    {"aod": False, "preview": "images/grad.png", "elements": [
        {"type": "image", "x": 0, "y": 0, "image": "images/bg.png"},
        {"type": "image", "x": 10, "y": 10, "image": "images/grad.png"},
        {"type": "number", "x": 106, "y": 200, "data": "steps", "digits": 5,
         "align": "center", "zeros": False, "images": "images/digits/", "spacing": 2},
        {"type": "number", "x": 20, "y": 60, "data": "temperature", "digits": 2, "align": "left",
         "images": "images/digits/", "unit": "images/unit.png", "angle": -12.5},
        {"type": "number", "x": 106, "y": 420, "data": "distance", "digits": 30, "align": "center",
         "images": "images/digits/"},
        {"type": "image_list", "x": 150, "y": 60, "data": "weather", "images": "images/weather/",
         "thresholds": [0, 1, 2]},
        {"type": "hand", "x": 102, "y": 200, "data": "second", "image": "images/hand.png",
         "pivot": [4, 56], "turn_value": 60, "turn_angle": 360, "rotate": 30},
        {"type": "arc", "x": 0, "y": 0, "data": "battery", "texture": "images/grad.png",
         "min": 0, "max": 100, "center": [100, 100], "start": -110, "span": 220,
         "radius": 90, "width": 10, "flags": 1},
        {"type": "arc", "x": 0, "y": 0, "data": "temperature", "texture": "images/grad.png",
         "min_data": "temp_min", "max_data": "temp_max", "indicator": "images/dot.png",
         "indicator_radius": 3, "center": [100, 100], "start": 0, "span": 90, "radius": 60,
         "width": 6, "flags": 15},
        {"type": "bar", "x": 0, "y": 480, "data": "battery", "texture": "images/grad.png",
         "min": 0, "max": 100, "from": [5, 5], "to": [35, 5], "width": 6, "flags": 1},
        {"type": "animation", "x": 180, "y": 10, "frames": "images/anim/", "interval": 80, "repeat": 0},
        {"type": "jump", "x": 150, "y": 60, "name": "weatherCondition", "code": "030b1f02",
         "image": "images/icon.png"},
        {"type": "row", "x": 40, "y": 330, "name": "date", "app": 0x5213, "w": 0, "h": 0,
         "flags": 0x120, "children": [
             {"type": "number", "data": "day", "digits": 2, "zeros": True, "images": "images/digits/"},
             {"type": "image", "image": "images/slash.png", "space_before": 6},
             {"type": "number", "data": "month", "digits": 2, "zeros": True, "images": "images/digits/",
              "space_before": 6, "align": "right"}]},
        {"type": "slot", "x": 16, "y": 16, "slot": 0},
        {"type": "system_widget", "x": 0, "y": 160, "hex": "00003000920c000000000000"},
        # numbers in the band font (Text): centred straight, along the bottom curve, in a row
        {"type": "number", "x": 106, "y": 470, "data": "battery", "digits": 3, "align": "center",
         "band_font": {"font": "misans", "color": "#ffcc00", "after": "%"}},
        {"type": "number", "x": 14, "y": 322, "data": "active_minutes", "digits": 3, "align": "center",
         "images": "images/digits/", "band_font": {"after": " min",
                                                    "arc": {"radius": 68, "angle": -140, "span": 180,
                                                            "reversed": True}}},
        {"type": "row", "x": 0, "y": 280, "name": "texts", "app": 0x5000, "w": 212, "h": 30,
         "flags": 0x124, "children": [
             {"type": "number", "data": "heart_rate", "digits": 3, "align": "center",
              "band_font": {"font": "misansf", "before": "+"}}]}],
     "slots": [{"choices": [
         {"label": {"en": "Steps", "it": "Passi"}, "app": 4,
          "elements": [{"type": "number", "x": 20, "y": 20, "data": "steps", "digits": 5,
                        "images": "images/digits/"},
                       {"type": "number", "x": 20, "y": 20, "data": "steps", "align": "center",
                        "band_font": {"arc": {"radius": 40, "angle": 0, "span": 180}}},
                       {"type": "number", "x": 60, "y": 90, "data": "steps", "align": "center",
                        "band_font": {}}]},
         {"label": {"en": "Activity", "it": "Attività"}, "app": 0x1137, "touch": [120, 60],
          "elements": [{"type": "image", "x": 16, "y": 16, "image": "images/icon.png"},
                       {"type": "hand", "x": 60, "y": 20, "data": "steps_pct", "image": "images/hand.png",
                        "pivot": [4, 56], "turn_value": 200, "turn_angle": 240}]}]}]},
    {"aod": True, "elements": [
        {"type": "number", "x": 106, "y": 200, "data": "hour", "digits": 2,
         "align": "center", "zeros": True, "images": "images/digits/"}]}]}


def band_font_blocks(f):
    """The Text blocks of the numbers in the band font (layout: blocks.encode_text)."""
    import struct
    wid = dict((e.index, e.data) for e in f.sections[container.WIDGETS])
    texts = [d for d in wid.values() if d[3] >> 4 == 0]

    def fmt(d):
        return d[48:48 + d[44]].decode("utf-8"), d[48 + d[44]:].hex()
    by = dict((fmt(d), d) for d in texts)
    # straight, centred on X 106: a box as wide as the screen allows (212), one line high (24)
    d = by[("%d%%", "0841")]
    assert d[8:11] == bytes((0x00, 0xcc, 0xff)) and d[12] == 18 and d[13] == 0x43 and d[16] == 0x09
    assert struct.unpack_from("<I", d, 20)[0] == 212 << 8 | 24 << 18
    els = [blocks.decode(0, e.data) for e in f.sections[container.ELEMENTS]]
    idx = dict((v, k) for k, v in wid.items())
    at = dict((e["index"], (e["x"], e["y"])) for e in els if e["type"] == 7)
    assert at[idx[d]] == (0, 470)                                  # the left side of its box
    # along the bottom curve, reversed, centred on -140: start -50, span -180
    d = by[("%d min", "0829")]
    assert d[16] == 0x49 and struct.unpack_from("<Ihh", d, 20) == (68, -500, -1800)
    assert at[idx[d]] == (14, 322)
    # in a row: aligned left (the row places it), automatic box, misansf
    d = by[("+%d", "0822")]
    assert d[16] == 0x08 and d[13] == 0x44 and d[20:24] == bytes.fromhex("00ffff0f")
    # in a choice (corner 16, 16): the arc from its x, y, the centred text in a box that
    # does not go left of the corner (2 × (60 - 16) = 88 wide, from x 16)
    steps = [d for d in texts if fmt(d)[1] == "0821"]
    arc = [d for d in steps if d[16] & 0x40][0]
    flat = [d for d in steps if not d[16] & 0x40][0]
    assert struct.unpack_from("<Ihh", arc, 20) == (40, -900, 1800)
    assert struct.unpack_from("<I", flat, 20)[0] == 88 << 8 | 24 << 18
    choice = [blocks.decode(9, e.data) for e in f.sections[container.T9]
              if blocks.decode(9, e.data)["kind"] == "choice"][0]
    pos = dict((it["index"], (it["x"], it["y"])) for it in choice["items"])
    assert pos[idx[arc]] == (4, 4) and pos[idx[flat]] == (0, 74)


def kinds(face, sec):
    out = {}
    for e in face.sections[sec]:
        k = blocks.decode(sec, e.data)["kind"]
        out[k] = out.get(k, 0) + 1
    return out


def must_fail(d, change, words):
    """A broken project must stop with a ProjectError (not a crash)."""
    import json
    proj = json.loads(json.dumps(PROJECT))
    change(proj, d)
    try:
        project.compile_project(d, proj)
    except project.ProjectError as e:
        assert all(w in str(e) for w in words), str(e)
        return
    raise AssertionError("no error for %s" % words)


def font_pictures(d):
    """"Digits from a font": the server writes the pictures drawn by the page
    (web/font.html) into images/, asks before replacing, and the list compiles."""
    from pills import server
    server.CONFIG = os.path.join(d, "config.json")      # not the configuration of the user

    def b64(w, h):
        return base64.b64encode(png.encode(square(w, h, (255, 255, 255, 255)))).decode()
    files = dict(("images/f/%d.png" % k, b64(14, 20)) for k in range(10))
    files["images/f/minus.png"] = b64(14, 20)
    files["images/f/point.png"] = b64(14, 20)
    files["images/f_km.png"] = b64(22, 20)
    r = server.font_images(d, files, ["images/f/"])
    assert r["written"] == 13 and any(x["path"] == "images/f/" for x in r["resources"]["lists"])
    assert project.list_order(os.listdir(os.path.join(d, "images", "f"))) == \
        ["%d.png" % k for k in range(10)] + ["minus.png", "point.png"]
    # again: nothing written, the answer says what is already there
    assert server.font_images(d, files, ["images/f/"]) == {"conflicts": ["images/f/", "images/f_km.png"]}
    # replaced with 0-9 only: the old minus and point must not stay in the list
    ten = dict((k, v) for k, v in files.items() if k.startswith("images/f/") and k[9:10].isdigit())
    server.font_images(d, ten, ["images/f/"], replace=True)
    assert sorted(os.listdir(os.path.join(d, "images", "f"))) == sorted("%d.png" % k for k in range(10))
    proj = json.loads(json.dumps(PROJECT))
    proj["faces"][0]["elements"][2]["images"] = "images/f/"          # the steps with these digits
    project.compile_project(d, proj)
    # only into images/ of the project
    for bad in ({"project.json": b64(4, 4)}, {"images/../x.png": b64(4, 4)}, {"images/x.txt": b64(4, 4)}):
        try:
            server.font_images(d, bad, [])
        except ValueError:
            continue
        raise AssertionError("written: %s" % list(bad))
    # font files: .ttf and .otf only, remembered among the recent ones
    font = os.path.join(d, "a.ttf")
    with open(font, "wb") as f:
        f.write(b"\0\1\0\0" + bytes(60))
    r = server.read_font(font)
    assert base64.b64decode(r["b64"])[:4] == b"\0\1\0\0" and r["fonts"] == [os.path.abspath(font)]
    try:
        server.read_font(os.path.join(d, "a.woff2"))
        raise AssertionError("a .woff2 was read")
    except ValueError:
        pass


def main():
    d = tempfile.mkdtemp()
    try:
        make_pictures(d)
        assert project.list_order(["10.png", "9.png", "dt_meno.png", "DT0.png"]) == \
            ["9.png", "10.png", "DT0.png", "dt_meno.png"]
        project.save(d, PROJECT)
        c, warn = project.compile_project(d)
        data = container.write(c)
        c2 = container.read(data)
        assert c2.gear == 6 and c2.long_faces and len(c2.faces) == 2 and c2.faces[1].aod == 1
        f = c2.faces[0]
        assert len(f.sections[container.ELEMENTS]) == 18
        # the digits inside the row and inside the choice are widgets too; the Text
        # blocks of the band font stay "raw" for blocks.decode
        assert kinds(f, container.WIDGETS) == {"digits": 6, "imagelist": 1, "hand": 2, "arc": 2, "bar": 1,
                                               "raw": 5}
        assert kinds(f, container.T9) == {"jump": 1, "row": 2, "choice": 2}
        # touch area of a choice: height first, then width (as 120917347681)
        assert any(e.data[-4:] == struct.pack("<HH", 60, 120) for e in f.sections[container.T9])
        band_font_blocks(f)
        assert kinds(f, container.GROUPS) == {"choices": 1, "system_widget": 1}
        assert len(f.sections[container.ANIMS]) == 1 and len(f.sections[container.LABELS]) == 2
        w = [blocks.decode(7, e.data) for e in f.sections[container.WIDGETS]]

        def by(kind, code):
            return [x for x in w if x["kind"] == kind and x["data"] == code]
        assert sorted(x["low"] for x in by("digits", "0821")) == [1, 2]   # left (choice), centre
        assert by("digits", "2031")[0]["angle"] == 3475                   # -12.5 degrees
        assert by("digits", "1821")[0]["b2"] == 30                        # distance with the point
        arcs = dict((x["length"], x) for x in w if x["kind"] == "arc")
        assert arcs[40]["start"] == -1100 and arcs[40]["span"] == 2200 and arcs[52]["min_data"] == "2032"
        assert by("hand", "1811")[0]["pivot_x"] != 4                      # turned by the compiler
        rows = dict((blocks.decode(9, e.data)["name"], (e.index, blocks.decode(9, e.data)))
                    for e in f.sections[container.T9] if blocks.decode(9, e.data)["kind"] == "row")
        row = rows["date"][1]
        assert row["app"] == 0x5213 and len(row["children"]) == 5
        # digits in a row: always aligned left (here the month asks for right)
        assert by("digits", "1012")[0]["low"] & 3 == 1
        # "space before": a transparent picture 6×4, one for both pieces
        spaces = [(c["type"], c["index"]) for c in row["children"]][1::2]
        assert spaces[0] == spaces[1] and spaces[0][0] == 2
        blank = dict((e.index, e.data) for e in f.sections[container.IMAGES])[spaces[0][1]]
        assert tuple(blank[4:8]) == (6, 0, 4, 0)
        # the size of the .bin: a warning above the largest official watchfaces
        assert not project.size_warnings(len(data))
        assert len(project.size_warnings(project.LARGEST_OFFICIAL_BAND10 + 1)) == 1
        assert project.size_warnings(project.LARGEST_OFFICIAL_BAND11 + 1) != \
            project.size_warnings(project.LARGEST_OFFICIAL_BAND10 + 1)
        fmt = dict((tuple(e.data[4:8]), e.data[0]) for e in f.sections[container.IMAGES])
        assert fmt[(40, 0, 40, 0)] == 0                              # grad: 32 bit
        assert fmt[(212, 0, 8, 2)] == 16                             # bg (212x520): palette
        # the frames of the animation in the order 1, 2 ... 12 (not 1, 10, 11, 12, 2 ...)
        anim = blocks.decode(4, f.sections[container.ANIMS][0].data)
        lists = dict((e.index, e.data) for e in f.sections[container.LISTS])
        from pills import images
        frames = images.decode_block(lists[anim["list"]], True).frames
        assert [fr.raw[2] for fr in frames] == [k * 20 for k in range(12)]   # red of colour 0 (BGRA)
        # the pictures again, as PNG files
        out = os.path.join(d, "extracted")
        rep = extract.extract(c2, out)
        assert sorted(os.listdir(out)) == ["face1", "face2_aod"] and not rep["warnings"]
        names = sorted(os.listdir(os.path.join(out, "face1")))
        assert "preview.png" in names and "img_000.png" in names and "list_000" in names
        assert rep["lists"] == 4 and rep["frames"] == 12 + 3 + 12 + 12
        # hands: update interval 1000 ms, unless the project says otherwise
        assert [w2[6] | w2[7] << 8 for w2 in (e.data for e in f.sections[container.WIDGETS])
                if w2[3] >> 4 == 3] == [1000, 1000]
        # a preview of the AOD that is gone does not stop the compiler; the one of a face does.
        # A list with a wrong number of values gets a warning
        import copy
        p2 = copy.deepcopy(PROJECT)
        p2["faces"][1]["preview"] = "images/preview_99.png"
        lst = [e for e in p2["faces"][0]["elements"] if e["type"] == "image_list"][0]
        lst["thresholds"] = lst["thresholds"][:1]
        project.save(d, p2)
        c5, warn5 = project.compile_project(d)
        assert c5.faces[1].preview is None and len(warn5) == len(warn) + 1
        p2["faces"][0]["preview"] = "images/preview_98.png"
        project.save(d, p2)
        try:
            project.compile_project(d)
            raise AssertionError("missing preview of a face not noticed")
        except project.ProjectError:
            pass
        # the AOD repeats the second complication of the face: in the .bin it comes first on
        # both, with the names, menu pictures and number of choices of the face
        p3 = copy.deepcopy(PROJECT)
        f3, a3 = p3["faces"]
        second = {"choices": [{"label": {"en": "One"}, "app": 4, "elements": [
                      {"type": "number", "x": 30, "y": 400, "data": "steps", "digits": 5, "images": "images/digits/"}]},
                  {"label": {"en": "Two"}, "app": 0x1137, "touch": [90, 40], "elements": [
                      {"type": "number", "x": 30, "y": 400, "data": "calories", "digits": 4, "images": "images/digits/"}]}]}
        f3["slots"].append(second)
        f3["elements"].append({"type": "slot", "x": 30, "y": 400, "slot": 1})
        a3["slots"] = [{"follows": 1, "choices": [{"elements": ch["elements"]} for ch in second["choices"]]}]
        a3["elements"].append({"type": "slot", "x": 30, "y": 390, "slot": 0})
        project.save(d, p3)
        c6, _ = project.compile_project(d)
        c6 = container.read(container.write(c6))

        def names(face, n):
            t9 = dict((e.index, e.data) for e in face.sections[container.T9])
            lab = dict((e.index, dict(blocks.decode(6, e.data)["texts"])["en"]) for e in face.sections[container.LABELS])
            group = blocks.decode(8, face.sections[container.GROUPS][n].data)
            return [(lab[q["label"]], q["app"]) for q in (blocks.decode(9, t9[i]) for i in group["items"])]
        assert names(c6.faces[0], 0) == [("One", 4), ("Two", 0x1137)]
        assert names(c6.faces[1], 0) == [("One", 4), ("Two", 4)]
        assert names(c6.faces[0], 1)[0][0] == "Steps"
        at = dict((q["index"], (q["x"], q["y"])) for q in (blocks.decode(0, e.data) for e in
                  c6.faces[0].sections[container.ELEMENTS]) if q["type"] == 8)
        assert at[0] == (30, 400) and at[1] != at[0]                   # the boxes stay where they were
        must_fail(d, lambda p, d: (p.update(copy.deepcopy(p3)), p["faces"][1]["slots"][0]["choices"].pop()), ["1", "2"])
        must_fail(d, lambda p, d: (p.update(copy.deepcopy(p3)), p["faces"][1]["slots"][0].update(follows=7)), ["AOD"])
        must_fail(d, lambda p, d: (p.update(copy.deepcopy(p3)), p["faces"].insert(1, copy.deepcopy(p["faces"][0]))), ["styles"])
        project.save(d, PROJECT)
        # scripts: none in our files; a .bin with one gets the warning
        assert extract.script_warning(c2) == ""
        body, name = b"print(1)", b"lua/main.lua"
        c2.faces[0].sections[container.SCRIPTS].append(container.Entry(
            0, 5, struct.pack("<I", len(body))[:3] + bytes([len(name)]) + bytes(16) + name + body))
        c3 = container.read(container.write(c2))
        assert extract.scripts(c3) == ["lua/main.lua"] and "lua/main.lua" in extract.script_warning(c3)
        # faces without a preview: 0 in our files, FFFFFFFF in others (arcade80s.bin)
        raw = bytearray(container.write(c2))
        at = container.HEADER_SIZE + c2.face_size() + 4                # AOD, the second face
        assert container.u32(raw, at) == 0 and extract.aod_faces(c2) == [False, True]
        struct.pack_into("<I", raw, at, 0xFFFFFFFF)
        c4 = container.read(raw)
        assert c4.faces[1].preview is None and container.same(c2, c4)
        # an offset outside the file: a BinError, not a crash
        struct.pack_into("<I", raw, at, 0xFFFFFFF0)
        for bad in (raw, raw[:300]):
            try:
                container.read(bad)
            except container.BinError:
                pass
            else:
                raise AssertionError("a damaged .bin was read")
        # broken projects: clear errors
        must_fail(d, lambda p, d: p["faces"][0]["elements"][2].update(data="#ABCD"), ["ABCD"])
        write(d, "images/odd/00.png", square(20, 30, (0, 0, 0, 255)))
        write(d, "images/odd/01.png", square(12, 30, (0, 0, 0, 255)))
        must_fail(d, lambda p, d: p["faces"][0]["elements"][2].update(images="images/odd/"),
                  ["images/odd/", "01.png 12×30"])
        must_fail(d, lambda p, d: p["faces"][0]["slots"][0]["choices"][1]["elements"][0].update(x=0),
                  ["16"])
        must_fail(d, lambda p, d: p["faces"][0]["elements"][12]["children"][1].update(space_before=-3),
                  ["-3"])
        # band font: no data with decimals yet, no arc in a row, a centred text needs room
        must_fail(d, lambda p, d: p["faces"][0]["elements"][15].update(data="distance"), ["distance"])
        must_fail(d, lambda p, d: p["faces"][0]["elements"][17]["children"][0]["band_font"].update(
            arc={"radius": 50}), ["row"])
        must_fail(d, lambda p, d: p["faces"][0]["elements"][15].update(x=0), ["X 0"])
        must_fail(d, lambda p, d: p["faces"][0]["elements"][16]["band_font"]["arc"].update(span=400), ["400"])
        font_pictures(d)
        print("new project: ok (%d bytes)%s" % (len(data), "".join("\n  ! " + x for x in warn)))
    finally:
        shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    main()
