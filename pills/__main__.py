"""Command line: python -m pills ..."""

import os
import sys

from . import __version__, compare, container, extract, project
from .i18n import set_language, tr


def _out(text):
    sys.stdout.write(text + "\n")


def main(argv):
    if "--lang" in argv:
        i = argv.index("--lang")
        set_language(argv[i + 1])
        del argv[i:i + 2]
    if not argv:
        _out(tr("cli.usage", __version__))
        return 1
    cmd, args = argv[0], argv[1:]
    try:
        if cmd == "info" and len(args) == 1:
            d = open(args[0], "rb").read()
            c = container.read(d)
            name = c.name_raw.split(b"\0")[0].decode("utf-8", "replace")
            if c.name_table is not None:
                name = tr("cli.info.translated")
            fmt = "%04X" % int.from_bytes(bytes(c.header[16:18]), "little")
            _out(tr("cli.info.title", name, c.wf_id, len(d), fmt))
            for i, (f, aod) in enumerate(zip(c.faces, extract.aod_faces(c))):
                s = f.sections
                _out("  " + tr("cli.info.face", i + 1, " " + tr("cli.info.aod") if aod else "",
                                len(s[0]), len(s[2]), len(s[3]), len(s[7])))
            _out("  " + tr("cli.info.gear", tr("cli.yes") if c.gear == 6 else tr("cli.no")))
            if extract.script_warning(c):
                _out(tr("cli.warning", extract.script_warning(c)))
            return 0
        if cmd == "extract" and len(args) in (1, 2):
            # the pictures only: a .bin is never turned back into a project
            c = container.read(open(args[0], "rb").read())
            dest = args[1] if len(args) == 2 else os.path.splitext(args[0])[0] + "_images"
            r = extract.extract(c, dest)
            for w in r["warnings"]:
                _out(tr("cli.warning", w))
            _out(tr("cli.extracted", r["images"], r["lists"], r["frames"], r["faces"], r["folder"]))
            return 0
        if cmd == "compile" and len(args) in (1, 2):
            folder = args[0]
            dest = args[1] if len(args) == 2 else folder.rstrip("/\\") + ".bin"
            c, warnings = project.compile_project(folder)
            for w in warnings:
                _out(tr("cli.warning", w))
            data = container.write(c)
            with open(dest, "wb") as f:
                f.write(data)
            _out(tr("cli.written", dest, len(data)))
            return 0
        if cmd == "compare" and len(args) == 2:
            a, b = [open(p, "rb").read() for p in args]
            if a == b:
                _out(tr("cli.identical"))
                return 0
            ca, cb = container.read(a), container.read(b)
            if compare.equivalent(ca, cb):
                _out(tr("cli.equivalent"))
                return 0
            _out(tr("cli.different"))
            for line in compare.differences(compare.resolve(ca), compare.resolve(cb)):
                _out("  " + line)
            return 2
    except (OSError, IOError) as e:
        _out(tr("cli.not_found", e))
        return 2
    except container.BinError as e:
        _out(tr("cli.bin_error", e))
        return 2
    except project.ProjectError as e:
        _out(tr("cli.project_error", e))
        return 2
    _out(tr("cli.usage", __version__))
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
