# Plan: ROM sources to `rom/`, tidy `emulator/`

Goal: each folder holds one thing. `rom/` is the boot ROM, `basic/` is BASIC, `emulator/` is the emulator.
**Status:** R1-R4 done (2027-01-02). The plan is complete.

**No code changes.** `bootrom.bin`, `basic.bin`, `banktest.bin` and `sdtest.bin` must be byte-identical at every step.

## 1. Proposed layout

| Folder | Files | From |
|---|---|---|
| root | `memlayout.inc`, `osapi.inc`, `defs.inc` (shared by ROM and BASIC), `build.sh` (new) | `defs.inc` from `basic/` |
| `rom/` | `bootrom.asm`, `.bin`, `.lst`; `sdrom.inc`, `fs.inc`, `fsline.inc`, `fpmath.inc`, `numlib.inc`, `fat16.inc` | `emulator/` |
| `rom/` | `console.inc`, `conout.inc` | `basic/` |
| `rom/t/` | `testboot.js`, `testfp.js`, `testfs.js`, `testserial.js` | `emulator/` |
| `diag/` | `banktest.*`, `sdtest.*`, `testlib.inc`, `build.sh` (the one-line assembler helper) | `emulator/` |
| `emulator/` | `core.js`, `asm.js`, `stackwater.js`, `testmini.js`, `tpl.html`, `build.py`, `mc1802.html`, `mc1802-8k.html`, `README.md` | stays |

`emulator/LICENSE` is removed: it is identical to the one in the root.

The web pages **do not move**, so the public GitHub Pages link keeps working.

## 2. What the move touches

- `include` lines: `bootrom.asm`, `basic.asm` (`conout.inc`, `defs.inc`), `banktest.asm`, `sdtest.asm`, `testlib.inc`.
- `basic/build.sh` assembles the ROM today. It will call `rom/build.sh` instead.
- Paths in the tests: `basic/t/lib.js` and `fptest.js`; the moved ROM tests; `testmini.js` (reads the board tests).
- `scripts/checkdocs.py`: paths to `bootrom.bin` and `bootrom.lst`.
- `emulator/build.py`: path to `bootrom.bin`.
- Comments that name old paths, and the documents.

## 3. Steps (one session each)

**R1. One build command, and a baseline (done).** Add a root `build.sh` that builds the ROM, BASIC, the board tests and the
web page, then runs every test. Today `testmini`, `testserial`, `testfp` and `testfs` are run by hand, so a broken
path in them could go unnoticed. Record checksums of the four binaries.
*Done when:* `./build.sh` passes from a fresh checkout.

**R2. Move the ROM (done).** `git mv` the sources into `rom/` and `rom/t/`, move `defs.inc`, fix paths, add `rom/build.sh`.
*Done when:* `./build.sh` passes and the checksums match.

**R3. Clean up `emulator/` (done).** Move the board tests to `diag/`, remove the duplicate licence.
*Done when:* `./build.sh` passes, the checksums match and the web page boots in a browser.

**R4. Documents (done).** Add a short `rom/README.md`, cut `emulator/README.md` down to the emulator, update paths, and have
`checkdocs.py` fail on a file path in a document that does not exist. `doc/history.md` keeps its old paths.
*Done when:* `./build.sh` passes with the new path check.

R2 and R3 also fix any document their move breaks, as `WORKPLAN.md` requires.

## 4. Delivery

A zip unpacked over your checkout leaves moved files behind in their old places. Each step will therefore come with a
script of `git mv` / `git rm` commands and a patch, which also keeps file history.

## 5. Decided

- The board tests go to `diag/`.
- Shared include files stay in the root.
- The `.lst` files stay committed.
- ROM tests go to `rom/t/`, as suggested (not objected to).

## 6. Baseline

SHA-256 at R1. R2 and R3 must reproduce these.

| File | SHA-256 |
|---|---|
| `basic.bin` | `c9af79806aaa559437484a4f0beb0d8950770248328b070041ee7a14c8caf11f` |
| `bootrom.bin` | `d730aa4636fc127abfec2811662dc36c50016374804aa7306895089e17ce0048` |
| `banktest.bin` | `6c2c2195a9e82d7065ddd1cf8261302730b53e2e5e6d2f6407bc4c9b90549aa9` |
| `sdtest.bin` | `df6077deda2c751c32a1f9776ea372a579729c7b1a13475c382826eefc3e6f25` |
