# COSMAC 1802 — mini-cookie Emulator (banked RAM and SD card)

A small browser-based emulator for the mini-cookie COSMAC CDP1802 system: a 14 KiB ROM (the MON8K monitor plus room for BASIC), two 32 KiB RAM chips (one paged into `4000–7FFF` by a bank register), a bit-banged serial console and an SD card on a bit-banged SPI port.

The project brings together a 1802 CPU emulator, the MON8K ROM monitor, an Intel HEX loader, and a simple 1802 assembler. Everything needed to run the emulator is included in the standalone HTML page.

No installation or external libraries are required to use the browser emulator.

## Features

- CDP1802 CPU emulation.
- 14 KiB ROM (`0000–37FF`), 32 KiB fixed RAM and a second 32 KiB RAM chip banked into `4000–7FFF` (`OUT 5`).
- SD card in SPI mode on `OUT 7` / `EF1`, backed by a raw image you load, create and save in the browser.
- MON8K ROM monitor with serial console.
- Bit-banged serial interface using the 1802 Q and EF3 signals.
- Automatic baud-rate detection when the monitor starts.
- Monitor commands for memory dump, examine, deposit, and program execution.
- Intel HEX loader.
- Built-in 1802 assembler.
- Load assembled programs directly into RAM.
- Terminal keyboard input, paste support, and file-based HEX loading.
- Reset and break controls.
- Standalone HTML version requiring no server or installation.

## Getting started

The easiest way to run the emulator is to open:

`mc1802-8k.html`

in a modern web browser.

The emulator runs entirely in the browser. There is no backend or external dependency.

1. Open `mc1802-8k.html`.
2. Click inside the terminal.
3. Press Enter.
4. The monitor will measure the incoming character timing and determine the serial baud rate.
5. When the monitor prompt appears, you are ready to go.

The default baud-rate selection is 4800.

The emulator assumes a 4 MHz system clock.

## Memory map

The page and `testmini.js` use `core.js` with `map: 'mini'`, the map of the board with the second GAL (see
[../MEMORY-MAP.md](../MEMORY-MAP.md)):

| Address range | Description |
|---|---|
| `0000–37FF` | 14 KiB ROM (the monitor uses `0000–164F`; an erased EEPROM reads `FF` beyond the image) |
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

The older maps are still in `core.js`: `map: 'rom8k'` (8 KiB ROM, one 32 KiB RAM chip at `4000–BFFF`, no ports) and the
MemberCHIP card map (no `map` option). Unmapped memory on those reads `FF`; writes outside RAM are ignored.

The monitor ROM is loaded at address `0000`. `mon8k.bin` is a 14,336 byte image (`0000–37FF`, padded with `FF`); a shorter image is accepted and the rest of the 14 KiB reads `FF`, and bytes past `37FF` in a longer one are ignored, since the GAL never selects the ROM there.

RAM is initialized when the emulator is created. A monitor reset does not clear RAM, matching the intended behavior of the hardware reset.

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

This is a practical functional emulator intended to run the monitor and user programs. It is not intended to model every electrical detail or timing characteristic of a physical 1802 system.

## Serial interface

Serial communication is implemented in software rather than through a memory-mapped UART.

The signal assignments are:

| 1802 signal | Function |
|---|---|
| Q | Transmit data (TXD) |
| EF3 | Receive data (RXD) |

Q is high when the serial line is idle. EF3 represents the inverted receive-line level expected by the monitor.

The monitor derives its bit timing from the first carriage return received after reset. Pressing Enter allows it to measure the incoming serial timing and configure its transmit and receive routines.

The ROM source documents an operating range of approximately 600 to 9600 baud at 4 MHz. The automated monitor tests exercise autobaud at 600, 1200, 2400, 4800, and 9600 baud.

The browser interface offers these baud-rate selections:

- 300
- 600
- 1200
- 2400
- 4800
- 9600

**Note:** 300 baud is selectable in the interface, but the ROM documentation warns that it produces unreliable output at the assumed 4 MHz clock.

## SD card

`OUT 7` drives the card pins, one write per edge, exactly as [../SD-INTERFACE.md](../SD-INTERFACE.md) describes: D0 =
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
memory until you save the image. Nothing is stored between page loads.

## MON8K monitor

The monitor ROM provides a simple serial command interface.

Commands are case-insensitive. Hexadecimal addresses and values are entered without a prefix.

