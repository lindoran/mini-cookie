# mini-cookie — Memory Map, GAL #2 and Bank Register

GAL #2 (a GAL22V10, the same part as the SD GAL) does two jobs:

1. It decodes the 64 KB address space into ROM, an expansion select, and two 32 KB RAM chips.
2. It holds a small bank register that chooses which 16 KB half of the new RAM chip appears at `4000-7FFF`.

It is written in the same style as the SD GAL (`mcsd.pld`): same control inputs, registers clocked by `TPB`,
loaded only during an `OUT` to its own port, cleared by `CLEAR`.

Source: [`memmap2.pld`](memmap2.pld) (GALasm syntax) → [`memmap2.jed`](memmap2.jed).
Equation-level check of both GALs together: [`check.py`](check.py).

> **Status.** `memmap2.pld` assembles cleanly with GALasm 2.1. `check.py` checks the equations as written, for
> all 65,536 addresses and every `N`/`MRD`/data combination, together with `mcsd.pld`. It is **not** a fuse-map
> simulation and **nothing has been run on hardware**. The bus-protocol assumptions are checked against the
> CDP1802 datasheet in [section 9](#9-datasheet-check-and-what-is-still-open).

---

## 1. Address map (CPU view)

| Range | Size | What | Select | Banked? |
|---|---|---|---|---|
| `0000-1FFF` | 8 KB | EEPROM (monitor) | `/ROMCE` | No — reset vector lives here |
| `2000-3FFF` | 8 KB | Reserved for expansion | `/XSEL` | — (nothing on the board yet) |
| `4000-7FFF` | 16 KB | RAM chip **B** (new), one 16 KB half at a time | `/CEB` | **Yes** — bit `B0` picks the half |
| `8000-FFFF` | 32 KB | RAM chip **A** (original) | `/CEA` | No — stack lives here |

Reset state is bank 0, which gives a flat, contiguous **48 KB of RAM at `4000-FFFF`**.
Anything written for a flat map keeps working until it deliberately switches banks.

```
 0000 ┌──────────────┐
      │ ROM 8K       │  fixed
 2000 ├──────────────┤
      │ expansion 8K │  /XSEL only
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

## 2. Chip selects

All decodes use the **latched** high address byte `A15-A13`. The low address byte and `A8-A12` go to the RAMs
and ROM directly, as before.

| Output | Active when | Equation |
|---|---|---|
| `/ROMCE` | `A15 A14 A13 = 000` | `/ROMCE = /A15 * /A14 * /A13` |
| `/XSEL` | `A15 A14 A13 = 001` | `/XSEL = /A15 * /A14 * A13` |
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
| 15 | `XSEL` | out | expansion connector, optional |
| 16 | `CEB` | out | RAM chip B `/CE` |
| 17 | `CEA` | out | RAM chip A `/CE` |
| 18 | `B0` | out | RAM chip B `A14` |
| 19 | `B1` | out | spare |
| 20 | `B2` | out | spare |
| 21-23 | NC | — | spare macrocells |
| 24 | `VCC` | — | |

All 12 input pins are used. Both RAMs share `/OE` = `/MRD` and `/WE` = `/MWR` straight from the CPU. The GAL is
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
| Input pins | 12 | 12 |
| Macrocells | 7 | 10 |
| Product terms per output | 1 (selects), 5 (register bits) | 8-16 |

## 9. Datasheet check and what is still open

Checked against the Intersil CDP1802A/AC/BC datasheet (March 1997):

| Assumption | Datasheet | Result |
|---|---|---|
| `MRD` is low during `OUT`, high during `INP` | Table 2 (`OUT`: `MRD`=0, `MWR`=1; `INP`: `MRD`=1, `MWR`=0); signal description: `MRD` high = I/O to CPU, low = memory to I/O | Confirmed |
| `N0-N2` are zero except during an I/O instruction | "The N bits are low at all times except when an I/O instruction is being executed" | Confirmed |
| `OUT` puts the memory byte on the bus, valid at the end of the cycle | Figure 11 and Table 2 | Confirmed |
| `TPB` is a usable output strobe | Figure 11 shows the datasheet's own strobe as `MRD` • `TPB` • `N`. `TPB` is the pulse in clock 7 of each machine cycle (Figure 5), after the `N` lines and memory data have settled | Consistent. Our rising `TPB` edge with `MRD` low and the `N` decode in the equations is that strobe, latched at its leading edge |
| Latched high address (`A15-A13`) is stable for the chip selects | High address is valid before `TPA` and held after its trailing edge (`TPA` trailing edge latches it) | Consistent, assuming a latch clocked by `TPA` |
| `CLEAR` clears the register | `CLEAR` low gives Load or Reset mode, and `TPA`/`TPB` are suppressed while it is held, so the clear is asynchronous (`AR`) | Consistent |

Datasheet points that matter for this design:

- **CPU output drive** is weak: 1.1 mA sink and 0.27 mA source minimum at 5 V, with delays specified into 50 pF.
  That's fine for CMOS inputs. Keep `MRD` wiring short, and add a buffer only if a scope shows slow edges.
- **Clock rating:** the A and AC parts are rated 3.2 MHz at 5 V; only the BC is rated 5 MHz. If the CPU runs from the
  4 MHz output of the ATtiny, it must be a CDP1802BC.
- **Reset:** the first fetch after reset is from `0000`, so the ROM must be mapped there at reset. It is: the
  decode puts ROM at `0000-1FFF` regardless of the bank register.

Still open, because they depend on your parts and wiring:

- That the real board's `MRD` loading stays within what the CPU can drive (section 5).
- That the address latch on the board is clocked by `TPA`, so the chip selects are valid when `MRD` is low.
- That the EEPROM and SRAM access times fit. At 4 MHz (`T` = 250 ns) the datasheet allows `5T - 225` = 1025 ns
  address-to-data for the BC, so any normal part passes.

## 10. Follow-up changes (next pass)

- `mon8k.asm`: `STACKTOP` `0BFFFh` → `0FFFFh`, `BUF` `0BE00h` → `0FE00h`. Optional: `BFFF` and `BE00` are already in
  chip A (fixed), so the unchanged ROM obeys the software rules; the change only gives programs up to 16 KiB more
  contiguous RAM. The monitor has no RAM bounds constants (writes are verified by read-back), and `test8k.js` passes on
  the new map with `MAP=mini`. The comment in the `mon8k.asm` header still describes the old map.
- `core.js` / emulator: **done.** Map `'mini'` models ROM, the `/XSEL` hole, chip B paged by `OUT 5` (32, 64 or
  128 KiB parts), chip A, and the SD port on `OUT 7` / `EF1`. `emulator/testmini.js` runs `banktest.asm` and
  `sdtest.asm` under the monitor to check it. This is the emulator agreeing with this document, not with hardware.
- `SD-INTERFACE.md` refers to `gal/` but the folder is `GAL/`, and `GAL/bit-bang sd/` is a byte-identical copy of
  `GAL/mcsd.*`.
