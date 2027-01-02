// node testmini.js  -- mini-cookie map: bank register (OUT 5), SD port (OUT 7 / EF1) and the SD card model.
//  1. raw machine-code checks of port decode, reset and chip B size
//  2. SD card protocol checks, driven bit by bit through the same OUT 7 interface the CPU uses
//  3. banktest.bin and sdtest.bin run for real through the boot ROM (in ../diag; ../build.sh diag assembles them)
const { MC, SDCard } = require('./stackwater.js'), fs = require('fs');
let fails = 0;
const chk = (name, ok, detail) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '   ' + (detail === undefined ? '' : detail))); if (!ok) fails++; };
const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
const eq = (name, got, want) => chk(name, got === want, 'got ' + got + ', want ' + want);
const DIAG = __dirname + '/../diag/';
const ROM = fs.readFileSync(__dirname + '/../rom/bootrom.bin');

// reference CRC16-CCITT (XMODEM), table driven: deliberately not the card model's bitwise code
const T16 = Array.from({ length: 256 }, (_, i) => { let c = i << 8; for (let k = 0; k < 8; k++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; return c; });
const crc16 = b => { let c = 0; for (const x of b) c = ((c << 8) & 0xFFFF) ^ T16[((c >> 8) ^ x) & 255]; return c; };
eq('reference CRC16 of "123456789" = 31C3', crc16(Buffer.from('123456789')), 0x31C3);

const pattern = n => { const a = new Uint8Array(n * 512); for (let b = 0; b < n; b++) for (let i = 0; i < 512; i++) a[b * 512 + i] = (i + b) & 255; return a; };

// ---------------------------------------------------------------- 1. machine level
function machine(opts) { const o = []; const m = MC(ROM, b => o.push(b), opts); m.setForce(10); m.setUpper(false); m.reset(); m.o = o; return m; }
// run a few instructions from RAM at 8000 with X = R2 -> 9000; data bytes preloaded at 9000..
function exec(m, code, data) {
  code.forEach((v, i) => m.poke(0x8000 + i, v)); (data || []).forEach((v, i) => m.poke(0x9000 + i, v));
  m.c.r[0] = 0x8000; m.c.p = 0; m.c.x = 2; m.c.r[2] = 0x9000; m.c.idle = 0; m.run(400);
}
{
  const m = machine({ map: 'mini' });
  eq('bank register is 0 after reset', m.bank, 0);
  exec(m, [0x65, 0x00], [0x01]);                       // OUT 5 with M(R2)=01
  eq('OUT 5 loads the bank register', m.bank, 1);
  exec(m, [0x65, 0x00], [0xFB]);
  eq('only D2..D0 are latched (FB -> 3)', m.bank, 3);
  m.reset(); eq('CLEAR resets the bank register', m.bank, 0);

  m.sd.insert(pattern(4)); exec(m, [0x65, 0x00], [0x05]);
  exec(m, [0x61, 0x62, 0x63, 0x64, 0x66, 0x00], [0x07, 0x07, 0x07, 0x07, 0x07]);
  chk('OUT 1-4 and OUT 6 change nothing', m.bank === 5 && !m.sd.selected, 'bank ' + m.bank + ' selected ' + m.sd.selected);
  exec(m, [0x6D, 0x6F, 0x00], [0x00, 0x00]);           // INP 5, INP 7 (X = R2, result also stored at M(R2))
  chk('INP 5 / INP 7 do not touch the bank or the SD port', m.bank === 5 && !m.sd.selected);
  eq('INP leaves D = FF (bus not driven: open-bus assumption)', m.c.d, 0xFF);
  exec(m, [0x67, 0x00], [0x07]);                       // OUT 7: CS asserted, SCK high, MOSI high
  chk('OUT 7 drives the SD port (CS asserted)', m.sd.selected);
  m.reset(); chk('CLEAR deasserts the SD port', !m.sd.selected);
  eq('EF1 follows MISO (1 = B1 branches)', m.c.ef[0], 1);

  const old = machine({ map: 'rom8k' });
  exec(old, [0x65, 0x00], [0x01]); eq('old rom8k map: OUT 5 still ignored', old.bank, 0);
}
{
  // chip B size options: 32K aliases (B1/B2 unconnected), 64K and 128K use more bank bits
  for (const kb of [32, 64, 128]) {
    const m = machine({ map: 'mini', chipBKB: kb }), pages = kb / 16;
    for (let p = 0; p < 8; p++) { exec(m, [0x65, 0x00], [p]); m.poke(0x4000, 0x10 + p); m.poke(0x7FFF, 0x90 + p); }
    // page k holds what the highest bank number with p % pages == k wrote
    for (let p = 0; p < 8; p++) {
      exec(m, [0x65, 0x00], [p]);
      const lastWriter = p % pages + Math.floor((7 - p % pages) / pages) * pages;
      eq(kb + 'K chip B: bank ' + p + ' 4000 / 7FFF', m.peek(0x4000) * 256 + m.peek(0x7FFF), (0x10 + lastWriter) * 256 + 0x90 + lastWriter);
    }
  }
  const m = machine({ map: 'mini' });
  m.poke(0x7FFF, 0xAA); exec(m, [0x65, 0x00], [1]); m.poke(0x8000, 0xBB); m.poke(0x7FFF, 0xCC);   // (exec put its code at 8000, so set 8000 afterwards)
  chk('7FFF (chip B) and 8000 (chip A) are separate chips', m.peek(0x8000) === 0xBB && m.peek(0x7FFF) === 0xCC && m.peekB(0, 0x3FFF) === 0xAA);
  chk('poke refuses ROM and open bus, takes 4000-FFFF', !m.poke(0x1000, 1) && !m.poke(0x3000, 1) && !m.poke(0x3800, 1) && m.poke(0x4000, 1) && m.poke(0xFFFF, 1));
  // 14K ROM window (GAL #2 memmap2-14k.pld): ROM 0000-37FF, open bus 3800-3FFF. Marker bytes in a full 16K image prove where the edge is.
  {
    const img = new Uint8Array(16384).fill(0xFF); img[0] = 0x71; img[0x1FFF] = 0x1F; img[0x2000] = 0x20; img[0x36FF] = 0x36; img[0x37FF] = 0x37; img[0x3800] = 0x38; img[0x3FFF] = 0x3F;
    const r = MC(img, () => {}, { map: 'mini' });
    chk('ROM: 0000, 1FFF, 2000, 36FF and 37FF all read ROM (14K window)', [0x0000, 0x1FFF, 0x2000, 0x36FF, 0x37FF].map(a => r.peek(a)).join() === '113,31,32,54,55');
    chk('3800 and 3FFF read FF: image bytes past 37FF are not selected (/XSEL, open bus)', r.peek(0x3800) === 0xFF && r.peek(0x3FFF) === 0xFF && r.romTop === 0x3800);
    const w = MC(img, () => {}, { map: 'mini' });
    // STR to 2000 / 37FF / 3800 / 3FFF with D = 00 must change nothing (ROM and /XSEL ignore writes)
    for (const a of [0x2000, 0x37FF, 0x3800, 0x3FFF]) { w.c.r[1] = a; w.c.d = 0; w.c.r[0] = 0x8000; w.poke(0x8000, 0x51); w.c.r[0] = 0x8000; w.run(2); }
    chk('writes to 2000, 37FF, 3800, 3FFF are ignored', w.peek(0x2000) === 0x20 && w.peek(0x37FF) === 0x37 && w.peek(0x3800) === 0xFF && w.peek(0x3FFF) === 0xFF);
    const short = MC(new Uint8Array(8192).fill(0x55), () => {}, { map: 'mini' });
    chk('short (8K) ROM image: rest of the 14K window reads FF like an erased EEPROM', short.peek(0x1FFF) === 0x55 && short.peek(0x2000) === 0xFF && short.peek(0x37FF) === 0xFF);
    const real = MC(ROM, () => {}, { map: 'mini' });
    chk('bootrom.bin fits the 14K window (<= 14336 bytes)', ROM.length <= 0x3800, ROM.length);
    chk('bootrom.bin runs from 0000 (DIS = 71) and its padding reads FF up to 37FF', real.peek(0) === 0x71 && real.peek(ROM.findLastIndex(v => v !== 0xFF) + 1) === 0xFF && real.peek(0x37FF) === 0xFF, real.peek(0));
  }
}

// ---------------------------------------------------------------- 2. SD card protocol, bit by bit
// the same sequence of OUT 7 values the CPU driver produces: CS=D0, SCK=D1, MOSI=D2, one write per edge
const sdx = (sd, byte) => { let r = 0; for (let i = 7; i >= 0; i--) { const b = (byte >> i) & 1; sd.out(1 | (b << 2)); sd.out(1 | (b << 2) | 2); r = (r << 1) | sd.miso; } return r; };
const idleClocks = (sd, n) => { for (let i = 0; i < n; i++) { sd.out(0x04); sd.out(0x06); } sd.out(0x04); };
const deselect = sd => { sd.out(0x04); idleClocks(sd, 8); };
const send = (sd, n, arg, crc) => { [0x40 | n, arg >>> 24, arg >>> 16, arg >>> 8, arg, crc === undefined ? 0x01 : crc].forEach(b => sdx(sd, b & 255)); };
// send a command and poll for R1; returns { r1, polls, extra(k) } with CS left asserted
function cmd(sd, n, arg, crc) {
  send(sd, n, arg || 0, crc); let polls = 0, r1 = 0xFF;
  while (polls < 16 && (r1 = sdx(sd, 0xFF)) & 0x80) polls++;
  return { r1, polls, extra: k => Array.from({ length: k }, () => sdx(sd, 0xFF)) };
}
const CRC = { 0: 0x95, 8: 0x87 };
const c = (sd, n, arg) => { const r = cmd(sd, n, arg, CRC[n]); return r; };
function initCard(sd, withClocks) {
  if (withClocks !== false) idleClocks(sd, 80);
  c(sd, 0); deselect(sd); c(sd, 8, 0x1AA); deselect(sd);
  for (let i = 0; i < 10; i++) { c(sd, 55); deselect(sd); const r = c(sd, 41, 0x40000000); deselect(sd); if (r.r1 === 0) return true; }
  return false;
}
const lastWarn = sd => sd.log.filter(l => l[0] === '!');
{
  const sd = SDCard(); const img = pattern(16);
  chk('no card: MISO reads 1 (pull-up) with CS asserted or not', sd.miso === 1 && sdx(sd, 0x00) === 0xFF);
  sd.insert(img);
  eq('CS deasserted: MISO reads 1', sd.miso, 1);
  eq('command before CMD0: no response', cmd(sd, 58, 0).r1, 0xFF); deselect(sd);
  eq('CMD0 with a bad CRC while not in SPI mode: no response', cmd(sd, 0, 0, 0x01).r1, 0xFF); deselect(sd);
  const r0 = cmd(sd, 0, 0, 0x95);
  eq('CMD0 -> R1 01', r0.r1, 0x01); eq('R1 comes one idle byte after the command (Ncr = 1)', r0.polls, 1);
  chk('CMD0 after no idle clocks is flagged', lastWarn(sd).some(l => /idle clocks/.test(l)), sd.log.join('|')); deselect(sd);
  eq('CMD8 with a bad CRC -> R1 09 (idle + CRC error)', cmd(sd, 8, 0x1AA, 0x01).r1, 0x09); deselect(sd);
  const r8 = cmd(sd, 8, 0x1AA, 0x87); eq('CMD8 -> R1 01', r8.r1, 1);
  eq('CMD8 R7 echoes 000001AA', r8.extra(4).map(v => hx(v)).join(''), '000001AA'); deselect(sd);
  eq('CMD17 while idle -> illegal command (05)', cmd(sd, 17, 0).r1, 0x05); deselect(sd);
  eq('CMD12 is not modelled -> 05', cmd(sd, 12, 0).r1, 0x05); deselect(sd);
  const o1 = cmd(sd, 58, 0); eq('CMD58 R1 (idle)', o1.r1, 1); eq('OCR while idle, no CCS', o1.extra(4).map(v => hx(v)).join(''), '00FF8000'); deselect(sd);
  c(sd, 55); deselect(sd);
  eq('CMD55 flag survives CS toggling: ACMD41 polled (still idle, poll 1)', c(sd, 41, 0x40000000).r1, 0x01); deselect(sd);
  c(sd, 55); deselect(sd); eq('ACMD41 poll 2 (still idle)', c(sd, 41, 0x40000000).r1, 0x01); deselect(sd);
  c(sd, 55); deselect(sd); eq('ACMD41 poll 3 -> ready (R1 00)', c(sd, 41, 0x40000000).r1, 0x00); deselect(sd);
  eq('CMD41 without CMD55 -> illegal command bit', cmd(sd, 41, 0).r1 & 4, 4); deselect(sd);
  const o2 = cmd(sd, 58, 0); eq('CMD58 ready: R1 00', o2.r1, 0); eq('OCR ready SDHC: C0FF8000', o2.extra(4).map(v => hx(v)).join(''), 'C0FF8000'); deselect(sd);

  // reads
  let r = cmd(sd, 17, 7); eq('CMD17 block 7 -> R1 00', r.r1, 0);
  let tok = 0xFF, waits = 0; while ((tok = sdx(sd, 0xFF)) === 0xFF && waits < 50) waits++;
  eq('data token FE after Nac idle bytes', tok, 0xFE); eq('Nac = 2 idle bytes', waits, 2);
  const blk = r.extra(512), cr = r.extra(2);
  chk('block 7 data matches the image', blk.every((v, i) => v === ((i + 7) & 255)));
  eq('CRC16 after the data is correct', cr[0] * 256 + cr[1], crc16(blk)); deselect(sd);
  r = cmd(sd, 17, 1); while (sdx(sd, 0xFF) !== 0xFE); r.extra(10); sd.out(0x04);   // abort mid block
  chk('CS deasserted: MISO released', sd.miso === 1); sd.out(0x05);
  eq('after an abort the card is idle on the bus (FF)', sdx(sd, 0xFF), 0xFF);
  eq('and takes the next command', cmd(sd, 17, 2).r1, 0); deselect(sd);
  eq('CMD17 past the end -> parameter error 40', cmd(sd, 17, 16).r1, 0x40); deselect(sd);
  eq('CMD16 512 -> ok', cmd(sd, 16, 512).r1, 0); deselect(sd);

  // writes
  const data = Array.from({ length: 512 }, (_, i) => (i * 7 + 3) & 255);
  r = cmd(sd, 24, 9); eq('CMD24 block 9 -> R1 00', r.r1, 0);
  sdx(sd, 0xFF); sdx(sd, 0xFE); data.forEach(v => sdx(sd, v)); sdx(sd, 0xFF); sdx(sd, 0xFF);
  const resp = sdx(sd, 0xFF); eq('data response is xxx00101', resp & 0x1F, 0x05);
  let busy = 0; while (sdx(sd, 0xFF) === 0 && busy < 50) busy++;
  eq('busy = DO low for cfg.busy bytes, then released', busy, sd.cfg.busy); deselect(sd);
  chk('image updated', data.every((v, i) => img[9 * 512 + i] === v));
  chk('neighbouring blocks untouched', img[8 * 512] === 8 && img[10 * 512] === 10);
  eq('CMD59 (CRC on) -> ok', cmd(sd, 59, 1).r1, 0); deselect(sd);
  r = cmd(sd, 24, 11); eq('CMD24 with CRC checking on needs a valid command CRC', r.r1, 0x08); deselect(sd);
  const crcOnWrite = cmd(sd, 24, 11, ((x => { // real CRC7 of the 5 command bytes, computed here by long division
    let reg = 0; for (const byte of x) for (let i = 7; i >= 0; i--) { const top = ((reg >> 6) & 1) ^ ((byte >> i) & 1); reg = (reg << 1) & 0x7F; if (top) reg ^= 0x09; } return (reg << 1) | 1; })([0x58, 0, 0, 0, 11])));
  eq('CMD24 with a valid CRC -> R1 00', crcOnWrite.r1, 0);
  sdx(sd, 0xFE); data.forEach(v => sdx(sd, v)); sdx(sd, 0x12); sdx(sd, 0x34);
  eq('bad data CRC -> data response xxx01011', sdx(sd, 0xFF) & 0x1F, 0x0B); deselect(sd);
  chk('and the block is not written', img[11 * 512] === 11);
}
{
  // SDSC: byte addressing, no CMD8, CCS = 0
  const sd = SDCard({ sdhc: false }), img = pattern(16); sd.insert(img);
  idleClocks(sd, 80); eq('SDSC: CMD0', c(sd, 0).r1, 1); deselect(sd);
  eq('SDSC: CMD8 is an illegal command (05)', c(sd, 8, 0x1AA).r1, 0x05); deselect(sd);
  for (let i = 0; i < 5; i++) { c(sd, 55); deselect(sd); const r = c(sd, 41, 0); deselect(sd); if (!r.r1) break; }
  const o = cmd(sd, 58, 0); eq('SDSC: OCR 80FF8000 (ready, CCS 0)', o.extra(4).map(v => hx(v)).join(''), '80FF8000'); deselect(sd);
  eq('SDSC: CMD16 512 ok', cmd(sd, 16, 512).r1, 0); deselect(sd);
  eq('SDSC: block address 3 is misaligned -> address error 20', cmd(sd, 17, 3).r1, 0x20); deselect(sd);
  const r = cmd(sd, 17, 3 * 512); eq('SDSC: byte address 3*512 accepted', r.r1, 0);
  while (sdx(sd, 0xFF) !== 0xFE); eq('SDSC: returns block 3', r.extra(2).join(), '3,4'); deselect(sd);
}
{
  const sd = SDCard(); sd.insert(pattern(4)); initCard(sd);
  sd.out(0x01); sd.out(0x07);
  chk('MOSI changing in the same OUT as SCK rising is flagged', lastWarn(sd).some(l => /set-up/.test(l)), sd.log.slice(-3).join('|'));
  sd.out(0x04);
  const m = machine({ map: 'mini' }); m.sd.insert(pattern(4)); initCard(m.sd);
  m.reset(); eq('system reset: CMD58 still answers ready (the card keeps its own state)', (m.sd.out(0x05), cmd(m.sd, 58, 0).r1), 0);
}

// ---------------------------------------------------------------- 3. real programs through the boot ROM
function sym(lst, name) { const m = new RegExp('[ *]' + name + ' :\\s+([0-9A-F]+) [C-]').exec(lst); return m ? parseInt(m[1], 16) : null; }
const settle = m => { let q = 0, l = -1; for (let i = 0; i < 400000 && q < 30; i++) { m.run(20000); if (m.o.length === l && m.waiting()) q++; else q = 0; l = m.o.length; } };
// boot ROM with no card -> recovery prompt, then the program's .hex over serial, as on the board
function onCpu(name, img, sdOpts) {
  const m = machine({ map: 'mini', sd: sdOpts || {} });
  const type = s => { for (const ch of s) m.key(ch.charCodeAt(0)); settle(m); };
  type('\r'); if (img) m.sd.insert(img);
  const k = m.o.length;
  for (const line of fs.readFileSync(DIAG + name + '.hex', 'latin1').split(/\r?\n/).filter(Boolean)) type(line + '\r');
  return { m, text: Buffer.from(m.o.slice(k)).toString('latin1') };
}
const have = f => fs.existsSync(DIAG + f);
if (!have('banktest.hex') || !have('sdtest.hex')) { chk('banktest.hex / sdtest.hex present (in ../diag: run ../build.sh diag)', false); }
else {
  const b = onCpu('banktest');
  const bl = b.text.split('\r\n').filter(l => /^(ok|FAIL) /.test(l));
  chk('banktest: ' + bl.length + ' checks ran', bl.length === 14, b.text);
  chk('banktest: no FAIL lines, FAILS=00', !/FAIL /.test(b.text) && /FAILS=00/.test(b.text), b.text);

  const lst = fs.readFileSync(DIAG + 'sdtest.lst', 'latin1'), A = n => sym(lst, n);
  const img = pattern(16), orig = Uint8Array.from(img), s = onCpu('sdtest', img);
  const sl = s.text.split('\r\n').filter(l => /^(ok|FAIL) /.test(l));
  chk('sdtest: ' + sl.length + ' checks ran', sl.length === 17, s.text);
  chk('sdtest: no FAIL lines, FAILS=00', !/FAIL /.test(s.text) && /FAILS=00/.test(s.text), s.text);
  const st = s.m.sd.st;
  chk('card saw 13 commands: 3 reads, 1 write, no warnings', st.cmds === 13 && st.reads === 3 && st.writes === 1 && st.warns === 0, JSON.stringify(st) + '\n' + s.m.sd.log.join('\n'));
  const want5 = Array.from({ length: 512 }, (_, i) => (i & 255) ^ 0x5A);
  chk('image: block 5 holds the written pattern', want5.every((v, i) => img[5 * 512 + i] === v));
  chk('image: every other block unchanged', orig.every((v, i) => (i >> 9) === 5 || img[i] === v));
  const crcAt = A('CRCB'), ram = a => s.m.peek(a);
  eq('CRC16 the CPU received with the last block = CRC16 of that block', ram(crcAt) * 256 + ram(crcAt + 1), crc16(want5));
  eq('ACMD41 attempts the driver needed (2 idle polls + ready)', ram(A('TRIES')), 3);
  eq('OCR as read by the driver', [0, 1, 2, 3].map(i => hx(ram(A('OCR') + i))).join(''), 'C0FF8000');

  // time one block read in emulated 4 MHz machine cycles (informational: this is a naive, un-unrolled driver)
  const sd = s.m.sd, realOut = sd.out; let t0 = null, t1 = 0;
  sd.out = v => { if (t0 === null) t0 = s.m.c.cycles; t1 = s.m.c.cycles; return realOut(v); };
  const k = s.m.o.length, c = s.m.c; c.p = 3; c.r[3] = 0x8003; c.idle = 0; settle(s.m);   // READ1 entry, stack left as the first run had it
  const t = Buffer.from(s.m.o.slice(k)).toString('latin1');
  chk('READ1 entry reads block 3 again with the card already initialised', /READ1 R=00/.test(t), t);
  const ms = (t1 - t0) * 2 / 1000;       // one machine cycle = 8 clocks = 2 us at 4 MHz
  console.log('info one 512-byte read (CMD17 .. deselect), generic SDBYTE for commands, unrolled loop for the data phase, emulated 4 MHz: ' + ms.toFixed(0) + ' ms = ' + (512 / ms * 1000 / 1024).toFixed(2) + ' KiB/s  (not a hardware measurement)');
}
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
