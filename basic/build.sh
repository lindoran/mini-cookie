#!/bin/sh
# builds basic.bin / basic.hex (needs asl + p2bin + p2hex on PATH) and runs the emulator tests
set -e
cd "$(dirname "$0")"
asl -L -cpu 1802 -q basic.asm
p2bin basic.p basic.bin -l 0
p2hex basic.p basic.hex -F Intel
../rom/build.sh
if [ "$1" != "-n" ]; then (cd ../rom/t && node testboot.js) && (cd t && node basic.js && node entry.js && node hexload.js && node fptest.js && node files.js && node dfiles.js && node mcode.js && node docs.js && node strings.js && node arrays.js && node data.js && node math.js && node flow.js && node trans.js && node standalone.js && node layout.js && node rom.js) && python3 ../scripts/checkdocs.py; fi
