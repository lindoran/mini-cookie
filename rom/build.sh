#!/bin/sh
# Assemble the boot ROM: bootrom.bin (the 14K EEPROM image) and bootrom.lst.
set -e
cd "$(dirname "$0")"
asl -L -cpu 1802 -q bootrom.asm
p2bin -q bootrom.p bootrom.bin -r '$0000-$37FF' -l 0xFF
rm bootrom.p
