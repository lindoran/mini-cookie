# COSMAC 1802 — 8K ROM / 32K RAM Emulator

A small browser-based emulator for a COSMAC CDP1802 system with an 8 KiB monitor ROM, 32 KiB of RAM, and a bit-banged serial console.

The project brings together a 1802 CPU emulator, the MON8K ROM monitor, an Intel HEX loader, and a simple 1802 assembler. Everything needed to run the emulator is included in the standalone HTML page.

No installation or external libraries are required to use the browser emulator.

## Features

- CDP1802 CPU emulation.
- 8 KiB ROM and 32 KiB RAM memory configuration.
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

The emulated system uses the following memory map:

| Address range | Description |
|---|---|
| `0000–1FFF` | 8 KiB ROM |
| `2000–3FFF` | Unmapped |
| `4000–BFFF` | 32 KiB RAM |
| `C000–FFFF` | Unmapped |

Unmapped memory reads return `FF`. Writes outside RAM are ignored.

The monitor ROM is loaded at address `0000` and occupies the full 8 KiB ROM region.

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

There are no emulated external I/O ports in this memory-map configuration. Unmapped memory is an open bus returning `FF`.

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

The stack is initialized near the top of RAM and grows downward.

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

The browser's built-in HEX loader is separate from the ROM's serial loader. It parses Intel HEX records in JavaScript and writes the resulting data directly into emulated RAM. Bytes outside `4000–BFFF` are skipped.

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
| Keyboard | Toggle the on-screen keyboard |

The terminal also provides buttons for Enter, Esc, Ctrl-C, and Backspace.

TX and RX indicators show serial activity.

## Project files

The project is organized around a standalone browser emulator, a reusable CPU core, an assembler, and the monitor ROM source.

| File | Description |
|---|---|
| `mc1802-8k.html` | Complete standalone browser emulator |
| `core.js` | CDP1802 CPU core and serial interface |
| `asm.js` | CDP1802 assembler and Intel HEX generation |
| `mon8k.bin` | 8 KiB monitor ROM image |
| `mon8k.asm` | MON8K monitor assembly source |
| `mon8k.lst` | Monitor assembly listing |
| `test8k.js` | Monitor and functional tests |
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
p2bin mon8k.p mon8k.bin -r 0x0000-0x1FFF -l 0xFF
```

The included `build.py` is a helper for generating the HTML page. The supplied archive contains the already-built standalone HTML page; it does not include every possible external input needed to reproduce that page from scratch.

## Limitations

This project is intended to provide a practical, self-contained environment for experimenting with the CDP1802 and running the MON8K monitor.

Some limitations are intentional:

- The 8K/32K memory map has no emulated external I/O devices.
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
