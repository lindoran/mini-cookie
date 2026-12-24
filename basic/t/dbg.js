const L = require('./lib.js'), fs = require('fs');
const img = fs.readFileSync(__dirname + '/../fptest.bin'), S = L.syms(__dirname + '/../fptest.lst');
console.log(S.FTOI.toString(16), S.FTOU.toString(16));
const t = L.boot(img);
L.pokeN(t, 0xBD40, L.pack(7.9));
const o = L.callr(t, S.FTOI);
console.log(JSON.stringify(o), t.m.c.r[15].toString(16), 'p', t.m.c.p, 'pc', t.m.c.r[t.m.c.p].toString(16));
