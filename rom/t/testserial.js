// node testserial.js -- serial timing of the boot ROM and BASIC.  RXD is driven bit-exactly (core.js setRaw)
// with no regard for what the CPU is doing, like a real terminal.  Needs bootrom.bin and ../../basic/basic.bin.
const { basicMC: MC, layout: M } = require('../../emulator/stackwater.js'), fs = require('fs');
const ROM = fs.readFileSync(__dirname + '/../bootrom.bin'), IMG = fs.readFileSync(__dirname + '/../../basic/basic.bin');
const CLK = 4e6 / 8;                                   // machine cycles per second
let fails = 0;
const chk = (n, ok, x) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || x === undefined ? '' : '  ' + JSON.stringify(x))); };
function quiet(t) { for (let i = 0, q = 0, l = -1; i < 40000 && q < 30; i++) { t.m.run(20000); if (t.o.length === l && t.m.waiting()) q++; else q = 0; l = t.o.length; } }
const text = (t, k) => Buffer.from(t.o.slice(k || 0)).toString('latin1');
const type = (t, s) => { const k = t.o.length; for (const ch of s) t.m.key(ch.charCodeAt(0)); quiet(t); return text(t, k); };
// no card: the ROM ends at its recovery prompt.  basic.bin is already in RAM.
function recovery(baud) {
  const o = [], m = MC(ROM, b => o.push(b), { map: 'mini' }), t = { m, o };
  m.setForce(10); m.setUpper(false); m.setBaud(baud); m.reset(); IMG.forEach((v, i) => m.poke(M.BASORG + i, v)); type(t, '\r');
  return t;
}
function basic(baud) { const t = recovery(baud); t.m.c.p = 3; t.m.c.r[3] = M.BASORG; t.m.c.idle = 0; quiet(t); return t; }
// one frame (start, 8 data LSB first) beginning at cycle S; EF3 = 1 while the line is at space
const frame = (S, b, bit) => now => { const k = Math.floor((now - S) / bit); return k < 0 ? 0 : k === 0 ? 1 : k <= 8 ? (((b >> (k - 1)) & 1) ? 0 : 1) : 0; };
// send bytes at line rate; gap(i, byte) = extra idle bit times after byte i
function stream(t, baud, bytes, gap) {
  const bit = CLK / baud, sched = []; let at = t.m.c.cycles + 20 * bit, p = 0;
  bytes.forEach((b, i) => { sched.push({ s: at, b }); at += (10 + gap(i, b)) * bit; });
  t.m.setRaw(now => { while (p < sched.length && now >= sched[p].s + 9 * bit) p++; return p < sched.length && now >= sched[p].s ? frame(sched[p].s, sched[p].b, bit)(now) : 0; });
  const k = t.o.length; while (t.m.c.cycles < at + 40 * bit) t.m.run(2000);
  t.m.setRaw(null); quiet(t); return text(t, k);
}
const BAUDS = [600, 1200, 2400, 4800, 9600];

for (const b of BAUDS) chk('autobaud ' + b, recovery(b).o.length > 0 && text(recovery(b)).includes('MINI-COOKIE BOOT') && text(recovery(b)).includes('NO SD CARD'));

for (const [b, pct] of [[4800, -4], [4800, -2], [4800, 2], [4800, 4], [2400, -3], [2400, 3], [1200, 3]]) {
  const t = basic(b); t.m.setBaud(b * (1 + pct / 100));
  const out = type(t, 'PRINT "Z9~";6*7\r');
  chk(`rx tolerance ${b} baud, host ${pct > 0 ? '+' : ''}${pct}%`, out.includes('Z9~ 42 '), out);
}
{ const t = basic(4800), N = t.m.c.r[14] & 255, edges = []; let lq = 1;
  t.m.key(0x55);                                        // 'U' is echoed
  for (let i = 0; i < 400000 && edges.length < 12; i++) { t.m.run(1); if (t.m.c.q !== lq) { edges.push(t.m.c.cycles); lq = t.m.c.q; } }
  const w = edges.slice(1).map((e, i) => e - edges[i]);
  chk(`tx bit widths are multiples of 4N (N=${N})`, edges.length >= 8 && w.every(x => x % (4 * N) === 0), w); }

