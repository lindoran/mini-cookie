# mini-cookie emulator

A browser emulator of the mini-cookie CDP1802 computer: 14 KiB boot ROM, two 32 KiB RAM chips (one banked), a
bit-banged serial console and an SD card on a bit-banged SPI port. Open `mc1802.html`; nothing to install.

1. Click the terminal and press Enter. The boot ROM measures the baud rate.
2. It loads `BASIC.BIN` from the card built into the page and prints `OK`.

`SAVE` writes to the card in memory; **SD → Save image** keeps it. Reset keeps RAM but BASIC starts with an empty
program.

## Controls

| Control | Function |
|---|---|
| Reset, Break | CPU reset; serial break |
| Caps, Turbo, Baud | Upper-case input; run as fast as the browser allows; serial rate (600-9600, 300 gives garbage) |
| Send HEX | Types a file over the serial line, for the ROM's recovery prompt (eject the card, then Reset) |
| Paste | Paste as typed input |
| Assembler | 1802 assembler. **To RAM** loads the result, **Run** starts it while BASIC waits at its prompt |
| SD | New, load, save, eject a card image; SDHC/SDSC; command log |

**Run** is an emulator shortcut that starts the code directly. From BASIC, use `CALL addr` or `USR(addr)`
([../doc/basic.md](../doc/basic.md)). The starting example uses the entry table in `../basic/entry.inc` and ends with a warm
start. `CALL 62000` runs it too, but the warm start ends a running program and closes its files; end with `SEP R5` to
return to BASIC instead.

## Memory map

| Address range | Description |
|---|---|
| `0000–37FF` | 14 KiB ROM (boot ROM; an erased EEPROM reads `FF` beyond the image) |
| `3800–3FFF` | 2 KiB window, nothing fitted (`/XSEL`): reads `FF`, writes ignored |
| `4000–7FFF` | 16 KiB window onto chip B; `OUT 5` picks which half |
| `8000–FFFF` | Chip A, 32 KiB, never banked |

Chip B is a 32 KiB part, so the bank register's D0 selects the half and D1/D2 are not connected: banks 2 and 3 alias
0 and 1, and only D2..D0 of the byte are latched. `chipBKB: 64` or `128` in the options models a larger part with
B1/B2 wired (banks then no longer alias). Code that switches banks must run from `8000–FFFF`.

| Port | Effect |
|---|---|
| `OUT 5` | Bank register (D2..D0) |
| `OUT 7` | SD port: D0 = CS asserted, D1 = SCK, D2 = MOSI |
| `OUT 1–4`, `OUT 6` | Nothing |
| `INP n` | Nothing drives the bus: reads `FF` and stores `FF` at `M(R(X))` |

