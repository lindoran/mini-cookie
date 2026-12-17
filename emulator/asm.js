const OPS = (() => {
  const o = {};
  const add = (k, list) => { for (const s of list.split(' ')) { const [n, c] = s.split('='); o[n] = [parseInt(c, 16), k]; } };
  add(0, 'IDL=00 IRX=60 RET=70 DIS=71 LDXA=72 STXD=73 ADC=74 SDB=75 SHRC=76 RSHR=76 SMB=77 SAV=78 MARK=79 REQ=7A SEQ=7B SHLC=7E RSHL=7E NOP=C4 LSNQ=C5 LSNZ=C6 LSNF=C7 LSKP=C8 NLBR=C8 LSIE=CC LSQ=CD LSZ=CE LSDF=CF LDX=F0 OR=F1 AND=F2 XOR=F3 ADD=F4 SD=F5 SHR=F6 SM=F7 SHL=FE');
  add('r', 'LDN=00 INC=10 DEC=20 LDA=40 STR=50 GLO=80 GHI=90 PLO=A0 PHI=B0 SEP=D0 SEX=E0');
  add('i', 'ADCI=7C SDBI=7D SMBI=7F LDI=F8 ORI=F9 ANI=FA XRI=FB ADI=FC SDI=FD SMI=FF SKP=38 NBR=38');
  add('s', 'BR=30 BQ=31 BZ=32 BDF=33 BPZ=33 BGE=33 B1=34 B2=35 B3=36 B4=37 BNQ=39 BNZ=3A BNF=3B BM=3B BL=3B BN1=3C BN2=3D BN3=3E BN4=3F');
  add('l', 'LBR=C0 LBQ=C1 LBZ=C2 LBDF=C3 LBNQ=C9 LBNZ=CA LBNF=CB');
  add('io', 'OUT=60 INP=68');
  return o;
})();
const DIRS = ['ORG', 'DB', 'BYTE', 'DW', 'DS', 'END', 'EQU'];
const RX = /0x[0-9a-f]+|\$[0-9a-f]+|[0-9][0-9a-f]*h\b|\d+|'[^']'|[a-z_.][\w.]*|[-+*\/&|()$]/gi;

function evalx(s, lab, pc, last) {
  const t = s.match(RX) || []; let i = 0;
  const prim = () => {
    const k = t[i++];
    if (k === undefined) throw 'expression expected';
    if (k === '(') { const v = ex(); if (t[i++] !== ')') throw 'missing )'; return v; }
    if (k === '-') return -prim();
    if (k === '$') return pc;
    if (/^0x/i.test(k)) return parseInt(k, 16);
    if (k[0] === '$') return parseInt(k.slice(1), 16);
    if (/^[0-9][0-9a-f]*h$/i.test(k)) return parseInt(k, 16);
    if (/^\d+$/.test(k)) return +k;
    if (k[0] === "'") return k.charCodeAt(1);
    const u = k.toUpperCase();
    if ((u === 'HIGH' || u === 'LOW') && t[i] === '(') {
      i++; const v = ex(); if (t[i++] !== ')') throw 'missing )';
      return u === 'HIGH' ? (v >> 8) & 255 : v & 255;
    }
    if (u in lab) return lab[u];
    if (last) throw 'undefined symbol ' + k;
    return 0;
  };
  const tm = () => { let v = prim(); while (t[i] === '*' || t[i] === '/') { const o = t[i++], r = prim(); v = o === '*' ? v * r : Math.trunc(v / r); } return v; };
  const ex = () => { let v = tm(); while (['+', '-', '&', '|'].includes(t[i])) { const o = t[i++], r = tm(); v = o === '+' ? v + r : o === '-' ? v - r : o === '&' ? v & r : v | r; } return v; };
  const v = ex();
  if (i < t.length) throw 'unexpected ' + t[i];
  return v;
}
function stripc(s) {
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === ';') return s.slice(0, i);
  }
  return s;
}
function splitArgs(s) {
  const out = []; let cur = '', q = '';
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ''; } else if (ch === '"' || ch === "'") { q = ch; cur += ch; }
    else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}
