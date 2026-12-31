# Booting from the SD card

## Boot ROM (`emulator/bootrom.asm`, the board's ROM)

Reset, then press Enter (sets the baud rate). The ROM loads `BASIC.BIN` from the root of a FAT16 card to `8000`
(limit 27135 bytes) and runs it. On failure it prints one of `NO SD CARD`, `CARD IS NOT FORMATTED`,
`CARD IS NOT FAT16`, `BASIC.BIN NOT FOUND`, `BASIC.BIN IS EMPTY OR TOO BIG`, `BASIC.BIN IS DAMAGED` or
`SD CARD ERROR nn`. Then Enter tries again, or send `basic.hex` (line delay 20 ms or more) to load and run it from
the serial line. At 600 baud send it with CR line endings only: with CR LF the LF arrives while the ROM is still
parsing the line, and no line delay helps.

Make a card image: `python3 scripts/mkfat16.py -o card.img --partition --file basic/basic.bin=BASIC.BIN`.

## SD driver

`emulator/sdrom.inc` is in the boot ROM only; the boot loader and BASIC use the same copy. BASIC calls it through
the jump table at `0100` (`osapi.inc`). Machine code loaded under BASIC can keep using BASIC's entry table
(`basic/entry.inc`): `E_SDINIT`, `E_SDREAD`, `E_SDWRITE`, `E_SDINC`, which pass on to the ROM.

## ROM interface

| Address | Contents |
|---|---|
| `0100-0101` | signature `MC` |
| `0102` | interface version (2) |
| `0103-` | one `LBR` per routine: SCRT call and return, console, SD, file layer, floating point, numbers |

The list is `osapi.inc`. It is append only, and the version goes up when entries are added. `BASIC.BIN` accepts its own
version or later; on an older ROM, or one with no table, it prints `BASIC.BIN NEEDS A NEWER BOOT ROM` and stops.
A fix in a ROM routine means reprogramming the ROM.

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

`F800-F9FF` is the sector buffer and `FA00-FA3F` the driver and boot workspace (`memlayout.inc`).

## Not confirmed (needs the real board)

Everything here was run against the card model in `core.js`, written from the same documents as the driver. Not proven:

- real SCK timing and MISO sampling through the GAL and the 5 V module;
- how long a real card takes in ACMD41, or stays busy after a write (the limits are guesses from the spec);
- real SDSC and v1 cards, slow CMD0 answers, and MMC (not supported);
- read and write speeds;
- data block CRC16, which is neither generated nor checked.
