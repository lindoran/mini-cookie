# Booting from the SD card

## Boot ROM (`../emulator/bootrom.asm`)

Reset, then press Enter (sets the baud rate). The ROM loads `BASIC.BIN` from the root of a FAT16 card to `8000`
(limit 27135 bytes) and runs it. On failure it prints one of `NO SD CARD`, `CARD IS NOT FORMATTED`,
`CARD IS NOT FAT16`, `BASIC.BIN NOT FOUND`, `BASIC.BIN IS EMPTY OR TOO BIG`, `BASIC.BIN IS DAMAGED` or
`SD CARD ERROR nn`. Then Enter tries again, or send `basic.hex` (line delay 20 ms or more) to load and run it from
the serial line. At 600 baud send it with CR line endings only: with CR LF the LF arrives while the ROM is still
parsing the line, and no line delay helps. If records arrived damaged it prints `HEX ERRORS: nn` and waits again.

A `BASIC.BIN` that needs a newer ROM than the one fitted prints `BASIC.BIN NEEDS A NEWER BOOT ROM` and stops
(see [internals.md](internals.md#rom-interface)).

Make a card image: `python3 scripts/mkfat16.py -o card.img --partition --file basic/basic.bin=BASIC.BIN`.

The SD driver and the ROM jump table are described in [internals.md](internals.md).

## Not confirmed (needs hardware, none of which is built)

Everything here was run against the card model in `core.js`, written from the same documents as the driver. Not proven:

- real SCK timing and MISO sampling through the GAL and the 5 V module;
- how long a real card takes in ACMD41, or stays busy after a write (the limits are guesses from the spec);
- real SDSC and v1 cards, slow CMD0 answers, and MMC (not supported);
- read and write speeds;
- data block CRC16, which is neither generated nor checked.