function assemble(src, org) {
  const lab = {}; let mem, list, errs;
  for (let pass = 1; pass <= 2; pass++) {
    const last = pass === 2; let pc = org === undefined ? 0x8000 : org; mem = new Map(); list = []; errs = [];
    src.split(/\r?\n/).forEach((raw, n) => {
      const start = pc, bytes = [];
      const emit = v => { v &= 255; mem.set(pc, v); bytes.push(v); pc++; };
      try {
        let s = stripc(raw), m, label = null;
        if ((m = s.match(/^\s*([A-Za-z_.][\w.]*)\s*:(.*)$/))) { label = m[1]; s = m[2]; }
        else if ((m = s.match(/^([A-Za-z_.][\w.]*)(\s.*)?$/)) && !(m[1].toUpperCase() in OPS) && !DIRS.includes(m[1].toUpperCase())) { label = m[1]; s = m[2] || ''; }
        s = s.trim();
        if (label && /^EQU\b/i.test(s)) { lab[label.toUpperCase()] = evalx(s.slice(3), lab, pc, last); }
        else {
          if (label) lab[label.toUpperCase()] = pc;
          if (s) {
            m = s.match(/^(\w+)\s*(.*)$/); const op = m[1].toUpperCase(), arg = m[2].trim();
            const ev = a => evalx(a, lab, pc, last);
            const reg = a => { const r = /^R([0-9A-F])$/i.exec(a); const v = r ? parseInt(r[1], 16) : ev(a); if (v < 0 || v > 15) throw 'register out of range'; return v; };
            if (op === 'ORG') pc = ev(arg);
            else if (op === 'DB' || op === 'BYTE') splitArgs(arg).forEach(a => { if (a[0] === '"') for (const ch of a.slice(1, a.lastIndexOf('"'))) emit(ch.charCodeAt(0)); else emit(ev(a)); });
            else if (op === 'DW') splitArgs(arg).forEach(a => { const v = ev(a); emit(v >> 8); emit(v); });
            else if (op === 'DS') pc += ev(arg);
            else if (op === 'END') { /* ignored */ }
            else if (op in OPS) {
              const [code, k] = OPS[op];
              if (k === 0) emit(code);
              else if (k === 'r') emit(code | reg(arg));
              else if (k === 'i') { const v = arg ? ev(arg) : 0; if (v < -128 || v > 255) throw 'value does not fit a byte'; emit(code); emit(v); }
              else if (k === 's') { const v = ev(arg); emit(code); if (last && (v >> 8) !== (pc >> 8)) throw 'short branch target is on another page (use ' + (op === 'BR' ? 'LBR' : 'the long form') + ')'; emit(v); }
              else if (k === 'l') { const v = ev(arg); emit(code); emit(v >> 8); emit(v); }
              else { const v = ev(arg); if (v < 1 || v > 7) throw 'port must be 1-7'; emit(code + v); }
            } else throw 'unknown mnemonic ' + m[1];
          }
        }
      } catch (e) { errs.push('line ' + (n + 1) + ': ' + (e.message || e)); }
      if (last) {
        const hx = bytes.slice(0, 4).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (bytes.length > 4 ? '..' : '');
        list.push(bytes.length ? start.toString(16).toUpperCase().padStart(4, '0') + ' ' + hx.padEnd(11) + raw : ' '.repeat(16) + raw);
      }
    });
  }
  return { mem, errs, list, lab };
}
function toHex(mem) {
  const rec = (a, d) => { const r = [d.length, a >> 8, a & 255, 0, ...d]; r.push((-r.reduce((x, y) => x + y, 0)) & 255); return ':' + r.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(''); };
  const ad = [...mem.keys()].sort((a, b) => a - b), out = []; let run = [], st = 0;
  const flush = () => { if (run.length) out.push(rec(st, run)); run = []; };
  for (const a of ad) { if (run.length && (a !== st + run.length || run.length === 16)) flush(); if (!run.length) st = a; run.push(mem.get(a)); }
  flush(); out.push(':00000001FF');
  return out.join('\r\n') + '\r\n';
}
if (typeof module !== 'undefined') module.exports = { assemble, toHex };
