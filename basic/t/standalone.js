// node t/standalone.js -- the image without the ROM: warm start, break, BYE
const L = require('./lib.js'), B = require('./basic.js'), fs = require('fs');
const img = fs.readFileSync(__dirname + '/../basic.bin');
const t = B.session();                       // ROM already erased
B.run(t, '10 PRINT "KEPT"\r');
// break a printing loop
B.run(t, '20 GOTO 10\r');
let k = t.o.length;
for (const ch of 'RUN\r') t.m.key(ch.charCodeAt(0));
t.m.run(3000000); t.m.key(0x20); L.settle(t);
B.chk('key breaks a printing program', Buffer.from(t.o.slice(k)).toString('latin1'), 'BREAK IN ');
B.chk('the key itself is swallowed', B.run(t, 'PRINT 2+3\r'), ' 5 \nOK');
// warm start at 8003 (entered directly: the boot ROM has no command for it): program kept
const w = L.boot(img); L.go(w, 0x8000); B.run(w, '10 PRINT 6*7\r');
w.m.reset(); L.send(w, '\r'); L.go(w, 0x8003); w.m.eraseRom();
B.chk('warm start keeps the program', B.run(w, 'RUN\r'), ' 42 \nOK');
// BYE restarts the machine: the ROM asks for Enter again and boots
const y = L.boot(img); L.go(y, 0x8000);
B.run(y, 'BYE\r');
B.chk('BYE goes back through reset', B.run(y, '\r'), 'MINI-COOKIE BOOT');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
