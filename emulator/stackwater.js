// Stack high-water measurement for the tests. Require MC from here instead of core.js; the deepest
// use over all machines of the test run is printed to stderr at exit. Addresses come from
// memlayout.inc. A stack that reaches its limit fails the run (writes below the limit are not seen).
const core = require('./core.js'), fs = require('fs'), path = require('path');
const L = {};
for (const l of fs.readFileSync(path.join(__dirname, '..', 'memlayout.inc'), 'latin1').split('\n')) {
  const m = l.match(/^(\w+)\s+equ\s+(?:0?([0-9A-F]+)h\b|(\w+)\+0?([0-9A-F]+)h?\b|(\w+))/i);
  if (!m) continue;
  if (m[2]) L[m[1]] = parseInt(m[2], 16);
  else if (m[3]) { if (m[3] in L) L[m[1]] = L[m[3]] + parseInt(m[4], 16); }
  else if (m[5] in L) L[m[1]] = L[m[5]];
}
// CPU stack regions: [top, size]. BASIC's (and the boot ROM's) ends at the top of the expression stack.
const CPU = [
  { name: 'BASIC CPU stack', top: L.STKTOP, size: L.STKTOP - (L.ESTK + 0x100) + 1, used: 0 },
];
const TS = { name: 'temporary string stack', size: L.TSTKEND - L.TSTK, used: 0 };

function watcher(basic) {
  return (a, v, r2) => {
    // a stack push writes at M(R2): STR 2, or STXD (R2 already decremented when observed)
    if (a === r2 || a === ((r2 + 1) & 0xFFFF)) {
      for (const s of CPU) {
        const d = s.top - a + 1;
        if (d > s.used && d <= s.size && basic) s.used = d;
      }
    }
    if (basic && a >= L.TSTK && a < L.TSTKEND) TS.used = Math.max(TS.used, a - L.TSTK + 1);
  };
}
// basic: also measure BASIC's two stacks (without BASIC loaded those addresses are ordinary RAM)
const make = basic => (rom, out, opts) => core.MC(rom, out, Object.assign({ watch: watcher(basic) }, opts));

process.on('exit', () => {
  const lines = [];
  for (const s of CPU) if (s.used) lines.push(`${s.name} ${s.used} of ${s.size} bytes`);
  if (TS.used) lines.push(`${TS.name} ${Math.ceil(TS.used / 3)} of ${TS.size / 3} entries`);
  if (lines.length) process.stderr.write('stack high water: ' + lines.join(', ') + '\n');
  for (const s of [...CPU, TS]) if (s.used >= s.size) {
    process.stderr.write(`FAIL ${s.name} reached its limit\n`); process.exitCode = 1;
  }
});
module.exports = Object.assign({}, core, { MC: make(false), basicMC: make(true), layout: L });
