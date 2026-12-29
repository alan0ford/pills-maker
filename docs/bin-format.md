# The watchface .bin of the Xiaomi Smart Band 10 and 11

What we know about the file, found by examining watchface files and testing
them on the band. There is no official specification. Each statement is
marked:

- **verified**: tested on the wrist with a file of ours;
- **official**: seen in Xiaomi watchfaces, not tested in a file of ours;
- **seems**: deduction, not tested.

All integers are little endian.

## 1. The container

```
header                 168 bytes
face headers           one per face
for each face:         its descriptor tables, then its data
```

### Header (168 bytes)

| offset | content |
|---|---|
| +0 | `5A A5 34 12`, the signature |
| +6, +22 | 1 with long face headers, 0 otherwise |
| +16 | u16 format: `0x0800` (every Band 10 file, and Band 11 files built for the 10) or `0x0903` (new Band 11 official files, protocol 1.9.4). **verified**: `0x0800` files work on the Band 11 |
| +24 | 0. Setting it to 2 makes the band refuse the file (**verified**) |
| +28 | u16 number of faces |
| +30 | u16 4 = plain face, 6 = the face has the settings (gear) menu. 6 is needed for styles, complications and the system graph (**verified**); with rows only, 6 shows an empty gear menu, so 4 (**verified**) |
| +32 | u32 offset of the preview of the first face |
| +40 | id, ASCII, zero padded |
| +104 | name, UTF-8, zero padded; `FF FF FF FF` = translated name, with the offset at +116 and the length at +120 of a name table (official files) |

Nothing in the file says which band it is for: the same official face for
the Band 10 and for the Band 11 differs only in id, lengths and offsets.

### Face headers

Size `8 + 8×S` (short) or `8 + 8×S + 72` (long), where S, the number of
sections, is 10 with format `0x0800` and 12 with format `0x0903`
(so 88/160 or 104/176 bytes).

| offset | content |
|---|---|
| +0 | u32: `0x80000000` in long headers, 0 in short ones |
| +4 | u32 offset of this face's preview image, 0 = none (AOD); `FFFFFFFF` = none too, seen in a third-party file (`arcade80s.bin`, 25/12/2026) |
| +8 + 8t | for section t: u16 count, u16 0, u32 offset of its descriptor table |
| +8 + 8S | long headers only: 68 bytes of name (style name), then u32 1 = AOD face |

Short headers have no AOD flag: the AOD is the last face. Faces with styles
are listed style, AOD, style...; the new Band 11 official faces have one AOD
per style.

The AOD face must not be empty (**verified** twice): with no elements in the
AOD, the Band 10 restarted every time it went to AOD (29/10/2026) and the
Band 11 took the file but never showed the face (29/11/2026). With hours and
minutes in the AOD both work. Pills Maker does not compile a project with
an empty AOD.

### Sections

The section number is also the type byte of its descriptors.

| t | content |
|---|---|
| 0 | elements: what is drawn, in order (later covers earlier, **verified**) |
| 1 | unknown, always empty |
| 2 | single images |
| 3 | image lists (digits, icons, animation frames) |
| 4 | animations |
| 5 | scripts in Lua and their files (empty in the official Band 10 files) |
| 6 | labels (translated texts of the complication menu) |
| 7 | widgets: data shown as digits, image lists, hands, arcs, bars, text |
| 8 | groups: one per complication slot, or the system graph |
| 9 | complication choices, jumps (touch to open an app), rows |
| 10, 11 | format `0x0903` only, empty so far |

A block of section 5 (read in a third-party Band 10 watchface, not tried on
the wrist): u24 length of the content, u8 length of the name, 16 zero bytes,
the name (`lua/main.lua`), the content. The program is plain text; its
pictures are LVGL 9 image files, not the image blocks described below. An
element of type 5 of the face points to the main script. Pills Maker does
not write scripts: it only warns that a `.bin` has them.

### Descriptors (16 bytes)

`+0` index (u24), `+3` type (u8), `+4` zero, `+8` u32 offset of the data,
`+12` u32 length.

References between blocks use **the index written in the descriptor**, which
is not always the position in the table: official files number images from
1, labels are numbered from 1 everywhere, and some official widget tables
have gaps.

### Layout

Any layout works as long as the offsets are right: official files put all
the tables first and share identical data between faces; the reference
compiler (and Pills Maker) writes, for each face: the tables in section
order, then elements, animations, widgets, groups, type-9 blocks, labels,
the preview, images, lists. Identical blocks of the same section of a face
are stored once. An empty section points where its table would be.

## 2. Images

```
+0  u8   pixel format: 0 = 32-bit BGRA, 16 = 256-colour palette,
         6 = RGB565 + alpha (24 bit), 3 = RGB565
+1  u8   single image: 4 = compressed       list: number of frames
+2  u8   list: 4 = compressed frames
+4  u16  width     +6 u16 height     +8 u32 length of the body
```