| Command | Description |
|---|---|
| `D [start [end]]` | Dump memory |
| `E [addr]` | Examine and deposit memory |
| `M [addr] b b ...` | Deposit multiple bytes |
| `G [addr]` | Execute code at an address |
| `L` | Load an Intel HEX file |
| `S` | Initialise the SD card, report SDHC or SDSC |
| `R [lba [addr]]` | Read one 512-byte SD block to `addr` (default: current address) |
| `W [lba [addr]]` | Write one SD block from `addr` (**overwrites the card**) |
| `B [lba]` | Boot a wedge from the SD card (header at `lba`, default 1) |
| `H` or `?` | Display help |
| `ESC` or `Ctrl-C` | Abort supported operations |

### Memory dump

Display memory:

```text
D 4000 401F
```

If no address is supplied, the monitor continues from the previous dump address. The default dump length is 128 bytes.

During a dump, any received key stops the operation.

### Examine and deposit

Examine memory starting at an address:

```text
E 4000
```

The monitor displays the current address and byte.

- Enter a hexadecimal byte followed by Enter to deposit it.
- Press Enter alone to leave the byte unchanged and advance.
- Enter `.` to leave examine mode.

ESC or Ctrl-C aborts the operation.

### Deposit multiple bytes

Write several bytes beginning at an address:

```text
M 4000 11 22 33 44 55
```

The monitor verifies deposited bytes by reading them back. Writes to ROM or unmapped memory are rejected.

### Execute a program

Start execution at an address:

```text
G 4000
```

The monitor transfers control to the specified address.

## Running your own programs

The monitor provides a small set of routines that user programs can call.

When a program is started with `G`, the monitor establishes the following register arrangement:

| Register | Purpose |
|---|---|
| R2 | Stack pointer |
| R3 | Program counter |
| R4 | SCRT call entry |
| R5 | SCRT return entry |
| R6 | SCRT link register |

The stack starts at `BFFF` and grows downward. That is in chip A, so it is never banked away; the line buffer at `BE00` is too.

The monitor uses `RE.0` as its serial bit-time constant. User programs should preserve this value if they intend to use the monitor's serial routines.

### Monitor service routines

The monitor provides these service vectors:

| Address | Routine | Description |
|---|---|---|
| `0010` | PUTC | Send character in D |
| `0013` | GETC | Receive character into D |
| `0016` | PHEX2 | Print byte in D as two hex digits |
| `0019` | PUTS | Print a zero-terminated inline string |
| `001C` | CRLF | Send carriage return and line feed |
| `001F` | WARM | Return directly to the monitor prompt |
| `0022` | SDINIT | Initialise the SD card. D = 0 ok, else error code |
| `0025` | SDREAD | Read block `SDLBA` (4 bytes at `BD00`) to `M(RF)`, `RF += 512` |
| `0028` | SDWRITE | Write 512 bytes at `M(RF)` to block `SDLBA`, `RF += 512` |
| `002B` | SDINC | `SDLBA = SDLBA + 1` |

These routines use the monitor's SCRT calling convention.

To call a service, use `SEP R4` followed by the service vector address:

```asm
        SEP     R4
        DW      0010h
```

To return from a user program to the monitor, use:

```asm
        SEP     R5
```

Alternatively, jump directly to the WARM entry at `001F`.

The SD services, the error codes, the `B` boot format and the RAM they use (`BB00–BFFF` is reserved) are described in
[`SD-BOOT.md`](../SD-BOOT.md). The driver source is `sdrom.inc`, included by `mon8k.asm`.

### Example program

This example prints a message through the monitor's PUTS service and returns to the monitor.

```asm
        ORG     4000h

        SEP     R4
        DW      0019h
        DB      "HELLO FROM RAM",13,10,0

        SEP     R5
```

Assemble and load the program, then execute:

```text
G 4000
```

## Intel HEX loading

The monitor supports Intel HEX loading through the `L` command.

```text
L
```

The monitor displays:

```text
SEND HEX
```

It then accepts HEX records without echoing the incoming characters.

The ROM loader handles:

- Record type `00` — data records.
- Record type `01` — end-of-file.
- Record types `03` and `05` — ignored.

Data records are written to memory and checked by reading the data back. Attempts to write to ROM or unmapped memory are counted as errors.

The loader reports the number of bytes loaded when successful.

### Upload timing

The ROM loader does not echo characters, but it cannot receive another line while it is parsing the current one.

The source documents approximately 14 ms of processing time for a 16-byte record.

For reliable uploads, configure your terminal or transfer program with:

