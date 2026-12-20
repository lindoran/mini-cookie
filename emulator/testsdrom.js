// node testsdrom.js  -- the SD driver and wedge loader in mon8k.bin (sdrom.inc), on the 'mini' map
//  S / R / W / B commands, the 0022-002B service vectors (through wedgedemo.bin), SDHC and SDSC cards,
//  32 bit block numbers, every B error path.  Needs wedgedemo.bin (asl + p2bin, see README) and python3
//  (scripts/mkwedge.py is run for real so the tool and the ROM agree on the format).
// This checks the ROM against the card model in core.js, which was written from the same documents.
// It is not a check against a real card or the real board.
const { MC } = require('./core.js'), fs = require('fs'), cp = require('child_process'), os = require('os'), path = require('path');
const ROM = fs.readFileSync(__dirname + '/mon8k.bin');
let fails = 0;
const chk = (name, ok, detail) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '   ' + (detail === undefined ? '' : detail))); if (!ok) fails++; };
const eq = (name, got, want) => chk(name, got === want, 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
const pattern = n => { const a = new Uint8Array(n * 512); for (let b = 0; b < n; b++) for (let i = 0; i < 512; i++) a[b * 512 + i] = (i + b) & 255; return a; };

function mach(img, sd) {
  const o = [], m = MC(ROM, b => o.push(b), { map: 'mini', sd: sd || {} });
  m.setForce(10); m.setUpper(false); m.reset(); m.o = o; if (img) m.sd.insert(img);
  m.run1 = s => { for (const ch of s) m.key(ch.charCodeAt(0)); let q = 0, l = -1; for (let i = 0; i < 900000 && q < 30; i++) { m.run(20000); if (o.length === l && m.waiting()) q++; else q = 0; l = o.length; } };
  m.cmd = s => { const k = o.length; m.run1(s); return Buffer.from(o.slice(k)).toString('latin1'); };
  m.run1('\r'); return m;
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdrom-'));
function wedge(img, bin, load, lba, entry) {            // run the real tool: the card image gets the wedge in place
  const f = path.join(tmp, 'w.bin'); fs.writeFileSync(f, bin); const c = path.join(tmp, 'card.img'); fs.writeFileSync(c, img);
  cp.execFileSync('python3', [__dirname + '/../scripts/mkwedge.py', f, '--load', load, '--into', c, '--lba', lba || '1'].concat(entry ? ['--entry', entry] : []));
  return new Uint8Array(fs.readFileSync(c));
}
const ramOf = (m, a, n) => Array.from({ length: n }, (_, i) => m.peek(a + i));

if (!fs.existsSync(__dirname + '/wedgedemo.bin')) { chk('wedgedemo.bin present (assemble wedgedemo.asm, see README)', false); process.exit(1); }
const DEMO = fs.readFileSync(__dirname + '/wedgedemo.bin');

// ---------------------------------------------------------------- S, R, W
{
  const m = mach(pattern(16)), N0 = m.c.r[14] & 255;
  m.cmd('d 4000 4003\r');
  let t = m.cmd('s\r'); chk('S: SDHC card initialised', /SD OK SDHC\r\n> $/.test(t), t);
  t = m.cmd('d\r'); chk('S leaves the current address alone (D continues at 4004)', /^d\r\n4004: /.test(t) || /4004: /.test(t), t);
  t = m.cmd('r 3 4000\r'); chk('R 3 4000 -> OK', /OK\r\n> $/.test(t), t);
  t = m.cmd('d 4000 400f\r'); chk('block 3 is in RAM (03 04 05 ...)', t.includes('4000: 03 04 05 06 07 08 09 0A'), t);
  t = m.cmd('d 41f8 41ff\r'); chk('last 8 bytes of block 3 (FA..02)', t.includes('41F8: FB FC FD FE FF 00 01 02'), t);
  t = m.cmd('d 4000 4000\r'); t = m.cmd('r 5\r'); chk('R with no address reads to the current address (4001 after that D)', /OK/.test(t), t);
  t = m.cmd('d 4001 4004\r'); chk('...so block 5 starts at 4001', t.includes('4001: 05 06 07 08'), t);
  t = m.cmd('r 6 4000\rd\r'); chk('after R n a the current address is a: D with no argument shows the block', t.includes('4000: 06 07 08 09'), t);
  t = m.cmd('r 4 5000\rd 5000 5003\r'); chk('R 4 5000 puts block 4 at 5000', t.includes('5000: 04 05 06 07'), t);
  m.cmd('m 6000 aa bb cc dd\r');
  t = m.cmd('r 3 6004\r'); const ok = ramOf(m, 0x6000, 8).join();
  chk('R at an odd address leaves its neighbours alone', ok === '170,187,204,221,3,4,5,6', ok);
  t = m.cmd('w 9 4000\r'); chk('W 9 4000 -> OK', /OK\r\n> $/.test(t), t);
  chk('image: block 9 now holds the 512 bytes that were at 4000 (block 6)', ramOf(m, 0x4000, 512).every((v, i) => m.sd.image[9 * 512 + i] === ((i + 6) & 255)));
  chk('image: block 8 and 10 untouched', m.sd.image[8 * 512] === 8 && m.sd.image[10 * 512] === 10 && m.sd.image[8 * 512 + 511] === ((511 + 8) & 255));
  m.cmd('r 5 4000\r'); t = m.cmd('w 3\r'); chk('W 3 (no address) writes from the current address (block 5 data -> block 3)', /OK/.test(t) && m.sd.image[3 * 512] === 5 && m.sd.image[3 * 512 + 511] === ((511 + 5) & 255), t);
  chk('card model: no warnings, exactly 2 writes', m.sd.st.warns === 0 && m.sd.st.writes === 2, JSON.stringify(m.sd.st) + '\n' + m.sd.log.filter(l => /!/.test(l)).join('\n'));
  eq('RE.0 (serial bit time) untouched by all of it', m.c.r[14] & 255, N0);
  t = m.cmd('r 100\r'); chk('R past the end of the card -> SD ERR 11 (CMD17 rejected)', /SD ERR 11\r\n> $/.test(t), t);
  t = m.cmd('s\r'); chk('the monitor and card recover (S works again)', /SD OK SDHC/.test(t), t);
}
{
  const m = mach(pattern(16), { sdhc: false });
  let t = m.cmd('s\r'); chk('SDSC card: S -> SD OK SDSC (no CMD8, CCS = 0)', /SD OK SDSC\r\n> $/.test(t), t);
  t = m.cmd('r 3 4000\rd 4000 4003\r'); chk('SDSC: R 3 -> block 3 (driver multiplies by 512)', t.includes('4000: 03 04 05 06'), t);
  t = m.cmd('w 7 4000\r'); chk('SDSC: W 7', /OK/.test(t) && m.sd.image[7 * 512] === 3 && m.sd.image[6 * 512] === 6, t);
  chk('SDSC: no card-model warnings', m.sd.st.warns === 0, m.sd.log.filter(l => /!/.test(l)).join('\n'));
}
{
  const m = mach(null);
  let t = m.cmd('s\r'); chk('no card: SD ERR 01', /SD ERR 01\r\n> $/.test(t), t);
  t = m.cmd('r 0 4000\r'); chk('no card: R -> SD ERR 01', /SD ERR 01\r\n> $/.test(t), t);
  t = m.cmd('b\r'); chk('no card: B -> SD ERR 01', /SD ERR 01\r\n> $/.test(t), t);
}
{
  // 32 bit block numbers: a 33 MB image has block 10001h (65537)
  const img = pattern(65600), m = mach(img);
  let t = m.cmd('r 10001 4000\rd 4000 4003\r'); chk('R 10001: block number above 16 bits (data = pattern, i+1)', t.includes('4000: 01 02 03 04'), t);
  t = m.cmd('r 1 4000\rd 4000 4003\r'); chk('and block 1 still reads as block 1 (no stale high bytes)', t.includes('4000: 01 02 03 04'), t);
  t = m.cmd('r 10020 4000\rd 4000 4003\r'); chk('R 10020: pattern (i+20h)', t.includes('4000: 20 21 22 23'), t);
}

// ---------------------------------------------------------------- B: boot a wedge
const base = () => pattern(64);
{
  const img = wedge(base(), DEMO, '8000'), m = mach(img);
  const t = m.cmd('b\r');
  chk('B: banner and addresses', /LOAD 8000 RUN 8000\r\n/.test(t), t);
  chk('B: the wedge ran and printed (it is in RAM at 8000)', t.includes('WEDGE UP\r\n'), t);
  chk('B: the wedge called SDREAD from ROM (block 5 = 05 06)', t.includes('SDREAD 00 DATA 0506\r\n'), t);
  chk('B: SEP R5 from the wedge returned to the monitor prompt', /> $/.test(t), t);
  chk('B: payload is in RAM, byte for byte', ramOf(m, 0x8000, DEMO.length).every((v, i) => v === DEMO[i]));
  const t2 = m.cmd('d 4000 4003\r'); chk('monitor is alive afterwards', /4000: /.test(t2), t2);
  chk('card model: no warnings', m.sd.st.warns === 0, m.sd.log.filter(l => /!/.test(l)).join('\n'));
  chk('3 block reads for the boot + 1 for the wedge (header, payload, wedge SDREAD)', m.sd.st.reads === 3, JSON.stringify(m.sd.st));
}
{
  const m = mach(wedge(base(), DEMO, '8000'), { sdhc: false });
  const t = m.cmd('b\r'); chk('B on an SDSC card, wedge SDREAD works too', /LOAD 8000 RUN 8000/.test(t) && t.includes('SDREAD 00 DATA 0506'), t);
}
{
  // multi-sector payload, load address in the banked window area, entry = first byte (D5 = SEP R5)
  const pay = Buffer.alloc(1700); let x = 12345; for (let i = 0; i < pay.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; pay[i] = (x >> 16) & 255; } pay[0] = 0xD5;
  const m = mach(wedge(base(), pay, '4000')), t = m.cmd('b\r');
  chk('B: 4-sector payload at 4000', /LOAD 4000 RUN 4000\r\n> $/.test(t), t);
  chk('B: all 1700 bytes in RAM', ramOf(m, 0x4000, 1700).every((v, i) => v === pay[i]));
  chk('B: remainder of the last sector is zero padding', ramOf(m, 0x4000 + 1700, 4 * 512 - 1700).every(v => v === 0));
  const m2 = mach(wedge(base(), pay, 'C000')), t2 = m2.cmd('b\r');
  chk('B: payload above the monitor RAM (C000) is allowed', /LOAD C000 RUN C000\r\n> $/.test(t2), t2);
  const m3 = mach(wedge(base(), pay, '4000', '40', '4100')), t3 = m3.cmd('b 40\r');
  chk('B 40: header at LBA 40h, explicit entry address in the header', /LOAD 4000 RUN 4100\r\n/.test(t3), t3);
  const big = pattern(65600), m4 = mach(wedge(big, pay, '4000', '10001')), t4 = m4.cmd('b 10001\r');
  chk('B 10001: header beyond 64K blocks', /LOAD 4000 RUN 4000/.test(t4), t4);
}
{
  const pay = Buffer.alloc(600, 0x11); pay[0] = 0xD5;
  let img = wedge(base(), pay, '4000'); img[2 * 512 + 100] ^= 0x01;
  let m = mach(img), t = m.cmd('b\r'); chk('B: one flipped payload bit -> CHECKSUM, and the wedge is NOT run', /CHECKSUM\r\n> $/.test(t) && !/LOAD/.test(t), t);
  img = wedge(base(), pay, '4000'); img[512 + 0] = 0x58;
  m = mach(img); t = m.cmd('b\r'); chk('B: bad signature -> NO WEDGE', /NO WEDGE\r\n> $/.test(t), t);
  m = mach(base()); t = m.cmd('b 5\r'); chk('B: a block of pattern data -> NO WEDGE', /NO WEDGE/.test(t), t);
  img = wedge(base(), pay, '4000'); img[512 + 6] = 0;
  m = mach(img); t = m.cmd('b\r'); chk('B: sector count 0 -> NO WEDGE', /NO WEDGE/.test(t), t);
  img = wedge(base(), pay, '4000'); img[512 + 6] = 200;
  m = mach(img); t = m.cmd('b\r'); chk('B: sector count 200 (does not fit in 64K) -> RANGE', /RANGE\r\n> $/.test(t), t);
  for (const [ld, why] of [['B000', 'ends B400'], ['BA00', 'BA00 + 2 sectors ends BE00: over the scratch sector'], ['BF00', 'BF00: over the stack'], ['BB00', 'BB00: the scratch sector itself']]) {
    m = mach(wedge(base(), pay, ld)); t = m.cmd('b\r');
    const bad = ld !== 'B000'; chk('B: load ' + ld + (bad ? ' -> RANGE' : ' is fine'), bad ? /RANGE\r\n> $/.test(t) : /LOAD B000/.test(t), t);
  }
  img = wedge(base(), pay, '4000'); img[512 + 2] = 0xFF; img[512 + 3] = 0x00;       // the tool refuses this one, so patch the header
  m = mach(img); t = m.cmd('b\r'); chk('B: FF00 + 2 sectors wraps past FFFF -> RANGE, nothing loaded', /RANGE/.test(t) && m.sd.st.reads === 1, t + JSON.stringify(m.sd.st));
}
{
  // the ROM must survive the SD card disappearing mid-way and coming back
  const img = wedge(base(), DEMO, '8000'), m = mach(img);
  m.cmd('s\r'); m.sd.eject(); let t = m.cmd('r 3 4000\r'); chk('card removed after a good init: the next read fails cleanly (SD ERR 11)', /SD ERR 11\r\n> $/.test(t), t);
  m.sd.insert(img); t = m.cmd('s\r'); chk('card back: S re-initialises it', /SD OK SDHC/.test(t), t);
  t = m.cmd('b\r'); chk('and B works', /LOAD 8000/.test(t), t);
}
{
  // a reset must forget the card state (RAM survives, the card may have lost power)
  const m = mach(pattern(8)); m.cmd('s\r');
  eq('SDTYPE set after init', m.peek(0xBD04), 2);
  m.reset(); m.run1('\r');
  eq('SDTYPE cleared by the monitor reset', m.peek(0xBD04), 0);
}

// ---------------------------------------------------------------- speed (informational)
{
  const m = mach(pattern(16)); m.cmd('s\r');
  const sd = m.sd, real = sd.out; let t0 = null, t1 = 0; sd.out = v => { if (t0 === null) t0 = m.c.cycles; t1 = m.c.cycles; return real(v); };
  const t = (cmd) => { t0 = null; m.cmd(cmd); return (t1 - t0) * 2 / 1000; };
  const r = t('r 3 4000\r'), w = t('w 9 4000\r');
  console.log('info one block read (CMD17..deselect) ' + r.toFixed(0) + ' ms = ' + (512 / r * 1000 / 1024).toFixed(2) + ' KiB/s, one block write ' + w.toFixed(0) + ' ms = ' + (512 / w * 1000 / 1024).toFixed(2) + ' KiB/s  (emulated 4 MHz, not a hardware measurement)');
}
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
