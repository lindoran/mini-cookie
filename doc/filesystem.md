# mini-cookie file layer (`emulator/fs.inc`)

FAT16 on the SD card, read and write, built on the SD driver (`SDREAD` / `SDWRITE`). It is in the boot ROM; BASIC (`LOAD SAVE FILES KILL BLOAD BSAVE`)
is the first user, through the ROM jump table (`osapi.inc`); machine code under BASIC reaches it through BASIC's entry table
(`basic/entry.inc`), which passes on to the ROM.

## What it does
- FAT16 volumes, superfloppy or MBR partition 1 (types 04, 06, 0E); 512 byte sectors; any power-of-two cluster size
- Root directory only, 8.3 names. Long-name entries are skipped when reading; their short alias is listed
- Two channels (0 and 1), each with its own 512 byte buffer, so one file can be copied to another
- Read: sequential, byte or block. Write: sequential from the start; opening for write replaces an existing file
- Write-through: every FAT change goes to all FAT copies at once, every full data sector goes to the card as it fills,
  and the directory entry (size, first cluster) is written by `FSCLOSE`. **A file that is not closed keeps size 0**
  and its clusters show up as lost to `fsck`; BASIC closes every channel on any error
- Delete frees the chain; the directory entry is marked deleted first, so an interruption leaves lost clusters, never a bad name

Not supported: subdirectories, creating long names, seek / append / read-write on one channel, FAT12/FAT32, time stamps (new
files get 2000-01-01), opening the same file on both channels (read while writing it is unspecified).

## Calls (SCRT `call`)

The addresses below are BASIC's entry table, for machine code under BASIC. BASIC itself uses the ROM jump table.

| address | name | in | out |
|---|---|---|---|
| 8024 | FSMOUNT | | D |
| 8027 | FSOPEN | RF = 11 byte name, RA.0 = channel, RA.1 = 0 read / 1 write | D |
| 802A | FSGETC | RA.0 = channel | DF=0: D = byte. DF=1: D = error (08 = end of file) |
| 802D | FSPUTC | RA.0 = channel, D = byte | D |
| 8030 | FSREAD | RA.0 = channel, RF = dest, RC = count | RC = bytes read, RF advanced, D |
| 8033 | FSWRITE | RA.0 = channel, RF = source, RC = count | D |
| 8036 | FSCLOSE | RA.0 = channel | D |
| 8039 | FSDELETE | RF = 11 byte name | D |
| 803C | FSDIRFIRST | | D |
| 803F | FSDIRNEXT | RF = 16 byte buffer: name(11), attribute, size (4, big endian) | D (08 = no more) |
| 8042 | FSNAME | RF = `"name.ext"` zero terminated | RF = FS_NB (11 byte name), D |

Every call mounts the card by itself the first time. All calls clobber R8-RD and RF (the SD driver does), keep R2, R4-R7, RE.0.
Errors in D: 01 card/SD error (detail in `FS_ERR`), 02 not FAT16, 03 file not found, 04 bad channel, 05 channel already open,
06 disk full, 07 root directory full, 08 end of file, 09 channel not open, 0B bad name, 0C wrong mode, 0D damaged chain.

ROM jump table only (`osapi.inc`, `emulator/fsline.inc`): `FSGETLN` reads a line, `FSEOF` tests for the end,
`FSOUTC` writes a character and keeps the caller's registers.

## RAM (chip A, fixed)
| range | use |
|---|---|
| F300-F4FF, F500-F6FF | channel 0 / channel 1 data buffers |
| F700-F75F | state (volume layout, free-cluster hint, temporaries, name buffer at F737) |
| F760-F79F | the two channel control blocks (32 bytes each) |

It also caches one FAT or directory sector in the SD sector buffer (see [internals.md](internals.md#ram-used-by-basic)).

RAM is random at power-up; the first call clears the state (two magic bytes at F75D).
Cost: about 4.2K of ROM and 1.2K of RAM.

## Tests
`emulator/testfs.js` builds real FAT16 images with `mkfs.fat` / `mtools`, runs the ROM in the emulator, and checks the card
afterwards with `mcopy` and `fsck.fat -n` (needs `dosfstools` and `mtools`; takes a few minutes). It covers read and write at
sizes from 0 to 20000 bytes on 1, 4 and 8 sectors per cluster, superfloppy and partitioned cards, SDSC and SDHC, overwrite,
delete and reuse, two channels, disk full, directory full, FAT12 / FAT32 / blank cards refused. `basic/t/files.js` does the same
through BASIC. **None of this has run on hardware**: the emulator models SPI framing and timing but not your card's quirks.
