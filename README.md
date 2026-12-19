# Mini Cookie

Mini Cookie is a COSMAC 1802 computer design for the 1/2 ElectroCookie breadboard. This repository brings together the hardware support files, Arduino firmware, and a browser-based emulator for an 8 KiB monitor ROM and 32 KiB of RAM.

[Run the Mini Cookie emulator on GitHub Pages](https://lindoran.github.io/mini-cookie/emulator/mc1802-8k.html).

## Memory map (hardware)

A second GAL22V10 (`GAL/memmap2.pld`) decodes memory and holds a small bank register. Full details, pin list
and software rules are in [MEMORY-MAP.md](MEMORY-MAP.md).

| Range | Size | What |
| :-- | :-- | :-- |
| `0000-1FFF` | 8 KiB | Monitor ROM (never banked) |
| `2000-3FFF` | 8 KiB | Reserved for expansion (`/XSEL` output, nothing fitted) |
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

Serial uses `Q` (out) and `EF3` (in). `EF1` is the SD card's MISO.

> **Emulator:** the browser emulator still models the original map (8 KiB ROM, RAM at `4000-BFFF`). It does not yet
> emulate the second RAM chip, the bank register, or the SD port.
