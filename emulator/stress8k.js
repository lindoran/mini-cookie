// node stress8k.js -- drives RXD bit-exactly with no regard for what the CPU is doing
// (like a real terminal), to find the pacing the monitor needs.  Uses core.js setRaw().
const { MC } = require('./core.js'), fs = require('fs');
const rom = fs.readFileSync(process.argv[2] || 'mon8k.bin');
const CLK = 4e6 / 8;                         // machine cycles per second

function boot(baud) {
  const o = []; const m = MC(rom, b => o.push(b), { map: process.env.MAP || 'rom8k' });
  m.setForce(10); m.setBaud(baud); m.reset();
  m.key(13);
  for (let i = 0, q = 0, l = -1; i < 20000 && q < 30; i++) { m.run(20000); if (o.length === l && m.waiting()) q++; else q = 0; l = o.length; }
  return { m, o };
}
// bytes: array of byte values; gapAfter(i, byte) -> extra idle bit times after byte i
function stream(t, baud, bytes, gapAfter, stopBits) {
  const bit = CLK / baud, sb = stopBits || 1;
  let at = t.m.c.cycles + 20 * bit; const sched = [];
  bytes.forEach((b, i) => { sched.push({ s: at, b }); at += (9 + sb + (gapAfter ? gapAfter(i, b) : 0)) * bit; });
  const end = at; let p = 0;
  t.m.setRaw(now => {
    while (p < sched.length && now >= sched[p].s + 9 * bit) p++;
    if (p >= sched.length || now < sched[p].s) return 0;
    const k = Math.floor((now - sched[p].s) / bit);
    return k === 0 ? 1 : (k <= 8 ? (((sched[p].b >> (k - 1)) & 1) ? 0 : 1) : 0);
  });
  const k0 = t.o.length;
  while (t.m.c.cycles < end + 40 * bit) t.m.run(2000);
  t.m.setRaw(null);
  for (let i = 0, q = 0, l = -1; i < 4000 && q < 20; i++) { t.m.run(20000); if (t.o.length === l && t.m.waiting()) q++; else q = 0; l = t.o.length; }
  return Buffer.from(t.o.slice(k0)).toString('latin1');
}
const A = s => [...Buffer.from(s, 'latin1')];
const rec = (a, ty, d) => { const b = [d.length, a >> 8, a & 255, ty, ...d]; b.push((-b.reduce((x, y) => x + y, 0)) & 255); return ':' + b.map(v => v.toString(16).toUpperCase().padStart(2, '0')).join(''); };

function hexFile(nlines) {
  const L = []; for (let i = 0; i < nlines; i++) L.push(rec(0x4000 + 16 * i, 0, Array.from({ length: 16 }, (_, j) => (i * 16 + j) & 255)));
  L.push(rec(0, 1, [])); return L;
}
function loadTest(baud, lineGapBits, term) {
  const t = boot(baud);
  stream(t, baud, A('l\r'), () => 40);
  const lines = hexFile(12);
  const bytes = []; const marks = [];
  lines.forEach(l => { A(l + term).forEach(b => bytes.push(b)); marks.push(bytes.length - 1); });
  const lastIdx = new Set(marks);
  const out = stream(t, baud, bytes, i => lastIdx.has(i) ? lineGapBits : 0);
  let ok = 0; for (let i = 0; i < 12 * 16; i++) if (t.m.peek(0x4000 + i) === (i & 255)) ok++;
  return { ok, out: out.replace(/\r\n/g, '|') };
}
console.log('--- HEX upload, 12 lines x 16 bytes, no char delay; minimum line gap (in character times) that loads everything');
for (const baud of [1200, 2400, 4800, 9600]) for (const term of ['\r', '\r\n']) {
  let found = null;
  for (let g = 0; g <= 200 && found === null; g++) {
    const r = loadTest(baud, g, term);
    if (r.ok === 192 && /OK 00C0/.test(r.out)) found = g;
  }
  const ms = found === null ? 'none <= 200' : (found * 1000 / baud).toFixed(1) + ' ms (' + found + ' bit times)';
  console.log(String(baud).padStart(5), JSON.stringify(term).padEnd(7), 'min line gap:', ms);
}
console.log('--- typed/pasted commands with echo: minimum idle between characters (line delay after CR held at 60 bit times)');
for (const baud of [1200, 2400, 4800, 9600]) {
  let found = null;
  for (let g = 0; g <= 40 && found === null; g++) {
    const t = boot(baud);
    const txt = 'm 4000 11 22 33 44 55 66\r';
    const out = stream(t, baud, A(txt), (i, b) => b === 13 ? 60 : g);
    if ([0x11, 0x22, 0x33, 0x44, 0x55, 0x66].every((v, j) => t.m.peek(0x4000 + j) === v)) found = g;
  }
  console.log(String(baud).padStart(5), found === null ? 'not found <= 40 bits' : 'char gap ' + found + ' bit times  (' + (found * 1000 / baud).toFixed(2) + ' ms)');
}
console.log('--- same, but how long after CR before the next command line is accepted');
for (const baud of [1200, 2400, 4800, 9600]) {
  let found = null;
  for (let g = 0; g <= 80 && found === null; g++) {
    const t = boot(baud);
    stream(t, baud, A('m 4000 11 22\rm 4002 33 44\r'), (i, b) => b === 13 ? g : 20);
    if ([0x11, 0x22, 0x33, 0x44].every((v, j) => t.m.peek(0x4000 + j) === v)) found = g;
  }
  console.log(String(baud).padStart(5), found === null ? 'not found' : 'line gap ' + found + ' bit times (' + (found * 1000 / baud).toFixed(1) + ' ms)');
}
