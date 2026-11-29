"""Image blocks: single images, image lists and previews.

Block layout (12-byte head, then the body):
    +0  u8   pixel format: 0 = 32-bit BGRA, 16 = 256-colour palette,
             6 = 24-bit (RGB565 + alpha), 3 = RGB565 without alpha
    +1  u8   single image: 4 if the body is compressed
             list: number of frames
    +2  u8   list: 4 if the frames are compressed
    +4  u16  width   +6 u16 height   +8 u32 length of the body
List with compressed frames: the body starts with one u32 length per frame,
then the frames. Uncompressed list: the frames one after the other.

Raw pixels of a frame: palette format = 256 BGRA colours (1024 bytes) then
one index per pixel; 32-bit = 4 bytes BGRA per pixel.

Compressed frame: E0 21 A5 5A, u32 (raw length << 4 | bytes per pixel), then
    1 byte per pixel: a control byte c; if c & 0x80, c & 0x7F literal bytes
        follow, otherwise the next byte is repeated c times. Runs of three
        or more equal bytes are repeated (at most 127), the rest goes in
        literal packets of at most 127 bytes; a single byte left at the end
        is written as a repetition of one.
    2-4 bytes per pixel: [count 1..127][one pixel].
This is exactly what the reference compiler writes (checked on 2839 frames).
"""

import struct

from . import png

BGRA32, PAL8, RGB565A, RGB565 = 0, 16, 6, 3
MAGIC = b"\xe0\x21\xa5\x5a"
BYTES_PER_PIXEL = {BGRA32: 4, PAL8: 1, RGB565A: 3, RGB565: 2}


class ImageError(Exception):
    pass


# --- RLE -----------------------------------------------------------------

def rle_encode(raw, bpp):
    out = bytearray()
    if bpp == 1:
        lit = bytearray()
        n = len(raw)

        def flush():
            while lit:
                chunk = lit[:127]
                out.append(0x80 | len(chunk))
                out.extend(chunk)
                del lit[:127]

        i = 0
        while i < n:
            j = i
            v = raw[i]
            while j < n and raw[j] == v and j - i < 127:
                j += 1
            if j - i >= 3:
                flush()
                out.append(j - i)
                out.append(v)
                i = j
            else:
                lit.append(v)
                i += 1
                if len(lit) == 127:
                    flush()
        if len(lit) == 1:
            out.append(1)
            out.append(lit[0])
            del lit[:]
        flush()
    else:
        n = len(raw) // bpp
        i = 0
        while i < n:
            px = raw[i * bpp:(i + 1) * bpp]
            j = i + 1
            while j < n and j - i < 127 and raw[j * bpp:(j + 1) * bpp] == px:
                j += 1
            out.append(j - i)
            out += px
            i = j
    return bytes(out)


def rle_decode(data, size, bpp):
    out = bytearray()
    i, n = 0, len(data)
    if bpp == 1:
        while len(out) < size and i < n:
            c = data[i]
            i += 1
            if c & 0x80:
                k = c & 0x7F
                out += data[i:i + k]
                i += k
            else:
                out += data[i:i + 1] * c
                i += 1
    else:
        while len(out) < size and i + bpp < n + 1:
            c = data[i]
            px = data[i + 1:i + 1 + bpp]
            i += 1 + bpp
            out += px * (((c & 0x7F) + 1) if c & 0x80 else max(c, 1))
    if len(out) != size:
        raise ImageError("compressed frame: %d bytes instead of %d" % (len(out), size))
    return bytes(out)


def compress(raw, bpp):
    return MAGIC + struct.pack("<I", (len(raw) << 4) | bpp) + rle_encode(raw, bpp)


def decompress(body):
    meta = struct.unpack_from("<I", body, 4)[0]
    return rle_decode(body[8:], meta >> 4, meta & 0x0F), meta & 0x0F


# --- frames ---------------------------------------------------------------