Raw frame: with a palette, 256 BGRA colours (1024 bytes) and then one index
per pixel; in 32 bit, 4 bytes per pixel.

A list has **one width and one height** for all its pictures, and at most
255 of them (one byte): every picture of a list must have the same size. A
narrower decimal point, for example, is not possible: it takes the width of
the digits (Today_wfc's point is 16×26 like its digits). Pills Maker refuses
a list with pictures of different sizes.

A compressed list starts with one u32 length per frame. A compressed frame:
`E0 21 A5 5A`, u32 `(raw length << 4) | bytes per pixel`, then RLE:

- 1 byte per pixel (palette, including the 1024 bytes of palette): control
  byte c; if `c & 0x80`, `c & 0x7F` literal bytes follow, otherwise the next
  byte is repeated c times;
- 2-4 bytes per pixel: `[count 1..127][pixel]`.

The reference compiler repeats runs of 3 or more equal bytes (at most 127),
puts the rest in literal packets of at most 127 bytes, and writes a single
byte left at the very end as a repetition of one; it uses the palette when
the picture has at most 256 colours, 32 bit otherwise (all frames of a list
the same). Pills Maker does the same: on 2839 frames it produces the same
bytes. Xiaomi's compiler compresses differently (same pixels).

## 3. Elements (16 bytes)

`+0` index (u24) of the block shown, `+3` its type (2 image, 4 animation,
7 widget, 8 group placeholder, 9 jump or row), `+4` x (i16), `+6` y (i16).

## 4. Animations (12 bytes)

`+0` list (3 bytes + `03`), `+6` u16 milliseconds per frame, `+8` u16
repetitions (0 = forever).

## 5. Widgets

Common head: `+0` the data code (2 bytes, e.g. `08 21` = steps), `+3` high
nibble = kind (1 digits, 2 image list, 3 hand, 4 arc, 5 bar), low nibble =
flags; `+4` 2 = hide when the temperature unit is not this one (**verified**).

A data code that the firmware does not know can make the band reboot in a
loop, curable only by a factory reset (**verified**, 27/10/2026): use only
codes seen in real watchfaces. See `pills/catalog/data.json`.

**Digits** (20 bytes): `+2` max digits, `+3` low bits: alignment (0 right,
1 left, 2 centre) and bit 2 = leading zeros; `+6` u16 1000 in official files
(0 works); `+8` list of 10 digits (11th = minus sign); `+13` spacing (i8);
`+14` u16 rotation in tenths of a degree; `+16` optional unit image.
x is the anchor of the alignment: left edge, centre or right edge
(**verified**).

Decimal point (distance `1821`, **verified on the wrist** with Today_wfc and
sample2_pills, 27/11/2026): a 12th image in the same list (0-9, minus,
point: the minus is needed as 11th even if the distance is never negative)
and `+2` max digits 20 or more; the point has the size of the digits (see
section 2). With fewer than 20 the band shows whole km
(562 m → "1", 28/08/2026). From Mi-Create issue #103 the tens of `+2` seem
to give the number of decimals (20 = one); for 30 and 40 the sources
disagree (Today uses 30 and, it seems, shows one). Only the distance is
known to use it.

**Hand rotation done by the compiler**: a hand has no start angle (with the
data at 0 it points as its picture is drawn), so project.json may carry
`rotate` (degrees): the compiler turns the PNG around the pivot, enlarges
the canvas and corrects position and pivot (**verified** 27/11/2026). The
value of one turn is one byte (≤ 255).

**Image list** (16 + 4n): `+8` list, `+12` u32 `0x200` (stress: `0x600`),
`+16` one i32 threshold per image: the last image whose threshold is not
above the value is shown.

**Hand** (32): `+6` u16 update interval ms, `+8` image, `+17` value of one
turn, `+20/+22` pivot relative to x,y, `+26` u16 angle of one turn (×10).

**Arc and bar** (40): `+8` fill texture, `+12` background (official),
`+16` flags (1), `+24/+25` minimum and maximum (one byte each, ≤ 255),
arc: `+28/+30` centre relative to x,y, `+32` start ×10, `+34` span ×10
(signed, 0 = 12 o'clock, clockwise, no wrapping), `+36` radius; bar:
`+28..+34` start and end points relative to x,y; `+38` width.

Both work inside complication choices, with a fixed minimum and maximum
(**verified**, Band 11, 29/11/2026: arcs of 180° and horizontal bars,
`steps_pct`, `calories_pct`, `heart_rate` 50-200, `battery`). The fill is
drawn where the element is in the list: a picture that comes later covers it.

**Arc and bar with ends taken from data** (52, **verified**): `+16` `0x0E`
flat ends or `0x0F` round ends, `+20` data code of the start, `+24` data
code of the end, `+40` indicator image (**required**: without it nothing is
drawn; a transparent one is enough), `+44` indicator radius.
On a vertical bar the band centres the indicator on the end of the fill along
the bar, but not across it: its left edge goes to the end of the fill minus half
the bar width (`+38`), as if it were as wide as the bar (two wrist photos,
04/12/2026; a horizontal bar is assumed alike, not seen). An indicator wider
than the bar sticks out on the right only: to centre it, make the bar (and its
pictures, with transparent margins) as wide as the indicator. With round ends
the fill goes half the bar width beyond the end point, past the indicator: use
flat ends (`0x0E`) when the indicator should sit on the top of the fill.

**Text** (48 + n bytes; official files of both bands: Band 10 120917353403 and
353510, Band 11 120917429585 and 429925). The band writes the data with the
font of its own menus (MiSans): no pictures. **Verified on the wrist** on the
Band 10, 09/12/2026 (test files TXT1-TXT5): colours, sizes 18 to 96, both
fonts, straight and along an arc, as an element of the face, in a row and in
a complication choice. The nibble at `+3` is 0.

| off | content |
|---|---|
| `+0..+7` | zero |
| `+8..+10` | colour B, G, R (`+11` = 0) |
| `+12` | size in px (u8) |
| `+13` | font: `0x43` misans (letters, digits, symbols, also Chinese, Japanese, Korean), `0x44` misansf (digits and symbols only: a letter is an empty box; thinner and a little taller at the same size) |
| `+14..+15` | `00 00`; `fc 03` with letter spacing −1 in the official editor (seems; not tried) |
| `+16` | flags: `0x08` always, `+0x01` centred, `+0x40` along an arc |
| `+20` | straight: u32 box, width in bits 8-17, height in bits 18-27, `0x3FF` = automatic (`00 ff ff 0f`); along an arc: u32 radius |
| `+24`, `+26` | arc: i16 start and i16 span, tenths of a degree (0 = 12 o'clock, clockwise); a negative span = the text upside down, going anticlockwise |
| `+28..+43` | zero |
| `+44` | u8 length of the format (UTF-8, at most 255), `+45` u8 number of data, `+46..+47` zero |
| then | the format, printf style (`%d`, `%02d`, `%%`, `%s` for text data such as `5E12`, fixed words; long and multi-byte strings work), then the data codes, 2 bytes each as written (`08 41`) |

Geometry (wrist, TXT4 and TXT5): the line of text is L = 4/3 of the size
high, the baseline one size below its top.
- Straight: x, y = top left of the line (automatic box); with a box and
  the centred flag the text is centred in it (official 429585: 85×39 at
  size 29). In a row the row places it like any other piece.
- Along an arc: x, y = top left of the square around the outer circle of
  the text: centre at (x + r + L, y + r + L); the line lies between r and
  r + L. Normal (positive span): letters standing outwards, baseline at
  r + size/3, clockwise. Reversed (negative span): upside down, baseline at
  r + size, anticlockwise (readable from outside on the bottom curve, as in
  353403). Not centred: the text starts at the start angle; centred: in the
  middle of start … start + span. A text shorter than the span is not
  stretched; ±359° works.

Pills Maker writes a Text for a number element with `band_font` (size 18,
as the official Band 10 faces); a centred straight text gets a box as wide
as the screen (or the corner of its complication) allows around x, one line
high. Data with decimals (distance, sleep: `%.1f` in the official Band 11
files) are not used yet.

## 6. Groups (type 8)

Complication slot: u32 number of choices, then one reference (`… 09`) per
choice; the first is the one selected by default.

In format `0x0903` (official Band 11 files, **official**) the slot block is
different: u16 number of choices, u16 `2`, the references, then u32 `4` and
u32 slot id as an ASCII digit (`0x31` "1", `0x32` "2"); seen in all five
official `0x0903` files. The system graph block is the same in both formats.

In both formats, the placeholder element
(type 8, index = group) sits at the top-left corner of the slot; the
positions inside the choices are relative to it, **unsigned**: an element
above or left of the corner disappears (**verified**).

**Complication in the AOD.** In three of the four official `0x0903` files with
complications and an AOD (120917425786, 120917429585, 120917429925) the AOD
has slots of its own, tied to those of the face by the slot id. In `0x0800`
there is no id and no official file has a slot in the AOD, yet it works:
**verified** on the Band 11 (29/12/2026, both formats), the AOD shows the
choice picked for the face. In that test the repeated slot was the first
group both on the face and in the AOD, with the same choices in the same
order; how the band pairs them in `0x0800` is not known, so Pills Maker
always writes that shape. Not tried: Band 10, faces with styles.

System graph (steps / heart-rate histogram drawn by the band): 12 bytes
`00 00 30 00 92 0C 00 00 00 00 00 00` (**verified**). Together with a
complication it works in a file of ours too (**verified**, sample2_pills,
Band 11, 27/11/2026; official `0x0800` files 120917362043, 120917417593);
together with styles it is only **official** (120917353510).

## 7. Type 9 blocks

**Choice** (starts with `FF FF FF FF`): `+4` label (… `06`), `+36` preview
image for the gear screen, `+40` u16 number of elements, `+42` u16 app to
open (`0x0004` = none), `+44` per element: x u16, y u16, index u24, type
u8; then the frame image; then, if the app is not `0x0004`, the touch area
height and width (u16 each, height first: 120917347681 has `w="198" h="126"`
in its manifest and 126, 198 here; Pills Maker wrote them the other way round
up to 1.1.0). The frame image (`editBox` in the manifest) is as large as the
preview in the official Band 10 files (about 63 % of the slot), as the whole
slot in most Band 11 ones: it seems to be the area to touch in the gear menu.
As large as the slot, a small slot is easy to pick (**verified**, Band 11,
29/12/2026). Apps tested on the wrist (Band 11, 26/11/2026):
`0x1137` activity and `0x1057` heart rate open their app, `0x1004` (seen in
official files, battery) opens nothing (confirmed on 29/11/2026). A slot
with four choices works (**verified**, Band 11, 29/11/2026). A hand inside a choice works, also
with a turn other than 360° (**verified**). The list with statuses is in
`pills/catalog/apps.json`.

**Jump** (52 bytes): `+0` name (36 bytes), `+36` image, `+40` 4-byte code of
the app, `+48` image. The weather jump `030B1F02` opens the weather app
(**verified**, Band 11, 27/11/2026); alarm `010C8F02`, countdown `010C6F02`,
steps `03023F01` and calendar `010C5F04` open their app (**verified**, Band 10
and Band 11, 29/11/2026); the other codes come from the list of the Band 10
Maker (`pills/catalog/apps.json`).

**Format `0x0903`** (**official**, 709 choices and 220 rows in the five
official files): every element of a choice and every child of a row takes
12 bytes instead of 8 (the 8 bytes described here, then a u32, always 0).
Some new Band 11 blocks with other layouts are not decoded yet.

**Row** (44 + 8n + 8): `+0` name (40 bytes), `+40` u16 children, `+42` u16
app on touch (`0x5000` none), `+44` per child `[u32 0][index u24][type]`
(7 widget, 2 image, 9 nested row, always with a lower index), then u16
height, u16 width, u32 flags. The band places the children one after the
other while drawing (**verified**).

**Digits in a row** are aligned left in every official file (and in every
row of ours that works). Aligned right, the band drew a centred row about
24 px to the left of where the editor shows it (Band 11, 07/12/2026): it seems
to anchor the digits to their place in the row and draw them leftwards.
Pills Maker always writes the digits of a row aligned left.

**Space before a child.** The official files (e.g. 120917346949, also in
centred rows) and the Band 10 Maker put a nested row of its own before the
child: app `0x5000`, flags `0x001` (column), width = the space, one 4×4
transparent image inside (**verified** with the Band 10 Maker, 31/10/2026).
Pills Maker writes *Space before* as a plain transparent image instead, n px
long along the row and 4 px across, placed like any other child; the gap of
the row comes before and after it.

The app of a row must be a `0x5xxx` code (`0x5000` none, `0x5133` activity,
`0x5053` heart rate, `0x5213` weather, all four **verified**): with `0x11F3`, a code that Band 11
official files use on other blocks, every child of the row was drawn at the
start of the row, overlapped (**verified**, Band 11, both formats). It seems
that the `0x1xxx` codes belong to Band 11 blocks whose children have a
position of their own.

**Format `0x0903` on the wrist** (Band 11, 26/11/2026): complications work;
an animation was not shown and the band restarted once with a complication
choice selected. No official `0x0903` file has animations. Pills Maker
therefore writes `0x0800` for new projects.

## 8. Labels (type 6)

u32 mask of the languages present, u32 0, one u32 length per language, then
the UTF-8 texts. Bit order: en zh zh_TW ja es fr de ru pt_BR pt it ko tr nl
th sv da vi nb pl fi id el ro cs uk hu sk zh_HK he ar.

## 9. File size

The official files we have (`resource.bin`, measured on 07/12/2026): Band 10,
32 files from 110 KB to 4008 KB (the largest is 120917349043); Band 11, 5
files from 280 KB to 6864 KB (120917429585). Whether the band takes a larger
file is not known: Pills Maker warns above these sizes.
