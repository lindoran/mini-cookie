# mini-cookie — Memory Map, GAL #2 and Bank Register

GAL #2 (a GAL22V10, the same part as the SD GAL) does two jobs:

1. It decodes the 64 KB address space into a 14 KB ROM, a 2 KB expansion/I-O window, and two 32 KB RAM chips.
2. It holds a small bank register that chooses which 16 KB half of the new RAM chip appears at `4000-7FFF`.

It is written in the same style as the SD GAL (`mcsd.pld`): same control inputs, registers clocked by `TPB`,
loaded only during an `OUT` to its own port, cleared by `CLEAR`.

Source: [`GAL/memory-map/memmap2-14k.pld`](GAL/memory-map/memmap2-14k.pld) (GALasm syntax) →
[`memmap2-14k.jed`](GAL/memory-map/memmap2-14k.jed). This is the current map.
[`memmap2.pld`](GAL/memory-map/memmap2.pld) / `.jed` in the same folder are the first version (8 KB ROM at
`0000-1FFF`, 8 KB expansion at `2000-3FFF`); they are kept for reference and decode everything else identically.
Equation-level check of both versions together with the SD GAL: [`check.py`](scripts/memory-map-test/check.py).

> **Status.** `memmap2-14k.pld` assembles with GALasm 2.1, and the committed `memmap2-14k.jed` is byte-identical to
> a fresh assembly of it. `check.py` checks the equations as written, for all 65,536 addresses and every
> `N`/`MRD`/data combination, together with `mcsd.pld`. It is **not** a fuse-map simulation and **nothing has been
> run on hardware**. The bus-protocol assumptions are checked against the CDP1802 datasheet in
> [section 9](#9-datasheet-check-and-what-is-still-open).

---

## 1. Address map (CPU view)

| Range | Size | What | Select | Banked? |
|---|---|---|---|---|
| `0000-37FF` | 14 KB | EEPROM (monitor at the bottom, BASIC above it) | `/ROMCE` | No — reset vector lives here |
| `3800-3FFF` | 2 KB | Expansion / I-O window | `/XSEL` | — (nothing on the board yet; reads as open bus) |
| `4000-7FFF` | 16 KB | RAM chip **B** (new), one 16 KB half at a time | `/CEB` | **Yes** — bit `B0` picks the half |
| `8000-FFFF` | 32 KB | RAM chip **A** (original) | `/CEA` | No — stack lives here |

Reset state is bank 0, which gives a flat, contiguous **48 KB of RAM at `4000-FFFF`**.
Anything written for a flat map keeps working until it deliberately switches banks.

```
 0000 ┌──────────────┐
      │              │
      │ ROM 14K      │  fixed: monitor, BASIC
      │              │
 3800 ├──────────────┤
      │ window 2K    │  /XSEL only (I/O, expansion)
 4000 ├──────────────┤  ◄── chip B window, 16K
      │ B page 0 / 1 │  banked by B0
 8000 ├──────────────┤
      │              │
      │ chip A 32K   │  fixed: code, SD buffer, stack
      │              │
 FFFF └──────────────┘  ◄── stack top, grows down
```

Chip B is 32 KB but only a 16 KB window is visible at once, so the other half is hidden until the bank
register selects it. Total RAM is 64 KB; 48 KB is visible at any moment.

The SD interface decodes by **I/O port, not by address** (`SD-INTERFACE.md`), so it uses none of this map.
The memory decode that exists today is not in the repository; this GAL replaces it.

The ROM now ends at `37FF`, not `1FFF`: the GAL gives the ROM the whole low 16 KB *except* the top 2 KB, which
becomes the `/XSEL` window. The 6 KB gained is `2000-37FF`; the window shrank from 8 KB to 2 KB. A memory-mapped
device on `/XSEL` sees `A10-A0` straight from the bus (2 KB), and the window is open bus until something is
fitted. The 1802's `OUT`/`INP` ports are still free for I/O as before (ports 1-4); the window is for devices that
want to look like memory.

### 1.1 What the ROM chip has to be

The GAL only selects the ROM; the chip itself has to be big enough to answer in `2000-37FF`. With `A13` now a
live ROM address line (the old 8 KB map never used it), an 8 KB part (28C64 and the like) would **not** work: it has
no `A13` pin, so `2000-37FF` would just repeat `0000-17FF`. Use a 16 KB or larger part (27C128, 28C128, or a 32 KB
28C256 / 27C256) with:

- `A0-A12` from the address bus as before and **`A13` connected** to the latched `A13`.
- On a 32 KB part, `A14` tied low (or to the latched `A14`, which is always 0 when `/ROMCE` is asserted). Only the
  lower 16 KB of the chip is ever selected.
- `/CE` = `/ROMCE`, `/OE` = `/MRD`, as before.

The monitor image `emulator/mon8k.bin` is now 14,336 bytes (`0000-37FF`, padded with `FF`). Program it at address 0 of
the chip. Today's code ends at `164F`, so `1650-37FF` (about 10 KB) is free for BASIC, and for the remaining ROM-side
routines.

## 2. Chip selects

All decodes use the **latched** high address byte `A15-A11`. The low address byte and `A8-A10` go to the RAMs
and ROM directly, as before, and `A11-A13` also go to the ROM (`A13` is new, see 1.1); `A11` and `A12` are also taken
into the GAL, on its spare macrocell pins 22 and 21.

| Output | Active when | Equation |
|---|---|---|
| `/ROMCE` | `A15 A14 = 00`, and not `A13 A12 A11 = 111` | `/ROMCE = /A15 * /A14 * /A13 + /A15 * /A14 * /A12 + /A15 * /A14 * /A11` |
| `/XSEL` | `A15 A14 A13 A12 A11 = 00111` | `/XSEL = /A15 * /A14 * A13 * A12 * A11` |
| `/CEB` | `A15 A14 = 01` | `/CEB = /A15 * A14` |
| `/CEA` | `A15 = 1` | `/CEA = A15` |

The four selects are mutually exclusive and cover every address. `check.py` confirms this.

Chip A's `A14` comes straight from the CPU address latch. It never passes through this GAL, so the stack at
the top of memory can't be banked away.

## 3. Bank register

Three flip-flops inside the GAL, write-only, cleared by reset.

| Bit | Pin | Use today | Use later |
|---|---|---|---|
| `B0` | 18 | Chip B `A14` — selects the 16 KB half in `4000-7FFF` | — |
| `B1` | 19 | Not connected | Chip B `A15` if chip B becomes a 128 KB part |
| `B2` | 20 | Not connected | Chip B `A16`, likewise |

With the 32 KB chip fitted, only `B0` has any effect. Writing `B1`/`B2` is harmless, and a program can detect a
larger RAM by writing a pattern to a page and seeing whether it aliases page 0.

### 3.1 How the register is written

```
OUT 5        ; N2 N1 N0 = 101; the data byte comes from M(R(X)); D2..D0 -> B2..B0
```

Each bit follows the same pattern as the SD registers: load when `N = 101` and `MRD` is low, otherwise hold.

```
B0.R = N2*/N1*N0*/MRD*D0 + /N2*B0 + N1*B0 + /N0*B0 + MRD*B0
```

- The register is clocked by `TPB`, which pulses every machine cycle. It only changes while `OUT 5` is executing.
- `INP 5` is ignored: `MRD` is high on an input cycle, so the load term is false.
- `N0-N2` are zero during ordinary instruction fetches and data accesses, so those never disturb the register.
- `AR = /CLRn` clears the register asynchronously when `CLEAR` goes low. The ATF22V10 also clears its registers at
  power-up.

**Read-back:** none. Keep a shadow copy of the current bank in fixed RAM.

### 3.2 Why port 5

| Port | Owner |
|---|---|
| 1-4 | free |
| **5** | **bank register** |
| 6 | reserved: the SD document's hardware shift-register upgrade (74HCT299) |
| 7 | SD card port (CS/SCK/MOSI) |

Port 0 is not an I/O instruction. The monitor (`mon8k.asm`) doesn't use `INP`/`OUT` at all; its serial port is
`Q` out and `EF3` in. To move the bank register to another free port, change the three `N` literals in each
register equation. The cost is the same for any port.

## 4. Pin list

Control pins are in the same positions as the SD GAL (1-9) so the two chips can share wiring.

| Pin | Name | Dir | Connects to |
|---|---|---|---|
| 1 | `TPB` | in (clock) | CPU `TPB` |
| 2 | `N0` | in | CPU `N0` |
| 3 | `N1` | in | CPU `N1` |
| 4 | `N2` | in | CPU `N2` |
| 5 | `MRD` | in | CPU `MRD` |
| 6 | `D0` | in | data bus bit 0 |
| 7 | `D1` | in | data bus bit 1 |
| 8 | `D2` | in | data bus bit 2 |
| 9 | `CLRn` | in | CPU `CLEAR` |
| 10 | `A15` | in | latched high address |
| 11 | `A14` | in | latched high address |
| 12 | `GND` | — | |
| 13 | `A13` | in | latched high address |
| 14 | `ROMCE` | out | EEPROM `/CE` (EEPROM `/OE` = `/MRD`) |
| 15 | `XSEL` | out | `3800-3FFF` window, expansion connector, optional |
| 16 | `CEB` | out | RAM chip B `/CE` |
| 17 | `CEA` | out | RAM chip A `/CE` |
| 18 | `B0` | out | RAM chip B `A14` |
| 19 | `B1` | out | spare |
| 20 | `B2` | out | spare |
| 21 | `A12` | in | latched high address (macrocell used as an input) |
| 22 | `A11` | in | latched high address (macrocell used as an input) |
| 23 | NC | — | spare macrocell |
| 24 | `VCC` | — | |

All 12 dedicated input pins are used, plus two macrocell pins (21, 22) as inputs. The GAL22V10 allows this because
neither macrocell has an output term: their output enables are off, so the pins are inputs only. Both RAMs share `/OE` = `/MRD` and `/WE` = `/MWR` straight from the CPU. The GAL is
not in the read or write strobe path.

## 5. Overlap check against the SD interface

Compared against `SD-INTERFACE.md` and `GAL/mcsd.pld`:

| Resource | SD GAL | GAL #2 | Overlap? |
|---|---|---|---|
| I/O port | `OUT 7` (`INP 7` ignored); port 6 reserved | `OUT 5` (`INP 5` ignored) | **No** |
| Flag inputs | `EF1` = MISO | none | No (`EF2` also still free; `EF3` is the serial port) |
| `Q` | not used | not used | No |
| Memory addresses | none | `0000-FFFF` decode | No |
| Data bus | reads `D0-D2` only | reads `D0-D2` only | No — neither drives the bus; each loads only on its own port |
| Shared inputs | `TPB, N0-N2, MRD, D0-D2, CLEAR` | same | Shared, read-only |
| Outputs | `CSn, SCK, MOSI, EF1` | selects, `B0-B2` | No shared outputs |

`check.py` runs both sets of equations over all 8 `N` codes × `MRD` × all data values and confirms that `OUT 5`
loads only the bank register, `OUT 7` loads only the SD register, and `INP` and every other `N` code change
neither. Both clear on `CLEAR`.

Things the shared wiring changes:

- **Loading.** `TPB`, `MRD`, `N0-N2`, `D0-D2` and `CLEAR` each drive two GAL inputs now. `MRD` is the heaviest:
  it also drives the `/OE` pins of the ROM and both RAMs, roughly 40 pF of pin capacitance (typical figures, not
  from the datasheet) plus wiring, against the 50 pF the CPU outputs are specified into. See section 9.
- **Software.** Bit-bang SPI does one `OUT 7` per edge using bytes read from `M(R(X))`. Keep that byte table
  in fixed memory (ROM or `8000-FFFF`). The 512-byte sector *destination* may sit in the `4000-7FFF` window, but
  don't change the bank until the transfer is done.

## 6. Software rules

1. **Switch banks from fixed memory.** The code that executes `OUT 5` must be in ROM or in `8000-FFFF`. The
   instruction after `OUT` is fetched from whatever is mapped by then.
2. **Keep the stack, interrupt handler and the SD bit tables in `8000-FFFF`.** None of them may sit in
   `4000-7FFF`.
3. **Keep a shadow of the bank register** in fixed RAM, since it can't be read back.
4. **Don't leave a bank-switched pointer live across a switch.** Anything in `4000-7FFF` changes meaning
   when `B0` changes.

Setting the bank from `D` (monitor convention, `X = 2`, `R2` points at a free byte):

```asm
BANKPORT equ    5

SETBANK:
        str     r2              ; M(R2) = D
        out     BANKPORT        ; latch D2..D0 -> B2..B0, R2++
        dec     r2              ; restore R2
        ; ...store D to the shadow byte, then return
```

`OUT` increments `R(X)`, hence the `dec`.

## 7. What the bank is good for

- **BASIC:** at reset it sees a flat `4000-FFFF`, so an unmodified interpreter works. A bank-aware one can park
  program text or arrays in the second half of chip B.
- **File system:** the hidden half of chip B (16 KB) can hold a sector cache, a FAT cache or a small RAM disk,
  filled directly from the SD card (see rule above).
- **Growth:** swapping chip B for a larger SRAM needs no GAL change. Wire `B1`/`B2` to its extra address pins.

Not done, deliberately: banking chip A. Its upper half has to stay put for the stack, and a switchable `8000-BFFF`
window would then alias the fixed `C000-FFFF` half.

## 8. Resource use

| | Used | Available |
|---|---|---|
| Input pins | 14 (12 dedicated + 2 macrocell pins) | 12 + 10 |
| Macrocells as outputs | 7 (and 2 more as inputs) | 10 |
| Product terms per output | 3 (`/ROMCE`), 1 (other selects), 5 (register bits) | 8-16 |

## 9. Datasheet check and what is still open

Checked against the Intersil CDP1802A/AC/BC datasheet (March 1997):

| Assumption | Datasheet | Result |
|---|---|---|
| `MRD` is low during `OUT`, high during `INP` | Table 2 (`OUT`: `MRD`=0, `MWR`=1; `INP`: `MRD`=1, `MWR`=0); signal description: `MRD` high = I/O to CPU, low = memory to I/O | Confirmed |
| `N0-N2` are zero except during an I/O instruction | "The N bits are low at all times except when an I/O instruction is being executed" | Confirmed |
| `OUT` puts the memory byte on the bus, valid at the end of the cycle | Figure 11 and Table 2 | Confirmed |
| `TPB` is a usable output strobe | Figure 11 shows the datasheet's own strobe as `MRD` • `TPB` • `N`. `TPB` is the pulse in clock 7 of each machine cycle (Figure 5), after the `N` lines and memory data have settled | Consistent. Our rising `TPB` edge with `MRD` low and the `N` decode in the equations is that strobe, latched at its leading edge |
| Latched high address (`A15-A11`) is stable for the chip selects | High address is valid before `TPA` and held after its trailing edge (`TPA` trailing edge latches it) | Consistent, assuming a latch clocked by `TPA` |
| `CLEAR` clears the register | `CLEAR` low gives Load or Reset mode, and `TPA`/`TPB` are suppressed while it is held, so the clear is asynchronous (`AR`) | Consistent |

Datasheet points that matter for this design:

- **CPU output drive** is weak: 1.1 mA sink and 0.27 mA source minimum at 5 V, with delays specified into 50 pF.
  That's fine for CMOS inputs. Keep `MRD` wiring short, and add a buffer only if a scope shows slow edges.
- **Clock rating:** the A and AC parts are rated 3.2 MHz at 5 V; only the BC is rated 5 MHz. If the CPU runs from the
  4 MHz output of the ATtiny, it must be a CDP1802BC.
- **Reset:** the first fetch after reset is from `0000`, so the ROM must be mapped there at reset. It is: the
  decode puts ROM at `0000-37FF` regardless of the bank register.

Still open, because they depend on your parts and wiring:

- That the real board's `MRD` loading stays within what the CPU can drive (section 5).
- That the address latch on the board is clocked by `TPA`, so the chip selects are valid when `MRD` is low.
- That the EEPROM and SRAM access times fit. At 4 MHz (`T` = 250 ns) the datasheet allows `5T - 225` = 1025 ns
  address-to-data for the BC, so any normal part passes.

## 10. Follow-up changes (next pass)

- `mon8k.asm`: `STACKTOP` `0BFFFh` → `0FFFFh`, `BUF` `0BE00h` → `0FE00h`. Optional: `BFFF` and `BE00` are already in
  chip A (fixed), so the unchanged ROM obeys the software rules; the change only gives programs up to 16 KiB more
  contiguous RAM. The monitor has no RAM bounds constants (writes are verified by read-back), and `test8k.js` passes on
  the new map with `MAP=mini`. The header comment and the `p2bin` range now describe the 14K map; the code did not
  change (the first 8 KB of the new image is byte-identical to a build of the same source with the old range).
- `core.js` / emulator: **done, updated for the 14K ROM.** Map `'mini'` models ROM `0000-37FF` (an erased, `FF`,
  EEPROM beyond the image), the `/XSEL` window `3800-3FFF` as open bus, chip B paged by `OUT 5` (32, 64 or 128 KiB
  parts), chip A, and the SD port on `OUT 7` / `EF1`. `emulator/testmini.js` checks the ROM edge (`37FF` is ROM,
  `3800` is not) with marker bytes, and runs `banktest.asm` and `sdtest.asm` under the monitor. This is the emulator
  agreeing with this document, not with hardware.
- Not modelled: an 8 KB ROM chip answering in `2000-37FF` (it would alias, see 1.1). The emulator always behaves as
  if a big enough EEPROM is fitted.
- `SD-INTERFACE.md` refers to `gal/` but the folder is `GAL/`, and `GAL/bit-bang sd/` is a byte-identical copy of
  `GAL/mcsd.*`.
