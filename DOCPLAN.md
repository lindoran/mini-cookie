# Documentation plan

Goal: each fact is written in one place, a reader can find it from `README.md`, and no name or sentence describes an
earlier design.

**Status:** D1-D5 done (2026-12-31). The plan is complete; moving the ROM sources to `rom/` remains optional. No hardware is assembled; everything is emulation.

## 1. What was wrong (checked 2026-12-31, before D1)

**Names**
- The web page is `emulator/mc1802-8k.html` (title text aside), but the ROM window is 14K and 11270 bytes are used.
  The name appears in `README.md` (public GitHub Pages link), `emulator/README.md`, `build.py` and `tpl.html`.
- `basic/BASIC-PORT.md` is titled as an SE BASIC 4 port and explains that it is a re-implementation.

**Wrong or out of date**
- `emulator/README.md` and the web page (`tpl.html`) say BASIC cannot call machine code. `CALL` and `USR` exist.
- `emulator/README.md` says `testfp.js` and `testfs.js` test `basic.bin`. Both routines sets are in the ROM.
- `FILESYSTEM.md` heads its call table "through BASIC's entry table"; BASIC itself uses the ROM jump table.

**Layout**
- Five topic documents plus `README.md` and `WORKPLAN.md` sit in the root; two more are in `basic/` and `emulator/`.
- Memory map, ports and RAM use are each described in several files, so one change needs several edits.
- There is no BASIC language reference. `BASIC-PORT.md` mixes reference, design notes and history.
- ROM sources are split between `emulator/` (`bootrom.asm`, `fs.inc`, `fpmath.inc` ...) and `basic/` (`console.inc`).

Relative links between the Markdown files all resolve today.

## 2. Proposed layout

`doc/` already exists (it holds the CPU data sheet).

| File | Content | From |
|---|---|---|
| `README.md` | what it is, quick start, index of everything below | `README.md` |
| `doc/basic.md` | language reference: statements, functions, errors, limits, `CALL`/`USR` | `BASIC-PORT.md` |
| `doc/internals.md` | BASIC and ROM design, jump table, entry table, RAM use | `BASIC-PORT.md`, `SD-BOOT.md` |
| `doc/memory-map.md` | **the only** address map, bank register, I/O ports | `MEMORY-MAP.md`, `README.md` |
| `doc/filesystem.md` | file layer and calls | `FILESYSTEM.md` |
| `doc/sd-interface.md` | wiring, GAL, bring-up | `SD-INTERFACE.md` |
| `doc/boot.md` | boot sequence, errors, HEX recovery, flashing order | `SD-BOOT.md` |
| `emulator/README.md` | using and testing the emulator only | itself |
| `Arduino/README.md` | unchanged unless found stale | itself |
| `WORKPLAN.md` | open work and decisions; finished steps and log moved to `doc/history.md` | itself |

Source files stay where they are in steps D1-D4.

## 3. Steps (one session each)

**D1. Names and false statements (done).** Rename the page to `mc1802.html` (no size in the name), leave a small
`mc1802-8k.html` that forwards to it so the public link still works, fix the three wrong statements, rebuild.
Keep the browser storage key `mc1802-8k.basic.asm`, or anything a user saved in the page's assembler is lost.
*Done when:* tests pass and "8k" appears only where it means a real 8K (old map, `memmap2.pld`, history).

**D2. Move and index (done).** Create the files above by moving text, with little rewriting. Fix links and the paths that
source comments mention.
*Done when:* every document is linked from `README.md` and a link check passes.

**D3. BASIC reference (done).** Write `doc/basic.md` from the interpreter source and tests, not from the old notes.
*Done when:* every keyword in `KWTAB` is listed and every example runs in the emulator.

**D4. Technical pass (done).** Check the other documents against source, `memlayout.inc`, `osapi.inc` and the GAL file.
Remove duplicates in favour of links. Mark what is unconfirmed without the real board.
*Done when:* each address and size is stated in one document.

**D5. Keep it true (done).** Add `scripts/checkdocs.py` (links, keyword coverage, sizes against the built binaries) to
`basic/build.sh`, and a line in `WORKPLAN.md` that a step is not done until its documents are.

**Later, optional.** Move ROM sources to `rom/`. This changes code paths and build scripts, so it is not part of the
documentation work.

## 4. To decide before D1 or D2

Decided: the page is `mc1802.html`, with a forwarding page at the old address. No hardware is assembled.

| Question | Suggestion |
|---|---|
| Move ROM sources to `rom/` at some point? | yes, after D4 |
