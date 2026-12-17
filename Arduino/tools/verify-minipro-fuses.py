#!/usr/bin/env python3
"""Compare minipro's config readback with the generated fuse configuration."""

import re
import sys
from pathlib import Path

FUSES = ("lfuse", "hfuse", "efuse", "lock")


def read_expected(path: Path) -> dict[str, int]:
    expected: dict[str, int] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            raise ValueError(f"invalid fuse config line: {line}")
        key, value = (part.strip().lower() for part in line.split("=", 1))
        if key in FUSES:
            expected[key] = int(value, 0)
    missing = [key for key in FUSES if key not in expected]
    if missing:
        raise ValueError("missing fuse(s) in config: " + ", ".join(missing))
    return expected


def read_actual(path: Path) -> dict[str, int]:
    output = path.read_text(encoding="utf-8", errors="replace")
    actual: dict[str, int] = {}
    for key in FUSES:
        match = re.search(rf"\b{key}\s*=\s*(0x[0-9a-fA-F]+|[0-9]+)", output, re.I)
        if match:
            actual[key] = int(match.group(1), 0)
    missing = [key for key in FUSES if key not in actual]
    if missing:
        raise ValueError(
            "minipro readback did not contain: " + ", ".join(missing)
            + f" (see {path})"
        )
    return actual


def main() -> int:
    if len(sys.argv) != 3:
        print(f"usage: {sys.argv[0]} FUSES_CONF READBACK", file=sys.stderr)
        return 2
    try:
        expected = read_expected(Path(sys.argv[1]))
        actual = read_actual(Path(sys.argv[2]))
    except (OSError, ValueError) as exc:
        print(f"Fuse verification failed: {exc}", file=sys.stderr)
        return 1

    failures = []
    for key in FUSES:
        if actual[key] != expected[key]:
            failures.append(
                f"{key}: expected 0x{expected[key]:02x}, read 0x{actual[key]:02x}"
            )
    if failures:
        print("Fuse verification FAILED:", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        return 1

    print("Fuse readback verified:")
    for key in FUSES:
        print(f"  {key}=0x{actual[key]:02x}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
