# mini-cookie Clock and Reset Firmware

ATtiny85 clock divider and power-on/reset supervisor firmware ([Arduino.ino](Arduino.ino)) built for ATTinyCore.

**Status:** no mini-cookie hardware has been assembled, so the timing and wiring described here are not confirmed on a
board.

## Overview

- **Clock output (Pin 3 / `PB4` / `OC1B`):** Outputs `f_clk / 2` (`4 MHz`, 50% duty cycle) from the ATtiny85's internal `8 MHz` RC oscillator.
- **Startup reset pulse (Pin 7 / `PB2`):** Asserts an active-low `100 ms` reset pulse immediately after power-up or ATtiny85 reset, while the `4 MHz` clock is running.
- **Open-drain reset behavior:** Pin 7 is kept as a `HIGH-Z` input with no internal pull-up (`DDRB2 = 0`, `PORTB2 = 0`) and is only driven `LOW` (`PORTB2 = 0`, `DDRB2 = 1`) during the `100 ms` reset pulse. An external `2.2 kΩ` pull-up resistor pulls the line `HIGH` when released.

## Why?

Because this comes in a compact 8-pin package, we get plenty of configurability and scalability while saving board space. Although 4 MHz oscillators are available in small packages, this option fits our use case well—and similarly sized projects, like the MemberCHIP, rely on ceramic oscillators with comparable drift.

## Pinout & Connections

ATtiny85 (DIP-8 / SOIC-8):

| Physical Pin | Port / Function | Arduino Pin | Direction / Type | Connection |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `PB5` / `RESET` | `D5` | Input (Reset) | External active-low reset (`10 kΩ` pull-up to `VCC`; ISP `RESET`) |
| **2** | `PB3` | `D3` | Unused (Input) | Leave unconnected (no external crystal or clock source required) |
| **3** | `PB4` / `OC1B` | `D4` | Output | `4 MHz` (`8 MHz / 2`) clock output to target system |
| **4** | `GND` | — | Power | Ground (`0 V`) |
| **5** | `PB0` / `MOSI` | `D0` | Unused (Input) | Leave unconnected (ISP `MOSI` if programming in-circuit) |
| **6** | `PB1` / `MISO` / `OC1A` | `D1` | Unused (Input) | Leave unconnected as input (ISP `MISO`; kept `Hi-Z` because `COM1A` mirrors `COM1B` for the ATtiny85 `OC1B` errata) |
| **7** | `PB2` / `SCK` | `D2` | Open-drain style | Target `/RESET` line with **external `2.2 kΩ` pull-up to `VCC`** (`LOW` for `100 ms` on startup/reset, otherwise `Hi-Z`; ISP `SCK`) |
| **8** | `VCC` | — | Power | Supply (`VCC`, with `0.1 µF` ceramic decoupling capacitor to `GND`) |

## Requirements & Installation

### Required to Build
- **`arduino-cli`** (or the Arduino IDE)
- **ATTinyCore** (`ATTinyCore:avr`) board package (`http://drazzy.com/package_drazzy.com_index.json`)
- **`make`** *(optional, required only for the [Makefile](Makefile))*

### Required to Flash / Set Fuses (choose one)
- **`minipro`** CLI or **XGecu MiniPRO / Xgpro GUI** (for TL866 / TL866II+ / T48 / T56 programmers)
- **`avrdude`** (for ISP programmers such as USBasp or Arduino as ISP)

### Quick Setup (`arduino-cli` + ATTinyCore)

```sh
# 1. Install build/flash tools (Debian/Ubuntu)
sudo apt install make avrdude minipro

# 2. Install arduino-cli (see https://arduino.github.io/arduino-cli/ for other OSes)
curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | sh

# 3. Install ATTinyCore via arduino-cli
arduino-cli config init
arduino-cli config add board_manager.additional_urls http://drazzy.com/package_drazzy.com_index.json
arduino-cli core update-index
arduino-cli core install ATTinyCore:avr
```

