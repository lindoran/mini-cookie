# Boot ROM

The ROM for the mini-cookie: it loads `BASIC.BIN` from the SD card, and holds the console, SD, file system, floating
point and number routines that BASIC calls. `bootrom.bin` is the image to program into the EEPROM at address 0.

| File | Contents |
|---|---|
| `bootrom.asm` | Reset, autobaud, boot messages, HEX recovery loader, jump table |
| `console.inc`, `conout.inc` | SCRT and the serial console (`conout.inc` is also built into BASIC) |
| `sdrom.inc` | SD card driver |
| `fs.inc`, `fsline.inc` | FAT16 files; reading and writing text lines |
| `fat16.inc` | The `BASIC.BIN` loader |
| `fpmath.inc`, `numlib.inc` | Floating point; number conversion |
| `bootrom.bin`, `bootrom.lst` | Built image and listing |
| `t/` | Tests |

Shared with BASIC, in the root: `memlayout.inc` (RAM addresses), `osapi.inc` (the jump table BASIC calls through) and
`defs.inc` (registers and macros).

## Build and test

```sh
./build.sh                 # assembles bootrom.bin and bootrom.lst
cd t
node testboot.js           # power-on to BASIC, and every boot error
node testserial.js         # serial timing and break
node testfp.js             # floating point
node testfs.js             # file system
```

The tests run in the emulator and need `basic/basic.bin`; `../build.sh` in the root builds everything and runs them all.
`testboot.js` and `testfs.js` also need `dosfstools` and `mtools`.

**The jump table is append only.** When adding an entry, add it to `osapi.inc` and `bootrom.asm` and raise the
interface version; see [internals](../doc/internals.md#rom-interface). None of this has run on hardware.

## More

- [Booting](../doc/boot.md): the boot sequence and its messages
- [Internals](../doc/internals.md): the jump table, the SD driver, RAM use and sizes
- [File system](../doc/filesystem.md) and [memory map](../doc/memory-map.md)
