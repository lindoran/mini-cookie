// loads basic.hex through the monitor's L command (the real user path), then runs a program and breaks it with ESC
const L = require('./lib.js'), fs = require('fs');
const t = L.boot(null);
const hex = fs.readFileSync(__dirname + '/../basic.hex', 'latin1').split(/\r?\n/).filter(Boolean);
L.send(t, 'l\r');
let k = t.o.length;
for (const line of hex) L.send(t, line + '\r');
const out = () => Buffer.from(t.o.slice(k)).toString('latin1');
console.log('load tail:', JSON.stringify(out().slice(-60)));
L.send(t, 'g 4000\r'); k = t.o.length;
L.send(t, '10 PRINT "LOOP";\r20 GOTO 10\r');
for (const ch of 'RUN\r') t.m.key(ch.charCodeAt(0)); t.m.run(3000000); t.m.key(0x1b); L.settle(t);
console.log(JSON.stringify(out().slice(-60)));
L.send(t, 'PRINT 1+1\r'); console.log(JSON.stringify(out().slice(-20)));
let ok = /BREAK IN 20|BREAK IN 10/.test(out()) && out().endsWith(' 2 \r\nOK\r\n');
console.log(ok ? 'hex load + break: ok' : 'hex load + break: FAIL'); process.exit(ok ? 0 : 1);
