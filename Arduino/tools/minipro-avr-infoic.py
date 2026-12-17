#!/usr/bin/env python3
"""Create a minipro infoic.xml override with 8-bit ATtiny85 fuse handling.

Some minipro device databases set flag 0x2000 on the ATtiny85 definition.
For the affected minipro build, that makes AVR configuration bytes appear as
16-bit words.  Clear only that flag on ATtiny85 AVR entries in a private copy
of the database.  The original database is never modified.
"""

import argparse
import re
import sys
from pathlib import Path

ENTRY_RE = re.compile(r"<ic\b[^>]*/>", re.DOTALL)
NAME_RE = re.compile(r'\bname="([^"]*)"')
CHIP_INFO_RE = re.compile(r'\bchip_info="(0x[0-9a-fA-F]+)"')
FLAGS_RE = re.compile(r'\bflags="(0x[0-9a-fA-F]+)"')
TARGET_NAME = "ATTINY85@DIP8"
AVR_CHIP_INFO = 0x0081
FUSE_WIDTH_FLAG = 0x2000


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="installed minipro infoic.xml")
    parser.add_argument("destination", type=Path, help="generated override XML")
    args = parser.parse_args()

    try:
        source_text = args.source.read_text(encoding="utf-8")
    except OSError as exc:
        print(f"error: cannot read {args.source}: {exc}", file=sys.stderr)
        return 1

    matched = 0
    changed = 0

    def patch_entry(match: re.Match[str]) -> str:
        nonlocal matched, changed
        entry = match.group(0)
        name_match = NAME_RE.search(entry)
        chip_match = CHIP_INFO_RE.search(entry)
        if not name_match or TARGET_NAME not in name_match.group(1).split(","):
            return entry
        if not chip_match or int(chip_match.group(1), 16) != AVR_CHIP_INFO:
            return entry

        matched += 1
        flags_match = FLAGS_RE.search(entry)
        if not flags_match:
            raise ValueError("matching ATtiny85 entry has no flags attribute")
        old_flags = int(flags_match.group(1), 16)
        new_flags = old_flags & ~FUSE_WIDTH_FLAG
        if new_flags != old_flags:
            replacement = f'flags="0x{new_flags:08x}"'
            entry = entry[:flags_match.start()] + replacement + entry[flags_match.end():]
            changed += 1
        return entry

    try:
        output_text = ENTRY_RE.sub(patch_entry, source_text)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if matched == 0:
        print(
            f"error: no {TARGET_NAME} AVR definition found in {args.source}",
            file=sys.stderr,
        )
        return 1

    args.destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        args.destination.write_text(output_text, encoding="utf-8")
    except OSError as exc:
        print(f"error: cannot write {args.destination}: {exc}", file=sys.stderr)
        return 1

    print(
        f"Generated {args.destination}: matched {matched} ATtiny85 AVR "
        f"definition(s), cleared flag 0x{FUSE_WIDTH_FLAG:04x} in {changed}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
