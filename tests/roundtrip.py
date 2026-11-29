"""Round-trip test bench: every .bin given must come back byte for byte
("ok"), or at least with the same blocks in our own layout ("same": the
official files use a different layout and share data between faces).

    python tests/roundtrip.py file.bin|folder ...

Files without the signature of a watchface (official faces also keep other
.bin files, e.g. resources/_lua/) are skipped.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from pills import container  # noqa: E402


def files(args):
    for a in args:
        if os.path.isdir(a):
            for root, _, names in os.walk(a):
                for n in sorted(names):
                    if n.endswith(".bin"):
                        yield os.path.join(root, n)
        else:
            yield a


def first_diff(a, b):
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            return i
    return min(len(a), len(b))


def main(args):
    bad = 0
    for path in files(args):
        d = open(path, "rb").read()
        if d[:4] != container.SIGNATURE:
            print("skip   %s  (not a watchface)" % path)
            continue
        try:
            c = container.read(d)
            out = container.write(c)
        except Exception as e:  # report and go on
            print("ERROR  %s: %s" % (path, e))
            bad += 1
            continue
        if out == d:
            print("ok     %s" % path)
        elif container.same(c, container.read(out)):
            print("same   %s  (same blocks, different layout: %d vs %d bytes)"
                  % (path, len(out), len(d)))
        else:
            bad += 1
            print("DIFF   %s  (%d vs %d bytes, first difference at %d)"
                  % (path, len(out), len(d), first_diff(out, d)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