> **Arduino IDE users:** Add `http://drazzy.com/package_drazzy.com_index.json` under **File → Preferences → Additional Boards Manager URLs**, then install **ATTinyCore by Spence Konde** via **Tools → Board → Boards Manager**.

## Building

Using the [Makefile](Makefile) (recommended; outputs `build/Arduino.ino.hex`):

```sh
make
```

Or compile directly with `arduino-cli` (`ATtiny25/45/85 (No bootloader)`, `ATtiny85`, `8 MHz (internal)`, `Timer 1 Clock: CPU (CPU frequency)`):

```sh
arduino-cli compile --fqbn ATTinyCore:avr:attinyx5:chip=85,clock=8internal --output-dir ./build .
```

Run `make help` to see all available build, fuse, and flash targets.

## Fuse Configuration

Recommended ATtiny85 fuses for external reset on pin 1 and the internal `8 MHz` RC oscillator:

| Fuse Byte | Value | Binary | Key Settings |
| :--- | :---: | :---: | :--- |
| **Low (`lfuse`)** | `0xE2` | `0b11100010` | `CKSEL=0010` (Internal `8 MHz` RC oscillator), `SUT=10` (`64 ms` startup), `CKDIV8=1` (off), `CKOUT=1` (off) |
| **High (`hfuse`)** | `0xDF` | `0b11011111` | `RSTDISBL=1` (pin 1 RESET enabled), `SPIEN=0` (ISP enabled), `BODLEVEL=111` (BOD off; use `0xDD` for `2.7 V` or `0xDC` for `4.3 V`) |
| **Extended (`efuse`)** | `0xFF` | `0b11111111` | `SELFPRGEN=1` (disabled) |

<details>
<summary>Detailed fuse bit breakdown</summary>

- **Low Fuse (`0xE2`):**
  - `CKDIV8 = 1` (unprogrammed): No `/8` system clock prescaler (`F_CPU = 8 MHz`).
  - `CKOUT = 1` (unprogrammed): `CLKO` disabled on pin 3 so Timer1 `OC1B` can output `f_clk / 2` (`4 MHz`).
  - `SUT1:0 = 10`: Internal RC oscillator startup time `6 CK / 14 CK + 64 ms`.
  - `CKSEL3:0 = 0010`: **Calibrated Internal Oscillator** (`8.0 MHz`), leaving pins 2 (`PB3`) and 3 (`PB4`) free of external crystal/clock inputs.
- **High Fuse (`0xDF`):**
  - `RSTDISBL = 1` (unprogrammed): External active-low `RESET` enabled on pin 1 (`PB5`).
  - `DWEN = 1` (unprogrammed): debugWIRE disabled.
  - `SPIEN = 0` (programmed): ISP programming enabled.
  - `WDTON = 1` (unprogrammed): Watchdog timer not forced on.
  - `EESAVE = 1` (unprogrammed): EEPROM not retained on chip erase (use `0xD7` with BOD off or `0xD5` with `2.7 V` BOD to retain EEPROM).
  - `BODLEVEL2:0 = 111`: Brown-out Detector disabled (`101` for `2.7 V`, `100` for `4.3 V`).
- **Extended Fuse (`0xFF`):**
  - `SELFPRGEN = 1` (unprogrammed): Self-programming disabled.

</details>

> **Note (Internal Oscillator):** `CKSEL = 0010` with `CKDIV8 = 1` (`lfuse = 0xE2`) runs the ATtiny85 on its factory-calibrated internal `8 MHz` RC oscillator with no external crystal or oscillator module required. ATTinyCore's **Burn Bootloader** action for `8 MHz (internal)` writes this same `lfuse = 0xE2`.

### MiniPRO / Xgpro GUI (TL866 / TL866II+ / T48 / T56)

In the MiniPRO / Xgpro **Config** tab, AVR fuses are active-low (**Checked = `0`**, **Unchecked = `1`**):

