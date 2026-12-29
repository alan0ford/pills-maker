# Pills Maker — user manual

*Italiano: [manuale.md](manuale.md)*

Pills Maker makes watchfaces for the **Xiaomi Smart Band 10 and 11** and
compiles them into the `.bin` file the band installs. Read the
[disclaimer](#disclaimer) first.

## 1. Starting

- You need **Python 3.7 or later** (on Windows, tick *Add python.exe to PATH*
  when installing). Nothing else.
- Double-click `Pills_Maker.bat` (Linux/macOS: `sh pills_maker.sh`). A server
  window opens, and the editor in your browser (http://127.0.0.1:8770/).
- To quit, close the server window. More tabs = more watchfaces open at once.
- Language: menu at the bottom right.

## 2. The project

A project is a folder:

```
MyFace/
  project.json        the watchface (written by the editor)
  images/
    background.png    a single picture
    digits_hours/     a LIST = a sub-folder of PNG files
      0.png … 9.png
```

List rules:
- **name order**: upper and lower case alike, numbers by value
  (`2.png` before `10.png`);
- **all pictures of one size** (in the .bin a list has a single size): use
  transparent borders;
- at most 255 pictures;
- **digits**: 0-9, then the minus sign (11th, needed for temperatures), then
  the decimal point (12th, distance only). Safe names: `0…9`, `minus`, `point`.

PNG: any kind (also interlaced or 16-bit). The screen is 212×520 with
rounded ends.

## 3. The editor

- **Top**: Open, New, .bin file…, Save, Compile, Folder; undo and redo; the
  faces (styles and AOD); zoom, grid, screen edges, guides, real time; at the
  right end **?** opens this manual (also offline).
- **Left**: *Elements* (top of the list = drawn on top) and the project's
  *Pictures*. Drop a PNG from the disk on Pictures to add it, a picture or a
  list on the face to make an element. **Aa** makes digits and words from a
  font file ([§10](#10-digits-from-a-font)); the button next to it makes the
  outline for the AOD ([§5](#5-styles-aod-complications)).
- **Centre**: the face. Drag elements (magnets on the edges; Alt = free).
  Arrows: one grid step; Shift 1 px; Ctrl 10 px.
- **Right**: properties of the selected element; with nothing selected, the
  watchface (styles, complications, **Checks**).
- **Bottom**: Messages, Test values (sliders for the data), live, arcs full,
  "over the face" (notification dot, do-not-disturb moon).
- Keys: Ctrl+S save, Ctrl+Z/Y, Ctrl+C/X/V (also between watchfaces, the
  pictures are copied), Ctrl+D duplicate, Del, Ctrl+A, F5 reloads the
  pictures from the disk, Ctrl+F5 reopens the project, Esc.

## 4. Elements

| Element | What it does | Good to know |
|---|---|---|
| Image | a still PNG | the *Opens* menu turns it into a touch area |
| Number | a data value in digits | X,Y = alignment anchor; *Digits* must be enough for the data; angle with the mouse wheel; *0-9 from a prefix…*, *mirror copy*, *put in line*; with *Band font* the band writes it with its own font ([§11](#11-band-font)) |
| Image list | one picture chosen by the value | *From value*: the value each picture starts at (*From file names*: `07.png` → 7) |
| Hand | turns with the data | centre of rotation, scale start and end (value, angle; 0° = 12 o'clock, clockwise): the compiler turns the PNG; one turn is worth at most 255 |
| Arc, Bar | fill with the data | min/max ≤ 255, or *Ends from data* (needs the indicator); the background goes **before** the arc |
| Animation | a list in sequence | ms per frame, repetitions (0 = forever) |
| Touch area | opens an app | not in the AOD, not in complications |
| Row | lines up numbers and pictures (date, temperature…) | touch app `0x5…` only; *Space before* on a piece: empty px before it; digits in a row are always aligned left |
| Complication | a box the user picks from the gear menu | see below |
| Steps/heart graph | histogram drawn by the band | one per face |

**Distance with a decimal point**: 12 pictures in the list and *Digits* ≥ 20
(e.g. 30).

## 5. Styles, AOD, complications

- **Style** = a whole watchface picked from the gear menu (*+ style*).
- **AOD** = always-on display: **never empty** (at least hours and minutes),
  no touch. With an empty AOD the compiler stops.
  - **Outline for the AOD**: select a list in the *Pictures* and press the
    button next to **Aa**. It makes `<name>_aod`, the same shapes with only
    their edge lit (you choose the thickness): same size and same place, so
    in the AOD just use the new list at the same X,Y. The PNGs need a
    transparent background. With digits made of separate dots it empties
    each dot, not the whole digit.
  - **Complication in the AOD**: in the AOD, *+ Complication A (from the
    face)* repeats that complication, and the band shows in the AOD the
    choice made in the gear menu (e.g. the language of the weekday). In the
    AOD only pictures and positions can be changed; names, order and number
    of the choices follow the face. Tested on the Band 11, not yet on the
    Band 10; for now not together with styles.
- **Complication**: a corner (its Position) and several choices. Double-click
  the box or *edit* to enter a choice. Each choice has an it/en name and
  *Touch opens*.
  - No element may start above or left of the corner. For arcs and hands
    their X,Y counts, not the drawing (blue/red dot with the guides on). The
    button *Move the corner to x, y* fixes it.
  - Menu previews and frame are made when saving (*Previews on save* on).

## 6. Data and apps

Use **only the data in the catalogue** (`pills/catalog/data.json`): an
unknown code can make the band reboot in a loop, so the compiler refuses it.
In the menus: no note = tested on the wrist; *official* = seen in Xiaomi
watchfaces; *untested*. Touch apps are in `pills/catalog/apps.json`, with
the same status.

## 7. Checks and compiling

- **Checks** (watchface panel) report missing pictures, lists of different
  sizes, untested data, elements outside the corner, empty AOD, too few
  digits, covered fills…
- **Compile** saves and writes `ProjectName.bin` next to the folder. Errors
  say where they are (face › element › piece) and what to do.
- **Size**: if the .bin is larger than the largest official watchface (Band
  10: 4008 KB; Band 11: 6864 KB), Compile says so: beyond that it is not known
  whether the band installs it.
- Pills Maker does **not install** the .bin: to send it to the band use
  [PillsTransfer](https://github.com/alan0ford/PillsTransfer) and try it on
  the wrist.
- Give every watchface its own **Id** (watchface panel): the band seems to
  tell watchfaces apart by it.

## 8. .bin file…

For any .bin it tells what it contains and **extracts the pictures**
(folder `<name>_images`, a sub-folder per face, each list ready to be copied
into `images/`). It does not turn it into a project: Pills Maker is for
making your own watchfaces. Respect the work of other authors.

If the .bin contains **scripts** (programs in Lua that run on the band), a
warning says so, before the extraction too. Pills Maker does not check what
they do and does not extract them: install such a watchface only if you
trust its author. Watchfaces made with Pills Maker never contain scripts.

Command line: `python -m pills info|extract|compile|compare` (`--lang it`).

## 9. Example

`examples/sample_pills`: a complete watchface (digits, weather, date row,
animation, distance with decimal point, graph, complication with hands,
touch areas, AOD). Open it and compile it to see how it is made.

## 10. Digits from a font

The **Aa** button of the *Pictures* opens, in a tab of its own, a tool that
draws the digits with a font file (TTF or OTF) and saves them into `images/`
of the open project; the editor shows them at once.

- **Font**: *Choose…* or drag the file onto the page; *recent…* remembers
  them. The tool shows the licence written in the file: for a watchface you
  publish, use fonts with a free licence (for example the SIL Open Font
  License, as those of Google Fonts). In variable fonts you choose the
  style, the weight and the width.
- **Look**: *Digit height* in px on the band (the tallest digit, without
  outline and glow; the font size follows), colour (also without fill,
  outline only), outline, glow, spacing (0 = that of the font; the Digits
  element has its own too), decimal sign.
- **What to make**:
  - *Digits*: the list `images/<name>/` with `0.png … 9.png`, `minus.png`,
    `point.png` (10, 11 or 12 pictures);
  - *Single words*, separated by commas (°, %, km, kcal, hPa, :…):
    `images/<name>_<word>.png`, each as wide as needed, with a size in % of
    the digits;
  - *List of words*, for example the days (*Days* fills it starting from
    Sunday, because for the band 0 = Sunday): `images/<name>_<list>/00.png …`,
    all of one size.

  Everything made together has **one height and one baseline**: in a row, or
  as the unit of a Digits element, the pieces line up. If the pictures are
  already there, *Make the pictures* asks whether to replace them.
- **Try in the pill**: a sample text made of the pictures (`|` starts a new
  line), at 1×, 2×, 3× or at **real size**. The real size needs a
  *Calibrate…* (once per screen): you stretch a bar until it is 5 cm on a
  ruler. The screen of the band is about 40.5 × 16.5 mm (1.72", 212×520): on
  a monitor the detail is lower, the size is right.
- **Guide to the sizes**: choose what the digits are for (hours and minutes
  on one or two lines, data, distance, words). The notes compare the sizes
  with the digits of the 37 official watchfaces (hours and minutes never
  below 23 px; for the other data the smallest is 10 px, usually 20-26 px),
  tell whether the digits fit in 212 px and up to which height, whether the
  sample goes out of the pill, and warn about thin strokes, dark colours on
  black (WCAG contrast), pictures with more than 256 colours (heavier in the
  .bin) and characters the font does not have.

## 11. Band font

In the **Number** element the tick **Band font** makes the band write the
number with the font of its own menus (MiSans): no pictures, and small but
sharp text even where there is no room, for example along the curves of
the pill.

- **Font**: *misans* (letters, digits, symbols) or *misansf* (digits and
  symbols only, thinner: instead of a letter the band draws an empty box).
  Size 18 px as the official Band 10 faces (the line of text is 24 px
  high): it does not change.
- **Colour**, **Text before** and **Text after** (e.g. `%`, ` min`,
  ` bpm`: spaces count too), **Leading zeros** with the *Digits* (e.g.
  `07`).
- **Straight**: X,Y is the start of the line of text, at its top (with
  *centre*, its middle); the base of the digits is 18 px lower. In a row
  the text is always straight and the row puts it in line.
- **Along an arc**: the text follows a circle.
  - *Centre of the circle* and *Radius*; *top curve* and *bottom curve* put
    the centre on the centre of the curves of the pill (106, 106 and
    106, 414); *From the edge* tells how many px there are between the edge
    of the screen and the outside of the line of text.
  - *Angle*: 0 = 12 o'clock, positive clockwise (3 o'clock = 90, 6 o'clock
    = 180, 9 o'clock = 270 or −90); the text can be *centred on the angle*
    or go *from the angle on*. *Span*: the stretch of arc it may use; it
    only has to hold the text.
  - *Reversed*: for the bottom curve; the text reads from outside and goes
    anticlockwise, as in the official faces.
  - X,Y is the top left corner of the square around the outer circle of the
    text: inside a complication this is what must be right of and below the
    corner. Dragging the text moves the circle.
  - *Mirror copy*: the circle mirrored, the text at the opposite angle (for
    example the battery on the right and the active minutes on the left).
- **Preview**: with MiSans if it is installed on the computer (it is free,
  from hyperos.mi.com/font), else with a similar font; the band draws the
  real thing. The guides show the circle and the stretch of arc.
- Tried on the wrist on the Band 10 (09/12/2026); not yet on the Band 11.
  No data with decimals for now (distance, sleep duration).

## Disclaimer

Pills Maker is a hobby project, not affiliated with or endorsed
by Xiaomi. The file format was worked out by examining watchfaces and
testing on the band: it may contain mistakes.

**Use it at your own risk.** A faulty watchface can make the band reboot in a
loop, make it unusable (*brick*) or need a factory reset, losing its data.
Installing unofficial watchfaces may not be covered by the warranty. The
software is provided "as is", without warranty of any kind; the authors are
not liable for any damage to devices, data or anything else arising from
its use (see also the GPL-3.0 licence, sections 15 and 16). Respect
copyright and trademarks: do not publish watchfaces with other people's
pictures, fonts or logos without permission.