// HEX recovery loader: 12 records back to back, 20 ms between lines
const rec = (a, ty, d) => { const b = [d.length, a >> 8, a & 255, ty, ...d]; b.push((-b.reduce((x, y) => x + y, 0)) & 255); return ':' + b.map(v => v.toString(16).toUpperCase().padStart(2, '0')).join(''); };
const hex = []; for (let i = 0; i < 12; i++) hex.push(rec(0x5000 + 16 * i, 0, Array.from({ length: 16 }, (_, j) => (i * 16 + j) & 255))); hex.push(rec(0, 1, []));
// At 600 baud CR LF does not work at any line delay: the LF arrives while the ROM is still parsing.  CR only there.
for (const b of BAUDS) for (const eol of b === 600 ? ['\r'] : ['\r', '\r\n']) {
  const t = recovery(b), bytes = [...Buffer.from(hex.map(l => l + eol).join(''))];
  const out = stream(t, b, bytes, (i, c) => c === eol.charCodeAt(eol.length - 1) ? Math.ceil(0.02 * b) : 0);
  let ok = 0; for (let i = 0; i < 192; i++) if (t.m.peek(0x5000 + i) === i) ok++;
  chk(`hex load at ${b} baud, ${JSON.stringify(eol)}, 20 ms line delay`, ok === 192 && out.includes('MINI-COOKIE BASIC'), { ok, out: out.slice(-80) });
}
// typed (echoed) input: smallest idle time between characters that loses nothing
for (const b of [1200, 2400, 4800, 9600]) {
  let found = null;
  for (let g = 0; g <= 40 && found === null; g++) {
    const t = basic(b), out = stream(t, b, [...Buffer.from('PRINT 1234+4321\r')], () => g);
    if (out.includes(' 5555 ')) found = g;
  }
  chk(`typed line at ${b} baud needs ${found} extra bit times per character (${(found * 1000 / b).toFixed(1)} ms)`, found !== null && found <= 20);
}
// break out of a printing program, with the key starting at many phases of our own transmit bits
// A key is only seen if it arrives while the CPU is sending (no UART), so the program here is nearly all output.
// Between lines of short, computed output a single key press can be missed at the higher rates.
const PROG = '10 FOR I=1 TO 40:PRINT "ABCDEFGHIJKLMNOPQRSTUVWXYZABCDEFGHIJKLMNOPQRSTUVWXYZ":NEXT\r';
for (const b of [1200, 4800, 9600]) {
  const bit = CLK / b, base = basic(b);
  for (const [name, key] of [['ESC', 0x1B], ['^C', 0x03], ['x', 0x78], ['U', 0x55]]) {
    let bad = 0, n = key === 0x1B ? 21 : 7;
    for (let ph = 0; ph < n; ph++) {
      const t = base; type(t, PROG);
      const k = t.o.length; for (const ch of 'RUN\r') t.m.key(ch.charCodeAt(0));
      while (t.o.length < k + 60) t.m.run(2000);
      const S = t.m.c.cycles + ph * (10 * bit) / n + 3 * bit;
      t.m.setRaw(frame(S, key, bit)); while (t.m.c.cycles < S + 12 * bit) t.m.run(500); t.m.setRaw(null);
      quiet(t);
      if (!/BREAK IN 10\r\n/.test(text(t, k)) || !type(t, 'PRINT 2+2\r').includes(' 4 ')) bad++;
    }
    chk(`break by ${name} at ${b} baud, ${n} phases`, bad === 0, { bad });
  }
  const t = basic(b); type(t, '10 FOR I=1 TO 60:PRINT I:NEXT\r');
  const out = stream(t, b, [...Buffer.from('RUN\r')], () => 20);
  chk(`no false break after a raw-typed RUN at ${b} baud`, !out.includes('BREAK') && /\r\n 60 \r\nOK/.test(out), out.slice(-60));
}
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
