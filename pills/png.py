"""Minimal PNG reader and writer, standard library only.

Reads PNGs of every colour type (grey, RGB, palette, grey+alpha, RGBA),
8 or 16 bits per channel (16 bits: the high byte is kept), 1/2/4-bit
palette and grey images, with or without interlacing (Adam7).
Writes RGBA images and palette images (with a full tRNS chunk), so that an
indexed image keeps its palette exactly, entry by entry.
"""

import struct
import zlib

SIGNATURE = b"\x89PNG\r\n\x1a\n"


class PNGError(Exception):
    pass


class PNG(object):
    """width, height and either rgba (bytes, 4 per pixel) or
    palette (list of (r, g, b, a)) + indices (bytes, 1 per pixel)."""

    def __init__(self, width, height, rgba=None, palette=None, indices=None):
        self.width, self.height = width, height
        self.rgba, self.palette, self.indices = rgba, palette, indices

    @property
    def indexed(self):
        return self.palette is not None

    def to_rgba(self):
        if self.rgba is not None:
            return self.rgba
        table = [bytes(c) for c in self.palette]
        table += [b"\0\0\0\0"] * (256 - len(table))
        return b"".join(table[i] for i in self.indices)


def _chunk(kind, data):
    return (struct.pack(">I", len(data)) + kind + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF))


def encode(img, level=9):
    w, h = img.width, img.height
    if img.indexed:
        pix, bpp, ctype = img.indices, 1, 3
    else:
        pix, bpp, ctype = img.rgba, 4, 6
    stride = w * bpp
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += pix[y * stride:(y + 1) * stride]
    out = [SIGNATURE, _chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ctype, 0, 0, 0))]
    if img.indexed:
        out.append(_chunk(b"PLTE", b"".join(bytes(c[:3]) for c in img.palette)))
        out.append(_chunk(b"tRNS", bytes(c[3] for c in img.palette)))
    out.append(_chunk(b"IDAT", zlib.compress(bytes(raw), level)))
    out.append(_chunk(b"IEND", b""))
    return b"".join(out)


def write(path, img):
    with open(path, "wb") as f:
        f.write(encode(img))


def _unfilter(data, w, h, bpp_bits, channels):
    bpp = max(1, (bpp_bits * channels) // 8)
    stride = (w * bpp_bits * channels + 7) // 8
    out = bytearray(stride * h)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        ft = data[p]
        line = bytearray(data[p + 1:p + 1 + stride])
        p += 1 + stride
        if ft == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif ft == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        elif ft != 0:
            raise PNGError("unknown filter %d" % ft)
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return bytes(out), stride


# Adam7 interlacing: (first column, first row, column step, row step) of the 7 passes
_ADAM7 = ((0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))


def _samples(raw, w, h, bits, channels, interlace):
    """Decompressed image data -> the whole picture, row after row, one byte
    per sample (two with 16 bits); bit depths below 8 are unpacked."""
    if not interlace:
        rows, stride = _unfilter(raw, w, h, bits, channels)
        return _unpack_bits(rows, w, h, bits, stride) if bits < 8 else rows
    ps = (bits // 8) * channels if bits >= 8 else 1        # bytes per pixel, unpacked
    out = bytearray(w * h * ps)
    p = 0
    for x0, y0, dx, dy in _ADAM7:
        pw, ph = (w - x0 + dx - 1) // dx, (h - y0 + dy - 1) // dy
        if pw <= 0 or ph <= 0:
            continue                  # an empty pass is not in the data at all
        stride = (pw * bits * channels + 7) // 8
        n = (1 + stride) * ph
        rows, _ = _unfilter(raw[p:p + n], pw, ph, bits, channels)
        p += n
        px = _unpack_bits(rows, pw, ph, bits, stride) if bits < 8 else rows
        for j in range(ph):
            row = ((y0 + j * dy) * w + x0) * ps
            for i in range(pw):
                o = row + i * dx * ps
                out[o:o + ps] = px[(j * pw + i) * ps:(j * pw + i + 1) * ps]
    return bytes(out)


def _unpack_bits(rows, w, h, bits, stride):
    if bits == 8:
        return rows
    out = bytearray()
    per = 8 // bits
    mask = (1 << bits) - 1
    for y in range(h):
        row = rows[y * stride:(y + 1) * stride]
        for x in range(w):
            byte = row[x // per]
            shift = 8 - bits * (x % per + 1)
            out.append((byte >> shift) & mask)
    return bytes(out)


def decode(data):
    if data[:8] != SIGNATURE:
        raise PNGError("not a PNG file")
    p = 8
    idat = bytearray()
    plte, trns, hdr = None, None, None
    while p < len(data):
        ln = struct.unpack(">I", data[p:p + 4])[0]
        kind = data[p + 4:p + 8]
        body = data[p + 8:p + 8 + ln]
        p += 12 + ln
        if kind == b"IHDR":
            hdr = struct.unpack(">IIBBBBB", body)
        elif kind == b"PLTE":
            plte = body
        elif kind == b"tRNS":
            trns = body
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            break
    if hdr is None:
        raise PNGError("missing IHDR")
    w, h, bits, ctype, _, _, interlace = hdr
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(ctype)
    if channels is None:
        raise PNGError("unknown colour type %d" % ctype)
    if bits not in ((1, 2, 4, 8, 16) if ctype == 0 else (1, 2, 4, 8) if ctype == 3 else (8, 16)):
        raise PNGError("bit depth %d with colour type %d" % (bits, ctype))
    if ctype == 3 and not plte:
        raise PNGError("palette picture without its palette")
    rows = _samples(zlib.decompress(bytes(idat)), w, h, bits, channels, interlace)
    # transparent colour of grey and RGB pictures (tRNS): compared at full depth
    clear = None
    if trns and ctype in (0, 2):
        n = 2 * channels if bits == 16 else channels
        if bits == 16:
            key = trns[:2 * channels]
        else:
            key = bytes(v & 255 for v in struct.unpack(">%dH" % channels, trns[:2 * channels]))
        clear = [rows[i:i + n] == key for i in range(0, len(rows), n)]
    if bits == 16:
        rows = rows[0::2]             # the high byte of each sample
    if ctype == 3:
        n = len(plte) // 3
        alpha = (trns or b"") + b"\xff" * n
        palette = [(plte[3 * i], plte[3 * i + 1], plte[3 * i + 2], alpha[i]) for i in range(n)]
        return PNG(w, h, palette=palette, indices=rows)
    if ctype == 0:
        scale = 255 // ((1 << bits) - 1) if bits < 8 else 1
        out = bytearray()
        for k, v in enumerate(rows):
            out += bytes((v * scale,) * 3) + (b"\0" if clear and clear[k] else b"\xff")
        return PNG(w, h, rgba=bytes(out))
    if ctype == 2:
        out = bytearray()
        for k in range(0, len(rows), 3):
            out += rows[k:k + 3] + (b"\0" if clear and clear[k // 3] else b"\xff")
        return PNG(w, h, rgba=bytes(out))
    if ctype == 4:
        out = bytearray()
        for i in range(0, len(rows), 2):
            out += bytes((rows[i],) * 3) + rows[i + 1:i + 2]
        return PNG(w, h, rgba=bytes(out))
    return PNG(w, h, rgba=rows)


def read(path):
    with open(path, "rb") as f:
        return decode(f.read())
