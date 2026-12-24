# Mini Cookie

Mini Cookie is a COSMAC 1802 computer design for the 1/2 ElectroCookie breadboard. This repository brings together the hardware support files, Arduino firmware, and a browser-based emulator of the board: 14 KiB ROM (monitor plus room for BASIC), two 32 KiB RAM chips (one banked), and the SD card port.

[Run the Mini Cookie emulator on GitHub Pages](https://lindoran.github.io/mini-cookie/emulator/mc1802-8k.html).

## Memory map (hardware)

A second GAL22V10 (`GAL/memory-map/memmap2-14k.pld`) decodes memory and holds a small bank register. Full details, pin list
and software rules are in [MEMORY-MAP.md](MEMORY-MAP.md).

| Range | Size | What |
| :-- | :-- | :-- |
| `0000-37FF` | 14 KiB | ROM: monitor, with room for BASIC (never banked). Needs a 16 KiB or larger EEPROM, see [MEMORY-MAP.md](MEMORY-MAP.md#11-what-the-rom-chip-has-to-be) |
| `3800-3FFF` | 2 KiB | Expansion / I-O window (`/XSEL` output, nothing fitted) |
| `4000-7FFF` | 16 KiB | RAM chip B (32 KiB part): one 16 KiB half visible, chosen by the bank register |
| `8000-FFFF` | 32 KiB | RAM chip A, fixed (code, SD buffer, stack) |

At reset the bank register is 0, which gives a flat 48 KiB of RAM at `4000-FFFF`. The other half of chip B (16 KiB)
is reached by writing the bank register. The stack lives at the top of memory (`FFFF`, growing down) and is never
banked.

## I/O ports

| Port | Use |
| :-- | :-- |
| `OUT 5` | Memory bank register: D0 selects the 16 KiB half of chip B shown at `4000-7FFF` (D1, D2 spare) |
| 6 | Reserved (hardware shift-register upgrade for the SD card, not built) |
| `OUT 7` | SD card: CS, SCK, MOSI (see [SD-INTERFACE.md](SD-INTERFACE.md)) |
| 1-4 | Free |

## FAT16 disk images

Create an SD card image with only the Python standard library:

```sh
python3 scripts/mkfat16.py -o card.img basic/basic.bin --partition
python3 scripts/mkfat16.py -o card.img --file BASIC.BIN=basic/basic.bin --file README.TXT=README.md
```

The tool creates superfloppy FAT16 images by default. `--partition` adds an MBR FAT16 partition at LBA 2048,
matching the ROM's partition support. Use `--size-mib`, `--spc`, `--root-entries`, or `--label` for layout options;
source directories copy their top-level files. The mini-cookie ROM uses the root directory and 8.3 names, so an explicit
`--file SOURCE=NAME.EXT` target name is useful for files with dots or long host names.

Serial uses `Q` (out) and `EF3` (in). `EF1` is the SD card's MISO.

> **Emulator:** the browser emulator models this map: the second RAM chip, the bank register (`OUT 5`) and the SD
> port (`OUT 7`, `EF1`, with a card you load from an image file). It follows the documents in this repository; nothing
> in it has been compared with the real board. See [emulator/README.md](emulator/README.md).
