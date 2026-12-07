# Pills Maker — user manual

*Italiano: [manuale.md](manuale.md)*

Pills Maker makes watchfaces for the **Xiaomi Smart Band 10 and 11** and
compiles them into the `.bin` file the band installs. This is a beta: read
the [disclaimer](#disclaimer) first.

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
  list on the face to make an element.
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
| Number | a data value in digits | X,Y = alignment anchor; *Digits* must be enough for the data; angle with the mouse wheel; *0-9 from a prefix…*, *mirror copy*, *put in line* |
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

Command line: `python -m pills info|extract|compile|compare` (`--lang it`).

## 9. Example

`examples/sample_pills`: a complete watchface (digits, weather, date row,
animation, distance with decimal point, graph, complication with hands,
touch areas, AOD). Open it and compile it to see how it is made.

## Disclaimer

Pills Maker is a hobby project, **in beta**, not affiliated with or endorsed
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