- No per-character delay required.
- A line delay of at least 20 ms.

For typed or pasted monitor commands, which are echoed, use a character delay of approximately:

- 3 ms at 4800 baud.
- 2 ms at 9600 baud.

A line delay of approximately 20 ms is also recommended.

The browser's built-in HEX loader is separate from the ROM's serial loader. It parses Intel HEX records in JavaScript and writes the resulting data directly into emulated RAM. Bytes outside `4000–FFFF` are skipped. Bytes for `4000–7FFF` go to whichever half of chip B is selected at that moment.

## Built-in assembler

The browser page includes a small assembler for the CDP1802.

Open it using the **Assembler** button.

The assembler supports the 1802 instruction set used by the project and provides a two-pass assembly process with symbol handling and Intel HEX output.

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

### Assembler workflow

1. Open the assembler.
2. Enter or load an assembly source file.
3. Select **Assemble**.
4. Review the generated listing and any errors.
5. Select **To RAM** to load the assembled program into emulated RAM.
6. Close the assembler and execute the program using the monitor's `G` command.

The assembler can also generate Intel HEX output for use outside the browser emulator.

## Browser controls

The standalone HTML page provides the following controls:

| Control | Function |
|---|---|
| Reset | Reset the CPU and monitor |
| Break | Interrupt the current operation |
| Caps | Convert lowercase keyboard input to uppercase |
| Turbo | Run the emulator as quickly as the browser loop allows |
| Baud | Select the serial baud rate |
| Load HEX | Load an Intel HEX file directly into RAM |
| Paste | Paste terminal input |
| Assembler | Open the built-in assembler |
| SD | Open the SD card panel |
| Keyboard | Toggle the on-screen keyboard |

The terminal also provides buttons for Enter, Esc, Ctrl-C, and Backspace.

TX and RX indicators show serial activity. The SD indicator lights while CS is asserted, and the page shows the bank register (`bank n`).

## Project files

The project is organized around a standalone browser emulator, a reusable CPU core, an assembler, and the monitor ROM source.

| File | Description |
|---|---|
| `mc1802-8k.html` | Complete standalone browser emulator |
| `core.js` | CDP1802 CPU core and serial interface |
| `asm.js` | CDP1802 assembler and Intel HEX generation |
| `mon8k.bin` | 14 KiB ROM image (`0000–37FF`): monitor, padded with `FF` |
| `mon8k.asm` | MON8K monitor assembly source |
| `mon8k.lst` | Monitor assembly listing |
| `test8k.js` | Monitor and functional tests |
| `testmini.js` | Bank register, SD port and SD card tests (`map: 'mini'`) |
| `sdrom.inc` | SD driver, `S` `R` `W` `B` commands and wedge loader (included by `mon8k.asm`) |
| `wedgedemo.asm`, `.bin`, `.lst` | Smallest example wedge: banner, then a block read through the ROM's `SDREAD` |
| `testsdrom.js` | Tests of the ROM's SD commands, services and wedge boot (`map: 'mini'`) |
| `../scripts/mkwedge.py` | Wraps a binary in the wedge boot format, optionally into a card image |
| `banktest.asm`, `.bin`, `.lst` | On-CPU test of the memory map and `OUT 5` |
| `sdtest.asm`, `.bin`, `.lst` | Bit-bang SD driver and on-CPU test of `OUT 7` / `EF1` |
| `testlib.inc` | Shared macros and result printer for the two test programs |
| `stress8k.js` | Serial timing and upload stress tests |
| `break8k.js` | Serial break-handling tests |
| `test.js` | Earlier/legacy emulator test |
| `build.py` | HTML build helper |

The HTML file contains the browser-ready emulator, including the CPU and assembler code. It can be opened directly without running the build helper.

## Running the tests

The automated tests use Node.js.

From the project directory:

```sh
node test8k.js
```

An alternate ROM image can be supplied as an argument:

```sh
node test8k.js mon8k.bin
```

`MAP=mini` runs the same monitor tests on the banked map (the open-bus address changes from `C000` to `3800`, and the
top of memory is RAM):

```sh
MAP=mini node test8k.js
MAP=mini node stress8k.js
MAP=mini node break8k.js
node testmini.js
node testsdrom.js
```

`testsdrom.js` needs `wedgedemo.bin` (included) and `python3` (it runs `scripts/mkwedge.py` to build its card images).
It runs the ROM's own `S`, `R`, `W` and `B` commands and the `0022–002B` services against the card model, on SDHC and
SDSC cards, with block numbers above 16 bits, and covers every `B` failure (no card, no wedge, bad checksum, range).

