#!/usr/bin/env python3
"""Build the self-contained pages from tpl.html + core.js + asm.js + a ROM image.
   mc1802.html     MemberCHIP card, MC21ANSA ROM (ROM 0000-7FFF, RAM 8000-FFFF)
   mc1802-8k.html  mini-cookie: 14K ROM at 0000-37FF, banked chip B 4000-7FFF, chip A 8000-FFFF, SD port; runs mon8k.bin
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

SDPANEL = '''<div id="sdp" hidden><div class="pn">
<div class="bar"><b>SD card</b><button id="sNew">New blank</button><select id="sSize"><option value="1">1 MB</option><option value="8" selected>8 MB</option><option value="32">32 MB</option></select><button id="sOpen">Load image</button><button id="sSave">Save image</button><button id="sEj">Eject</button><select id="sType"><option value="1">SDHC</option><option value="0">SDSC</option></select><input type="file" id="sFile" hidden><button id="sX">Close</button></div>
<div id="sInfo"></div>
<pre id="sLog"></pre>
</div></div>
'''
SDJS = '''const sd=mc.sd,bk=$("bk");let lsdT=0,sdName="",sdSaved=0,sdNote="";
function sdDraw(){const n=sd.blocks,mb=n*512/1048576,s=sd.st;
 $("sInfo").textContent=(sdNote?sdNote+"\\n":"")+(sd.present?"Card: "+sdName+", "+n+" blocks ("+(mb<10?mb.toFixed(2):mb.toFixed(0))+" MB), "+(sd.cfg.sdhc?"SDHC, block addressing":"SDSC, byte addressing")+".\\nCommands "+s.cmds+", block reads "+s.reads+", block writes "+s.writes+", warnings "+s.warns+(s.writes>sdSaved?". Writes since the last load or save are lost on reload unless you press Save image.":"."):"No card. MISO reads high (pull-up), so software sees FF and times out.");
 $("sLog").textContent=sd.log.slice(-14).join("\\n");$("sType").value=sd.cfg.sdhc?"1":"0"}
function sdIns(buf,name){try{sd.insert(buf);sdName=name;sdSaved=sd.st.writes;sdNote="Inserted "+name+"."}catch(e){sdNote=e.message}sdDraw()}
$("bSd").onclick=()=>{$("sdp").hidden=false;sdDraw()};$("sX").onclick=()=>{$("sdp").hidden=true};
setInterval(()=>{if(!$("sdp").hidden)sdDraw()},400);
$("sNew").onclick=()=>sdIns(new Uint8Array(+$("sSize").value*1048576),"blank "+$("sSize").value+" MB");
$("sOpen").onclick=()=>$("sFile").click();
$("sFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;sdIns(new Uint8Array(await f.arrayBuffer()),f.name)};
$("sEj").onclick=()=>{sd.eject();sdName="";sdNote="Card ejected.";sdDraw()};
$("sType").onchange=e=>{sd.setType(e.target.value=="1");sdNote="Card type changed and the card was power-cycled: software has to run its init again.";sdDraw()};
$("sSave").onclick=async()=>{if(!sd.present){sdNote="No card to save.";sdDraw();return}
 const data=sd.image,nm=(sdName||"card").replace(/\\.[^.]*$/,"")+".img";let d=null;try{if(window.claude&&claude.use)d=await claude.use("downloads")}catch(_){}
 try{if(d){await d.save({filename:nm,data});sdSaved=sd.st.writes;sdNote="Saved "+nm+"."}
  else if(!window.claude){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"application/octet-stream"}));a.download=nm;a.click();sdSaved=sd.st.writes;sdNote="Saved "+nm+"."}
  else sdNote="Saving files isn't available in this view."}catch(err){sdNote=err&&err.code=="declined"?"Save cancelled.":"Save failed: "+((err&&err.message)||err)}sdDraw()};
'''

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
    ("<title>1802 MemberCHIP Card Emulator</title>", "<title>1802 mini-cookie Emulator: banked RAM and SD card</title>"),
    ("<h1>1802 MemberCHIP Card (rev B) — MC21ANSA ROM</h1>", "<h1>1802 mini-cookie: 14K ROM, banked 32K + fixed 32K RAM, SD port — MON8K</h1>"),
    (meta, '<meta name="claude:search" content="Browser emulator of a hand-wired RCA CDP1802 (COSMAC) board with 14K ROM at 0000-37FF, a 2K expansion window at 3800-3FFF, a second 32K RAM chip banked into 4000-7FFF by OUT 5, 32K RAM at 8000-FFFF and a bit-banged SPI SD card on OUT 7 and EF1. Runs the MON8K serial ROM monitor on an ANSI terminal: dump, examine, deposit, go, Intel HEX load. Load or create a raw SD image from the SD button.">'),
    (ta, ta[:ta.index('>') + 1] + DEMO + '</textarea>'),
    ("const mc=MC(ROM,term);", "const mc=MC(ROM,term,{map:'mini'});"),
    ("if(a<0x8000||a>0xFFFF){skip++;continue}mc.ram[a-0x8000]=v;", "if(!mc.poke(a,v)){skip++;continue}"),
    ("outside RAM (8000-FFFF)", "outside RAM (4000-FFFF)"),
    ('$("aSrc").value="        ORG 8000h\\n"', '$("aSrc").value="        ORG 4000h\\n"'),
    ('assemble($("aSrc").value)', 'assemble($("aSrc").value,0x4000)'),
    ("Origin defaults to 8000h.", "Origin defaults to 4000h."),
    ('const SK="mc1802.asm"', 'const SK="mc1802-8k.asm"'),
    ("[MemberCHIP 4800 baud. Press Enter to start]", "[MON8K: press Enter once so the ROM can measure the baud rate]"),
    # ---- SD card panel, bank / SD indicators (mini map only) ----
    ("#asm{position:fixed;", "#asm,#sdp{position:fixed;"),
    ("#asm[hidden]{display:none}", "#asm[hidden],#sdp[hidden]{display:none}"),
    ("#aOut{margin:6px 0 0;", "#aOut,#sLog{margin:6px 0 0;"),
    ("</style>", "#lsd.on{background:#4aa8ff;box-shadow:0 0 6px #4aa8ff}#sInfo{margin:6px 0;white-space:pre-wrap}#bk{margin-left:8px;font:12px ui-monospace,Menlo,Consolas,monospace}\n</style>"),
    ('<button id="bAsm">Assembler</button>', '<button id="bAsm">Assembler</button><button id="bSd">SD</button>'),
    ('<span class="led" id="lrx"></span>RX</span>', '<span class="led" id="lrx"></span>RX<span class="led" id="lsd"></span>SD</span><span id="bk">bank 0</span>'),
    ('<input id="kb" ', SDPANEL + '<input id="kb" '),
    ("At 4 MHz, 300 baud gives garbage (the ROM does too in the C emulator).</small>", "At 4 MHz, 300 baud gives garbage (the ROM does too in the C emulator). Memory: ROM 0000-37FF (14K), 3800-3FFF reads FF (expansion window, nothing fitted), RAM 4000-FFFF. OUT 5 picks which half of chip B shows at 4000-7FFF; 8000-FFFF never banks. OUT 7 / EF1 drive the SD card: use the SD button to load or create a raw image.</small>"),
    ('if(!$("asm").hidden)return;if(e.metaKey', 'if(!$("asm").hidden||!$("sdp").hidden)return;if(e.metaKey'),
    ('document.addEventListener("paste",e=>{if(!$("asm").hidden)return;', 'document.addEventListener("paste",e=>{if(!$("asm").hidden||!$("sdp").hidden)return;'),
    ('function leds(now){for(const k of["tx","rx"]){', 'function leds(now){bk.textContent="bank "+mc.bank;if(sd.selected)lsdT=now+90;$("lsd").classList.toggle("on",now<lsdT);for(const k of["tx","rx"]){'),
    ('$("bBrk").onclick=()=>mc.brk();', SDJS + '$("bBrk").onclick=()=>mc.brk();'),
])
