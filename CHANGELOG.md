# Changelog

## 1.2.0 — 29/12/2026
- **Complications in the AOD**: the always-on display can repeat a
  complication of the face and follows the choice made in the gear menu (for
  example the language of the weekday). In the AOD press *+ Complication A
  (from the face)*, then change its pictures and positions at will. Choices
  added, moved or removed on the face change in the AOD too. Tested on the
  wrist on the Band 11, not yet on the Band 10; for now only with a watchface
  without styles.
- **Complications are easier to pick in the gear menu**: their frame is now as
  large as the box, and is made again when the box changes size (it kept the
  size it had the first time). A frame drawn by hand is kept. Tested on the
  Band 11.
- Fixed: the touch area that opens the app of a choice was written with width
  and height swapped (it seems to be why long boxes answered only in a part).
- Fixed: hands made in the editor are updated every second (the interval was
  left at 0).
- A list whose pictures and values ("From value") differ in number gets a
  warning, in the editor and when compiling.
- The preview of the AOD, not needed, no longer stops the compiler when its
  file is gone.
- The area outside the screen is easier to see over a black background.
- Sleep duration and standing % are now marked as tested on the wrist.

To get the two fixes in a watchface made with an earlier version, open it,
save it and compile it again.

## 1.1.0 — 25/12/2026
- **Outline for the AOD** (button next to **Aa** in the Pictures): from a
  list of digits, or any pictures with a transparent background, it makes the
  same shapes with only their edge lit, same size and same place, into a new
  list `<name>_aod`. The thickness is chosen on a preview, which also says
  how many pixels stay lit. The originals are not touched.
- **File .bin…** opens files that mark a face without a preview with
  `FFFFFFFF` instead of 0 (it stopped with an error). A damaged file now
  gives a clear message. The AOD is recognised also in files with short face
  headers.
- **File .bin…** warns when a `.bin` contains **scripts** (programs in Lua
  that run on the band), as soon as the file is chosen and again after the
  extraction; also in `pills info` and `pills extract`. Pills Maker does not
  check what they do, does not extract them and never writes any.

## 1.0.0 — 10/12/2026
The first stable version: everything of the betas below, plus:
- **Band font** in the Number element: a tick, and the band writes the
  number with the font of its own menus (MiSans) instead of pictures. Font
  misans (letters, digits, symbols) or misansf (digits and symbols only),
  colour, text before and after (`%`, ` min`…), leading zeros; size 18 as
  the official Band 10 faces. Straight (left or centred) or **along an
  arc**: centre and radius of the circle (buttons for the two curves of the
  pill, distance from the edge of the screen), angle, span, reversed for
  the bottom curve, centred or from the angle on. On the face, in a row and
  in a complication. The block was verified on the wrist on the Band 10
  (tests of 09/12/2026): with the same settings the compiler writes the
  same bytes as those tests. Not tried yet on the Band 11.
- The preview uses MiSans if it is installed on the computer (free from
  Xiaomi), else a similar font; the guides show the circle of a text along
  an arc. Mirror copy works for these texts too.
- Not yet with the band font: data with decimals (distance, sleep duration).

## 1.0.0-beta.5 — 08/12/2026
- **Digits from a font** (the **Aa** button of the Pictures, in a tab of its
  own): from a TTF or OTF file it makes the digits list (0-9, minus, decimal
  comma or point), single words (units, the colon…) and a list of words (the
  days of the week…), all of one height and on one baseline, into `images/`
  of the project; the editor reads them at once. Height of the digits in px,
  colour, outline, glow, spacing, weight and width of variable fonts; the
  licence written in the font file is shown.
- A guide to the sizes: comparison with the digits of the 37 official
  watchfaces, whether the time fits on one or two lines and how tall the
  digits can be, the sample in the pill (out of the screen in red), thin
  strokes, contrast on black, pictures over 256 colours, missing characters.
- The pill at real size, after a calibration of the screen with a ruler.

## 1.0.0-beta.4 — 07/12/2026
- Rows: the digits of a row are always written aligned left, as in the
  official files and as the editor draws them. Aligned right, the band drew
  a centred row about 24 px to the left. This, not the way *Space before* is
  written, was the cause of the shifted row of beta.2.
- Preview of the face: now really black inside the pill. The change in
  beta.3 did not work: drawing the face cleared the black first.

## 1.0.0-beta.3 — 07/12/2026
- Rows: *Space before* is now a transparent picture (in beta.2 it was a group
  of its own, as in the official files).
- The preview of the face is black inside the pill, with transparent corners,
  as the official ones (it was transparent).

## 1.0.0-beta.2 — 07/12/2026
- **?** button: opens the manual in a new tab, read from the disk by Pills
  Maker (works offline).
- Rows: *Space before* on every piece, empty pixels before it (written as the
  official files do: a group of its own).
- Compiler: a warning when the `.bin` is larger than the largest official
  watchface (Band 10: 4008 KB; Band 11: 6864 KB).
- Preview: the indicator of a bar is placed like the band does: centred on the
  end of the fill along the bar, edge on the edge of the bar across it (no
  longer centred both ways).
- Docs: PillsTransfer to install the `.bin`; on Linux and macOS start with
  `sh pills_maker.sh`.

## 1.0.0-beta.1 — 29/11/2026
First public beta.
- User manual in English and Italian (`docs/manual.md`, `docs/manuale.md`).
- Example watchface `examples/sample_pills` (all pictures original).
- Disclaimer in the README and in the manual.

## 0.3.1 — 29/11/2026
- Complications: marks on the start of arcs and hands, button "Move the
  corner to x, y"; clearer messages for elements outside the corner.
- An empty AOD stops the compiler (the band does not show such a face).
- New checks: picture covering a bar or arc, too few digits for the data,
  missing complication previews; the frame of the choices is made again on
  save.
- Catalogue: steps %, calories %, next alarm and four touch apps tested on
  the wrist.

## 0.3.0 — 28/11/2026
- ".bin file…" only tells what a .bin contains and extracts its pictures; a
  .bin is no longer turned into a project (`extract` replaces `decompile`).
- Compiler refuses data codes not in the catalogue and lists with pictures
  of different sizes, with clear messages; reads interlaced and 16-bit PNGs.
- One "natural" order of list pictures in editor and compiler.
- Test bench without decompiling (`tests/new_project.py`, `regression.py`).
- Language menu moved to the bottom bar; server messages translated.

## 0.2.0 — 24-27/11/2026
- Graphic editor: every element type, styles, AOD, complications, rows,
  hands on a scale (the compiler turns the picture), magnets, copy and paste
  between watchfaces, test values, checks, previews on save.

## 0.1.0 — 23/11/2026
- Compiler and `.bin` reader written from scratch in Python (standard
  library only), from our own description of the format.
