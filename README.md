# Pills Maker

Watchface editor and compiler for the **Xiaomi Smart Band 10 and 11**.
It builds your own watchfaces and compiles them into the `.bin` files that
the band installs.

*Italiano più sotto.*

> **Version 1.2.0.** Watchfaces made with it (format `0x0800`) are
> tested on the Band 10 and 11. Read the [disclaimer](#disclaimer) before
> installing anything on your band.

![The editor with a watchface open](docs/images/editor.png)

## Starting

You need Python 3.7 or later, nothing else. Double-click `Pills_Maker.bat`
(Windows) or run `sh pills_maker.sh` (Linux, macOS): a small local server
starts and the editor opens in the browser. Close the server window to stop
it.

- **Manual**: [docs/manual.md](docs/manual.md) (italiano:
  [docs/manuale.md](docs/manuale.md)), also from the **?** button of the
  editor
- **Example**: `examples/sample_pills`, a complete watchface to open and study
- **Changes**: [CHANGELOG.md](CHANGELOG.md)

## What it does

- a graphic editor: a **project** is a folder with `project.json` and the
  PNG pictures (a list of pictures, such as the digits 0-9, is a sub-folder);
- makes the pictures of digits and words from a font file (TTF/OTF), all
  of one size and on one baseline, with a guide to the sizes that work on
  the band;
- makes the outline version of digits and pictures for the always-on display;
- or lets the band write a number with its own font (MiSans), straight or
  along the curves of the screen;
- compiles a project into a `.bin`;
- tells what any watchface `.bin` contains, extracts its pictures and
  warns if it has scripts;
- compares two `.bin` files.

Pills Maker does not install the `.bin` on the band: for that there is
[PillsTransfer](https://github.com/alan0ford/PillsTransfer), an Android app.

Pills Maker does not turn a `.bin` back into a project: it is meant for
making your own watchfaces. Please respect the work of other authors.

```
python -m pills info face.bin
python -m pills extract face.bin [folder]
python -m pills compile MyFace [MyFace.bin]
python -m pills compare a.bin b.bin
```

## Screenshots

The watchface in the pictures is *Rotate2*, made with Pills Maker. Click a
picture to enlarge it.

**Complications.** A complication is a box whose content is picked on the
band, from the gear menu. Here one of its choices, the steps, is being
edited: the rest of the face stays below, dimmed.

![Editing a choice of a complication](docs/images/complication.png)

**Always-on display.** The AOD is a face of its own, with fewer elements. It
can repeat a complication of the main face: here the weekday, in the
language picked on the band.

![The always-on display](docs/images/aod.png)

**Digits from a font.** The **Aa** button makes the pictures of digits and
words from a TTF or OTF file, tries them in the pill and tells whether their
size suits the band.

![Making the digits from a font file](docs/images/digits-from-a-font.png)

## How it was made

Everything is written from our own description of the file format
(`docs/bin-format.md`), built by examining watchface files and testing on
the band. No code from other programs is included.

Data sources are listed in `pills/catalog/data.json` with their status
(tested on the wrist, seen in official watchfaces, untested). **A data
code the band does not know can make it reboot in a loop**; the compiler
refuses codes that are not in the catalogue.

## Translating

The interface texts are in `lang/`: one plain text file per language. Copy
`lang/en.txt` to `lang/xx.txt` and translate what follows each `=`.

## Disclaimer

Pills Maker is a hobby project. It is not affiliated with,
endorsed or supported by Xiaomi. Xiaomi and Smart Band are trademarks of
their owners. The file format was worked out by examining watchfaces and
testing on real bands: it may be incomplete or wrong.

**Use it entirely at your own risk.** A faulty watchface can make the band
reboot in a loop, stop working (*brick*) or need a factory reset, with loss
of its data. Installing unofficial watchfaces may void the warranty. The
software is provided "as is", without warranty of any kind, express or
implied; in no event shall the authors be liable for any damage to devices,
data or anything else arising from its use (GPL-3.0, sections 15 and 16).
You are responsible for the watchfaces you make and share: do not publish
pictures, fonts or logos of others without permission.

## Licence

GNU General Public License v3.0 or later: see `LICENSE`.

---

## In italiano

Editor e compilatore di quadranti per **Xiaomi Smart Band 10 e 11**: si
costruisce il quadrante nell'editor e lo si compila nel `.bin` che la band
installa. **Versione 1.2.0.**

- Serve solo Python 3.7 o più recente; si avvia con un doppio clic su
  `Pills_Maker.bat` (Linux, macOS: `sh pills_maker.sh`).
- Manuale: [docs/manuale.md](docs/manuale.md), anche dal pulsante **?**
  dell'editor. Esempio:
  `examples/sample_pills`. Novità: [CHANGELOG.md](CHANGELOG.md).
- Un progetto è una cartella con `project.json` e i PNG; una lista di
  immagini è una sottocartella.
- Crea le immagini di cifre e scritte da un file di carattere (TTF/OTF),
  tutte della stessa misura e sulla stessa linea di base, con una guida alle
  misure adatte alla band (pulsante **Aa**).
- Oppure fa scrivere un numero alla band col suo carattere (MiSans), dritto
  o lungo le curve dello schermo (*Font della band* nell'elemento Cifre).
- Per installare il `.bin` sulla band c'è
  [PillsTransfer](https://github.com/alan0ford/PillsTransfer), un'app Android.
- Di un `.bin` qualsiasi Pills Maker dice cosa contiene e ne estrae le
  immagini, ma non lo ritrasforma in un progetto: serve per fare quadranti
  propri, nel rispetto del lavoro degli altri autori.
- L'interfaccia è in italiano e in inglese; per un'altra lingua basta
  copiare `lang/en.txt` e tradurlo.

### Avvertenze

Pills Maker è un progetto amatoriale, non affiliato,
approvato né supportato da Xiaomi. Il formato dei file è stato ricostruito
esaminando quadranti e provando su band reali: può essere incompleto o
sbagliato.

**Lo usi interamente a tuo rischio.** Un quadrante difettoso può far
riavviare la band di continuo, bloccarla (*brick*) o richiedere un
ripristino di fabbrica con perdita dei dati. Installare quadranti non
ufficiali può far decadere la garanzia. Il software è fornito "così com'è",
senza garanzie di alcun tipo, esplicite o implicite; gli autori non sono in
alcun caso responsabili di danni a dispositivi, dati o altro derivanti dal
suo uso (GPL-3.0, sezioni 15 e 16). Sei responsabile dei quadranti che crei
e condividi: non pubblicare immagini, caratteri o loghi altrui senza
permesso.

Licenza: GNU GPL v3.0 o successiva (`LICENSE`).
