// node testfat.js  -- FAT16 boot of BASIC.BIN via the 002E vector, against real mkfs.fat images (emulator only)
const { MC } = require('./core.js'), fs = require('fs'), cp = require('child_process');
const ROM = fs.readFileSync(__dirname + '/mon8k.bin'); let fails = 0;
const sh = c => cp.execSync(c, { cwd: '/tmp' });
function boot(img, sdhc) {
  const o = [], m = MC(ROM, b => o.push(b), { map: 'mini', sd: { sdhc } });
  m.setForce(10); m.setUpper(false); m.reset(); m.sd.insert(new Uint8Array(img));
  const run = s => { for (const ch of s) m.key(ch.charCodeAt(0)); let q = 0, l = -1;
    for (let i = 0; i < 4000 && q < 30; i++) { m.run(20000); if (o.length === l && m.waiting()) q++; else q = 0; l = o.length; } };
  run('\r'); const k = o.length, c0 = m.c.cycles; run('g 002e\r');
  return { m, t: Buffer.from(o.slice(k)).toString('latin1') };
}
// payload: fill with a pattern, then code at the start that prints BOOTED and returns to the monitor
function payload(n) { const p = Buffer.alloc(n); for (let i = 0; i < n; i++) p[i] = (i * 7 + (i >> 8)) & 255;
  Buffer.from([0xD4,0x00,0x19, ...Buffer.from('BOOTED\r\n'), 0, 0xC0,0x00,0x1F]).copy(p); return p; }
function image(n, opt) {
  sh(`rm -f v.img card.img; truncate -s ${opt.mb}M v.img; mkfs.fat -F 16 -s ${opt.spc} v.img >/dev/null`);
  fs.writeFileSync('/tmp/p.bin', payload(n));
  if (opt.frag) {       // punch holes so the file is scattered
    fs.writeFileSync('/tmp/f.bin', Buffer.alloc(opt.spc * 512, 1));
    for (let i = 0; i < 60; i++) sh(`mcopy -i v.img f.bin ::F${i}.BIN`);
    for (let i = 0; i < 60; i += 2) sh(`mdel -i v.img ::F${i}.BIN`);
  }
  for (let i = 0; i < (opt.before || 0); i++) sh(`mcopy -i v.img p.bin ::LongNameFile${i}.dat`);
  if (!opt.missing) sh(`mcopy -i v.img p.bin ::BASIC.BIN`);
  const v = fs.readFileSync('/tmp/v.img');
  if (!opt.part) return v;
  const mbr = Buffer.alloc(2048 * 512); mbr.writeUInt32LE(2048, 0x1C6); mbr[0x1C2] = 6; mbr.writeUInt32LE(v.length / 512, 0x1CA); mbr[510] = 0x55; mbr[511] = 0xAA;
  return Buffer.concat([mbr, v]);
}
for (const [name, n, opt] of [
  ['superfloppy, 1 sector/cluster, 100 bytes', 100, { mb: 8, spc: 1 }],
  ['partitioned, 4 s/c, 16384 bytes', 16384, { mb: 16, spc: 4, part: 1 }],
  ['partitioned, fragmented, 1 s/c, 20000 bytes, SDSC', 20000, { mb: 8, spc: 1, part: 1, frag: 1, sdsc: 1 }],
  ['LFN entries first, root spans sectors, 8 s/c, 31487 bytes', 31487, { mb: 64, spc: 8, part: 1, before: 8 }],
  ['file missing', 100, { mb: 8, spc: 1, missing: 1, want: 'BOOT ERR E3' }],
  ['file too big', 31488, { mb: 8, spc: 1, want: 'BOOT ERR E4' }],
]) {
  const { m, t } = boot(image(n, opt), !opt.sdsc);
  let ok = t.includes(opt.want || 'BOOTED');
  if (!opt.want) ok = ok && payload(n).every((v, i) => m.peek(0x4000 + i) === v) && m.sd.st.warns === 0;
  if (!ok && !opt.want) { const p = payload(n); const b = []; p.forEach((v, i) => { if (m.peek(0x4000 + i) !== v) b.push(i); }); console.log(b.length, b.slice(0, 5), b.slice(-3), m.sd.st, m.sd.log.filter(l => /!/.test(l)).slice(0, 4)); }
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(t.slice(-60)))); if (!ok) fails++;
}
process.exit(fails ? 1 : 0);
