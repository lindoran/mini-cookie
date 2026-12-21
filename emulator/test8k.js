// node test8k.js [rom.bin]  -- exercises mon8k.bin on core.js with the 8K/32K map
// MAP=mini node test8k.js   -- same ROM on the mini-cookie map (GAL #2: chip B banked at 4000-7FFF, chip A 8000-FFFF)
const { MC } = require('./core.js'), fs = require('fs');
const rom = fs.readFileSync(process.argv[2] || 'mon8k.bin');
let fails = 0;

function mk(baud) {
  const o = [];
  const m = MC(rom, b => o.push(b), { map: process.env.MAP || 'rom8k' });
  m.setForce(10); m.setUpper(false); if (baud) m.setBaud(baud);
  return { m, o, text: () => Buffer.from(o).toString('latin1') };
}
function settle(t, maxIter) {
  let quiet = 0, last = -1;
  for (let i = 0; i < (maxIter || 40000) && quiet < 30; i++) {
    t.m.run(20000);
    if (t.o.length === last && t.m.waiting()) quiet++; else quiet = 0;
    last = t.o.length;
  }
}
function send(t, s) { for (const ch of s) t.m.key(ch.charCodeAt(0)); settle(t); }
function boot(baud) { const t = mk(baud); t.m.reset(); send(t, '\r'); return t; }
function chk(name, ok, extra) {
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !extra ? '' : '  ' + JSON.stringify(extra)));
}
const tail = (t, n) => JSON.stringify(t.text().slice(-n));

// 1. autobaud at several rates; banner + prompt must decode
for (const b of [600, 1200, 2400, 4800, 9600]) {
  const t = boot(b);
  chk('autobaud ' + b + ' banner', t.text().includes('1802 MONITOR') && t.text().endsWith('> '), t.text().slice(0, 80));
  console.log('       N =', t.m.c.r[14] & 255, ' ideal', (4e6 / 8 / b / 4).toFixed(2));
}

