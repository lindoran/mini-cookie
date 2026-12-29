#!/usr/bin/env python3
"""Build mc1802-8k.html, the self-contained mini-cookie emulator page, from tpl.html + core.js + asm.js +
bootrom.bin + a FAT16 card holding ../basic/basic.bin (made by ../scripts/mkfat16.py).  Run basic/build.sh first."""
import base64, os, subprocess, sys, tempfile

os.chdir(os.path.dirname(os.path.abspath(__file__)))

def read(name):
    with open(name, encoding='utf-8', newline='') as f:
        return f.read()

def card():
    """'blocks:n:base64,n:base64...' : only the sectors that are not all zero."""
    with tempfile.TemporaryDirectory() as tmp:
        img = os.path.join(tmp, 'card.img')
        subprocess.run([sys.executable, '../scripts/mkfat16.py', '-o', img, '--file', '../basic/basic.bin=BASIC.BIN',
                        '--size-mib', '8', '--partition'], check=True, stdout=subprocess.DEVNULL)
        with open(img, 'rb') as f:
            d = f.read()
    used = [f'{i // 512}:{base64.b64encode(d[i:i + 512]).decode()}' for i in range(0, len(d), 512) if any(d[i:i + 512])]
    return f'{len(d) // 512}:' + ''.join(s + ',' for s in used).rstrip(',')

page = read('tpl.html')
code = ''.join(read(n).split("if (typeof module")[0] for n in ('core.js', 'asm.js'))
with open('bootrom.bin', 'rb') as f:
    rom = base64.b64encode(f.read()).decode()
for mark, text in (('/*CORE*/', code), ('/*ROM*/', rom), ('/*CARD*/', card())):
    assert page.count(mark) == 1, 'template needs exactly one ' + mark
    page = page.replace(mark, text)
with open('mc1802-8k.html', 'w', encoding='utf-8', newline='') as f:
    f.write(page)
print('mc1802-8k.html', len(page), 'characters')
