#!/usr/bin/env python3
"""Build the self-contained pages from tpl.html + core.js + asm.js + a ROM image.
   mc1802.html     MemberCHIP card, MC21ANSA ROM (ROM 0000-7FFF, RAM 8000-FFFF)
   mc1802-8k.html  8K ROM at 0000 / 32K RAM at 4000 running mon8k.bin
"""
import base64, re

def build(out, romfile, patches=()):
    t = open('tpl.html').read()
    asm = open('asm.js').read().split("if (typeof module")[0]
    t = t.replace("/*CORE*/", open('core.js').read().split("if (typeof module")[0] + asm)
    t = t.replace("/*ROM*/", base64.b64encode(open(romfile, 'rb').read()).decode())
    for pat, rep in patches:
        assert pat in t, "patch did not match: " + pat[:60]
        t = t.replace(pat, rep)
    open(out, 'w').write(t)
    print(out, len(t), "bytes")

build('mc1802.html', 'MC21ANSA.bin')

DEMO = '''        ORG 4000h
; Demo for the MON8K monitor: print a string through the monitor's PUTS
; service (SCRT call to vector 0019h, string follows the DW) and return.
; Assemble, Load into RAM, then type  G 4000  at the monitor prompt.
        SEP R4
        DW  0019h
        DB  "HELLO FROM RAM AT 4000",13,10,0
        SEP R5
'''
t = open('tpl.html').read()
ta = re.search(r'<textarea id="aSrc"[^>]*>.*?</textarea>', t, re.S).group(0)
meta = re.search(r'<meta name="claude:search" content="[^"]*">', t).group(0)
build('mc1802-8k.html', 'mon8k.bin', [
    ("<title>1802 MemberCHIP Card Emulator</title>", "<title>1802 8K ROM / 32K RAM Emulator</title>"),
    ("<h1>1802 MemberCHIP Card (rev B) — MC21ANSA ROM</h1>", "<h1>1802: 8K ROM at 0000, 32K RAM at 4000 — MON8K</h1>"),
    (meta, '<meta name="claude:search" content="Browser emulator of an RCA CDP1802 board with 8K ROM at 0000 and 32K RAM at 4000 running the MON8K serial ROM monitor: dump, examine, deposit, go, Intel HEX load. Bit-banged Q/EF3 serial on an ANSI terminal. Also called a COSMAC 1802 emulator.">'),
    (ta, ta[:ta.index('>') + 1] + DEMO + '</textarea>'),
    ("const mc=MC(ROM,term);", "const mc=MC(ROM,term,{map:'rom8k'});"),
    ("if(a<0x8000||a>0xFFFF){skip++;continue}mc.ram[a-0x8000]=v;", "if(!mc.poke(a,v)){skip++;continue}"),
    ("outside RAM (8000-FFFF)", "outside RAM (4000-BFFF)"),
    ('$("aSrc").value="        ORG 8000h\\n"', '$("aSrc").value="        ORG 4000h\\n"'),
    ('assemble($("aSrc").value)', 'assemble($("aSrc").value,0x4000)'),
    ("Origin defaults to 8000h.", "Origin defaults to 4000h."),
    ('const SK="mc1802.asm"', 'const SK="mc1802-8k.asm"'),
    ("[MemberCHIP 4800 baud. Press Enter to start]", "[MON8K: press Enter once so the ROM can measure the baud rate]"),
])
