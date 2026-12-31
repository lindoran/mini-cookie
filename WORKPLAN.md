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
- Each library is assembled once. Console, SCRT, SD, files, number library and floating point are in the ROM
  (steps 7.1, 7.2). `console.inc` holds the serial and SCRT code.
- ROM interface: `osapi.inc`, jump table at `0100`, signature `MC`, version 2, append only. BASIC runs on its own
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
| BASIC | 11212 bytes at `8000-ABCB`; program and arrays `4000-79FF` (14.8K); strings `AC00-EAFF` (15.75K) |
| Language | numbers, strings, `SIN COS ATN LOG EXP SQR RND TAB CLS`, `^`, `DIM`, `DATA/READ/RESTORE`, flow control with `ELSE` and `ON`, `RUN "name"`, `LOAD SAVE FILES KILL BLOAD BSAVE` |
| Missing | data files, any way to call machine code (step 6, session 5) |
| ROM | `emulator/bootrom.asm`, 10898 bytes of 14K: autobaud, FAT16 boot, error messages, HEX recovery loader, jump table, SCRT, console, SD, file system, floating point, number library |
| Boot | reset, Enter, then `BASIC.BIN` from the card to `8000` (limit 27135 bytes), `OK` |
| Addresses | all RAM addresses are in `memlayout.inc` |
| Stack use (deepest in tests) | CPU 94 of 512 bytes, temporary strings 4 of 32 (unchanged by 7.1 and 7.2) |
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

Step 7 changes the `0000-37FF` and `8000-xxxx` rows. Console, SD and file system (7.1), number library and floating point
(7.2) are in ROM.

### The space budget (check this every step)
`8000-FFFF` is 32K and holds the image and the data. Strings run from the first page after the image to `STRTOP`
(`EB00`). Banking stays as it is, with arrays in the program window.

ROM: 14336 bytes, 10898 used, **3438 free** (measured after 7.2). Component sizes:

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
| 7.3 (estimate) | 17.25K | 1.8K |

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

### Step 7: move OS functions to ROM (before step 6 session 4)
One part per session. Each ends with all tests passing and the space table above replaced with measured figures.

**7.1 Jump table, console, SD, file system (done)**
- A jump table at a fixed ROM address (proposed `0100`), one shared include giving the addresses to ROM and BASIC.
  Append only. It becomes the OS interface for anything loaded from the card.
- A signature and interface version in ROM. BASIC checks it at cold and warm start and stops with a message on an
  older ROM.
- Move the three parts. One copy each: the boot code uses the same console and SD routines.
- The `8000` entry table for `BLOAD`ed code keeps its addresses and passes on to ROM.
- Workspace stays where `memlayout.inc` puts it.
- **Done when:** boot, language and file tests pass with the parts absent from `BASIC.BIN`; an old ROM is refused.

**7.2 Number library and floating point (done)**
- BASIC keeps its own copies of `CHALF`, `CNEG1` and `CONE` (15 bytes), the only library constants it used; no
  data addresses are part of the interface.
- `NUMOUT` stays a RAM jump that BASIC sets.
- **Done when:** `testfp.js` and `basic/t/` pass against the ROM routines.

**7.3 Transcendental functions (decide after 7.2)**
- Only if the ROM still has room for fixes. `trans.inc` leaves through `ILLQ`, `OVERR` and `DIVZ` in BASIC, so it
  would need to return an error code or use RAM jumps.

**Cost to accept:** a fix in a moved part means reprogramming the ROM, not copying a file to the card. `BASIC.BIN`
and the ROM must match in interface version.

### Step 6 onwards: language, one group per session
Sessions 4 and 5 wait for 7.1 and 7.2. Data files may need file system changes, which then go into the ROM:
keep room for them.

1. `RND`, `SQR`, `TAB`, `CLS` (done)
2. `ON..GOTO/GOSUB`, `ELSE`, `RUN "name"` (done)
3. `SIN COS ATN LOG EXP`, non-integer `^` (done)
4. `OPEN`, `PRINT#`, `INPUT#`, `CLOSE`
5. `CALL addr` and `USR`, to run `BLOAD`ed machine code. Settle how arguments and results pass, what a routine
   must preserve and how it returns (`basic/entry.inc`); test with a routine that is `BLOAD`ed and uses the entry table

### Later
6845 display driver, semigraphics, keyboard. Only the console routines from step 2 should need to change.

## 6. Open questions

| Question | Needed by |
|---|---|
| Jump table at `0100` (built there): confirm the address | before anything else is loaded from the card |
| Do step 7.3, or keep that ROM free? 3438 bytes are free; `trans.inc` is 1540; data files may need ROM | now |
| `CALL` / `USR`: argument and result convention, and whether `USR` takes an address or a vector set earlier | step 6, session 5 |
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
| 2026-12-29 | step 6 session 1: `RND`, `SQR`, `TAB`, `CLS` (`math.inc`, `t/math.js`); `CALL`/`USR` added to step 6 | 17939 (ROM 3372) | all tests passed in emulator; `bootrom.bin` unchanged; deepest stacks in tests still 94 CPU, 4 temporary strings. `CLS` sends ANSI codes. Web page rebuilt, not opened in a browser |
| 2026-12-30 | step 6 session 2: `ON..GOTO/GOSUB` (`flow.inc`), `ELSE`, `RUN "name"`, `t/flow.js` | 18195 (ROM 3372) | all tests passed in emulator; `bootrom.bin` unchanged. Break test in `standalone.js` now presses again if missed: a random single press was lost 26 of 106 times in a two-line print loop, both before and after this session |
| 2026-12-30 | step 6 session 3: `SIN COS ATN LOG EXP`, non-integer `^`, `?OVERFLOW` (`trans.inc`, `t/trans.js`) | 19987 (ROM 3372) | all tests passed in emulator; `bootrom.bin` unchanged; deepest stacks CPU 94 of 512, string 4 of 32 |
| 2026-12-30 | plan revised: step 7, OS functions move to ROM, ahead of step 6 session 4 (documents only) | 19987 (ROM 3372) | no code change |
| 2026-12-30 | step 7.1: `osapi.inc` jump table at `0100`; SCRT, console, SD, file system in ROM only; version check with refusal message (`conout.inc` is the one piece of console code also in the image); `t/rom.js` added; BASIC tests no longer wipe the ROM; emulator gained `pokeRom` | 14129 (ROM 7970) | all tests passed in emulator; the previous ROM refuses the new image at 600-9600 baud; deepest stacks CPU 94 of 512, string 4 of 32. **Reprogram the ROM before copying the new `BASIC.BIN` to the card.** Web page rebuilt, not opened in a browser |
| 2026-12-30 | step 7.2: floating point and number library in ROM only; 19 entries appended to the jump table, interface version 2; BASIC has its own `CHALF`, `CNEG1`, `CONE`; unused `NUM1` signature removed; heap test in `t/strings.js` enlarged for the bigger heap; `t/rom.js` no longer waits on the refusal loop | 11212 (ROM 10898) | all tests passed in emulator; the 7.1 ROM refuses the new image and the new ROM runs the 7.1 image (600, 4800, 9600 baud); deepest stacks CPU 94 of 512, string 4 of 32. **Reprogram the ROM first.** Web page rebuilt, not opened in a browser |
