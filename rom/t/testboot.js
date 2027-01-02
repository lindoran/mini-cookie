// node testboot.js  -- bootrom.bin: power-on to BASIC from real mkfs.fat card images, and every failure message.
// Emulator only; needs ../../basic/basic.bin, mkfs.fat and mtools.
const { basicMC: MC, layout: M } = require('../../emulator/stackwater.js'), fs = require('fs'), cp = require('child_process');
const ROM = fs.readFileSync(__dirname + '/../bootrom.bin'), BASIC = fs.readFileSync(__dirname + '/../../basic/basic.bin');
let fails = 0;
const sh = c => cp.execSync(c, { cwd: '/tmp' });
const chk = (n, ok, x) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  ' + JSON.stringify(x))); };
function machine(img, sdhc = true, baud = 4800) {
  const o = [], m = MC(ROM, b => o.push(b), { map: 'mini', sd: { sdhc } });
  m.setForce(10); m.setUpper(false); m.setBaud(baud); m.reset(); if (img) m.sd.insert(new Uint8Array(img));
  const run = s => { const k = o.length; for (const ch of s) m.key(ch.charCodeAt(0)); let q = 0, l = -1;
    for (let i = 0; i < 20000 && q < 30; i++) { m.run(20000); if (o.length === l && m.waiting()) q++; else q = 0; l = o.length; }
    return Buffer.from(o.slice(k)).toString('latin1'); };
  return { m, run };
}
// payload: a pattern that starts with SEQ, IDL, so a successful load stops the CPU at 8001
function payload(n) { const p = Buffer.alloc(n); for (let i = 0; i < n; i++) p[i] = (i * 7 + (i >> 8)) & 255;
  Buffer.from([0x7B, 0x00]).copy(p); return p; }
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
// load-only cases: the whole file must arrive byte for byte
const MAX = (((M.STRTOP - M.BASORG) >> 8) & 0xFE) * 256 - 1;
for (const [name, n, opt] of [
  ['superfloppy, 1 sector/cluster, 100 bytes', 100, { mb: 8, spc: 1 }],
  ['partitioned, 4 s/c, 16384 bytes', 16384, { mb: 16, spc: 4, part: 1 }],
  ['partitioned, fragmented, 1 s/c, 20000 bytes, SDSC', 20000, { mb: 8, spc: 1, part: 1, frag: 1, sdsc: 1 }],
  [`LFN entries first, root spans sectors, 8 s/c, largest file (${MAX})`, MAX, { mb: 64, spc: 8, part: 1, before: 8 }],
]) {
  const t = machine(image(n, opt), !opt.sdsc); t.run('\r');
  const p = payload(n);
  chk(name, t.m.c.idle && p.every((v, i) => t.m.peek(0x8000 + i) === v) && t.m.sd.st.warns === 0, t.m.sd.st);
}
// power-on to OK with the real image, at several baud rates
const card = (file, data) => { sh('rm -f v.img; truncate -s 16M v.img; mkfs.fat -F 16 -s 2 v.img >/dev/null');
  if (file) { fs.writeFileSync('/tmp/p.bin', data); sh(`mcopy -i v.img p.bin ::${file}`); } return fs.readFileSync('/tmp/v.img'); };
for (const baud of [600, 1200, 2400, 4800, 9600]) {
  const t = machine(card('BASIC.BIN', BASIC), true, baud), o = t.run('\r');
  chk(`power-on reaches OK from the card at ${baud} baud`, o.endsWith('MINI-COOKIE BOOT\r\n\r\nMINI-COOKIE BASIC\r\nOK\r\n') && t.run('PRINT 6*7\r').includes(' 42 \r\nOK'), o);
  if (baud === 4800) { t.run('BYE\r'); chk('BYE boots again', t.run('\r').endsWith('BASIC\r\nOK\r\n')); }
}
// failures: the message, the prompt, then fix the card and press Enter
const good = card('BASIC.BIN', BASIC);
const blank = Buffer.alloc(1 << 20);
sh('rm -f v.img; truncate -s 64M v.img; mkfs.fat -F 32 v.img >/dev/null'); const fat32 = fs.readFileSync('/tmp/v.img');
const damaged = Buffer.from(good); { const fat = damaged.readUInt16LE(14) * 512; damaged.writeUInt16LE(0xFFFF, fat + 4); }
for (const [name, img, msg] of [
  ['no card', null, 'NO SD CARD'],
  ['unformatted card', blank, 'CARD IS NOT FORMATTED'],
  ['FAT32 card', fat32, 'CARD IS NOT FAT16'],
  ['file missing', card(), 'BASIC.BIN NOT FOUND'],
  ['empty file', card('BASIC.BIN', Buffer.alloc(0)), 'BASIC.BIN IS EMPTY OR TOO BIG'],
  ['file one byte too big', card('BASIC.BIN', Buffer.alloc(MAX + 1)), 'BASIC.BIN IS EMPTY OR TOO BIG'],
  ['cluster chain ends early', damaged, 'BASIC.BIN IS DAMAGED'],
]) {
  const t = machine(img), o = t.run('\r');
  chk(name + ': ' + msg, o.endsWith(msg + '\r\nENTER = TRY AGAIN, OR SEND BASIC.HEX\r\n'), o);
  t.m.sd.insert(new Uint8Array(good));
  const again = t.run('\r');
  chk(name + ': good card + Enter boots', again.endsWith('BASIC\r\nOK\r\n'), again);
}
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
