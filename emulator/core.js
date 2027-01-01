// ---- SD card, SPI mode 0, as wired on the mini-cookie SD port (see ../doc/sd-interface.md) ----
// out(v) takes the byte written by OUT 7 (D0 = CS asserted, D1 = SCK, D2 = MOSI); miso is the level the
// card puts on the MISO line (1 when no card is inserted or CS is deasserted: a pull-up is assumed).
// Behavioural model: commands and framing are real, access times are byte counts (cfg.ncr / nac / busy).
function SDCard(o) {
  o = o || {};
  const cfg = { sdhc: o.sdhc !== false, ncr: o.ncr == null ? 1 : o.ncr, nac: o.nac == null ? 2 : o.nac,
                busy: o.busy == null ? 4 : o.busy, polls: o.initPolls == null ? 2 : o.initPolls };
  const st = { cmds: 0, reads: 0, writes: 0, warns: 0 }, log = [];
  const hx = (v, n) => (v >>> 0).toString(16).toUpperCase().padStart(n || 2, '0');
  const say = (s, w) => { if (w) st.warns++; log.push((w ? '! ' : '  ') + s); if (log.length > 200) log.shift(); };
  const crc7 = b => { let c = 0; for (const x of b) for (let i = 7; i >= 0; i--) { const f = ((c >> 6) ^ (x >> i)) & 1; c = (c << 1) & 0x7F; if (f) c ^= 9; } return c; };
  const crc16 = b => { let c = 0; for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c; };
  let img = null, blocks = 0, cs = 0, sck = 0, mosi = 1, setupWarn = 0;
  let spi, idle, app, crcOn, clocks, polls;          // card state (survives CS toggles)
  let q, qi, cb, wst, wbuf, waddr, shIn, nbit, outB, miso;   // transfer state (cleared by CS)
  function abort() { q = []; qi = 0; cb = []; wst = 0; wbuf = null; shIn = 0; nbit = 0; outB = 0xFF; miso = 1; }
  function power() { spi = false; idle = true; app = false; crcOn = false; clocks = 0; polls = cfg.polls; abort(); }
  const R1 = () => idle ? 1 : 0;
  const push = (...b) => { for (const v of b) q.push(v & 255); };
  const reply = (...b) => { for (let i = 0; i < cfg.ncr; i++) q.push(0xFF); push(...b); };
  const nextOut = () => { if (qi < q.length) { const v = q[qi++]; if (qi === q.length) { q = []; qi = 0; } return v; } return 0xFF; };
  function command(b) {
    const n = b[0] & 63, arg = ((b[1] << 24) | (b[2] << 16) | (b[3] << 8) | b[4]) >>> 0;
    const isApp = app; app = false; st.cmds++; q = []; qi = 0;
    const name = (isApp ? 'ACMD' : 'CMD') + n, head = name + ' ' + hx(arg, 8) + ' -> ';
    if (n === 0 || n === 8 || crcOn) {
      const want = (crc7(b.slice(0, 5)) << 1) | 1;
      if (want !== b[5]) {
        say(name + ' bad CRC ' + hx(b[5]) + ' (should be ' + hx(want) + ')' + (spi ? ', R1 CRC error' : ', no response'), 1);
        if (spi) reply(R1() | 0x08);
        return;
      }
    }
    if (!spi && n !== 0) { say(name + ' before CMD0: card is not in SPI mode, no response', 1); return; }
    const illegal = () => reply(R1() | 0x04);
    switch (isApp ? 100 + n : n) {
      case 0:
        if (clocks < 74) say('CMD0 after only ' + clocks + ' idle clocks (74 needed with CS high)', 1);
        spi = true; idle = true; polls = cfg.polls; reply(1); break;
      case 8:
        if (!cfg.sdhc || !idle) { illegal(); break; }
        reply(R1(), arg >>> 24, arg >> 16, ((arg >> 8) & 15) === 1 ? (arg >> 8) : 0, arg); break;
      case 55: app = true; reply(R1()); break;
      case 141: if (idle) { if (polls > 0) polls--; else idle = false; } reply(R1()); break;
      case 58: {
        const ocr = ((idle ? 0 : 0x80000000) | (!idle && cfg.sdhc ? 0x40000000 : 0) | 0x00FF8000) >>> 0;
        reply(R1(), ocr >>> 24, ocr >> 16, ocr >> 8, ocr); break;
      }
      case 16: if (idle) illegal(); else reply(arg === 512 ? 0 : 0x40); break;
      case 59: crcOn = !!(arg & 1); reply(R1()); break;
      case 17: case 24: {
        if (idle) { illegal(); break; }
        if (!cfg.sdhc && (arg & 511)) { reply(0x20); say(name + ' byte address ' + hx(arg, 8) + ' is not a multiple of 512', 1); break; }
        const blk = cfg.sdhc ? arg : arg >>> 9;
        if (blk >= blocks) { reply(0x40); say(name + ' block ' + blk + ' is past the end of the image (' + blocks + ' blocks)', 1); break; }
        reply(0);
        if (n === 17) {
          const d = img.subarray(blk * 512, blk * 512 + 512), c = crc16(d);
          for (let i = 0; i < cfg.nac; i++) q.push(0xFF);
          q.push(0xFE); for (let i = 0; i < 512; i++) q.push(d[i]); push(c >> 8, c);
          st.reads++; say('read block ' + blk);
        } else { wst = 1; waddr = blk; }
        break;
      }
      default: illegal(); say(name + ' is not modelled: R1 illegal command', 1);
    }
    say(head + (q.length ? 'R1 ' + hx(q[cfg.ncr]) : 'no response'));
  }
  function finishWrite() {
    const d = wbuf.slice(0, 512), c = (wbuf[512] << 8) | wbuf[513]; wst = 0; wbuf = null;
    if (crcOn && c !== crc16(d)) { q.push(0xEB); say('write block ' + waddr + ': data CRC error, not written', 1); return; }
    img.set(d, waddr * 512); st.writes++; say('write block ' + waddr);
    q.push(0xE5); for (let i = 0; i < cfg.busy; i++) q.push(0x00);   // data response xxx00101 (x = 1), then busy = DO low
  }
  function rx(b) {
    if (wst === 1) { if (b === 0xFE) { wst = 2; wbuf = []; } else if (b !== 0xFF) say('write: expected data token FE, got ' + hx(b), 1); return; }
    if (wst === 2) { wbuf.push(b); if (wbuf.length === 514) finishWrite(); return; }
    if (!cb.length) {
      if ((b & 0xC0) !== 0x40) return;                       // idle FF and anything that is not a command start
      if (qi < q.length) say('command sent while the card still had response data pending', 1);
    }
    cb.push(b);
    if (cb.length === 6) { const c = cb; cb = []; command(c); }
  }
  function rise() {
    if (!img) return;
    if (!cs) { clocks++; return; }
    shIn = ((shIn << 1) | mosi) & 255;
    if (++nbit === 8) { const b = shIn; nbit = 0; shIn = 0; rx(b); outB = nextOut(); }
  }
  const fall = () => { if (cs && img) miso = (outB >> (7 - nbit)) & 1; };
  const api = {
    cfg, st, log,
    get present() { return !!img; }, get image() { return img; }, get blocks() { return blocks; },
    get selected() { return !!(cs && img); },
    get miso() { return img && cs ? miso : 1; },
    insert(buf) {
      if (!buf.length || buf.length % 512) throw new Error('image size must be a non-zero multiple of 512 bytes (got ' + buf.length + ')');
      img = buf; blocks = buf.length / 512; power(); say('card inserted: ' + blocks + ' blocks, ' + (cfg.sdhc ? 'SDHC' : 'SDSC'));
    },
    eject() { img = null; blocks = 0; abort(); },
    setType(sdhc) { cfg.sdhc = !!sdhc; if (img) { power(); say('card type now ' + (cfg.sdhc ? 'SDHC' : 'SDSC') + ', power-cycled'); } },
    out(v) {
      const ncs = v & 1, nsck = (v >> 1) & 1, nmosi = (v >> 2) & 1, was = mosi;
      if (ncs !== cs) { cs = ncs; abort(); }                 // select or deselect: restart framing, keep init state
      mosi = nmosi;
      if (nsck !== sck) {
        sck = nsck;
        if (sck) {
          if (cs && img && nmosi !== was && setupWarn++ < 3) say('MOSI changed in the same OUT 7 as SCK rising (no set-up time)', 1);
          rise();
        } else fall();
      }
    },
    reset() { api.out(0x04); },                              // CLEAR: CS deasserted, SCK low, MOSI high; the card keeps its own state
  };
  power();
  return api;
}

