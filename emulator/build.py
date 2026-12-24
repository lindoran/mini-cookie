#!/usr/bin/env python3
"""Build mc1802-8k.html, the self-contained mini-cookie emulator page, from tpl.html + core.js + asm.js + mon8k.bin."""
import base64, os

os.chdir(os.path.dirname(os.path.abspath(__file__)))

def read(name):
    with open(name, encoding='utf-8', newline='') as f:
        return f.read()

page = read('tpl.html')
code = ''.join(read(n).split("if (typeof module")[0] for n in ('core.js', 'asm.js'))
with open('mon8k.bin', 'rb') as f:
    rom = base64.b64encode(f.read()).decode()
for mark, text in (('/*CORE*/', code), ('/*ROM*/', rom)):
    assert page.count(mark) == 1, 'template needs exactly one ' + mark
    page = page.replace(mark, text)
with open('mc1802-8k.html', 'w', encoding='utf-8', newline='') as f:
    f.write(page)
print('mc1802-8k.html', len(page), 'characters')
