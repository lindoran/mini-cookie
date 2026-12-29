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
- All tests pass, or the failures are listed in the log below.
- Record image size, ROM size, and deepest CPU and temporary-string stack use. The tests print `stack high water:` lines
  (`emulator/stackwater.js`); record the largest of each.
- Update the status table, decisions and log. Deliver the whole repo as a zip; commit it before the next session.
- Say what could not be confirmed without real hardware.

## 2. Decisions so far

- BASIC is the OS. It is loaded from the SD card into RAM.
- The ROM monitor and the raw-block wedge boot are gone.
- The boot file is `BASIC.BIN`. No raw-block wedge command in the boot ROM.
- Console is serial for now.
- `BYE` restarts the machine as reset does. Warm start is `4003`.
- ROM and image assemble the same `emulator/*.inc` library sources. `console.inc` holds the serial and SCRT code.
- Display later: 6845-style, 80 columns, character generator with semigraphics, dual-port RAM, 2K at
  `3800-3FFF`. No colour memory; any colour is decoded from semigraphics codes in the video hardware.
- No GAL or memory-map change is needed for any of the above.
- Own FAT16, SD card, write-through.
- Arrays live with the program in `4000-7FFF`; strings live above the image. Numeric variables are at `7A00`.
- Entering a line that needs space used by arrays clears variables and arrays; the line is kept.
- Fixed entry table at `8000` (`basic/entry.inc`): append only. `F230-F2FF` is free for machine code.
- Step 5 defaults, David to confirm: no warm start after reset; machine code that stays clear of the image returns with
  `LBR 8003h`, code that overwrites it cannot return (reset reboots).

## 3. Where things stand

| Item | State |
|---|---|
| BASIC | self-contained image, 17427 bytes at `8000-C412`; program and arrays `4000-79FF` (14.8K); strings `C500-EAFF` (9.5K) |
| Language | numbers, strings, `DIM`, `DATA/READ/RESTORE`, flow control, `LOAD SAVE FILES KILL BLOAD BSAVE` |
| Missing | `SQR SIN COS ATN LOG EXP RND`, non-integer `^`, `ON`, `ELSE`, `CLS`, `TAB`, data files, `RUN "name"`, any way to call machine code |
| ROM | boot ROM `emulator/bootrom.asm`, 3372 bytes of 14K: autobaud, SD, FAT16 boot, error messages, HEX recovery loader |
| Boot | reset, Enter, then `BASIC.BIN` from the card to `8000` (limit 27135 bytes), `OK` |
| Addresses | all RAM addresses are in `memlayout.inc` |
| Stack use (deepest in tests) | BASIC CPU 94 of 512 bytes, temporary strings 4 of 32 |
| Hardware | nothing here has been run on the board |

Details: `basic/BASIC-PORT.md`, `MEMORY-MAP.md`, `FILESYSTEM.md`, `SD-BOOT.md`, `SD-INTERFACE.md`.

## 4. Target

| Range | Use |
|---|---|
| `0000-37FF` | boot ROM (reset vector) |
| `3800-3FFF` | display memory |
| `4000-7FFF` | BASIC program (and whatever fits with it); chip B, 2 banks, second bank unused at first |
| `8000-xxxx` | BASIC image: interpreter, numbers, floating point, file system, SD, console. Never banked |
| `xxxx-FFFF` | workspace, stacks, string descriptors and string heap |

### The space budget (check this every step)
`8000-FFFF` is 32K and holds both the image and the data. Fixed workspace is roughly 5K (file buffers, BASIC
buffers and stacks, string descriptors). So:

| Image size | Left for strings (and arrays, if kept there) |
|---|---|
| 20K | about 7K |
| 24K | about 3K |

Settled in step 3: banking kept, arrays with the program. Strings run from the first page after the image to
`STRTOP` (`E900`, can rise to `EB00` when the monitor goes). The build stops if under 4K is left.

| Image size | Left for strings (`STRTOP` = `EB00`) |
|---|---|
| 17.1K (now) | 9.5K |
| 20K | about 6.75K |
| 24K | about 2.75K |

Rough estimate of the finished image: 20-24K. **Keep it under 20K if possible.**

## 5. Steps

Each step ends with a working, tested system.

### Step 1: one place for every address (done)
- Move all RAM addresses in BASIC and ROM sources into one `memlayout.inc`.
- Add stack high-water measurement to the emulator tests.
- **Done when:** `basic.bin` and `mon8k.bin` are byte-identical to before.

