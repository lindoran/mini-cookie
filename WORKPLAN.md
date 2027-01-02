# mini-cookie: BASIC as the OS. Work plan

This file is the hand-off between work sessions. One session does one step. Read this first; update it last.

## 1. Starting and ending a session

**Upload:** the current repo zip and `asl-linux-x86_64.zip`. `sebasic4-main.zip` only for steps that port from it.

**Opening line:** "Read WORKPLAN.md and do step N."

**Before changing anything**
- Build and run all tests. Stop if the baseline fails.
- `asl`, `p2bin`, `p2hex` on `PATH`, `AS_MSGPATH=<asl>/include/asl`. Node and `python3`; `dosfstools` and `mtools`.
- `basic/build.sh` builds BASIC and the boot ROM and runs `emulator/testboot.js` and `basic/t/`. Then, one at a time,
  `emulator/testmini.js`, `testserial.js` (1 min), `testfp.js`, `testfs.js`. `emulator/build.py` rebuilds the page.

**Before finishing**
- All tests pass, or the failures are listed in the log in `doc/history.md`.
- **A step is not done until its documents are.** Update them in the same session; `basic/build.sh` ends with
  `scripts/checkdocs.py`, which checks links and the sizes and addresses the documents state.
- Record image size, ROM size, and deepest CPU and temporary-string stack use. The tests print `stack high water:` lines
  (`emulator/stackwater.js`); record the largest of each.
- Update the status table and decisions, and add a line to the log in `doc/history.md`. Deliver the whole repo as a zip; commit it before the next session.
- Say what could not be confirmed without real hardware.

## 2. Decisions so far

- BASIC is the OS. It is loaded from the SD card into RAM.
- The ROM monitor and the raw-block wedge boot are gone.
- The boot file is `BASIC.BIN`. No raw-block wedge command in the boot ROM.
- Console is serial for now.
- `BYE` restarts the machine as reset does. Warm start is `8003`.
- Each library is assembled once. Console, SCRT, SD, files, number library and floating point are in the ROM
  (steps 7.1, 7.2). `console.inc` holds the serial and SCRT code.
- ROM interface: `osapi.inc`, jump table at `0100`, signature `MC`, version 3, append only. BASIC runs on its own
  version or later.
- Display later: 6845-style, 80 columns, character generator with semigraphics, dual-port RAM, 2K at
  `3800-3FFF`. No colour memory; any colour is decoded from semigraphics codes in the video hardware.
- No GAL or memory-map change is needed for any of the above.
- Own FAT16, SD card, write-through.
- Arrays live with the program in `4000-7FFF`; strings live above the image. Numeric variables are at `7A00`.
- Entering a line that needs space used by arrays clears variables and arrays; the line is kept.
- Fixed entry table at `8000` (`basic/entry.inc`): append only. `F230-F2FF` is free for machine code.
- Step 5 defaults, David to confirm: no warm start after reset; machine code that stays clear of the image returns with
  `LBR 8003h`, code that overwrites it cannot return (reset reboots).

- **2026-12-30: the larger OS functions move to the ROM, to free as much RAM as possible (step 7).** This replaces
  the step 2 rule that BASIC calls nothing in ROM.
- Step 7.1 used the proposed `0100` for the table, David to confirm. It can move while no other program uses it.

## 3. Where things stand

| Item | State |
|---|---|
| BASIC and ROM sizes | see [doc/internals.md](doc/internals.md#size-and-layout) |
| Language | numbers, strings, `SIN COS ATN LOG EXP SQR RND TAB CLS`, `^`, `DIM`, `DATA/READ/RESTORE`, flow control with `ELSE` and `ON`, `RUN "name"`, `LOAD SAVE FILES KILL BLOAD BSAVE`, `OPEN PRINT# INPUT# CLOSE EOF`, `CALL USR` |
| Missing | nothing from step 6 |
| ROM contents | autobaud, FAT16 boot, error messages, HEX recovery loader, jump table, SCRT, console, SD, file system, floating point, number library |
| Boot | reset, Enter, then `BASIC.BIN` from the card, `OK` ([doc/boot.md](doc/boot.md)) |
| Addresses | all RAM addresses are in `memlayout.inc` |
| Stack use (deepest in tests) | CPU 94 of 512 bytes, temporary strings 4 of 32 (unchanged since step 7) |
| Hardware | none assembled; everything is emulation only |

Details: [the language](doc/basic.md), [internals](doc/internals.md), [memory map](doc/memory-map.md), [files](doc/filesystem.md),
[boot](doc/boot.md), [SD interface](doc/sd-interface.md).

## 4. Space (check this every step)

The address map is in [doc/memory-map.md](doc/memory-map.md); how BASIC uses RAM, and the current image and ROM sizes, are
in [doc/internals.md](doc/internals.md). Update the sizes there when a step changes them. The image and the string space
share `8000` up to `STRTOP`, so every byte moved from the image to the ROM can become string space.

## 5. Steps

Steps 1-7.2 and step 6 sessions 1-5 are done: see [doc/history.md](doc/history.md). Documentation steps are in
[DOCPLAN.md](DOCPLAN.md). Still open:

### Step 7.3: transcendental functions to ROM (optional)
- `basic/trans.inc` (`SIN COS ATN LOG EXP`, `^`) is 1540 bytes. Only if the ROM still has room for fixes afterwards. `trans.inc` leaves through `ILLQ`, `OVERR` and `DIVZ` in BASIC, so it
  would need to return an error code or use RAM jumps.

**Cost to accept:** a fix in a moved part means reprogramming the ROM, not copying a file to the card. `BASIC.BIN`
needs a ROM of its interface version or later.

### Later
6845 display driver, semigraphics, keyboard. Only the console routines from step 2 should need to change.

## 6. Open questions

| Question | Needed by |
|---|---|
| Data file choices to confirm: `OPEN "I"/"O",#n,"name"`, one value per line for `INPUT#`, `STOP` closes files | before programs depend on them |
| Jump table at `0100` (built there): confirm the address | before anything else is loaded from the card |
| Do step 7.3, or keep that ROM free? `basic/trans.inc` is 1540 bytes and would give back about 1.5K of strings; ROM free is in `doc/internals.md` | any time |
| `CALL` / `USR` as built (address each time, 16 bit `RF` in and out, result signed): confirm | before routines depend on it |
| Confirm the two step 5 defaults in section 2 | any time |
| 600 baud with CR LF fails in the ROM's HEX loader (LF arrives while parsing). Fix, or leave documented? | any time |