`testmini.js` needs `banktest.bin`, `sdtest.bin` and `sdtest.lst`, which are included. It checks:

- The bank register: reset state, D2..D0 only, aliasing on a 32 KiB chip B, separate pages on 64 and 128 KiB parts, ports
  1–4 and 6 inert, `INP` inert, `7FFF`/`8000` being different chips.
- The ROM window: marker bytes show `37FF` is ROM and `3800` is open bus, writes to both are ignored, a short image
  reads `FF` beyond its end, and `mon8k.bin` fits in `0000–37FF`.
- The SD card protocol bit by bit through `OUT 7`: init, CRC checks, SDSC and SDHC addressing, read, write, aborts,
  CRC16, busy, the pull-up, and reset behaviour.
- `banktest.bin` and `sdtest.bin` running under the monitor (`G 8000`): all checks printed `ok`, the image holds the
  written block and nothing else changed, and the CRC the CPU received matches. It also prints how long one block read
  takes in emulated cycles.

The functional test exercises:

- Monitor startup and baud-rate detection.
- Memory dump, examine, and deposit.
- ROM and unmapped-memory write protection.
- Intel HEX loading and checksum handling.
- Program execution and return to the monitor.
- ESC and Ctrl-C handling.
- Receive timing tolerance.
- Transmit bit timing.

The serial stress tests can be run separately:

```sh
node stress8k.js
node break8k.js
```

`stress8k.js` exercises serial upload pacing and command-character timing using a bit-level receive signal.

`break8k.js` checks break handling at different points in a long memory dump, including different serial timing phases.

## Building and modifying

The browser-ready version is `mc1802-8k.html`.

The CPU implementation and assembler are also maintained as separate source files:

- `core.js`
- `asm.js`

The monitor ROM source is `mon8k.asm`. Its header documents the intended assembler and ROM-generation commands:

```sh
asl -L -cpu 1802 mon8k.asm
p2bin mon8k.p mon8k.bin -r 0x0000-0x37FF -l 0xFF
```

The test programs are assembled with `asl` (the `.bin` and `.lst` files are committed, as for the monitor):

```sh
asl -L -cpu 1802 banktest.asm
p2bin banktest.p banktest.bin -l 0x00
asl -L -cpu 1802 sdtest.asm
p2bin sdtest.p sdtest.bin -l 0x00
```

They are loaded at `8000`; start them with `G 8000` (`sdtest` also has `G 8003`, a single block read).

The included `build.py` is a helper for generating the HTML pages from `tpl.html`, which is not in this repository. The
SD panel, indicators and the `mini` map were added to the 8K page as patches in `build.py`; the shipped `mc1802-8k.html`
was produced by running those patches against a `tpl.html` reconstructed from the previous shipped page (the
reconstruction first rebuilt the previous page byte for byte). Run `build.py` with your own `tpl.html` and it should give
the same page.

For the 14 KiB ROM change, `mc1802-8k.html` was patched in place instead (its embedded `core.js` and ROM image were
replaced with the current ones and the three on-page texts that quote the map were edited; `build.py` carries the same
text changes). The embedded ROM and core were byte-checked against `mon8k.bin` and `core.js`; the page itself has not
been opened in a browser.

## Limitations

This project is intended to provide a practical, self-contained environment for experimenting with the CDP1802 and running the MON8K monitor.

Some limitations are intentional:

- The SD card is a behavioural model of the specification as documented here; access times are byte counts and the card is not checked against a real one.
- The GAL is not simulated: the memory map and bank register follow `MEMORY-MAP.md`, not the fuse map or the board.
- `INP` from the new ports and a floating MISO are assumptions (`FF` and a pull-up), not measurements.
- Unmapped memory reads return `FF`.
- Serial communication is modeled through Q and EF3 rather than a hardware UART.
- The browser emulator assumes a 4 MHz clock.
- The monitor's serial timing limits the useful baud-rate range.
- The emulator is not a cycle-accurate electrical simulation of a complete physical computer.

Contributions, bug reports, and improvements are welcome.

## License

This project is open source and released under the **MIT License**.

Copyright (c) 2026 David Collins

You are free to use, copy, modify, merge, publish, distribute, sublicense, and sell copies of this software, subject to the conditions of the MIT License.

See the [LICENSE](LICENSE) file for the complete license text.

SPDX-License-Identifier: MIT