1. Select **`ATtiny85`** (DIP-8 / SOIC-8) and load `build/Arduino.ino.hex` into the **CODE** buffer.
2. Open the **Config** tab and set the checkboxes:
   - **Low Fuse (`0xE2`):**
     - `CKDIV8` = **Unchecked** (`1`), `CKOUT` = **Unchecked** (`1`)
     - `SUT1` = **Unchecked** (`1`), `SUT0` = **Checked** (`0`)
     - `CKSEL3` = **Checked** (`0`), `CKSEL2` = **Checked** (`0`), `CKSEL1` = **Unchecked** (`1`), `CKSEL0` = **Checked** (`0`)
   - **High Fuse (`0xDF`):**
     - `RSTDISBL` = **Unchecked** (`1`), `DWEN` = **Unchecked** (`1`)
     - `SPIEN` = **Checked** (`0` — **must stay checked** to keep SPI/ISP enabled)
     - `WDTON` = **Unchecked** (`1`), `EESAVE` = **Unchecked** (`1`)
     - `BODLEVEL2`, `BODLEVEL1`, `BODLEVEL0` = all **Unchecked** (`111`, or check `BODLEVEL1` for `0xDD` = `2.7 V` BOD)
   - **Extended Fuse (`0xFF`):**
     - `SELFPRGEN` = **Unchecked** (`1`), lock bits all **Unchecked** (`0xFF`)
3. Verify the hex summary reads **`E2` / `DF` / `FF`** (or `E2` / `DD` / `FF`), then click **Program** with **Config** enabled.

### `minipro` CLI (Linux / macOS)

Generate `build/fuses.conf`, flash the firmware, program the fuses, and verify
all four configuration bytes via the [Makefile](Makefile):

```sh
make flash-minipro
```

### `minipro` 0.7.4 ATtiny85 fuse database workaround

Some `minipro` 0.7.4 device databases mark the ATtiny85 with flag `0x2000`,
which causes AVR configuration bytes to be interpreted as 16-bit words. The
symptom is readback such as `lfuse=0xffe2`, `hfuse=0xffff`, and `efuse=0xfffe`
instead of the actual 8-bit values.

The Makefile works around this by generating
`build/infoic-minipro-avr-fuses.xml`, a private copy of the installed database
with bit `0x2000` cleared only on ATtiny85 AVR entries. The installed database
is never modified. The original database is used for firmware programming;
the corrected copy is used only for fuse programming and readback. The final
readback is independently compared against `build/fuses.conf`, so a mismatch
fails the Make target even if `minipro` itself exits successfully.

The Makefile searches these standard locations for the database:

- `/usr/local/share/minipro/infoic.xml`
- `/usr/share/minipro/infoic.xml`

If yours is elsewhere, specify it explicitly:

```sh
make flash-minipro MINIPRO_INFOIC=/path/to/infoic.xml
```

To inspect or generate the corrected database without programming the chip:

```sh
make minipro-infoic
```

Or run `minipro` directly (verify the device name with `minipro -L attiny85`,
e.g., `ATTINY85@DIP8` or `ATTINY85@SOIC8`). For this affected minipro build,
use the generated override for configuration operations:

```sh
make fuses-conf minipro-infoic
minipro -p "ATTINY85@DIP8" -s -w build/Arduino.ino.hex
minipro --infoic build/infoic-minipro-avr-fuses.xml \
    -p "ATTINY85@DIP8" -w build/fuses.conf -c config
minipro --infoic build/infoic-minipro-avr-fuses.xml \
    -p "ATTINY85@DIP8" -r - -c config
```

### `avrdude` (ISP Programmer)

Using the [Makefile](Makefile) (defaults to `AVRDUDE_PROG=usbasp`):

```sh
make flash-avrdude
make fuses-avrdude
```

Or directly:

```sh
avrdude -p t85 -c usbasp -U lfuse:w:0xe2:m -U hfuse:w:0xdf:m -U efuse:w:0xff:m
```

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
