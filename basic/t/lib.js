// test harness: the real boot ROM on the mini-cookie map; the BASIC image is poked into RAM and entered directly
const { basicMC: MC, layout: M } = require('../../emulator/stackwater.js'), fs = require('fs');
const rom = fs.readFileSync(__dirname + '/../../emulator/bootrom.bin');
function mk(baud = 4800, sd) {
  const o = [];
  const m = MC(rom, b => o.push(b), { map: 'mini', sd: { sdhc: true } });
  if (sd) m.sd.insert(sd);
  m.setForce(10); m.setUpper(false); m.setBaud(baud);
  const t = { m, o, text: () => Buffer.from(o).toString('latin1') };
  return t;
}
function settle(t, maxIter = 60000) {
  let quiet = 0, last = -1;
  for (let i = 0; i < maxIter && quiet < 30; i++) {
    t.m.run(20000);
    if (t.o.length === last && t.m.waiting()) quiet++; else quiet = 0;
    last = t.o.length;
  }
}
function send(t, s) { for (const ch of s) t.m.key(ch.charCodeAt(0)); settle(t); }
// reset, press Enter; with no card the ROM ends up at its recovery prompt.  A card is inserted afterwards.
function boot(image, base = M.BASORG, sd) {
  const t = mk(4800); t.m.reset(); send(t, '\r');
  if (sd) t.m.sd.insert(sd);
  if (image) for (let i = 0; i < image.length; i++) t.m.poke(base + i, image[i]);
  return t;
}
// jump to addr (P = 3, as the boot ROM does), then wait for quiet
function go(t, addr) { t.m.c.p = 3; t.m.c.r[3] = addr; t.m.c.idle = 0; settle(t); }
function syms(lst) {
  const s = {};
  for (const l of fs.readFileSync(lst, 'latin1').split('\n')) {
    const m = l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:?\s+(?:[A-Z]+\s+)?([0-9A-F]{4,5})\s*(?:\(|$)/);
  }
  const txt = fs.readFileSync(lst, 'latin1');
  const re = /\*?([A-Z_][A-Z0-9_]*) :\s+([0-9A-F]+) C/gi;
  let m; while ((m = re.exec(txt))) s[m[1].toUpperCase()] = parseInt(m[2], 16);
  return s;
}
const val = b => { if (!b[0]) return 0; const mant = ((BigInt(b[1] | 0x80) << 24n) | (BigInt(b[2]) << 16n) | (BigInt(b[3]) << 8n) | BigInt(b[4])); const v = Number(mant) * Math.pow(2, b[0] - 160); return (b[1] & 0x80) ? -v : v; };
function pack(x) {
  if (x === 0) return [0, 0, 0, 0, 0];
  const s = x < 0 ? 0x80 : 0; x = Math.abs(x);
  let e = Math.floor(Math.log2(x)) + 1, m = x / Math.pow(2, e);
  while (m >= 1) { m /= 2; e++; } while (m < 0.5) { m *= 2; e--; }
  let mant = Math.round(m * 4294967296); if (mant >= 4294967296) { mant /= 2; e++; }
  return [e + 128, ((mant >>> 24) & 0x7f) | s, (mant >>> 16) & 255, (mant >>> 8) & 255, mant & 255];
}
const peekN = (t, a, n) => Array.from({ length: n }, (_, i) => t.m.peek(a + i));
const pokeN = (t, a, arr) => arr.forEach((v, i) => t.m.poke(a + i, v));
// call routine `addr` (SCRT) with optional register presets {7:0x1234, 15:..}; returns new output
function callr(t, addr, regs = {}) {
  const code = [];
  for (const [r, v] of Object.entries(regs)) { const n = +r; code.push(0xF8, v >> 8, 0xB0 + n, 0xF8, v & 255, 0xA0 + n); }
  code.push(0xD4, addr >> 8, addr & 255, 0x52, 0xF8, 0x6E, 0xBA, 0xF8, 0xF0, 0xAA, 0xF8, 0x00, 0x7E, 0x5A, 0x1A,
            0x8F, 0x5A, 0x1A, 0x9F, 0x5A, 0x1A, 0xF0, 0x5A, 0x00);      // ends with IDL
  pokeN(t, 0x6F00, code);
  const k = t.o.length, c = t.m.c; c.x = 2; c.r[2] = M.STKTOP; go(t, 0x6F00);
  if (!c.idle) throw new Error('callr: routine did not return');
  const mem = peekN(t, 0x6EF0, 4);
  callr.d = mem[3]; callr.df = mem[0]; callr.rf = mem[1] | mem[2] << 8;
  return Buffer.from(t.o.slice(k)).toString('latin1');
}
module.exports = { M, mk, boot, go, send, settle, syms, val, pack, peekN, pokeN, callr };
