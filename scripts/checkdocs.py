#!/usr/bin/env python3
"""Check the documents against what was built.  Run after basic/build.sh has assembled (build.sh does).

Checks: Markdown links and anchors; every document reachable from README.md; that files named in the documents
exist; and each size or address the
documents state, recomputed from the binaries, listings and include files.  A sentence that is expected and
not found is a failure: if you reword one, update its pattern here.  (Keyword and error message coverage of
doc/basic.md is basic/t/docs.js.)  Standard library only.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails, checked = [], 0

def text(name):
    return (ROOT / name).read_text(encoding="utf-8", errors="replace")

def check(what, ok, detail=""):
    global checked
    checked += 1
    if not ok:
        fails.append(f"{what}: {detail}" if detail else what)

# ---- links -------------------------------------------------------------------
def slug(heading):
    return re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-")

docs = sorted(p for p in ROOT.rglob("*.md") if not {".git", "node_modules", "build"} & set(p.relative_to(ROOT).parts))
from_readme = set()
for doc in docs:
    name = doc.relative_to(ROOT).as_posix()
    for angle, plain in re.findall(r"\]\((?:<([^>]+)>|([^)\s]+))\)", text(name)):
        target = angle or plain
        if re.match(r"[a-z]+:", target):
            continue
        path, _, anchor = target.partition("#")
        dest = (doc.parent / path).resolve() if path else doc
        if name == "README.md":
            from_readme.add(dest)
        ok = dest.exists()
        if ok and anchor:
            ok = anchor in [slug(h) for h in re.findall(r"(?m)^#+ (.*)", dest.read_text(encoding="utf-8", errors="replace"))]
        check(f"{name}: link", ok, target)
for doc in docs:
    if doc != ROOT / "README.md":
        check("README.md does not link", doc in from_readme, doc.relative_to(ROOT).as_posix())

# ---- file names in the documents ----------------------------------------------
# Every file or folder a document names in `code` (or in a shell block) must exist: a path from the document's folder
# or from the root, a bare name anywhere in the repository.  Names with a capital extension are files on the SD card.
RECORDS = {"doc/history.md", "DOCPLAN.md", "ROMPLAN.md"}          # they describe the repository as it was
ELSEWHERE = {"mc1802-8k.basic.asm"}                               # a browser storage key, not a file
EXT = r"\.(?:asm|inc|js|py|sh|pld|jed|pin|md|bin|hex|lst|html|ino|pdf|txt)"
names = {p.name for p in ROOT.rglob("*") if ".git" not in p.parts}

def exists(doc, token):
    for base in (doc.parent, ROOT):
        if "*" in token:
            if any(base.glob(token)):
                return True
        elif (base / token).exists():
            return True
    if "/" not in token:
        return any(pathlib.PurePath(n).match(token) for n in names)
    return False

for doc in docs:
    name = doc.relative_to(ROOT).as_posix()
    if name in RECORDS:
        continue
    body = text(name)
    fences = re.findall(r"(?ms)^```(\w*)\n(.*?)^```", body)
    spans = re.findall(r"`([^`\n]+)`", re.sub(r"(?ms)^```.*?^```", "", body))
    spans += [line.split("#")[0] for lang, block in fences if lang in ("", "sh", "bash") for line in block.split("\n")]
    for span in spans:
        span = re.sub(r"[a-z]+://\S+", "", span)                               # not URLs
        if "/" in span and re.search(EXT + r"$", span) and exists(doc, span):   # a path with a space in it
            continue
        for token in re.findall(rf"(?<![\w*$<-])((?:[\w.*-]+/)*[\w*-][\w.*-]*{EXT}\b|(?:\.\./)+[\w-]+/|(?:rom|basic|emulator|diag|doc|scripts|GAL|Arduino|schematics)/(?:[\w-]+/)*)(?![\w/])", span):
            if token in ELSEWHERE or re.search(r"\.[A-Z]+$", token):
                continue
            check(f"{name}: names a file that does not exist", exists(doc, token), token)

# ---- what was built ----------------------------------------------------------
def equ(name, source="memlayout.inc"):
    m = re.search(rf"(?m)^{name}\s+equ\s+([0-9A-Fa-f]+)(h?)\b", text(source))
    if not m:
        sys.exit(f"checkdocs: {name} not found in {source}")
    return int(m[1], 16 if m[2] else 10)

def include_size(listing, inc):
    """Bytes emitted by an include: its address, to the next line of the including file."""
    lines = text(listing).split("\n")
    for i, line in enumerate(lines):
        m = re.match(rf'\s*\d+/\s*([0-9A-F]+) :\s+include "{re.escape(inc)}"', line)
        if m:
            for after in lines[i + 1:]:
                n = re.match(r"\s*\d+/\s*([0-9A-F]+) :", after)
                if n:
                    return int(n[1], 16) - int(m[1], 16)
    sys.exit(f'checkdocs: include "{inc}" not found in {listing}')

image = len((ROOT / "basic/basic.bin").read_bytes())
rom_file = (ROOT / "rom/bootrom.bin").read_bytes()
rom = len(rom_file.rstrip(b"\xff"))
base, strtop, prog, arytop = equ("BASORG"), equ("STRTOP"), equ("PROG"), equ("ARYTOP")
strings = (base + image + 255) & ~255
load_limit = (((strtop - base) >> 8) & 0xFE) * 256 - 1

def claim(doc, pattern, *want):
    """Every match of pattern in doc must state the wanted values; there must be at least one."""
    found = list(re.finditer(pattern, text(doc)))
    check(f"{doc}: expected sentence not found", bool(found), pattern)
    for m in found:
        for got, value in zip(m.groups(), want):
            if isinstance(value, float):                       # a figure in K, as precise as it is written
                places = len(got.partition(".")[2])
                ok, shown = abs(float(got) - value) <= 0.5 * 10 ** -places, f"{value:.2f}"
            elif isinstance(value, str):                       # a hexadecimal address
                ok, shown = got.upper() == value, value
            else:
                ok, shown = int(got.replace(",", "")) == value, str(value)
            check(f"{doc}: states {got}", ok, f"built value is {shown}  ({m[0].strip()[:60]!r})")

hx = lambda v: f"{v:04X}"
I = "doc/internals.md"
claim(I, r"\(`BASIC\.BIN`\) is (\d+) bytes \(8000-([0-9A-F]{4})\)", image, hx(base + image - 1))
claim(I, r"uses (\d+) of its (\d+) bytes \(`0000-([0-9A-F]{4})`\), which\s+leaves (\d+)", rom, len(rom_file), hx(rom - 1), len(rom_file) - rom)
claim(I, r"interface version \((\d+)\)", equ("OSVER", "osapi.inc"))
claim(I, r"\| 8000-([0-9A-F]{4}) \| image \|", hx(base + image - 1))
claim(I, r"\| ([0-9A-F]{4})-([0-9A-F]{4}) \| strings, ([\d.]+)K", hx(strings), hx(strtop - 1), (strtop - strings) / 1024)
claim(I, r"Program and arrays share 4000-([0-9A-F]{4}) \(([\d.]+)K\)", hx(arytop - 1), (arytop - prog) / 1024)
claim("doc/memory-map.md", r"It is ([\d,]+) bytes \(`0000-37FF`", len(rom_file))
claim("doc/boot.md", r"\(limit (\d+) bytes\)", load_limit)
claim("doc/filesystem.md", r"about ([\d.]+)K of ROM and ([\d.]+)K of RAM",
      include_size("rom/bootrom.lst", "fs.inc") / 1024, (equ("FSW") + 0x60 + 2 * 32 - equ("FSBUF0")) / 1024)      # RAM: through the two channel blocks
claim("WORKPLAN.md", r"`basic/trans\.inc`[^|\n]*? is (\d+) bytes", include_size("basic/basic.lst", "trans.inc"))

# the file layer's calls, as machine code sees them
rows = re.findall(r"(?m)^\| ([0-9A-F]{4}) \| (FS\w+) \|", text("doc/filesystem.md"))
check("doc/filesystem.md: call table rows", len(rows) >= 11, f"{len(rows)} found")
for address, name in rows:
    check(f"doc/filesystem.md: {name} at {address}", int(address, 16) == equ("E_" + name, "basic/entry.inc"), "entry.inc differs")

for f in fails:
    print("FAIL", f)
print(f"checkdocs: {len(fails)} FAILED of {checked}" if fails else f"checkdocs: all passed ({checked} checks, {len(docs)} documents)")
sys.exit(1 if fails else 0)
