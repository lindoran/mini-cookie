// node t/rom.js -- the image needs the ROM's jump table (../../osapi.inc): none of the moved parts are in
// basic.bin, and a ROM without the signature or with an older version is refused at cold and warm start.
const fs = require('fs'), L = require('./lib.js'), B = require('./basic.js');
const read = f => fs.readFileSync(__dirname + f, 'latin1');
const img = fs.readFileSync(__dirname + '/../basic.bin'), S = L.syms(__dirname + '/../basic.lst');
const VER = +read('/../../osapi.inc').match(/^OSVER\s+equ\s+(\d+)/m)[1];
const inImage = n => S[n] >= L.M.BASORG;
B.chk('the listing symbols are readable', String(inImage('START') && inImage('OLDROM') && inImage('OUTC')), 'true');
B.chk('SD driver, file layer and console are not in BASIC.BIN',
  ['SDBYTE', 'SDF256', 'SDCMD', 'FATGET', 'LOOKUP', 'SCRTCALL', 'CONHC', 'FSETUP', 'ATOF', 'FOUT', 'DIV10'].filter(inImage).join(), '');
B.chk('nothing of them', String(['SDBYTE', 'LOOKUP', 'FSOPEN', 'CONIN', 'FADD', 'FCMP'].some(inImage)), 'false');
const REFUSE = 'BASIC.BIN NEEDS A NEWER BOOT ROM\r\n';
for (const [name, at, v] of [['no signature', 0x100, 0xD3], ['bad second byte', 0x101, 0], ['older version', 0x102, VER - 1]])
  for (const [how, entry] of [['cold', 0x8000], ['warm', 0x8003]]) {
    const t = L.boot(img); t.m.pokeRom(at, v); const k = t.o.length; t.m.c.p = 3; t.m.c.r[3] = entry; t.m.c.idle = 0; t.m.run(2000000);   // it never goes quiet: run a fixed time
    const out = Buffer.from(t.o.slice(k)).toString('latin1');
    B.chk(`${name}: refused at ${how} start, once`, String(out === '\r\n' + REFUSE), 'true');
  }
const n = L.boot(img); n.m.pokeRom(0x102, VER + 1); const k = n.o.length; L.go(n, 0x8000);
B.chk('a newer ROM is accepted', Buffer.from(n.o.slice(k)).toString('latin1'), 'MINI-COOKIE BASIC');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
