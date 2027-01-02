// node testfs.js  -- the FAT16 file layer in the boot ROM, against real mkfs.fat images, checked with
// fsck.fat and mtools.  Routines are reached through BASIC's entry table (basic/entry.inc).
const { basicMC: MC, layout: M } = require('../../emulator/stackwater.js'), fs = require('fs'), cp = require('child_process');
const ROM = fs.readFileSync(__dirname + '/../bootrom.bin'), IMG = fs.readFileSync(__dirname + '/../../basic/basic.bin');
const sh = c => cp.execSync(c, { cwd: '/tmp', stdio: 'pipe' }).toString();
let fails = 0, passes = 0;
const V = {};
for (const m of fs.readFileSync(__dirname + '/../../basic/entry.inc', 'latin1').matchAll(/^E_FS(\w+)\s+equ\s+([0-9A-F]+)h/gm)) V[m[1].replace('DELETE', 'DEL').replace('DIRFIRST', 'DIRF').replace('DIRNEXT', 'DIRN')] = parseInt(m[2], 16);
const E = { DISK: 1, FMT: 2, NOFILE: 3, CHAN: 4, OPEN: 5, FULL: 6, DFULL: 7, EOF: 8, NOTOP: 9 };
const pat = (n, s = 1) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 7 + (i >> 8) * 13 + s) & 255; return b; };
function check(name, ok, extra) { if (ok) passes++; else { fails++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }

// image: {mb, spc, part, files:[[name, Buffer]], fat:12|16|32}
function mkimg(o) {
  sh(`rm -f v.img; truncate -s ${o.mb || 16}M v.img; mkfs.fat -F ${o.fat || 16} ${o.spc ? '-s ' + o.spc : ''} ${o.root ? '-r ' + o.root : ''} v.img >/dev/null`);
  (o.files || []).forEach(([n, d], i) => { fs.writeFileSync('/tmp/f' + i + '.bin', d); sh(`mcopy -i v.img f${i}.bin '::${n}'`); });
  const v = fs.readFileSync('/tmp/v.img');
  if (!o.part) return new Uint8Array(v);
  const mbr = Buffer.alloc(2048 * 512); mbr.writeUInt32LE(2048, 0x1C6); mbr[0x1C2] = 6; mbr.writeUInt32LE(v.length / 512, 0x1CA); mbr[510] = 0x55; mbr[511] = 0xAA;
  return new Uint8Array(Buffer.concat([mbr, v]));
}
// boot ROM to its recovery prompt (no card), then put the image in RAM and the card in the slot
function machine(img, sdhc = true) {
  const out = [], m = MC(ROM, b => out.push(b), { map: 'mini', sd: { sdhc } });
  m.setForce(10); m.setUpper(false); m.reset(); m.key(13);
  for (let i = 0, q = 0, l = -1; i < 60000 && q < 30; i++) { m.run(20000); if (out.length === l && m.waiting()) q++; else q = 0; l = out.length; }
  IMG.forEach((v, i) => m.poke(M.BASORG + i, v)); m.sd.insert(img);
  return { m, out };
}
const poke = (t, a, arr) => Array.from(arr).forEach((v, i) => t.m.poke(a + i, v));
const peek = (t, a, n) => Buffer.from(Array.from({ length: n }, (_, i) => t.m.peek(a + i)));
// scratch below the image: data BUF..BUF+CAP, then names, results and the calling stub
const BUF = 0x4000, CAP = 0x2000, NAME = 0x6D00, ENT = 0x6D40, STR = 0x6D80, RES = 0x6EF0, STUB = 0x6F00;
// call a routine: regs {a: RA value, f: RF, c: RC, d: D}; returns {d, df, f, c}
function call(t, vec, r = {}) {
  const code = [], c = t.m.c;
  const set = (n, v) => code.push(0xF8, v >> 8, 0xB0 + n, 0xF8, v & 255, 0xA0 + n);
  if (r.a !== undefined) set(10, r.a); if (r.f !== undefined) set(15, r.f); if (r.c !== undefined) set(12, r.c);
  code.push(0xF8, (r.d || 0) & 255, 0xD4, vec >> 8, vec & 255, 0x52, 0xF8, RES >> 8, 0xBA, 0xF8, RES & 255, 0xAA, 0xF8, 0x00, 0x7E, 0x5A, 0x1A,
    0x8F, 0x5A, 0x1A, 0x9F, 0x5A, 0x1A, 0x8C, 0x5A, 0x1A, 0x9C, 0x5A, 0x1A, 0xF0, 0x5A, 0x00);   // ends with IDL
  poke(t, STUB, code); c.p = 3; c.x = 2; c.r[3] = STUB; c.r[2] = M.STKTOP; c.idle = 0;          // R4/R5: the ROM's SCRT
  for (let i = 0; i < 200000 && !c.idle; i++) t.m.run(2000);
  if (!c.idle) throw new Error('routine at ' + vec.toString(16) + ' did not return');
  const b = peek(t, RES, 6);
  return { df: b[0], f: b[1] | b[2] << 8, c: b[3] | b[4] << 8, d: b[5] };
}
const nm = (t, name) => { const [b, e = ''] = name.split('.'); poke(t, NAME, Buffer.from(b.toUpperCase().padEnd(8) + e.toUpperCase().padEnd(3))); return NAME; };
const open = (t, ch, name, w) => call(t, V.OPEN, { a: ch | (w ? 256 : 0), f: nm(t, name) }).d;
function readAll(t, ch, max) {
  const parts = []; let n = 0, d = 0;
  while (n < max && !d) { const want = Math.min(CAP, max - n), r = call(t, V.READ, { a: ch, f: BUF, c: want });
    d = r.d; parts.push(peek(t, BUF, r.c)); n += r.c; if (r.c < want) break; }
  return { d, data: Buffer.concat(parts), n };
}
function writeAll(t, ch, data) { let off = 0, d = 0;
  while (off < data.length && !d) { const n = Math.min(4096, data.length - off); poke(t, BUF, data.subarray(off, off + n)); d = call(t, V.WRITE, { a: ch, f: BUF, c: n }).d; off += n; } return d; }
const eq = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

module.exports = { V, E, pat, mkimg, machine, call, open, readAll, writeAll, nm, peek, poke, eq, check };
if (require.main !== module) return;
// ---------------------------------------------------------------- read tests
const files = [['HELLO.TXT', Buffer.from('Hello from the card\r\n')], ['EMPTY.DAT', Buffer.alloc(0)], ['ONE.BIN', pat(1)], ['S511.BIN', pat(511)],
  ['S512.BIN', pat(512)], ['S513.BIN', pat(513)], ['BIG.BIN', pat(5000)], ['Long File Name.dat', pat(700)], ['CLUS.BIN', pat(9000)]];
for (const [label, o] of [['superfloppy spc=1', { mb: 8, spc: 1, files }], ['partitioned spc=4', { mb: 16, spc: 4, part: 1, files }],
                          ['partitioned spc=8 128 root entries', { mb: 32, spc: 8, part: 1, files, root: 128 }]]) {
  const t = machine(mkimg(o));
  check(label + ': mount', call(t, V.MOUNT).d === 0);
  for (const [n, d] of files.filter(f => /^[A-Z0-9]+\.[A-Z]+$/.test(f[0]))) {
    const od = open(t, 0, n, 0); if (od) { check(label + ': open ' + n, false, 'err ' + od); continue; }
    const r = readAll(t, 0, 20000);
    check(label + ': read ' + n, r.d === 0 && r.n === d.length && eq(r.data, d), `d=${r.d} n=${r.n}/${d.length}`);
    check(label + ': close ' + n, call(t, V.CLOSE, { a: 0 }).d === 0);
  }
  check(label + ': missing file', open(t, 0, 'NOPE.TXT', 0) === E.NOFILE);
  check(label + ': bad channel', open(t, 2, 'HELLO.TXT', 0) === E.CHAN);
  open(t, 1, 'HELLO.TXT', 0); check(label + ': double open', open(t, 1, 'HELLO.TXT', 0) === E.OPEN);
  // byte at a time + EOF
  open(t, 0, 'HELLO.TXT', 0); let s = '', r;
  for (let i = 0; i < 40; i++) { r = call(t, V.GETC, { a: 0 }); if (r.df) break; s += String.fromCharCode(r.d); }
  check(label + ': getc text', s === 'Hello from the card\r\n' && r.df === 1 && r.d === E.EOF, JSON.stringify(s));
  // directory listing
  call(t, V.DIRF); const names = [];
  for (let i = 0; i < 40; i++) { const x = call(t, V.DIRN, { f: ENT }); if (x.d) { check(label + ': dir ends with EOF', x.d === E.EOF); break; }
    const e = peek(t, ENT, 16); names.push(e.subarray(0, 11).toString() + ':' + e.readUInt32BE(12)); }
  check(label + ': dir listing', names.includes('HELLO   TXT:21') && names.includes('BIG     BIN:5000') && names.includes('LONGFI~1DAT:700') && names.length === 9, JSON.stringify(names));
}

// ---------------------------------------------------------------- name conversion
{
  const t = machine(mkimg({ mb: 8, spc: 1, files }));
  const cv = s => { poke(t, STR, Buffer.from(s + '\0')); const r = call(t, V.NAME, { f: STR }); return { d: r.d, s: peek(t, r.f, 11).toString() }; };
  check('name: hello.txt', cv('hello.txt').s === 'HELLO   TXT'); check('name: no ext', cv('Prog').s === 'PROG       ');
  check('name: 8.3 full', cv('abcdefgh.xyz').s === 'ABCDEFGHXYZ'); check('name: too long', cv('abcdefghi.txt').d === 0x0B);
  check('name: ext too long', cv('a.abcd').d === 0x0B);
}

// ---------------------------------------------------------------- foreign volumes
for (const [label, o, want] of [['FAT12 floppy-size', { mb: 1, fat: 12, spc: 1 }, E.FMT], ['FAT32', { mb: 64, fat: 32 }, E.FMT]]) {
  const t = machine(mkimg(o)); check('mount ' + label + ' is refused', call(t, V.MOUNT).d === want);
}
{ const t = machine(new Uint8Array(1 << 20)); check('mount blank card is refused', call(t, V.MOUNT).d === E.FMT); }

// ---------------------------------------------------------------- write tests (superfloppy so fsck.fat can check them)
function fsck(t, label) {
  fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image));
  try { const r = sh('fsck.fat -n chk.img 2>&1'); check(label + ': fsck clean', /chk.img: \d+ files/.test(r) && !/Dirty|lost|differ|Free cluster summary/i.test(r), r.split('\n').slice(0, 4).join('|')); }
  catch (e) { check(label + ': fsck clean', false, (e.stdout || '').toString().split('\n').slice(0, 5).join('|')); }
}
const fromcard = (t, name) => { fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image)); try { return cp.execSync(`mcopy -i chk.img '::${name}' -`, { cwd: '/tmp', stdio: 'pipe' }); } catch (e) { return null; } };
for (const [label, o] of [['spc=1', { mb: 8, spc: 1 }], ['spc=4', { mb: 16, spc: 4 }], ['spc=8 SDHC', { mb: 32, spc: 8 }]]) {
  const t = machine(mkimg({ ...o, files: [['KEEP.TXT', Buffer.from('keep me')]] }));
  const sizes = [0, 1, 100, 511, 512, 513, 1024, 2000, 4097, 9000, 20000];
  sizes.forEach((n, i) => {
    const name = 'W' + n + '.BIN', d = pat(n, i + 3);
    check(label + ': open for write ' + n, open(t, 0, name, 1) === 0);
    check(label + ': write ' + n, n === 0 || writeAll(t, 0, d) === 0);
    check(label + ': close ' + n, call(t, V.CLOSE, { a: 0 }).d === 0);
    const got = fromcard(t, name); check(label + ': card has ' + n + ' bytes right', got && eq(got, d), got ? 'len ' + got.length : 'missing');
  });
  fsck(t, label + ' after writes');
  check(label + ': other file untouched', eq(fromcard(t, 'KEEP.TXT'), Buffer.from('keep me')));
  // read back through our own layer
  open(t, 0, 'W9000.BIN', 0); const rb = readAll(t, 0, 20000); check(label + ': read back own file', rb.n === 9000 && eq(rb.data, pat(9000, sizes.indexOf(9000) + 3)));
  call(t, V.CLOSE, { a: 0 });
  // overwrite a longer file with a shorter one: old clusters must be freed
  open(t, 0, 'W20000.BIN', 1); writeAll(t, 0, pat(300, 99)); call(t, V.CLOSE, { a: 0 });
  check(label + ': overwrite shrinks', eq(fromcard(t, 'W20000.BIN'), pat(300, 99))); fsck(t, label + ' after overwrite');
  // byte-wise writes
  open(t, 1, 'BYTES.TXT', 1); let ok = true; for (const ch of 'line one\r\nline two\r\n') ok = ok && call(t, V.PUTC, { a: 1, d: ch.charCodeAt(0) }).d === 0;
  call(t, V.CLOSE, { a: 1 }); check(label + ': putc file', ok && eq(fromcard(t, 'BYTES.TXT'), Buffer.from('line one\r\nline two\r\n')));
  // two channels at once: copy HELLO-style from one to the other
  open(t, 0, 'W9000.BIN', 0); open(t, 1, 'COPY.BIN', 1);
  for (let k = 0; k < 3; k++) { const r = readAll(t, 0, 4000); poke(t, BUF, r.data); if (r.n) call(t, V.WRITE, { a: 1, f: BUF, c: r.n }); }
  call(t, V.CLOSE, { a: 0 }); call(t, V.CLOSE, { a: 1 }); check(label + ': two channels copy', eq(fromcard(t, 'COPY.BIN'), pat(9000, sizes.indexOf(9000) + 3))); fsck(t, label + ' after copy');
  // delete
  check(label + ': delete', call(t, V.DEL, { f: nm(t, 'W4097.BIN') }).d === 0); check(label + ': deleted file is gone', open(t, 0, 'W4097.BIN', 0) === E.NOFILE);
  check(label + ': delete missing', call(t, V.DEL, { f: nm(t, 'W4097.BIN') }).d === E.NOFILE); fsck(t, label + ' after delete');
  // freed space is reusable
  open(t, 0, 'AGAIN.BIN', 1); writeAll(t, 0, pat(8000, 5)); call(t, V.CLOSE, { a: 0 }); check(label + ': reuse freed clusters', eq(fromcard(t, 'AGAIN.BIN'), pat(8000, 5))); fsck(t, label + ' after reuse');
}
// disk full and directory full
{
  // the host fills all but about 48K of the card first: writing every block through the CPU takes minutes
  const free = () => +/([\d ]+) bytes free/.exec(sh('mdir -i v.img ::'))[1].replace(/ /g, '');
  mkimg({ mb: 4, spc: 1, root: 16 }); fs.writeFileSync('/tmp/pre.bin', Buffer.alloc(free() - 48 * 1024, 1)); sh('mcopy -i v.img pre.bin ::PRE.BIN');
  const t = machine(new Uint8Array(fs.readFileSync('/tmp/v.img')));
  const small = open(t, 0, 'FILL.BIN', 1); let d = 0, total = 0;
  poke(t, BUF, pat(4096)); while (!d && total < 4 * 1024 * 1024) { d = call(t, V.WRITE, { a: 0, f: BUF, c: 4096 }).d; total += 4096; }
  check('disk full is reported', small === 0 && d === E.FULL, 'd=' + d + ' after ' + total);
  call(t, V.CLOSE, { a: 0 }); fsck(t, 'disk full');
  const t2 = machine(mkimg({ mb: 8, spc: 1, root: 16 })); let last = 0, n = 0;
  for (; n < 20 && !last; n++) { last = open(t2, 0, 'F' + n + '.TXT', 1); if (!last) call(t2, V.CLOSE, { a: 0 }); }
  check('root directory full is reported', last === E.DFULL && n > 10, 'last=' + last + ' n=' + n);
}
// SDSC card (byte addressed)
{ const t = machine(mkimg({ mb: 8, spc: 2, files: [['HELLO.TXT', Buffer.from('sdsc ok')]] }), false);
  open(t, 0, 'HELLO.TXT', 0); check('SDSC read', eq(readAll(t, 0, 100).data, Buffer.from('sdsc ok')));
  open(t, 1, 'NEW.BIN', 1); writeAll(t, 1, pat(1500, 8)); call(t, V.CLOSE, { a: 1 }); check('SDSC write', eq(fromcard(t, 'NEW.BIN'), pat(1500, 8))); fsck(t, 'SDSC'); }
console.log(fails ? `${fails} FAILED, ${passes} passed` : `all ${passes} checks passed`); process.exit(fails ? 1 : 0);
