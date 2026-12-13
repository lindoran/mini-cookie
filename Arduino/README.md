# mini-cookie Clock and Reset Firmware

ATtiny85 clock divider and power-on/reset supervisor firmware ([Arduino.ino](Arduino.ino)) built for ATTinyCore.

## Overview

- **Clock output (Pin 3 / `PB4` / `OC1B`):** Outputs `f_clk / 4` (`1.8432 MHz`, 50% duty cycle) from a `7.3728 MHz` external clock connected to Pin 2 (`PB3` / `CLKI`).
- **Startup reset pulse (Pin 7 / `PB2`):** Asserts an active-low `100 ms` reset pulse immediately after power-up or ATtiny85 reset, while the `1.8432 MHz` clock is running.
- **Open-drain reset behavior:** Pin 7 is kept as a `HIGH-Z` input with no internal pull-up (`DDRB2 = 0`, `PORTB2 = 0`) and is only driven `LOW` (`PORTB2 = 0`, `DDRB2 = 1`) during the `100 ms` reset pulse. An external `2.2 kΩ` pull-up resistor pulls the line `HIGH` when released.

## Pinout & Connections

ATtiny85 (DIP-8 / SOIC-8):

| Physical Pin | Port / Function | Arduino Pin | Direction / Type | Connection |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `PB5` / `RESET` | `D5` | Input (Reset) | External active-low reset (`10 kΩ` pull-up to `VCC`; ISP `RESET`) |
| **2** | `PB3` / `CLKI` | `D3` | Input | `7.3728 MHz` external clock source output |
| **3** | `PB4` / `OC1B` | `D4` | Output | `1.8432 MHz` (`7.3728 MHz / 4`) clock output to target system |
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

Or compile directly with `arduino-cli` (`ATtiny25/45/85 (No bootloader)`, `ATtiny85`, `7.372 MHz (external)`, `Timer 1 Clock: CPU (CPU frequency)`):

```sh
arduino-cli compile --fqbn ATTinyCore:avr:attinyx5:chip=85,clock=737external --output-dir ./build .
```

Run `make help` to see all available build, fuse, and flash targets.

## Fuse Configuration

Recommended ATtiny85 fuses for external reset on pin 1 and external clock on pin 2:

| Fuse Byte | Value | Binary | Key Settings |
| :--- | :---: | :---: | :--- |
| **Low (`lfuse`)** | `0xE0` | `0b11100000` | `CKSEL=0000` (External Clock on pin 2), `SUT=10` (`64 ms` startup), `CKDIV8=1` (off), `CKOUT=1` (off) |
| **High (`hfuse`)** | `0xDF` | `0b11011111` | `RSTDISBL=1` (pin 1 RESET enabled), `SPIEN=0` (ISP enabled), `BODLEVEL=111` (BOD off; use `0xDD` for `2.7 V` or `0xDC` for `4.3 V`) |
| **Extended (`efuse`)** | `0xFF` | `0b11111111` | `SELFPRGEN=1` (disabled) |

<details>
<summary>Detailed fuse bit breakdown</summary>

- **Low Fuse (`0xE0`):**
  - `CKDIV8 = 1` (unprogrammed): No `/8` system clock prescaler (`F_CPU = 7.3728 MHz`).
  - `CKOUT = 1` (unprogrammed): `CLKO` disabled on pin 3 so Timer1 `OC1B` can output `f_clk / 4`.
  - `SUT1:0 = 10`: External clock startup time `6 CK / 14 CK + 64 ms` (`SUT1:0 = 11` / `0xF0` is *Reserved* in the ATtiny85 datasheet).
  - `CKSEL3:0 = 0000`: **External Clock** on pin 2 (`CLKI` / `PB3`), leaving pin 3 (`PB4`) free.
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

> **Important (External Clock vs. Crystal):** `CKSEL = 0000` selects an *External Clock* (not a 2-pin quartz crystal). Pin 2 must be driven by an active `7.3728 MHz` logic-level clock source (e.g., an XO oscillator module). A passive 2-pin crystal cannot be used because it requires pin 3 (`XTAL2`), which is used here for the `1.8432 MHz` output. Once `lfuse = 0xE0` is programmed, the `7.3728 MHz` clock must be present on pin 2 for any subsequent in-circuit ISP programming.
>
> ATTinyCore's IDE menu option `7.372 MHz (external)` sets `F_CPU = 7372800L` when compiling, while its **Burn Bootloader** action writes `lfuse = 0xFD` (for a 2-pin crystal). Be sure to write `lfuse = 0xE0` afterward.

### MiniPRO / Xgpro GUI (TL866 / TL866II+ / T48 / T56)

In the MiniPRO / Xgpro **Config** tab, AVR fuses are active-low (**Checked = `0`**, **Unchecked = `1`**):

1. Select **`ATtiny85`** (DIP-8 / SOIC-8) and load `build/Arduino.ino.hex` into the **CODE** buffer.
2. Open the **Config** tab and set the checkboxes:
   - **Low Fuse (`0xE0`):**
     - `CKDIV8` = **Unchecked** (`1`), `CKOUT` = **Unchecked** (`1`)
     - `SUT1` = **Unchecked** (`1`), `SUT0` = **Checked** (`0`)
     - `CKSEL3`, `CKSEL2`, `CKSEL1`, `CKSEL0` = all **Checked** (`0000`)
   - **High Fuse (`0xDF`):**
     - `RSTDISBL` = **Unchecked** (`1`), `DWEN` = **Unchecked** (`1`)
     - `SPIEN` = **Checked** (`0` — **must stay checked** to keep SPI/ISP enabled)
     - `WDTON` = **Unchecked** (`1`), `EESAVE` = **Unchecked** (`1`)
     - `BODLEVEL2`, `BODLEVEL1`, `BODLEVEL0` = all **Unchecked** (`111`, or check `BODLEVEL1` for `0xDD` = `2.7 V` BOD)
   - **Extended Fuse (`0xFF`):**
     - `SELFPRGEN` = **Unchecked** (`1`), lock bits all **Unchecked** (`0xFF`)
3. Verify the hex summary reads **`E0` / `DF` / `FF`** (or `E0` / `DD` / `FF`), then click **Program** with **Config** enabled.

### `minipro` CLI (Linux / macOS)

Generate `build/fuses.conf` and flash both firmware and fuses via the [Makefile](Makefile):

```sh
make flash-minipro
```

Or run `minipro` directly (verify the device name with `minipro -L attiny85`, e.g., `ATTINY85@DIP8` or `ATTINY85@SOIC8`):

```sh
make fuses-conf
minipro -p "ATTINY85@DIP8" -s -w build/Arduino.ino.hex
minipro -p "ATTINY85@DIP8" -w build/fuses.conf -c config
```

### `avrdude` (ISP Programmer)

Using the [Makefile](Makefile) (defaults to `AVRDUDE_PROG=usbasp`):

```sh
make flash-avrdude
make fuses-avrdude
```

Or directly:

```sh
avrdude -p t85 -c usbasp -U lfuse:w:0xe0:m -U hfuse:w:0xdf:m -U efuse:w:0xff:m
```

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