### Step 2: self-contained BASIC image (done)
- Assemble SD, FAT16 file layer, floating point, number library and serial into the BASIC image.
- Put all console I/O behind `CONOUT`, `CONIN` and a break check.
- Replace the ROM's warm-start exits with a BASIC warm start; decide what `BYE` does.
- Still load it at `4000` with the current monitor.
- **Done when:** BASIC calls nothing in ROM, checked by running it with the ROM above `0100` erased after load.
- Risk: `asl` ignores case, so merged sources will have symbol clashes.

### Step 3: move to the final layout (done)
- Image to `8000`, program to `4000`, workspace and stacks to the top. Settle the space budget above.
- **Done when:** all language and file tests pass at the new addresses.

### Step 4: boot ROM (done)
- Reset, serial setup, SD init, `FBOOT` changed to load at `8000`, error messages, and a small Intel HEX
  loader for recovery from a bad card.
- Remove the monitor, then raise `STRTOP` to `SVARS` (`EB00`); `FMAX` follows `BUF`, so redefine it.
- **Done when:** power-on in the emulator reaches `OK` from a card image; missing card and missing file give
  clear messages.

### Step 5: clean up (done)
- Emulator, web page, tests and documents match the new system. Delete what is dead.
- Define a fixed entry table at the bottom of the image for `BLOAD`ed machine code.

### Step 6 onwards: language, one group per session
1. `RND`, `SQR`, `TAB`, `CLS`
2. `ON..GOTO/GOSUB`, `ELSE`, `RUN "name"`
3. `SIN COS ATN LOG EXP`, non-integer `^`
4. `OPEN`, `PRINT#`, `INPUT#`, `CLOSE`

### Later
6845 display driver, semigraphics, keyboard. Only the console routines from step 2 should need to change.

## 6. Open questions

| Question | Needed by |
|---|---|
| Add `CALL addr` (or `USR`)? Without it the entry table and `BLOAD` cannot be used from BASIC. Not in any step yet | step 6 |
| Confirm the two step 5 defaults in section 2 | any time |
| 600 baud with CR LF fails in the ROM's HEX loader (LF arrives while parsing). Fix, or leave documented? | any time |

## 7. Session log

| Date | Done | Image | Notes |
|---|---|---|---|
| 2026-12 | strings, `DIM`, number library to ROM, `DATA/READ/RESTORE`, this plan | 8487 | all tests passed in emulator |
| 2026-12-27 | step 1: `memlayout.inc`, stack high-water in tests | 8487 (ROM 14336) | all tests passed in emulator; `basic.bin`, `basic.hex`, `mon8k.bin` byte-identical. `testfs.js` took 294 s. Stack figures are what the tests exercise, not a worst case (an ad hoc nested program reached 101). ROM entry points in `basic/numrom.inc` and `basic.asm` are still literal (gone after step 2) |
| 2026-12-28 | step 2: self-contained image (`console.inc`, libraries built in, `CONOUT`/`CONIN`/`CONBRK`, warm start, `BYE` = reset); `numrom.inc`, `fptest.asm`, `t/dbg.js` removed; BASIC tests run with the ROM wiped | 17505 (ROM 14336) | all tests passed in emulator; `mon8k.bin` byte-identical. About 2.5K under the 20K goal. For step 4: the image still takes the baud constant in RE.0 from the monitor, so the boot ROM must set it |
| 2026-12-28 | step 3: image at `8000`, program and arrays `4000-79FF`, strings above the image, workspace at the top; BASIC selects bank 0; monitor RAM and FBOOT moved with it; `t/layout.js` added; tests moved to new addresses, `wedgedemo.bin` rebuilt | 17505 (ROM 14336) | all tests passed in emulator; `mon8k.bin` changed (shared addresses) |
| 2026-12-28 | step 4: `bootrom.asm` replaces the monitor as the ROM; `STRTOP` = `EB00`; `FMAX` from `STRTOP`, rounded to whole sectors; cold start prints `OK`; `testfat.js` replaced by `testboot.js`; BASIC tests use the boot ROM | 17505 (ROM 3372) | all tests passed in emulator. Web page still embeds the test monitor (step 5) |
| 2026-12-29 | step 5: monitor, wedge loader and their tests removed; entry table and `entry.inc`; `testfs`/`testfp` run against `basic.bin`; `testserial.js` replaces the monitor serial tests; `banktest`/`sdtest` load through the boot ROM; web page boots BASIC from a built-in card; documents updated | 17427 (ROM 3372) | see the session's test results; page driven headlessly, not opened in a real browser |
