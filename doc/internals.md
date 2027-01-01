# Inside BASIC and the boot ROM

## Why BASIC is a re-implementation of SE BASIC 4
SE BASIC 4 is about 19K lines of Z80, built on the ZX Spectrum ROM design: a stack calculator, screen and
sound drivers, a preprocessor and a Z80-specific memory model. A line-by-line transcode would come out far
over the 25-30K you ruled out, and most of it (display, tape, sound) has no counterpart here. What is kept
from SE BASIC is the language (Microsoft style statements, `?` for PRINT, keywords tokenised on entry) and the
number format (40-bit extended Microsoft Binary Format), so numbers and later data files stay compatible. The
interpreter itself is new and small. If you would rather port specific SE BASIC routines (its string
functions, say), the tokenizer and expression evaluator are laid out to take them.

## Size and layout
The image is 11741 bytes (8000-ADDC). It holds the entry table and the interpreter, with `trans.inc`. SCRT, the serial
console, the SD driver, the FAT16 file layer, floating point and the number library are in the boot ROM, reached through the jump
table at `0100` (`../osapi.inc`; names in `../basic/rom.inc`). Cold and warm start check the ROM's signature and version first.
`asl` stops the build if less than 4K is left for strings.

`BYE` restarts the machine as reset does: the boot ROM waits for ENTER and loads BASIC again. The ROM also passes BASIC
the baud constant in RE.0.

## ROM interface

| Address | Contents |
|---|---|
| `0100-0101` | signature `MC` |
| `0102` | interface version (3) |
| `0103-` | one `LBR` per routine: SCRT call and return, console, SD, file layer, floating point, numbers |

The list is `../osapi.inc`. It is append only, and the version goes up when entries are added. `BASIC.BIN` accepts its own
version or later; on an older ROM, or one with no table, it prints `BASIC.BIN NEEDS A NEWER BOOT ROM` and stops.
A fix in a ROM routine means reprogramming the ROM.

## Console

`CONOUT`, `CONIN`, `CONBRK`, `CONCLR` in `../basic/console.inc`, part of the ROM. A display and keyboard driver replaces that file.

## RAM used by BASIC

The hardware address map is in [memory-map.md](memory-map.md). All addresses here are in `../memlayout.inc`.

| range | use |
|---|---|
| 4000 up | program text, records `[line hi][line lo][len][tokens..][00]`, end marker FF FF |
| up to 79FF | arrays (numeric and string descriptors), growing down towards the program |
| 7A00-7F95 | numeric variables (7F96-7FFF spare) |
| 8000-ADDC | image |
| AE00-EAFF | strings, 15.25K (starts at the first page after the image) |
| EB00-EFFF | string descriptors, temporary string stack, string state, `VAL` buffer |
| F000-F22F | number work area, interpreter state, input buffers |
| F230-F2FF | free for machine code (`USERML`) |
| F300-F79F | **file layer**: two 512 byte buffers, state, channel blocks |
| F800-FA5F | SD buffer and workspace, FP1/FP2 |
| FB00-FCFF | control stack (GOSUB 5 bytes, FOR 17 bytes, type byte last) |
| FD00-FDFF | expression stack (5 byte values) |
| FE00-FFFF | CPU stack |

Program and arrays share 4000-79FF (14.8K), in bank 0 of chip B; BASIC selects bank 0 at cold and warm start.
If a line being entered needs space that arrays occupy, all variables and arrays are cleared and the line is stored.
Strings have their own space, so a large `DIM` no longer takes any from them (a string array's descriptors are in
the program window, its text is in the string heap).

## SD driver

`../emulator/sdrom.inc` is in the boot ROM only; the boot loader and BASIC use the same copy. BASIC calls it through
the jump table at `0100` (`../osapi.inc`). Machine code loaded under BASIC can keep using BASIC's entry table
(`../basic/entry.inc`): `E_SDINIT`, `E_SDREAD`, `E_SDWRITE`, `E_SDINC`, which pass on to the ROM.

`SDLBA` (4 bytes, big endian, at `FA00`) is the block number; `RF` is the buffer and advances by 512. On an SDSC card the
driver multiplies the block number by 512 itself (card type at `FA04`: 1 = SDSC, 2 = SDHC). `SDREAD` and `SDWRITE` call
`SDINIT` first if the card is not initialised. Clobbered: D, DF, R8-RD and RF. Preserved: R2 (under 16 bytes of stack
used), R4-R7, RE.0, R1, `SDLBA`. A 512 byte read takes about 105 ms and a write about 190 ms at 4 MHz (emulated).

| Code | Meaning |
|---|---|
| 00 | ok |
| 01 | no card, or CMD0 not answered (three tries) |
| 02 | CMD8 answered, but not with the voltage range and check pattern we sent |
| 03 | ACMD41: the card never left idle (about 10 s) |
| 04 | CMD58 failed |
| 06 | CMD16 failed (SDSC only) |
| 11 | CMD17 (read) rejected, for example a block past the end of the card |
| 12 | no data token within 255 bytes |
| 13 | error token instead of data |
| 21 | CMD24 (write) rejected |
| 22 | the card did not accept the data (CRC or write error response) |
| 23 | the card stayed busy for about 2 s after the write |

## RAM used

`F800-F9FF` is the sector buffer and `FA00-FA3F` the driver and boot workspace (`../memlayout.inc`).
