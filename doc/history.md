# History

Finished steps and the session log, moved out of [WORKPLAN.md](../WORKPLAN.md). Entries describe the system as it was then.

## Finished steps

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

### Step 7: move OS functions to ROM (before step 6 session 4; 7.3 is still open in WORKPLAN.md)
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

### Step 6 onwards: language, one group per session
Sessions 4 and 5 wait for 7.1 and 7.2. Data files may need file system changes, which then go into the ROM:
keep room for them.

1. `RND`, `SQR`, `TAB`, `CLS` (done)
2. `ON..GOTO/GOSUB`, `ELSE`, `RUN "name"` (done)
3. `SIN COS ATN LOG EXP`, non-integer `^` (done)
4. `OPEN`, `PRINT#`, `INPUT#`, `CLOSE`, `EOF` (done). File work is in ROM (`fsline.inc`); parsing is in the image
   (`basic/files.inc`) because it calls the interpreter
5. `CALL addr` and `USR`, to run `BLOAD`ed machine code. Settle how arguments and results pass, what a routine
   must preserve and how it returns (`basic/entry.inc`); test with a routine that is `BLOAD`ed and uses the entry table
   (done)

## Space before and after each step

| After | Strings | ROM free |
|---|---|---|
| before step 7 (measured) | 7.0K | 10.7K |
| 7.1 (measured) | 12.75K | 6.2K |
| 7.2 (measured) | 15.75K | 3.4K |
| step 6 session 4 (measured) | 15.25K | 3.0K |
| 7.3 (estimate) | 16.75K | 1.5K |

## Session log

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
| 2026-12-31 | step 6 session 4: `OPEN PRINT# INPUT# CLOSE EOF` (`files.inc`, `t/dfiles.js`); ROM gained `FSGETLN` (now also used by `LOAD`), `FSEOF`, `FSOUTC` (used by `SAVE` and `PRINT#`), interface version 3; `STR$` now restores the output mode | 11595 (ROM 11270) | all tests passed in emulator; the 7.2 ROM refuses the new image and the new ROM runs the 7.2 image; deepest stacks CPU 94 of 512, string 4 of 32. **Reprogram the ROM first.** Web page rebuilt, not opened in a browser |
| 2026-12-31 | step 6 session 5: `CALL addr[,arg]`, `USR(addr[,arg])` (`mcode.inc`, `t/mcode.js`, `t/mlrt.asm`); no ROM change | 11741 (ROM 11270) | all tests passed in emulator; `bootrom.bin` unchanged, so no reprogramming for this step; deepest stacks CPU 94 of 512, string 4 of 32; strings still 15.25K, 35 bytes before the next page. Web page rebuilt, not opened in a browser |
| 2026-12-31 | documentation D1: page renamed to `mc1802.html`, false statements fixed | unchanged | emulator only |
| 2026-12-31 | documentation D2: documents gathered in `doc/`, indexed from `README.md` | unchanged | comments and documents only |
| 2026-12-31 | documentation D3: `doc/basic.md` rewritten from the source; `basic/t/docs.js` runs its examples and checks keywords and error messages; fixed a check in `t/rom.js` that could not fail | unchanged | emulator only |
| 2026-12-31 | documentation D4: documents checked against source and GAL files; duplicates replaced by links; ATtiny 8 MHz claim and old SD speed estimate removed | unchanged | comments and documents only |
| 2026-12-31 | documentation D5: `scripts/checkdocs.py` added to `basic/build.sh`; two figures it caught corrected (program space 14.5K, file system 4.2K) | unchanged | emulator only |
| 2027-01-01 | `doc/basic.md` rewritten to read as a guide: every example says what it shows and prints labelled results; `t/docs.js` accepts the "You type" / "It prints" labels | unchanged | emulator only |
| 2027-01-02 | ROMPLAN R1: root `build.sh`; `testfp.js` now exits with an error on failure and `fptest.js` is no longer piped into `tail` | unchanged | full run passed from a fresh clone, emulator only |
| 2027-01-02 | ROMPLAN R2: boot ROM sources in `rom/`, its tests in `rom/t/`, `defs.inc` in the root | unchanged, byte for byte | full run passed, emulator only |
| 2027-01-02 | ROMPLAN R3: board tests in `diag/`; duplicate `emulator/LICENSE` removed | unchanged, byte for byte | full run passed, emulator only |
| 2027-01-02 | ROMPLAN R4: `rom/README.md` added, `emulator/README.md` trimmed, `checkdocs.py` fails on file names that do not exist | unchanged, byte for byte | full run passed, emulator only |
