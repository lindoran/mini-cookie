// node testfp.js  -- runs the FP routines in the boot ROM on random operands, checks against exact BigInt arithmetic
const { MC, layout: M } = require('../../emulator/stackwater.js'), fs = require('fs');
const ROM = fs.readFileSync(__dirname + '/../bootrom.bin'), IMG = fs.readFileSync(__dirname + '/../../basic/basic.bin');
const lst = fs.readFileSync(__dirname + '/../../basic/basic.lst', 'utf8');
const romlst = fs.readFileSync(__dirname + '/../bootrom.lst', 'utf8');
const sym = (n, l = lst) => parseInt(l.match(new RegExp('[ *]' + n + ' :\\s+([0-9A-F]+) '))[1], 16);
const m = MC(ROM, () => {}, { map: 'mini', sd: {} }); m.reset(); IMG.forEach((v, i) => m.poke(M.BASORG + i, v));
const ops = { add: 'FADD', sub: 'FSUB', mul: 'FMUL', div: 'FDIV' }, stat = {};
const CALL = sym('SCRTCALL', romlst), RET = sym('SCRTRET', romlst);
function run(op, a, b) {
  a.forEach((v, i) => m.poke(M.MW + i, v)); b.forEach((v, i) => m.poke((M.MW + 8) + i, v));
  const at = sym(ops[op], romlst); [0xD4, at >> 8, at & 255, 0x00].forEach((v, i) => m.poke(0x6F00 + i, v));
  const r = m.c.r; r[2] = M.STKTOP; r[3] = 0x6F00; r[4] = CALL; r[5] = RET; m.c.p = 3; m.c.x = 2; m.c.idle = 0;
  const c0 = m.c.cycles; let g = 0; while (!m.c.idle && g++ < 20000) m.run(50);
  if (!m.c.idle) throw new Error('hang ' + op + ' ' + a + ' ' + b);
  return { err: m.c.d, v: [0, 1, 2, 3, 4].map(i => m.peek(M.MW + i)), cyc: m.c.cycles - c0 };
}
// exact value as a signed integer scaled by 2^-160
const val = p => p[0] === 0 ? 0n : (p[1] & 128 ? -1n : 1n) * (BigInt(((p[1] | 128) * 16777216) + (p[2] << 16) + (p[3] << 8) + p[4]) << BigInt(p[0]));
const S = 160n, rnd = n => Math.random() * n | 0;
let seed = 0; const num = near => [near ? near + rnd(5) - 2 : 100 + rnd(57), rnd(256), rnd(256), rnd(256), rnd(256)];
let fails = 0;
for (const op in ops) {
  let worst = 0, cyc = 0; const N = 3000;
  for (let i = 0; i < N; i++) {
    const a = num(); let b = num(i % 3 === 0 ? a[0] : 0);
    if (i % 97 === 0) b = [a[0], a[1] ^ 128, a[2], a[3], a[4]];
    if (i % 101 === 0) a[0] = 0;
    const r = run(op, a, b), A = val(a), B = val(b); cyc += r.cyc;
    if (op === 'div' && B === 0n) { if (r.err !== 2) fails++; continue; }
    // exact = num / den, in units of 2^-(e+32)
    let n, d = 1n;
    if (op === 'add') n = A + B; else if (op === 'sub') n = A - B;
    else if (op === 'mul') { n = A * B; d = 1n << S; } else { n = A << S; d = B; }
    if (d < 0n) { n = -n; d = -d; }
    const got = val(r.v);
    if (n === 0n) { if (got !== 0n) fails++; continue; }
    const mag = (n < 0n ? -n : n) / d;
    const ulp = 1n << BigInt(mag.toString(2).length - 32);
    const diff = got * d - n; const u = Number((diff < 0n ? -diff : diff) * 1000n / (d * ulp)) / 1000;
    if (r.err || u > worst) worst = Math.max(worst, r.err ? 999 : u);
  }
  stat[op] = { cases: N, worstUlp: worst, avgMs: +(cyc / N * 8 / 4e6 * 1000).toFixed(2) };
  if (worst > 1) fails++;
}
console.table(stat); console.log(fails ? 'FAIL ' + fails : 'all within 1 ulp');
process.exitCode = fails ? 1 : 0;