Reset (the page's Reset button, `reset()` in the API) clears the bank register and sets the SD port to CS deasserted,
SCK low, MOSI high. RAM and the card's own state are kept. `EF1` is the card's MISO: `B1` branches when MISO is 1.

The older 8K map is still in `core.js` as `map: 'rom8k'`; no software here runs on it. The ROM image is `bootrom.bin`.

RAM is initialized when the emulator is created. A reset does not clear RAM, matching the intended behavior of the hardware reset.

## CPU and hardware emulation

The CPU implementation is in `core.js`.

It models the CDP1802 registers and processor state, including:

- Sixteen 16-bit registers, R0–RF.
- D data register.
- DF data flag.
- P and X register selectors.
- T register.
- Interrupt enable state.
- Q output.
- EF input flags.
- CPU execution and cycle counting.

The serial interface is implemented as a peer connected to the processor's Q and EF3 signals.

The `mini` map has two output ports (`OUT 5`, `OUT 7`) and `EF1`; see the memory map above and the SD card section below. The older maps have no I/O ports.

This is a practical functional emulator intended to run the boot ROM, BASIC and user programs. It is not intended to model every electrical detail or timing characteristic of a physical 1802 system.

## Serial

Q is TXD (idle high), EF3 is the inverted RXD. The boot ROM takes its bit time from the first Enter. A HEX file needs a
line delay of at least 20 ms. At 600 baud use CR line endings only. `testserial.js` prints the character delay that
echoed (typed or pasted) input needs at each rate.

## SD card

`OUT 7` drives the card pins, one write per edge, exactly as [../doc/sd-interface.md](../doc/sd-interface.md) describes: D0 =
CS asserted, D1 = SCK, D2 = MOSI, SPI mode 0, MSB first. MISO comes back on `EF1`. A card that is missing, or
deselected, reads 1 (a pull-up is assumed).

The model is `SDCard` in `core.js`. It answers CMD0, CMD8 (SDHC only), CMD16, CMD17, CMD24, CMD55, ACMD41, CMD58 and
CMD59, checks the CRC7 of CMD0 and CMD8 (of every command after CMD59), returns the CRC16 with each block read and
writes sectors into the image. Other commands get an illegal-command R1. Not modelled: CMD9/CMD10, multi-block
transfers, erase, write protect, UHS or SD-mode signalling.

Behaviour worth knowing when you write a driver:

- A card needs CMD0 before anything else and 74 clocks with CS high first; CMD0 without them still works but is
  flagged in the log.
- R1 arrives one idle byte after the command (`ncr`), the data token two idle bytes after R1 for CMD17 (`nac`), and the
  write data response is `E5` followed by 4 bytes of busy (DO low) (`busy`). These are byte counts, not times; they are
  options (`sd: { ncr, nac, busy, initPolls, sdhc }`).
- ACMD41 stays idle for `initPolls` (2) polls, then ready. CMD55 and the card's state survive CS going high.
- SDHC (default) takes block numbers; `sdhc: false` makes an SDSC card with byte addresses, no CMD8 and no CCS.
- A mistake is logged with a `!` in the SD panel: bad CRC, MOSI changing in the same `OUT 7` as SCK rising, a command
  sent while data is still pending, an out-of-range block.

In the browser, **SD** opens a panel to create a blank card (1, 8 or 32 MB), load a raw image (a multiple of 512
bytes), save the image back to a file, eject, switch SDHC/SDSC, and see the last commands. Writes live in the page's
memory until you save the image. Nothing is stored between page loads: each load starts with a new card holding `BASIC.BIN`.

## Assembler

### Directives

| Directive | Description |
|---|---|
| `ORG` | Set the assembly address |
| `DB` | Define bytes |
| `BYTE` | Define bytes |
| `DW` | Define words |
| `DS` | Reserve space |
| `EQU` | Define a symbol |
| `END` | End assembly |

### Number formats

The assembler accepts several number formats:

```asm
        LDI     12
        LDI     0Ch
        LDI     $0C
        LDI     0x0C
        LDI     'A'
```

It also supports `HIGH(x)` and `LOW(x)` expressions.

Register names use the conventional `R0` through `RF` notation.

## Files

| File | Description |
|---|---|
| `bootrom.asm`, `.bin`, `.lst` | The boot ROM (see `../doc/boot.md`) |
| `sdrom.inc`, `fs.inc`, `fsline.inc`, `fat16.inc` | SD driver, FAT16 files and text lines (used by BASIC too); `BASIC.BIN` loader |
| `fpmath.inc`, `numlib.inc` | Floating point, number conversion (in the ROM, used by BASIC) |
| `core.js`, `asm.js`, `stackwater.js` | CPU, card and serial model; assembler; stack measurement |
| `tpl.html`, `build.py`, `mc1802.html` | Page source, builder, built page (`mc1802-8k.html` only forwards to it) |
| `banktest.*`, `sdtest.*`, `testlib.inc` | Board tests for the memory map and SD port |

## Building and testing

Needs `asl`, `p2bin`, `p2hex`, Node, `python3`, `dosfstools` and `mtools`.

```sh
../basic/build.sh          # BASIC and boot ROM, their tests
python3 build.py           # the web page (after build.sh)
node testmini.js           # bank register, SD model, banktest and sdtest
node testserial.js         # serial timing and break
node testfp.js             # floating point in the boot ROM
node testfs.js             # file layer in the boot ROM
```

`banktest` and `sdtest`: `asl -L -cpu 1802 x.asm && p2bin x.p x.bin -l 0 && p2hex x.p x.hex -F Intel`.

## Limitations

- The SD card is a behavioural model; access times are byte counts.
- The GAL is not simulated: the map follows `../doc/memory-map.md`, not the fuse map or the board.
- `INP` from the ports and a floating MISO are assumptions (`FF`, pull-up).
- Not a cycle-accurate electrical simulation; 4 MHz is assumed.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 David Collins.
