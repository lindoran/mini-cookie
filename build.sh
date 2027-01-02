#!/bin/sh
# Build everything and run every test.  Stops at the first failure.
#
#     ./build.sh                 all stages
#     ./build.sh diag emu        only the stages named
#
#   basic   boot ROM and BASIC, their tests, the document check
#   diag    board test programs (banktest, sdtest)
#   page    the web page
#   emu     emulator, serial, floating point and file system tests (the slowest)
#
# Needs asl, p2bin, p2hex, node, python3, mkfs.fat (dosfstools), mtools and truncate on PATH.
set -e
cd "$(dirname "$0")"
PATH="$PATH:/usr/sbin:/sbin"                    # where mkfs.fat usually is
for tool in asl p2bin p2hex node python3 mkfs.fat mcopy truncate; do
    command -v "$tool" >/dev/null || { echo "build.sh: $tool is not on PATH" >&2; exit 1; }
done

stages=${*:-basic diag page emu}
for stage in $stages; do
    echo "=== $stage"
    case $stage in
        basic)  basic/build.sh ;;
        diag)   (cd diag && for t in banktest sdtest; do
                    asl -L -cpu 1802 -q $t.asm
                    p2bin -q $t.p $t.bin -l 0
                    p2hex -q $t.p $t.hex -F Intel
                    rm $t.p
                done) ;;
        page)   (cd emulator && python3 build.py) ;;
        emu)    for t in emulator/testmini rom/t/testserial rom/t/testfp rom/t/testfs; do
                    echo "--- $t"
                    (cd "${t%/*}" && node "${t##*/}.js")
                done ;;
        *)      echo "build.sh: unknown stage '$stage'" >&2; exit 1 ;;
    esac
done
rm -f rom/*.p basic/*.p diag/*.p
echo "build.sh: passed ($stages)"
