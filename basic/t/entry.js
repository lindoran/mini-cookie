// node t/entry.js -- the fixed entry table: addresses match entry.inc, and a BLOADed routine can use it
const fs = require('fs'), L = require('./lib.js'), B = require('./basic.js');
const inc = fs.readFileSync(__dirname + '/../entry.inc', 'latin1'), bin = fs.readFileSync(__dirname + '/../basic.bin');
const E = {}; for (const m of inc.matchAll(/^(E_\w+)\s+equ\s+([0-9A-F]+)h/gm)) E[m[1]] = parseInt(m[2], 16);
const list = Object.values(E);
B.chk('every entry is an LBR, 3 bytes apart from 8000', String(list.every((a, i) => a === 0x8000 + 3 * i && bin[a - 0x8000] === 0xC0)), 'true');
const t = B.session(), at = L.M.USERML;
const call = a => [0xD4, a >> 8, a & 255];
const code = [...call(E.E_CONPUTS), ...Buffer.from('ML OK \0'), 0xF8, 0xA5, ...call(E.E_CONHEX2), 0xF8, 0x0D, ...call(E.E_CONOUT), 0xC0, E.E_WARM >> 8, E.E_WARM & 255];
B.chk('routine fits the free area', String(at + code.length <= L.M.USEREND), 'true');
B.run(t, '10 PRINT "STILL HERE"\r');
L.pokeN(t, at, code);
const k = t.o.length; L.go(t, at);          // nothing in BASIC can start machine code yet: enter it directly
B.chk('console entries work from machine code', Buffer.from(t.o.slice(k)).toString('latin1'), 'ML OK A5');
B.chk('E_WARM returns to BASIC with the program', B.run(t, 'RUN\r'), 'STILL HERE');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
