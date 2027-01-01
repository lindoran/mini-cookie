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
| BASIC | 11741 bytes at `8000-ADDC`; program and arrays `4000-79FF` (14.8K); strings `AE00-EAFF` (15.25K) |
| Language | numbers, strings, `SIN COS ATN LOG EXP SQR RND TAB CLS`, `^`, `DIM`, `DATA/READ/RESTORE`, flow control with `ELSE` and `ON`, `RUN "name"`, `LOAD SAVE FILES KILL BLOAD BSAVE`, `OPEN PRINT# INPUT# CLOSE EOF`, `CALL USR` |
| Missing | nothing from step 6 |
| ROM | `emulator/bootrom.asm`, 11270 bytes of 14K: autobaud, FAT16 boot, error messages, HEX recovery loader, jump table, SCRT, console, SD, file system, floating point, number library |
| Boot | reset, Enter, then `BASIC.BIN` from the card to `8000` (limit 27135 bytes), `OK` |
| Addresses | all RAM addresses are in `memlayout.inc` |
| Stack use (deepest in tests) | CPU 94 of 512 bytes, temporary strings 4 of 32 (unchanged since step 7) |
| Hardware | none assembled; everything is emulation only |

Details: [the language](doc/basic.md), [internals](doc/internals.md), [memory map](doc/memory-map.md), [files](doc/filesystem.md),
[boot](doc/boot.md), [SD interface](doc/sd-interface.md).

## 4. Target

| Range | Use |
|---|---|
| `0000-37FF` | boot ROM (reset vector) |
| `3800-3FFF` | display memory |
| `4000-7FFF` | BASIC program (and whatever fits with it); chip B, 2 banks, second bank unused at first |
| `8000-xxxx` | BASIC image: interpreter and `trans.inc`. Never banked |
| `xxxx-FFFF` | workspace, stacks, string descriptors and string heap |

Step 7 changes the `0000-37FF` and `8000-xxxx` rows. Console, SD and file system (7.1), number library and floating point
(7.2) are in ROM.

### The space budget (check this every step)
`8000-FFFF` is 32K and holds the image and the data. Strings run from the first page after the image to `STRTOP`
(`EB00`). Banking stays as it is, with arrays in the program window.

ROM: 14336 bytes, 11270 used, **3066 free** (measured after step 6 session 4). Component sizes:

| Component | Bytes | Step |
|---|---|---|
| File system `emulator/fs.inc` | 4342 | 7.1 (done) |
| SD driver `emulator/sdrom.inc` | 1193 | 7.1 (done) |
| Serial and call/return `basic/console.inc` | 256 | 7.1 (done) |
| Number library `emulator/numlib.inc` | 2080 | 7.2 (done) |
| Floating point `emulator/fpmath.inc` | 848 | 7.2 (done) |
| `SIN COS ATN LOG EXP`, `^` `basic/trans.inc` | 1540 | 7.3 (optional) |

| After | Strings | ROM free |
|---|---|---|
| before step 7 (measured) | 7.0K | 10.7K |
| 7.1 (measured) | 12.75K | 6.2K |
| 7.2 (measured) | 15.75K | 3.4K |
| step 6 session 4 (measured) | 15.25K | 3.0K |
| 7.3 (estimate) | 16.75K | 1.5K |

## 5. Steps

Steps 1-7.2 and step 6 sessions 1-5 are done: see [doc/history.md](doc/history.md). Documentation steps are in
[DOCPLAN.md](DOCPLAN.md). Still open:

### Step 7.3: transcendental functions to ROM (optional)
- Only if the ROM still has room for fixes. `trans.inc` leaves through `ILLQ`, `OVERR` and `DIVZ` in BASIC, so it
  would need to return an error code or use RAM jumps.

**Cost to accept:** a fix in a moved part means reprogramming the ROM, not copying a file to the card. `BASIC.BIN`
and the ROM must match in interface version.

### Later
6845 display driver, semigraphics, keyboard. Only the console routines from step 2 should need to change.

## 6. Open questions

| Question | Needed by |
|---|---|
| Data file choices to confirm: `OPEN "I"/"O",#n,"name"`, one value per line for `INPUT#`, `STOP` closes files | before programs depend on them |
| Jump table at `0100` (built there): confirm the address | before anything else is loaded from the card |
| Do step 7.3, or keep that ROM free? 3066 bytes are free; `trans.inc` is 1540; it would give back about 1.5K of strings | any time |
| `CALL` / `USR` as built (address each time, 16 bit `RF` in and out, result signed): confirm | before routines depend on it |
| Confirm the two step 5 defaults in section 2 | any time |
| 600 baud with CR LF fails in the ROM's HEX loader (LF arrives while parsing). Fix, or leave documented? | any time |
