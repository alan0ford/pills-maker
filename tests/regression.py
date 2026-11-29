"""Test bench: a project compiled again must give the .bin it gave before.

    python tests/regression.py FOLDER ...

FOLDER holds reference pairs: a project folder NAME/ (with project.json)
and NAME.bin next to it, compiled by an earlier version (better if tried
on the wrist). A project folder with its .bin next to it can be given too.
For each pair: "identical" (byte for byte), "equivalent" (same watchface,
blocks numbered or stored differently) or the first differences.

The reference pairs are not part of the program (their pictures belong to
their authors): keep them in a folder of your own. tests/new_project.py
needs no files at all.
"""
import os
import sys
import traceback

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from pills import compare, container, project  # noqa: E402


def pairs(args):
    for a in args:
        a = a.rstrip("/\\")
        if os.path.isfile(os.path.join(a, project.PROJECT_FILE)):
            yield a, a + ".bin"
            continue
        for n in sorted(os.listdir(a)):
            d = os.path.join(a, n)
            if os.path.isfile(os.path.join(d, project.PROJECT_FILE)):
                yield d, d + ".bin"


def main(args):
    if not args:
        print(__doc__)
        return 1
    bad = n = 0
    for folder, ref in pairs(args):
        n += 1
        name = os.path.basename(folder)
        warn = []
        try:
            if not os.path.isfile(ref):
                raise IOError("no %s next to the project" % os.path.basename(ref))
            c, warn = project.compile_project(folder)
            out = container.write(c)
            want = open(ref, "rb").read()
            if out == want:
                res = "identical"
            elif compare.equivalent(container.read(want), container.read(out)):
                res = "equivalent (%d vs %d bytes)" % (len(out), len(want))
            else:
                bad += 1
                res = "DIFFERENT\n      " + "\n      ".join(
                    compare.differences(compare.resolve(container.read(want)), compare.resolve(container.read(out))))
        except Exception as e:  # noqa: report and go on
            bad += 1
            res = "ERROR %s: %s\n%s" % (type(e).__name__, e, traceback.format_exc(limit=3))
        print("%-28s %s" % (name, res))
        for w in warn:
            print("      ! " + w)
    print("%d projects, %d not as before" % (n, bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