class Frame(object):
    """One picture as stored in the file: format + raw bytes."""
    __slots__ = ("fmt", "width", "height", "raw")

    def __init__(self, fmt, width, height, raw):
        self.fmt, self.width, self.height, self.raw = fmt, width, height, raw

    def to_png(self):
        w, h = self.width, self.height
        if self.fmt == PAL8:
            t = self.raw[:1024]
            pal = [(t[4 * k + 2], t[4 * k + 1], t[4 * k], t[4 * k + 3]) for k in range(256)]
            return png.PNG(w, h, palette=pal, indices=self.raw[1024:1024 + w * h])
        if self.fmt == BGRA32:
            px = self.raw
            out = bytearray(len(px))
            out[0::4], out[1::4], out[2::4], out[3::4] = px[2::4], px[1::4], px[0::4], px[3::4]
            return png.PNG(w, h, rgba=bytes(out))
        if self.fmt in (RGB565, RGB565A):
            step = 2 if self.fmt == RGB565 else 3
            out = bytearray()
            for i in range(0, w * h * step, step):
                v = self.raw[i] | self.raw[i + 1] << 8
                r, g, b = (v >> 11) & 31, (v >> 5) & 63, v & 31
                out += bytes(((r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2),
                              255 if step == 2 else self.raw[i + 2]))
            return png.PNG(w, h, rgba=bytes(out))
        raise ImageError("unknown pixel format %d" % self.fmt)

    @classmethod
    def from_png(cls, img, fmt=None):
        """Indexed PNG -> palette frame, palette kept as it is (padded to 256);
        RGBA PNG -> palette frame if it has at most 256 colours, else 32 bit.
        fmt = BGRA32 forces 32 bit."""
        w, h = img.width, img.height
        if fmt == BGRA32:
            rgba = img.to_rgba()
            out = bytearray(len(rgba))
            out[0::4], out[1::4], out[2::4], out[3::4] = rgba[2::4], rgba[1::4], rgba[0::4], rgba[3::4]
            return cls(BGRA32, w, h, bytes(out))
        if img.indexed and len(img.palette) <= 256:
            pal = list(img.palette) + [(0, 0, 0, 0)] * (256 - len(img.palette))
            table = b"".join(bytes((b, g, r, a)) for r, g, b, a in pal)
            return cls(PAL8, w, h, table + bytes(img.indices))
        rgba = img.to_rgba()
        colours = {}
        idx = bytearray()
        for i in range(0, len(rgba), 4):
            c = rgba[i:i + 4]
            k = colours.get(c)
            if k is None:
                if len(colours) == 256:
                    break
                k = colours[c] = len(colours)
            idx.append(k)
        else:
            pal = sorted(colours, key=colours.get)
            table = b"".join(bytes((c[2], c[1], c[0], c[3])) for c in pal)
            return cls(PAL8, w, h, table + bytes(1024 - len(table)) + bytes(idx))
        return cls.from_png(img, BGRA32)


def frames_from_pngs(pngs):
    """PNG pictures of one image or list -> frames with one common format."""
    frames = [Frame.from_png(p) for p in pngs]
    if any(f.fmt == BGRA32 for f in frames) and not all(f.fmt == BGRA32 for f in frames):
        frames = [Frame.from_png(p, BGRA32) for p in pngs]
    return frames


def raw_size(fmt, w, h):
    n = w * h
    if fmt == PAL8:
        return 1024 + n
    return n * BYTES_PER_PIXEL.get(fmt, 4)


# --- blocks ---------------------------------------------------------------

class ImageBlock(object):
    """A single image (is_list False) or an image list."""

    def __init__(self, frames, is_list=False, compressed=True):
        self.frames = frames
        self.is_list = is_list
        self.compressed = compressed

    @property
    def width(self):
        return self.frames[0].width

    @property
    def height(self):
        return self.frames[0].height


def decode_block(data, is_list):
    fmt, w, h = data[0], struct.unpack_from("<H", data, 4)[0], struct.unpack_from("<H", data, 6)[0]
    size = raw_size(fmt, w, h)
    bpp_default = BYTES_PER_PIXEL.get(fmt, 4)
    if not is_list:
        compressed = data[1] == 4
        ln = struct.unpack_from("<I", data, 8)[0]
        body = data[12:12 + ln]
        if body[:4] == MAGIC:
            raw, _ = decompress(body)
            compressed = True
        else:
            raw = body
        return ImageBlock([Frame(fmt, w, h, raw)], False, compressed)
    n = data[1]
    compressed = data[2] == 4
    frames = []
    if compressed:
        lens = struct.unpack_from("<%dI" % n, data, 12)
        p = 12 + 4 * n
        for ln in lens:
            raw, _ = decompress(data[p:p + ln])
            frames.append(Frame(fmt, w, h, raw))
            p += ln
    else:
        p = 12
        for _ in range(n):
            frames.append(Frame(fmt, w, h, data[p:p + size]))
            p += size
    del bpp_default
    return ImageBlock(frames, True, compressed)


def encode_block(block):
    f0 = block.frames[0]
    fmt, w, h = f0.fmt, f0.width, f0.height
    for f in block.frames:
        if (f.fmt, f.width, f.height) != (fmt, w, h):
            raise ImageError("all the frames of a list need the same size and format")
    bpp = BYTES_PER_PIXEL.get(fmt, 4)
    if not block.is_list:
        body = compress(f0.raw, bpp) if block.compressed else f0.raw
        return struct.pack("<BBBBHHI", fmt, 4 if block.compressed else 0, 0, 0, w, h, len(body)) + body
    if block.compressed:
        bodies = [compress(f.raw, bpp) for f in block.frames]
        body = struct.pack("<%dI" % len(bodies), *[len(b) for b in bodies]) + b"".join(bodies)
    else:
        body = b"".join(f.raw for f in block.frames)
    return struct.pack("<BBBBHHI", fmt, len(block.frames), 4 if block.compressed else 0, 0,
                       w, h, len(body)) + body
