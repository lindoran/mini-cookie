# Mini Cookie

Mini Cookie is a COSMAC 1802 computer design for the 1/2 ElectroCookie breadboard. This repository brings together the hardware support files, Arduino firmware, and a browser-based emulator of the board: a 14 KiB boot ROM that loads BASIC from an SD card, two 32 KiB RAM chips (one banked), and the SD card port.

[Run the Mini Cookie emulator on GitHub Pages](https://lindoran.github.io/mini-cookie/emulator/mc1802.html).

**Status: no hardware has been assembled yet. Everything runs, and has been tested, only in the emulator.**

## Building

`./build.sh` builds the boot ROM, BASIC, the board tests and the web page, and runs every test. The tools it needs are
listed at the top of the script.

## Documentation

| Document | What is in it |
| :-- | :-- |
| [doc/basic.md](doc/basic.md) | The BASIC language, files, machine code, limits |
| [doc/internals.md](doc/internals.md) | BASIC and boot ROM design, jump table, RAM use, SD driver |
| [doc/memory-map.md](doc/memory-map.md) | Address map, bank register, I/O ports, memory GAL |
| [doc/boot.md](doc/boot.md) | Boot sequence, error messages, HEX recovery |
| [doc/filesystem.md](doc/filesystem.md) | FAT16 file layer and its calls |
| [doc/sd-interface.md](doc/sd-interface.md) | SD card wiring, GAL, bring-up |
| [rom/README.md](rom/README.md) | Boot ROM sources and tests |
| [emulator/README.md](emulator/README.md) | Using and testing the emulator |
| [Arduino/README.md](Arduino/README.md) | ATtiny85 clock and reset firmware |
| [WORKPLAN.md](WORKPLAN.md), [DOCPLAN.md](DOCPLAN.md), [ROMPLAN.md](ROMPLAN.md) | Open work, decisions, documentation plan |
| [doc/history.md](doc/history.md) | Finished steps and session log |
| [doc/cdp1802.pdf](doc/cdp1802.pdf) | CPU data sheet |

## FAT16 disk images

Create an SD card image with only the Python standard library:

```sh
python3 scripts/mkfat16.py -o card.img basic/basic.bin --partition
python3 scripts/mkfat16.py -o card.img --file basic/basic.bin=BASIC.BIN --file README.md=README.TXT
```

The tool creates superfloppy FAT16 images by default. `--partition` adds an MBR FAT16 partition at LBA 2048,
matching the ROM's partition support. Use `--size-mib`, `--spc`, `--root-entries`, or `--label` for layout options;
source directories copy their top-level files. The mini-cookie ROM uses the root directory and 8.3 names, so an explicit
`--file SOURCE=NAME.EXT` target name is useful for files with dots or long host names.

> **Emulator:** the browser emulator models this map: the second RAM chip, the bank register (`OUT 5`) and the SD
> port (`OUT 7`, `EF1`, with a card you load from an image file). It follows the documents in this repository; nothing
> in it has been compared with hardware. See [emulator/README.md](emulator/README.md).