// 2. command tests at 4800
{
  const t = boot(4800);
  const mark = () => t.o.length;
  const since = k => Buffer.from(t.o.slice(k)).toString('latin1');
  let k;

  k = mark(); send(t, 'd 0 1f\r');
  const romHex = i => Array.from(rom.slice(i, i + 16)).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  chk('dump ROM', since(k).includes('0000: ' + romHex(0)) && since(k).includes('0010: ' + romHex(16)), since(k));

  k = mark(); send(t, 'm 4000 11 22 33 ab\rd 4000 4003\r');
  chk('deposit + dump', since(k).includes('4000: 11 22 33 AB'), since(k));

  k = mark(); send(t, 'e 4001\r44\r\r.\r');
  chk('examine/deposit', since(k).includes('4001: 22 44') && since(k).includes('4002: 33 ') && t.m.peek(0x4001) === 0x44, since(k));

  k = mark(); send(t, 'm 0 55\r');
  chk('write to ROM rejected', since(k).includes('?'), since(k));
  const OB = process.env.MAP === 'mini' ? '3800' : 'c000';      // first open-bus page on each map (mini: /XSEL window 3800-3FFF, nothing fitted)
  k = mark(); send(t, 'm ' + OB + ' 55\r');
  chk('write to open bus rejected', since(k).includes('?'), since(k));
  k = mark(); send(t, 'd ' + OB + ' ' + (+('0x' + OB) + 3).toString(16) + '\r');
  chk('open bus reads FF', since(k).includes(OB.toUpperCase() + ': FF FF FF FF'), since(k));
  k = mark(); send(t, 'd bffe bfff\r');
  chk('dump end of RAM', since(k).includes('BFFE: ') , since(k));
  k = mark(); send(t, 'd fff0 ffff\rd\r');
  chk('dump to FFFF does not wrap forever', since(k).includes(process.env.MAP === 'mini' ? 'FFF0: 00' : 'FFF0: FF'), since(k).slice(-60));   // mini: top of chip A is RAM, not open bus

  k = mark(); send(t, 'q\r');
  chk('unknown command', since(k).includes('?\r\n'), since(k));
  k = mark(); send(t, 'h\r');
  chk('help', since(k).includes('Intel HEX'), since(k));
  k = mark(); send(t, 'ab\x08\x08\x08 \x08x\rd 4000 4000\r');
  chk('backspace edit', since(k).includes('4000: 11'), since(k));

  // Intel HEX: program at 4100 that prints a string through the PUTS vector and returns
  const prog = [0xD4, 0x00, 0x19, ...Buffer.from('HI FROM RAM\r\n\0'), 0xD5];
  const rec = (a, t2, d) => { const b = [d.length, a >> 8, a & 255, t2, ...d]; b.push((-b.reduce((x, y) => x + y, 0)) & 255); return ':' + b.map(v => v.toString(16).toUpperCase().padStart(2, '0')).join(''); };
  const hex = [rec(0x4100, 0, prog.slice(0, 16)), rec(0x4110, 0, prog.slice(16)), rec(0, 5, [0x41, 0, 0, 0]), rec(0, 1, [])].join('\r');
  k = mark(); send(t, 'l\r' + hex + '\r');
  chk('hex load ok', since(k).includes('OK 0012 BYTES'), since(k));
  k = mark(); send(t, 'g 4100\r');
  chk('go + return with SEP R5', since(k).includes('HI FROM RAM\r\n> '), since(k));

  const bad = rec(0x4200, 0, [1, 2, 3]).replace(/..$/, '00');
  k = mark(); send(t, 'l\r' + bad + '\r' + rec(0, 1, []) + '\r');
  chk('hex checksum error', since(k).includes('ERRORS: 01'), since(k));
  k = mark(); send(t, 'l\r' + rec(0x0000, 0, [1, 2]) + '\r' + rec(0, 1, []) + '\r');
  chk('hex write to ROM flagged', since(k).includes('ERRORS: 02'), since(k));
  k = mark(); send(t, 'l\rx\r');
  chk('hex abort', since(k).includes('ABORT'), since(k));

  // ESC / ^C abort (standard BREAK message, back at the prompt)
  k = mark(); send(t, '\x1b');
  chk('ESC at prompt', since(k).endsWith('BREAK\r\n> '), since(k));
  k = mark(); send(t, 'm 4001 22\rm 4002 33\re 4001\r'); send(t, '\x1b');
  chk('ESC in examine aborts to BREAK + prompt', since(k).includes('4001: 22 \r\nBREAK\r\n> '), since(k));
  chk('ESC in examine deposits nothing', t.m.peek(0x4001) === 0x22 && t.m.peek(0x4002) === 0x33);
  k = mark(); send(t, 'e 4001\r77\r'); send(t, '\x1b');
  chk('ESC after a deposit stops at the next address', since(k).includes('4002: 33 \r\nBREAK\r\n> ') && t.m.peek(0x4001) === 0x77 && t.m.peek(0x4002) === 0x33, since(k));
  k = mark(); send(t, 'e 4001\r5'); send(t, '\x1b');
  chk('ESC mid-entry discards the digit', since(k).includes('BREAK\r\n> ') && t.m.peek(0x4001) === 0x77, since(k));
  k = mark(); send(t, 'e 4001\r'); send(t, '\x03');
  chk('^C in examine', since(k).includes('BREAK\r\n> '), since(k));
  k = mark(); send(t, 'e 4001\r.\r');
  chk('"." still quits examine silently', since(k).endsWith('4001: 77 .\r\n> ') && !since(k).includes('BREAK'), since(k));
  k = mark(); send(t, 'l\r'); send(t, '\x1b');
  chk('ESC before any HEX data', since(k).includes('SEND HEX\r\nBREAK\r\n> '), since(k));
  k = mark(); send(t, 'l\r'); send(t, '\x03');
  chk('^C before any HEX data', since(k).includes('BREAK\r\n> '), since(k));
  {
    const r1 = rec(0x4300, 0, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    k = mark(); send(t, 'l\r' + r1 + '\r'); send(t, '\x1b');
    chk('ESC after one HEX record: BREAK, record kept', since(k).includes('BREAK\r\n> ') && t.m.peek(0x4300) === 1 && t.m.peek(0x430F) === 16, since(k));
    k = mark(); send(t, 'd 4300 4300\r');
    chk('monitor usable after load break', since(k).includes('4300: 01'), since(k));
    k = mark(); send(t, 'l\r' + r1.slice(0, 20)); send(t, '\x1b');
    chk('ESC in the middle of a HEX line', since(k).includes('BREAK\r\n> '), since(k));
  }

  // RAM walk through the whole 32K using a loaded program would be a good next step
  k = mark(); send(t, 'd\r');
  chk('dump continues', /\r\n[0-9A-F]{4}: /.test(since(k)), since(k));
}

// 3. RX tolerance: calibrate at nominal rate, then drive the host +-N% off
for (const [b, pct] of [[4800, -4], [4800, -2], [4800, 2], [4800, 4], [2400, -3], [2400, 3], [1200, 3]]) {
  const t = boot(b);
  t.m.setBaud(b * (1 + pct / 100));
  const k = t.o.length;
  send(t, 'm 4000 5a a5 3c c3\rd 4000 4003\r');
  const out = Buffer.from(t.o.slice(k)).toString('latin1');
  chk('rx tolerance ' + b + ' baud, host ' + (pct > 0 ? '+' : '') + pct + '%', out.includes('4000: 5A A5 3C C3'), out.slice(-60));
}

// 4. TX timing: record Q edges and check every bit is exactly 4N cycles
{
  const t = boot(4800);
  const N = t.m.c.r[14] & 255;
  const edges = []; let lq = 1;
  t.m.key(0x55); // 'U' echoes as 0x55
  for (let i = 0; i < 400000 && edges.length < 12; i++) {
    t.m.run(1);
    if (t.m.c.q !== lq) { edges.push(t.m.c.cycles); lq = t.m.c.q; }
  }
  const widths = edges.slice(1).map((e, i) => e - edges[i]);
  const bad = widths.filter(w => w % (4 * N) !== 0);
  chk('tx bit widths are multiples of 4N (N=' + N + ')', edges.length >= 8 && !bad.length, { N, widths });
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
