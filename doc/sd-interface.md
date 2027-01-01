# mini-cookie SD card interface

Minimal SD card port for the hand-wired 1802 card: one GAL22V10, a 5 V SD card module, and software bit-bang SPI. No other chips.

**Status:** designed, not built. The GAL equations have been assembled with GALasm; no hardware exists and everything is tested only in emulation. Sections marked *unverified* are from memory or untested; see [Unverified items](#unverified-items) before trusting them.

## How it works

The 1802 has no SPI hardware. The GAL turns one I/O port (**port 7**) into three held output bits (CS, SCK, MOSI) that connect to the SD module. The card's MISO output is read back through the 1802's EF1 flag input. All SPI timing is done by software: one `OUT 7` per signal edge.

```
 1802                          GAL22V10                     5 V SD module
 ----                          --------                     -------------
 N0,N1,N2 --------------------> decode N = 7
 MRD -------------------------> OUT (low) / INP (high)
 TPB -------------------------> register clock
 BUS D0,D1,D2 ----------------> latch data
 CLEAR -----------------------> reset
                                CSn  ------------------------> CS
                                SCK  ------------------------> SCK
                                MOSI ------------------------> MOSI
 EF1 <------------------------ /MISO <-----------------------  MISO
```

Selection is by I/O port, not by memory address: the 1802 presents the port number on N2:N0 during an `OUT`/`INP` instruction, and the GAL responds only when N = 111 (port 7). During all other instructions N = 000, so the latch holds its state.

## I/O port allocation

| Port | Use |
| :-- | :-- |
| 5 | Memory bank register (second GAL, see [memory-map.md](memory-map.md)) |
| 6 | Reserved for the hardware shift-register upgrade (see [Upgrade path](#upgrade-path)) |
| 7 | SD card (this document) |
| 1-4 | Free |

## Parts

| Part | Notes |
| :-- | :-- |
| GAL22V10 (DIP-24) | Programmed with `GAL/bit-bang sd/mcsd.jed`. A GAL16V8 will not work (cannot mix registered and combinational outputs). |
| 5 V SD card module (SPI) | Has its own 3.3 V regulator and level shifting on CS/SCK/MOSI. |
| 10 kΩ resistor | CS pull-up to 5 V (keeps CS high before the GAL drives it). |
| 10 µF or larger capacitor | Across the module's 5 V and GND, close to the module. |

## 1802 connections

| 1802 signal | Goes to | Purpose |
| :-- | :-- | :-- |
| N0, N1, N2 | GAL pins 2, 3, 4 | Port decode (port 7 = 111) |
| MRD | GAL pin 5 | Low = `OUT`, high = `INP` |
| TPB | GAL pin 1 | Register clock |
| BUS D0, D1, D2 | GAL pins 6, 7, 8 | Control data (inputs only; GAL never drives the bus) |
| CLEAR | GAL pin 9 | Reset (active low) |
| EF1 | GAL pin 14 | MISO flag, re-driven at 5 V by the GAL |

Not used: BUS D3–D7, EF2, Q, EF3 (your serial port), TPA, MWR, address bus, DMA, interrupt, WAIT.

## GAL22V10 pin map

| Pin | Signal | Direction | Connects to |
| :-- | :-- | :-- | :-- |
| 1 | TPB | in (clock) | 1802 TPB |
| 2 | N0 | in | 1802 N0 |
| 3 | N1 | in | 1802 N1 |
| 4 | N2 | in | 1802 N2 |
| 5 | MRD | in | 1802 MRD |
| 6 | D0 | in | BUS 0 |
| 7 | D1 | in | BUS 1 |
| 8 | D2 | in | BUS 2 |
| 9 | CLRn | in | 1802 CLEAR |
| 10 | MISO | in | SD module MISO |
| 12 | GND | | Ground |
| 14 | EF1 | out | 1802 EF1 |
| 16, 17, 18 | SCKR, CSR, MOSIL | internal registers | **Leave unconnected** |
| 19 | CSn | out | SD module CS (+ 10 kΩ pull-up to 5 V) |
| 20 | SCK | out | SD module SCK |
| 21 | MOSI | out | SD module MOSI |
| 24 | VCC | | +5 V |
| 11, 13, 15, 22, 23 | spare | | Unused |

## SD module connections

| Module pin | Connects to |
| :-- | :-- |
| VCC | +5 V (with 10 µF or larger close by) |
| GND | Ground |
| CS | GAL pin 19 (and 10 kΩ pull-up to 5 V) |
| SCK | GAL pin 20 |
| MOSI | GAL pin 21 |
| MISO | GAL pin 10 |

## Register interface

One write-only register at **port 7**, written with `OUT 7`:

| Bit | Name | Effect |
| :-- | :-- | :-- |
| D0 | CS | 1 = card selected (CS pin low), 0 = deselected (CS pin high) |
| D1 | SCK | 1 = SCK pin high, 0 = low |
| D2 | MOSI | MOSI pin = D2 |
| D3–D7 | | Ignored |

Reading MISO: test **EF1** with `B1` / `BN1`. The GAL drives the EF1 pin as the inverse of MISO (pin low when MISO = 1), so `B1` branches when MISO = 1. *(Confirmed against the CDP1802 datasheet, Table 1: `B1` branches when the EF1 pin is at VSS (low) and `BN1` when it is at VCC. If the real wiring ever behaves the other way, swap `B1`/`BN1` or change the GAL equation `EF1 = /MISO` to `EF1 = MISO`.)*

`INP 7` does nothing: the latch is not written on an input cycle and the GAL does not drive the bus.

### Useful byte values

| Value | Meaning |
| :-- | :-- |
| `0x00` | Deselected, SCK low, MOSI low |
| `0x04` | Deselected, SCK low, MOSI high (idle state) |
| `0x06` | Deselected, SCK high, MOSI high |
| `0x01` + (b << 2) | Selected, SCK low, MOSI = b |
| `0x03` + (b << 2) | Selected, SCK high, MOSI = b |

### Reset state (expected)

CS deselected (pin high), SCK low, MOSI high. *(Unverified: I could not confirm the GAL's output levels after reset from a datasheet. Write an `OUT 7` as the first step of any SD code so nothing depends on this.)*

## Using it (SPI mode 0)

The card is driven in SPI mode 0: MOSI is set up while SCK is low, the card samples MOSI on the SCK rising edge, and the card changes MISO on the falling edge.

**Transfer one bit (card selected), most significant bit first:**

1. `OUT 7` with SCK low and MOSI = bit: value `0x01 + (bit << 2)`.
2. `OUT 7` with SCK high and MOSI = bit: value `0x03 + (bit << 2)`.
3. Test EF1 with `B1`/`BN1` to read the MISO bit (valid while SCK is high).
4. Repeat for the next bit; the next step 1 brings SCK back low.

A byte is eight of these. Each `OUT` takes 4 µs at 4 MHz, so SCK can never exceed the 400 kHz limit for card initialization; no clock-speed switching is needed. `OUT` also increments R(X), so use a small value table or pointer fix-up in the loop.

**Idle bytes:** to clock the card without sending data, send `0xFF` (all MOSI = 1). To read a byte, also send `0xFF` and collect MISO.

### Initialization sequence

Standard SD SPI initialization (from the SD simplified specification; check it against your card):

1. `OUT 7` with `0x04` (deselected, MOSI high). Wait for the card to power up.
2. Send **at least 74 clocks** with CS deselected and MOSI high (10 idle bytes of `0xFF` is the usual way).
3. Select the card (`D0` = 1), then send commands as 6 bytes: command byte, 4 argument bytes, CRC byte. After each command, clock `0xFF` until the response byte arrives (top bit 0), up to about 8 bytes.

| Step | Command bytes | Expected response |
| :-- | :-- | :-- |
| CMD0 (reset to SPI mode) | `40 00 00 00 00 95` | `01` (idle) |
| CMD8 (voltage check) | `48 00 00 01 AA 87` | `01`, then 4 bytes ending `01 AA` for v2 cards |
| CMD55, then ACMD41 (repeat until ready) | `77 00 00 00 00 01`, then `69 40 00 00 00 01` | `01` then ... `00` when ready |
| CMD58 (read OCR) | `7A 00 00 00 00 01` | `00` then 4 OCR bytes; bit 30 set = high-capacity card |

CMD0 and CMD8 need correct CRCs (shown above); after that the card ignores CRC unless you enable it. High-capacity cards (SDHC/SDXC) use block addressing; standard-capacity cards use byte addressing.

### Reading a block (CMD17)

1. Send `51`, the 4-byte block number, and `01`.
2. Wait for response `00`.
3. Clock `0xFF` until the data token `FE` arrives.
4. Read 512 data bytes, then 2 CRC bytes (discard them).
5. Deselect the card and send one idle `0xFF` byte.

### Writing a block (CMD24)

1. Send `58`, the 4-byte block number, and `01`; wait for response `00`.
2. Send one idle byte, then the data token `FE`, 512 data bytes, and 2 dummy CRC bytes.
3. The card answers with a data response; `xxx00101` means accepted.
4. Clock `0xFF` while MISO reads 0 (card busy) until it goes high.
5. Deselect and send one idle `0xFF` byte.

### Speed

Roughly 16 `OUT`s plus shifting and sampling per byte, which works out to about **4 KB/s** (a 512-byte block in roughly 120–170 ms). *(Estimate, not measured on hardware.)* Fine for loading programs; slow for large images.

Emulator cycle counts (4 MHz, `emulator/sdtest.asm`, not a hardware measurement): a general byte routine like the one
above takes about 584 ms per 512-byte block (0.9 KiB/s). With the data phase done by an unrolled read-only loop
(`OUT`, `OUT`, `SHL`, `BN1` per bit, MOSI held high) a block takes about 106 ms (4.7 KiB/s), so the estimate above is
reachable only with a loop like that. The write path in `sdtest.asm` uses the general routine for the 512 data bytes; I did not write
an unrolled write loop, so there is no write figure.

## Bring-up checklist

1. Program the GAL, fit it, and power up without the module.
2. With a scope or meter: write `OUT 7` values and confirm CS (pin 19), SCK (pin 20) and MOSI (pin 21) follow D0, D1, D2.
3. Confirm the reset state of those three pins (see above).
4. Connect the module. Measure the **module MISO high level**; it should be comfortably above the GAL's input threshold.
5. Check EF1 polarity with a known MISO level (tie MISO high, then low, and test `B1`).
6. Run the init sequence and watch for the `01` response to CMD0.

## Notes and gotchas

- **MISO may float:** some modules tri-state MISO when CS is high. If you see a floating MISO, add a weak pull-up (about 47–100 kΩ) on the GAL's MISO input.
- **Power:** the module regulates the card's 3.3 V from your 5 V rail; keep bulk capacitance near it.
- **8 MHz clock not needed:** the latch is clocked by TPB, so this design does not use the ATtiny's 8 MHz output.
- **Reuse of the hardware:** nothing is hard-wired for SD only; the same three bits can drive any SPI device.

## Upgrade path

If bit-bang is too slow, add a **74HCT299** (not HC or LS) as a hardware shift register on port 6 and reprogram the same GAL. Software then only pulses a clock and moves whole bytes, for roughly 15–20 KB/s. Not designed or built here; this document covers only the minimal version.

## Files

| File | Purpose |
| :-- | :-- |
| `GAL/bit-bang sd/mcsd.jed` | JEDEC file to program the GAL22V10 |
| `GAL/bit-bang sd/mcsd.pld` | GALasm source |
| `GAL/bit-bang sd/mcsd.pin` | Pin listing from the assembler |

Rebuild in `GAL/bit-bang sd/`: `galasm mcsd.pld` (GALasm 2.1, GAL22V10).

### GAL equations (port 7, N2 N1 N0 = 111)

```
CSR.R   = N2*N1*N0*/MRD*D0  + /N2*CSR   + /N1*CSR   + /N0*CSR   + MRD*CSR
SCKR.R  = N2*N1*N0*/MRD*D1  + /N2*SCKR  + /N1*SCKR  + /N0*SCKR  + MRD*SCKR
MOSIL.R = N2*N1*N0*/MRD*/D2 + /N2*MOSIL + /N1*MOSIL + /N0*MOSIL + MRD*MOSIL

CSn  = /CSR
SCK  = SCKR
MOSI = /MOSIL
EF1  = /MISO
AR   = /CLRn
```

The registers are clocked by TPB, which pulses every machine cycle, so each holds its value unless `OUT 7` is executing.

## Unverified items

Nothing here has been run on a real GAL, 1802 or card.

- **GAL:** assembled with GALasm and the fuse map read back; the latch logic was checked in a behavioural model of the equations, not in a simulator of the fuse map or on hardware. The reset output levels are expected, not confirmed.
- **1802:** checked against the CDP1802 datasheet: `MRD` is low during `OUT` and high during `INP` (Table 2), `N0-N2` are low except during an I/O instruction, `TPB` with `MRD` and `N` is the datasheet's own I/O strobe (Figure 11), and the EF pin polarity matches. Timing on the real board at your clock speed is not measured.
- **Voltage levels:** the GAL's input threshold for the module's 3.3 V MISO, and the 1802's input threshold, are from memory. Check VIH for your GAL part and measure the module.
- **Module:** I have not seen your module; variants differ in level shifting and MISO behaviour.
- **Speed and card behaviour:** the speed figure is an estimate, and the software-paced SPI clock has not been tried on a real card.
- **SD command details:** standard values from the SD simplified specification, not checked against your card.
- **Emulator:** the card model in `emulator/core.js` was written from this document and the same specification, and `sdtest.asm` passes against it. That shows the document and the model agree, not that a real card behaves this way. Details the model assumes: a pull-up on MISO (a missing or deselected card reads `FF`), `INP 5` / `INP 7` read `FF`, one idle byte before R1, data response `E5`, access and busy times as byte counts, and CMD0/CMD8 CRC checked.
