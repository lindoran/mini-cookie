// node break8k.js [rom.bin]  -- breaking out of a long dump, like a real terminal would:
// RXD is driven bit-exactly (core.js setRaw) with a key frame starting at many different
// phases relative to the monitor's own transmit bits, at several baud rates.
const { MC } = require('./core.js'), fs = require('fs');
const rom = fs.readFileSync(process.argv[2] || 'mon8k.bin');
const CLK = 4e6 / 8;
let fails = 0;
const chk = (n, ok, x) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || x === undefined ? '' : '  ' + JSON.stringify(x))); };

function boot(baud) {
  const o = []; const m = MC(rom, b => o.push(b), { map: process.env.MAP || 'rom8k' });
  m.setForce(10); m.setBaud(baud); m.reset(); m.key(13);
  quiet({ m, o }); return { m, o };
}
function quiet(t) { for (let i = 0, q = 0, l = -1; i < 20000 && q < 30; i++) { t.m.run(20000); if (t.o.length === l && t.m.waiting()) q++; else q = 0; l = t.o.length; } }
const text = (t, k) => Buffer.from(t.o.slice(k)).toString('latin1');
// one key frame (start, 8 data LSB first, stop) beginning at cycle S; EF3 = 1 while the line is at space
const frame = (S, b, bit) => now => { const k = Math.floor((now - S) / bit); return k < 0 ? 0 : k === 0 ? 1 : k <= 8 ? (((b >> (k - 1)) & 1) ? 0 : 1) : 0; };

for (const baud of [1200, 4800, 9600]) {
  const bit = CLK / baud;
  for (const [name, key] of [['ESC', 0x1B], ['^C', 0x03], ['x', 0x78], ['U', 0x55]]) {
    let bad = 0, worst = 0, n = 0;
    const phases = key === 0x1B ? 31 : 11;
    for (let ph = 0; ph < phases; ph++) {
      const t = boot(baud);
      for (const ch of 'd 4000 7fff\r') t.m.key(ch.charCodeAt(0));
      // let the dump get going (past the first few lines), then drop a key frame in at phase ph
      while (t.o.length < 330) t.m.run(2000);
      const S = t.m.c.cycles + ph * (10 * bit) / phases + 3 * bit;
      const k0 = t.o.length;
      t.m.setRaw(frame(S, key, bit));
      while (t.m.c.cycles < S + 12 * bit) t.m.run(500);
      t.m.setRaw(null);
      quiet(t);
      const out = text(t, k0), lines = (out.match(/\r\n[0-9A-F]{4}: /g) || []).length;
      n++;
      if (!out.endsWith('BREAK\r\n> ')) bad++;
      else worst = Math.max(worst, lines);
    }
    chk(`dump break by ${name} at ${baud} baud, ${n} phases (<=${worst} further lines printed)`, bad === 0 && worst <= 3, { bad, worst });
  }
}

// no false breaks: a full dump straight after a raw-typed command, no key pressed
for (const baud of [1200, 4800, 9600]) {
  const t = boot(baud), bit = CLK / baud;
  const cmd = [...Buffer.from('D 4000 40FF\r')];
  const k0 = t.o.length;
  const S = t.m.c.cycles + 20 * bit; const sched = []; let at = S;
  cmd.forEach(b => { sched.push({ s: at, b }); at += 10 * bit + 14 * bit; });   // generous char gap: echo needs time
  let p = 0;
  t.m.setRaw(now => { while (p < sched.length && now >= sched[p].s + 9 * bit) p++; if (p >= sched.length || now < sched[p].s) return 0; return frame(sched[p].s, sched[p].b, bit)(now); });
  while (t.m.c.cycles < at + 40 * bit) t.m.run(2000);
  t.m.setRaw(null); quiet(t);
  const out = text(t, k0);
  chk(`full dump after raw-typed command at ${baud} baud (no false break)`, !out.includes('BREAK') && out.includes('40F0: ') && out.endsWith('\r\n> '), out.slice(-50));
}

// polite emulator path (browser Esc button / key): ESC while a long dump runs
{
  const t = boot(4800);
  for (const ch of 'd 4000 7fff\r') t.m.key(ch.charCodeAt(0));
  while (t.o.length < 500) t.m.run(2000);
  t.m.key(0x1B); const k0 = t.o.length; quiet(t);
  const out = text(t, k0);
  chk('dump break via polite ESC key', out.endsWith('BREAK\r\n> ') && out.length < 400, out.length);
  const k1 = t.o.length; for (const ch of 'd 4000 4000\r') t.m.key(ch.charCodeAt(0)); quiet(t);
  chk('prompt usable after dump break', text(t, k1).includes('4000: '), text(t, k1));
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
