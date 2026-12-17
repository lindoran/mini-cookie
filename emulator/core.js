// opts.map: omitted = MemberCHIP card map (ROM 0000-7FFF, RAM 8000-FFFF, INP pages the ROM)
//           'rom8k'  = 8K ROM at 0000-1FFF, 32K RAM at 4000-BFFF, all else open bus (FF), no I/O ports
function MC(rom, out, opts) {
  opts = opts || {};
  const k8 = opts.map === 'rom8k';
  const rm = new Uint8Array(65536); rm.set(rom);
  if (!k8 && rom.length === 32768) rm.set(rom, 32768);
  const ram = new Uint8Array(32768);
  const c = { r: new Uint16Array(16), d: 0, df: 0, p: 0, x: 0, t: 0, ie: 1, q: 0, idle: 0, ef: [0, 0, 0, 0], cycles: 0, ef3: 0 };
  const ramBase = k8 ? 0x4000 : 0x8000, ramEnd = k8 ? 0xBFFF : 0xFFFF;
  const rd = k8 ? (a => a < 0x2000 ? rm[a] : (a >= 0x4000 && a < 0xC000) ? ram[a - 0x4000] : 0xFF)
                : (a => a < 0x8000 ? rm[a] : ram[a - 0x8000]);
  const wr = k8 ? ((a, v) => { if (a >= 0x4000 && a < 0xC000) ram[a - 0x4000] = v; })
                : ((a, v) => { if (a >= 0x8000) ram[a - 0x8000] = v; });
  const inp = k8 ? (a => 0xFF) : (a => a < 0x8000 ? rm[0x8000 + a] : 0xFF);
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
      case 5: wr(r[n], c.d); break;
      case 6:
        if (n === 0) r[c.x]++;
        else if (n < 8) { const a = r[c.x]++; rd(a); /* OUT ignored */ }
        else { m = inp(r[c.x]); wr(r[c.x], m); c.d = m; }
        break;
      case 7:
        switch (n) {
          case 0: case 1: { m = rd(r[c.x]++ ); c.x = m >> 4; c.p = m & 15; c.ie = n === 0 ? 1 : 0; break; }
          case 2: { const a = r[c.x]++; c.d = rd(a); break; }
          case 3: { const a = r[c.x]--; wr(a, c.d); break; }
          case 4: add(rd(r[c.x]), c.d, c.df); break;
          case 5: add(rd(r[c.x]), nt(c.d), c.df); break;
          case 6: b = c.d & 1; c.d = (c.d >> 1 | c.df << 7) & 255; c.df = b; break;
          case 7: add(c.d, nt(rd(r[c.x])), c.df); break;
          case 8: wr(r[c.x], c.t); break;
          case 9: c.t = (c.x << 4 | c.p) & 255; wr(r[2], c.t); c.x = c.p; r[2]--; break;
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
    c, ram, act, ramBase, ramEnd,
    poke(a, v) { if (a < ramBase || a > ramEnd) return false; ram[a - ramBase] = v; return true; },
    peek(a) { return rd(a & 0xFFFF); },
    run(n) { const end = c.cycles + n; while (c.cycles < end) { toCard(); if (c.ef[2] !== pe) { pe = c.ef[2]; act.rx++; } step(); fromCard(); } },
    key(ch) { if (upper && ch >= 97 && ch <= 122) ch -= 32; if (inq.length < 60000) inq.push(ch); },
    waiting() { return !inq.length && !rx.busy && !tx.busy && (c.idle || (pollRun >= 8 && c.cycles - pollLast < 64)); },
    reset() {
      c.p = c.x = 0; c.r[0] = 0; c.q = 0; c.ie = 1; c.idle = 0; inq = [];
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
if (typeof module !== 'undefined') module.exports = { MC, parseHex };