// opts.map: 'rom8k'  = 8K ROM at 0000-1FFF, 32K RAM at 4000-BFFF, all else open bus (FF), no I/O ports
//           omitted or 'mini' = mini-cookie with GAL #2 (../doc/memory-map.md, memmap2-14k.pld): ROM 0000-37FF (14K, EEPROM /CE),
//                      3800-3FFF open bus (2K /XSEL window, nothing fitted: reads FF, writes ignored),
//                      chip B 4000-7FFF (16K window, OUT 5 picks the page), chip A 8000-FFFF fixed,
//                      OUT 5 = bank register, OUT 7 = SD port (CS/SCK/MOSI), EF1 = SD MISO.
//                      opts.chipBKB: 32 (default) | 64 | 128, size of chip B; opts.sd: SDCard options.
function MC(rom, out, opts) {
  opts = opts || {};
  const k8 = opts.map === 'rom8k', mini = !k8;
  const ROMTOP = 0x3800;                                 // mini: first address past the 14K ROM window (/ROMCE = 0000-37FF)
  const rm = new Uint8Array(65536); if (mini) rm.fill(0xFF);   // mini: an unprogrammed EEPROM reads FF
  rm.set(mini ? rom.slice(0, ROMTOP) : rom);          // mini: bytes past 37FF are never selected by the GAL
  const ram = new Uint8Array(32768);                     // mini: chip A (8000-FFFF)
  const ramB = new Uint8Array(mini ? (opts.chipBKB || 32) * 1024 : 0);   // mini: chip B, banked into 4000-7FFF
  const bankMask = mini ? (ramB.length >> 14) - 1 : 0;
  let bank = 0;                                          // bank register B2..B0 (OUT 5), cleared by CLEAR
  const sd = mini ? SDCard(opts.sd) : null;
  const c = { r: new Uint16Array(16), d: 0, df: 0, p: 0, x: 0, t: 0, ie: 1, q: 0, idle: 0, ef: [0, 0, 0, 0], cycles: 0, ef3: 0 };
  const ramBase = 0x4000, ramEnd = k8 ? 0xBFFF : 0xFFFF;
  const bOff = a => ((bank & bankMask) << 14) | (a & 0x3FFF);   // chip B address lines: A13..A0 from the CPU, A14.. from B0..
  const rd = mini ? (a => a < ROMTOP ? rm[a] : a < 0x4000 ? 0xFF : a < 0x8000 ? ramB[bOff(a)] : ram[a - 0x8000])
           : (a => a < 0x2000 ? rm[a] : (a >= 0x4000 && a < 0xC000) ? ram[a - 0x4000] : 0xFF);
  const wr = mini ? ((a, v) => { if (a >= 0x8000) ram[a - 0x8000] = v; else if (a >= 0x4000) ramB[bOff(a)] = v; })
           : ((a, v) => { if (a >= 0x4000 && a < 0xC000) ram[a - 0x4000] = v; });
  // opts.watch(a, v, r2): optional observer of CPU writes (poke is not reported)
  const cpuWr = opts.watch ? (a, v) => { opts.watch(a, v, c.r[2]); wr(a, v); } : wr;
  // OUT n (mini only): the GAL latches D2..D0 of the byte at M(R(X)); INP 5 / INP 7 do nothing (bus not driven)
  const outp = (p, v) => { if (p === 5) bank = v & 7; else if (p === 7) sd.out(v); };
  const imm = () => { const a = c.r[c.p]; c.r[c.p] = a + 1; return rd(a); };
  const add = (a, b, k) => { const s = a + b + k; c.d = s & 255; c.df = s >> 8; };
  const nt = v => (~v) & 255;
  function cond(n) {
    let t;
    switch (n & 7) {
      case 0: t = 1; break; case 1: t = c.q; break; case 2: t = c.d === 0 ? 1 : 0; break;
      case 3: t = c.df; break; case 6: c.ef3++; t = c.ef[2]; break; default: t = c.ef[(n & 7) - 4];
    }
    return (n & 8) ? !t : !!t;
  }
  function longOp(n) {
    let take = 0;
    switch (n) {
      case 0: case 8: take = 1; break;
      case 1: case 9: case 5: case 0xD: take = c.q; break;
      case 2: case 0xA: case 6: case 0xE: take = c.d === 0 ? 1 : 0; break;
      case 3: case 0xB: case 7: case 0xF: take = c.df; break;
      case 0xC: take = c.ie; break;
      case 4: return;
    }
    const pc = c.p;
    if (n <= 3 || (n >= 9 && n <= 0xB)) {
      if (n >= 9) take = take ? 0 : 1;
      if (take) { const hi = rd(c.r[pc]), lo = rd((c.r[pc] + 1) & 0xFFFF); c.r[pc] = hi << 8 | lo; }
      else c.r[pc] += 2;
      return;
    }
    if (n >= 5 && n <= 7) take = take ? 0 : 1;
    if (take) c.r[pc] += 2;
  }
  function step() {
    if (c.idle) { c.cycles++; return; }
    const op = imm(), n = op & 15, r = c.r; let m, b;
    c.cycles += 2;
    switch (op >> 4) {
      case 0: if (n) c.d = rd(r[n]); else c.idle = 1; break;
      case 1: r[n]++; break;
      case 2: r[n]--; break;
      case 3: { const pc = c.p; if (cond(n)) r[pc] = (r[pc] & 0xFF00) | rd(r[pc]); else r[pc]++; break; }
      case 4: { const a = r[n]++; c.d = rd(a); break; }
      case 5: cpuWr(r[n], c.d); break;
      case 6:
        if (n === 0) r[c.x]++;
        else if (n < 8) { const a = r[c.x]++; m = rd(a); if (mini) outp(n, m); /* rom8k: OUT ignored */ }
        else { m = 0xFF; cpuWr(r[c.x], m);   /* INP: no device drives the bus */ c.d = m; }
        break;
      case 7:
        switch (n) {
          case 0: case 1: { m = rd(r[c.x]++ ); c.x = m >> 4; c.p = m & 15; c.ie = n === 0 ? 1 : 0; break; }
          case 2: { const a = r[c.x]++; c.d = rd(a); break; }
          case 3: { const a = r[c.x]--; cpuWr(a, c.d); break; }
          case 4: add(rd(r[c.x]), c.d, c.df); break;
          case 5: add(rd(r[c.x]), nt(c.d), c.df); break;
          case 6: b = c.d & 1; c.d = (c.d >> 1 | c.df << 7) & 255; c.df = b; break;
          case 7: add(c.d, nt(rd(r[c.x])), c.df); break;
          case 8: cpuWr(r[c.x], c.t); break;
          case 9: c.t = (c.x << 4 | c.p) & 255; cpuWr(r[2], c.t); c.x = c.p; r[2]--; break;
          case 0xA: c.q = 0; break;
          case 0xB: c.q = 1; break;
          case 0xC: m = imm(); add(m, c.d, c.df); break;
          case 0xD: m = imm(); add(m, nt(c.d), c.df); break;
          case 0xE: b = c.d >> 7; c.d = (c.d << 1 | c.df) & 255; c.df = b; break;
          case 0xF: m = imm(); add(c.d, nt(m), c.df); break;
        }
        break;
      case 8: c.d = r[n] & 255; break;
      case 9: c.d = r[n] >> 8; break;
      case 0xA: r[n] = (r[n] & 0xFF00) | c.d; break;
      case 0xB: r[n] = (r[n] & 0x00FF) | c.d << 8; break;
      case 0xC: c.cycles++; longOp(n); break;
      case 0xD: c.p = n; break;
      case 0xE: c.x = n; break;
      case 0xF:
        if (n === 6) { c.df = c.d & 1; c.d >>= 1; break; }
        if (n === 0xE) { c.df = c.d >> 7; c.d = (c.d << 1) & 255; break; }
        m = n < 8 ? rd(r[c.x]) : imm();
        switch (n & 7) {
          case 0: c.d = m; break; case 1: c.d |= m; break; case 2: c.d &= m; break; case 3: c.d ^= m; break;
          case 4: add(m, c.d, 0); break; case 5: add(m, nt(c.d), 1); break; case 7: add(c.d, nt(m), 1); break;
        }
    }
  }
  // ---- serial peer (Q = TXD, /EF3 = RXD) ----
  let forceSec = 1, clockHz = 4e6, baud = 4800, bitCyc = clockHz / 8 / baud, upper = true;
  let inq = [], tx = { busy: 0, bit: 0, sh: 0, next: 0, lastq: 0 };
  let rx = { busy: 0, armed: 0, seen: 0, ch: 0, start: 0, freeAt: 0 };
  let act = { tx: 0, rx: 0 }, pe = 0;
  let pollRun = 0, pollLast = 0, waitingSince = 0, breakUntil = 0, seen = 0;
  function fromCard() {
    const now = c.cycles;
    if (!tx.busy) {
      if (tx.lastq && !c.q) { tx.busy = 1; tx.bit = 0; tx.sh = 0; tx.next = now + 1.5 * bitCyc; }
    } else if (now >= tx.next) {
      if (tx.bit < 8) { tx.sh |= c.q << tx.bit; tx.bit++; tx.next += bitCyc; }
      else { if (c.q) out(tx.sh); tx.busy = 0; }
    }
    if (c.q !== tx.lastq) act.tx++;
    tx.lastq = c.q;
  }
  let rawFn = null;
  function toCard() {
    const now = c.cycles;
    if (sd) c.ef[0] = sd.miso;                  // EF1 branches (B1) when MISO = 1 (the GAL drives the EF1 pin as /MISO)
    if (rawFn) { c.ef[2] = rawFn(now) ? 1 : 0; return; }
    if (c.ef3 !== seen) { seen = c.ef3; pollRun = (now - pollLast < 16) ? pollRun + 1 : 1; /* real wait loops read /EF3 every few cycles; PUTC's once-per-bit RX poll must not count as listening */ pollLast = now; }
    if (now < breakUntil) { c.ef[2] = 1; return; }
    if (rx.busy && rx.armed) {
      c.ef[2] = 1;
      if (c.ef3 !== rx.seen || now - rx.start > clockHz / 8) { rx.armed = 0; rx.start = now; }
      return;
    }
    if (rx.busy) {
      const slot = Math.floor((now - rx.start) / bitCyc);
      const level = slot === 0 ? 0 : slot <= 8 ? (rx.ch >> (slot - 1)) & 1 : 1;
      c.ef[2] = level ? 0 : 1;
      if (slot >= 10) { rx.busy = 0; rx.freeAt = now + 2 * bitCyc; waitingSince = 0; }
      return;
    }
    c.ef[2] = 0;
    if (!inq.length || now < rx.freeAt) return;
    const ch = inq[0];
    if (tx.busy && ch !== 0x1B) return;
    if (!waitingSince) waitingSince = now;
    const polling = pollRun >= 8 && now - pollLast < 64;
    if (ch === 0x1B || polling || now - waitingSince > clockHz / 8 * forceSec) {
      inq.shift();
      rx.busy = 1; rx.ch = ch; rx.start = now; rx.armed = ch === 0x1B && !polling ? 1 : 0; rx.seen = c.ef3; pollRun = 0;
    }
  }
  const api = {
    c, ram, ramB, sd, act, ramBase, ramEnd, romTop: mini ? ROMTOP : 0x2000,
    poke(a, v) { if (a < ramBase || a > ramEnd) return false; if (mini) wr(a, v); else ram[a - ramBase] = v; return true; },
    get bank() { return bank; },
    // tests: overwrite the whole ROM window with IDL (00), so that anything still running in ROM stops dead
    eraseRom() { rm.fill(0, 0, ROMTOP); },
    pokeRom(a, v) { rm[a] = v; },       // tests: patch the ROM, as if a different one were fitted
    peekB(page, off) { return ramB[((page & bankMask) << 14) | (off & 0x3FFF)]; },   // chip B page, whatever is mapped now
    peek(a) { return rd(a & 0xFFFF); },
    run(n) { const end = c.cycles + n; while (c.cycles < end) { toCard(); if (c.ef[2] !== pe) { pe = c.ef[2]; act.rx++; } step(); fromCard(); } },
    key(ch) { if (upper && ch >= 97 && ch <= 122) ch -= 32; if (inq.length < 60000) inq.push(ch); },
    waiting() { return !inq.length && !rx.busy && !tx.busy && (c.idle || (pollRun >= 8 && c.cycles - pollLast < 64)); },
    reset() {
      c.p = c.x = 0; c.r[0] = 0; c.q = 0; c.ie = 1; c.idle = 0; inq = [];
      bank = 0; if (sd) sd.reset();            // CLEAR clears the bank register and the SD port register; RAM and the card keep their state
      breakUntil = 0; tx = { busy: 0, bit: 0, sh: 0, next: 0, lastq: 0 };
      rx = { busy: 0, armed: 0, seen: 0, ch: 0, start: 0, freeAt: 0 }; pollRun = 0; waitingSince = 0;
    },
    brk() { inq = []; rx.busy = 0; breakUntil = c.cycles + clockHz / 8 / 4; rx.freeAt = breakUntil + 2 * bitCyc; },
    setBaud(b) { baud = b; bitCyc = clockHz / 8 / baud; },
    setUpper(u) { upper = u; },
    setRaw(fn) { rawFn = fn; },   // test hook: fn(cycles) -> 1 while the RXD line is at space; bypasses the polite serial peer
    setForce(s) { forceSec = s; },
    pending() { return inq.length; },
    get hz() { return clockHz; },
  };
  return api;
}
function parseHex(text) {
  const data = new Map(), errors = []; let base = 0, eof = false;
  text.split(/\r?\n/).forEach((ln, i) => {
    ln = ln.trim(); if (!ln || eof) return;
    if (!/^:([0-9a-fA-F]{2})+$/.test(ln)) { errors.push('line ' + (i + 1) + ': not an Intel HEX record'); return; }
    const b = ln.slice(1).match(/../g).map(h => parseInt(h, 16));
    if (b.length !== b[0] + 5) { errors.push('line ' + (i + 1) + ': bad length'); return; }
    if (b.reduce((s, v) => s + v, 0) & 255) { errors.push('line ' + (i + 1) + ': checksum'); return; }
    const a = b[1] << 8 | b[2], t = b[3];
    if (t === 0) for (let k = 0; k < b[0]; k++) data.set(base + ((a + k) & 0xFFFF), b[4 + k]);
    else if (t === 1) eof = true;
    else if (t === 2) base = (b[4] << 8 | b[5]) << 4;
    else if (t === 4) base = (b[4] << 8 | b[5]) * 65536;
  });
  return { data, errors };
}
if (typeof module !== 'undefined') module.exports = { MC, SDCard, parseHex };
