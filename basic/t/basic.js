// node t/basic.js  -- runs BASIC programs on the real boot ROM in the emulator
const L = require('./lib.js'), fs = require('fs');
const img = fs.readFileSync(__dirname + '/../basic.bin');
let fails = 0;
function session(sd) { const t = L.boot(img, L.M.BASORG, sd); L.go(t, L.M.BASORG);
  // BASIC is running: remove the ROM.  Every test below then shows that BASIC calls nothing in it.
  t.m.eraseRom(); return t; }
function run(t, text) { const k = t.o.length; L.send(t, text); return Buffer.from(t.o.slice(k)).toString('latin1').replace(/\r/g, ''); }
function chk(name, out, want) { const ok = out.includes(want); if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n   got:  ' + JSON.stringify(out) + '\n   want: ' + JSON.stringify(want))); }
module.exports = { session, run, chk, fails: () => fails };
if (require.main === module) {
  const t = session();
  console.log(JSON.stringify(Buffer.from(t.o).toString('latin1').slice(-80)));
  const tests = JSON.parse(fs.readFileSync(__dirname + '/cases.json'));
  for (const c of tests) { const out = run(t, c.in.join('\r') + '\r'); chk(c.name, out, c.want); }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
}
