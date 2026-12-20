#!/usr/bin/env python3
"""mkwedge.py - wrap a binary in the mini-cookie wedge boot format (see SD-BOOT.md).

  mkwedge.py wedge.bin --load 8000 [--entry 8000] -o wedge.img
  mkwedge.py wedge.bin --load 8000 --into card.img [--lba 1]   (card.img is created, blank 8 MiB, if missing)

Output = 512 byte header sector + payload padded to whole sectors.
Header: "WD", load addr (BE16), entry addr (BE16), sector count (1-127), check byte,
check byte = (-sum of all payload bytes) & 0xFF.  Rest of the header sector is zero.
All numbers on the command line are hex."""
import argparse, sys

def build(data, load, entry):
    if not data:
        sys.exit("empty payload")
    pad = (-len(data)) % 512
    payload = data + bytes(pad)
    n = len(payload) // 512
    if n > 127:
        sys.exit("payload is %d sectors; the boot loader takes at most 127" % n)
    if load + len(payload) > 0x10000:
        sys.exit("load address + size runs past FFFF")
    chk = (-sum(payload)) & 0xFF
    hdr = bytearray(512)
    hdr[0:2] = b"WD"
    hdr[2:4] = load.to_bytes(2, "big")
    hdr[4:6] = entry.to_bytes(2, "big")
    hdr[6] = n
    hdr[7] = chk
    return bytes(hdr) + payload, n

def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("binary")
    a.add_argument("--load", required=True, help="load address, hex")
    a.add_argument("--entry", help="entry address, hex (default: load address)")
    a.add_argument("--lba", default="1", help="header sector for --into, hex (default 1)")
    g = a.add_mutually_exclusive_group(required=True)
    g.add_argument("-o", "--out", help="write the wedge image (header + payload) to this file")
    g.add_argument("--into", help="write it into this existing card image at --lba")
    o = a.parse_args()
    load = int(o.load, 16)
    entry = int(o.entry, 16) if o.entry else load
    img, n = build(open(o.binary, "rb").read(), load, entry)
    if o.out:
        open(o.out, "wb").write(img)
        print("%s: %d payload sector(s), load %04X, entry %04X" % (o.out, n, load, entry))
    else:
        lba = int(o.lba, 16)
        import os
        if not os.path.exists(o.into):          # no card image yet: make a blank 8 MiB one
            with open(o.into, "wb") as f:
                f.truncate(max(8 << 20, (lba + n + 1) * 512))
            print("%s did not exist: created a blank 8 MiB card image" % o.into)
        with open(o.into, "r+b") as f:
            f.seek(lba * 512)
            f.write(img)
        print("%s: wedge at LBA %X..%X, load %04X, entry %04X" % (o.into, lba, lba + n, load, entry))

if __name__ == "__main__":
    main()
