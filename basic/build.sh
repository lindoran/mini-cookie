#!/bin/sh
# builds basic.bin / basic.hex (needs asl + p2bin + p2hex on PATH) and runs the emulator tests
set -e
cd "$(dirname "$0")"
asl -L -cpu 1802 -q basic.asm
p2bin basic.p basic.bin -l 0
p2hex basic.p basic.hex -F Intel
asl -L -cpu 1802 -q fptest.asm; p2bin fptest.p fptest.bin -l 0
if [ "$1" != "-n" ]; then (cd t && node basic.js && node hexload.js && node fptest.js | tail -1 && node files.js | tail -1); fi
