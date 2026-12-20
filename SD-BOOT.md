# SD card services and wedge boot (MON8K)

The monitor ROM contains a small SD driver (`emulator/sdrom.inc`) so that a **wedge** (a DOS or file-system layer that lives
in RAM) can be loaded from the card without being burned into the EEPROM, and without carrying its own bit-bang driver. The
ROM knows nothing about FAT. It reads raw blocks; the wedge is the thing that understands the file system.

Hardware: [`SD-INTERFACE.md`](SD-INTERFACE.md) (`OUT 7` = CS/SCK/MOSI, `EF1` = MISO, SPI mode 0). Memory:
[`MEMORY-MAP.md`](MEMORY-MAP.md).

## Monitor commands

| Command | Effect |
|---|---|
| `S` | Initialise the card. `SD OK SDHC`, `SD OK SDSC`, or `SD ERR nn` |
| `R [lba [addr]]` | Read block `lba` to `addr` (default: the current address). Leaves the current address at `addr`, so `D` shows the block |
| `W [lba [addr]]` | Write 512 bytes from `addr` to block `lba`. **Destroys what was there.** `lba` 0 is the partition table |
| `B [lba]` | Load and run the wedge whose header sector is at `lba` (default 1) |

`lba` is up to 8 hex digits. `R`, `W` and `B` initialise the card first if it is not initialised yet. After swapping a
card, run `S` (the monitor cannot see a card change).

## Services for the wedge

SCRT calls, like the other monitor services (`SEP R4`, `DW vector`):

| Vector | Name | In | Out |
|---|---|---|---|
| `0022` | SDINIT | - | D = error code, 0 = ok |
| `0025` | SDREAD | `SDLBA` = block, `RF` = buffer | D = error code; `RF += 512` |
| `0028` | SDWRITE | `SDLBA` = block, `RF` = source | D = error code; `RF += 512` |
| `002B` | SDINC | - | `SDLBA += 1` |

`SDLBA` is 4 bytes, big endian, at **`BD00`**: the block number as the host sees it. On an SDSC card the driver multiplies
it by 512 itself, so a wedge never needs to know which kind of card it has (the type is at `BD04`: 1 = SDSC, 2 = SDHC).
SDREAD and SDWRITE call SDINIT first if the card is not initialised.

Clobbered: D, DF, R8, R9, RA, RB, RC, RD, and RF as described. Preserved: R2 (the driver uses under 16 bytes of stack),
R4-R6, R7, RE.0 (the serial bit time), R1 and `SDLBA`. Each 512-byte read takes about 105 ms and a write about 190 ms at
4 MHz (emulated; see "Not confirmed").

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

## RAM the ROM uses

All of it is in chip A, so the bank register does not matter:

| Address | Use |
|---|---|
| `BB00-BCFF` | boot scratch sector (header of the wedge being loaded). Free for the wedge once it runs |
| `BD00-BD0F` | driver workspace: `SDLBA`, type, command argument, OCR, last R1, boot sector counter |
| `BE00-BE5D` | monitor line buffer (as before) |
| `BE5E-BFFF` | monitor stack (as before) |

The workspace sits just under `BUF` (`SDW = BUF-100h`, `SDBUF = SDW-200h`), so it follows if you move the stack and buffer
to the top of RAM later.

## Wedge image format

The wedge lives in raw blocks outside any file system. Default: header at block 1, payload from block 2. On an MBR card
whose first partition starts at block 2048 (the usual alignment), blocks 1-2047 are unused, so a wedge of up to about 1 MB
fits there without touching the FAT volume. Check `fdisk -l` before writing.

| Header offset | Content |
|---|---|
| 0-1 | `"WD"` |
| 2-3 | load address (big endian) |
| 4-5 | entry address (big endian) |
| 6 | payload sectors, 1-127 |
| 7 | check byte: `(-sum of all payload bytes) & FF` |
| 8-511 | unused (zero) |

The payload follows in the next `n` blocks and is read straight to the load address (no copy), padded with zeros to a
whole block. `B` then adds up the payload as loaded plus the check byte and refuses to run it unless the sum is 0, so a
wrong load address (ROM, open bus) is caught as well as a bad read. It refuses (`RANGE`) a load that would cover
`BB00-BFFF` or run past `FFFF`; a load at `C000` or above is fine.

`B` prints `LOAD aaaa RUN eeee` and then starts the wedge exactly as `G` would: P = R3, X = R2, R4/R5 = SCRT call/return,
the stack valid. `SEP R5` returns to the monitor prompt. The card is initialised and the services work.

Messages: `NO WEDGE` (no `"WD"`, or zero sectors), `RANGE`, `CHECKSUM`, `SD ERR nn`.

## Making and writing an image

```sh
asl -L -cpu 1802 wedgedemo.asm && p2bin wedgedemo.p wedgedemo.bin -l 0x00
python3 scripts/mkwedge.py wedgedemo.bin --load 8000 -o wedge.img     # header + payload
python3 scripts/mkwedge.py wedgedemo.bin --load 8000 --into card.img  # into an image file, LBA 1
sudo dd if=wedge.img of=/dev/sdX bs=512 seek=1 conv=notrunc           # onto a real card: CHECK sdX first
```

`wedgedemo.asm` is deliberately not a DOS. It prints a banner and reads block 5 through `SDREAD`, to show that a wedge can
use the ROM's driver.

## Not confirmed (needs the real board)

All of the above was run against the card model in `core.js`, which was written from the same documents as the driver.
That proves the logic and the command sequence; it does not prove these:

- the real SCK timing and MISO sampling through the GAL and the 5 V module (the driver clocks about 40 kHz and samples
  after the rising edge, which is conservative, but nothing has measured it);
- how long a real card takes in ACMD41, or stays busy after a write (the limits above are generous guesses from the
  spec, not measurements);
- real SDSC and v1 cards (only the model's SDSC mode exercises that path), MMC cards (not supported), and cards that
  answer CMD0 slowly (the driver retries three times);
- the read and write speeds, which are counts of emulated machine cycles;
- the CRC16 of data blocks, which is neither generated nor checked (the 8-bit wedge check byte is the only integrity check);
- `mc1802-8k.html`: only its embedded ROM was replaced (byte-checked); the page itself was not opened in a browser here.
