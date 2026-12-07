# Changelog

## 1.0.0-beta.3 — 07/12/2026
- Rows: *Space before* is now a transparent picture. Written as a group of its
  own (beta.2), it made the band draw a centred row from the left.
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
