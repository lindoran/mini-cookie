// number and floating point routines of the boot ROM, called from stubs
const L = require('./lib.js'), fs = require('fs');
const img = fs.readFileSync(__dirname + '/../basic.bin'), S = L.syms(__dirname + '/../../emulator/bootrom.lst');
const t = L.boot(img); let fails = 0;
const CONOUT = parseInt(fs.readFileSync(__dirname + '/../../osapi.inc', 'latin1').match(/^OS_CONOUT\s+equ\s+([0-9A-F]+)h/m)[1], 16);
[0xC0, CONOUT >> 8, CONOUT & 255].forEach((b, i) => t.m.poke(L.M.NUMOUT + i, b));   // NUMOUT
const chk = (n, ok, x) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  ' + JSON.stringify(x))); };
const FP1 = L.M.FP1, FP2 = L.M.FP2;
// ITOF
for (const v of [0, 1, -1, 10, 255, 256, 1000, 32767, -32768, -12345, 65535 - 65536]) {
  L.callr(t, S.ITOF, { 15: v & 0xFFFF }); const r = L.val(L.peekN(t, FP1, 5));
  chk('ITOF ' + v, r === v, r);
}
// FTOI
for (const v of [0, 1, -1, 7.9, -7.9, 0.5, 1000.25, 32767, -32768, 40000, 65535.9, 70000]) {
  L.pokeN(t, FP1, L.pack(v)); L.callr(t, S.FTOI, {}); const rf = L.callr.rf;
  const exp = Math.abs(v) >= 65536 ? 'ovf' : (Math.trunc(v) & 0xFFFF);
  chk('FTOI ' + v, exp === 'ovf' ? true : rf === exp, [rf, exp]);
}
// FCMP
for (const [a, b] of [[0,0],[1,2],[2,1],[-1,1],[1,-1],[-2,-1],[-1,-2],[3,3],[0,5],[0,-5],[5,0],[-5,0],[1.5,1.25],[1e9,1e8],[0.1,0.1]]) {
  L.pokeN(t, FP1, L.pack(a)); L.pokeN(t, FP2, L.pack(b)); L.callr(t, S.FCMP);
  const d = L.callr.d; const e = a === b ? 0 : a < b ? 1 : 2;
  chk(`FCMP ${a} ${b}`, d === e, [d, e]);
}
// FINT
for (const v of [0, 0.5, -0.5, 1.5, -1.5, 3, -3, 123.75, -123.75, 1e6 + 0.5, -2.0000001, 1e12]) {
  L.pokeN(t, FP1, L.pack(v)); L.callr(t, S.FINT); const r = L.val(L.peekN(t, FP1, 5));
  chk('FINT ' + v, r === Math.floor(v), r);
}
// ATOF
const ST = 0x6E00;
for (const s of ['0', '7', '65535', '65536', '123456789', '.5', '3.14159', '0.1', '1E3', '2.5e-3', '1E+10', '100000000000', '12abc', '0.000123', '1.5E38']) {
  L.pokeN(t, ST, [...Buffer.from(s + '\0')]); L.callr(t, S.ATOF, { 7: ST });
  const r = L.val(L.peekN(t, FP1, 5)); const want = parseFloat(s);
  const ok = Math.abs(r - want) <= Math.abs(want) * 2e-9 && (t.m.c.r[7] - ST) === s.match(/^[0-9.eE+-]*/)[0].length || s === '12abc' && (t.m.c.r[7] - ST) === 2 && r === 12;
  chk('ATOF ' + s, ok, [r, t.m.c.r[7] - ST]);
}
// FOUT
const fo = [[0,' 0'],[1,' 1'],[-1,'-1'],[10,' 10'],[255,' 255'],[65536,' 65536'],[123456789,' 123456789'],[999999999,' 999999999'],[0.5,' .5'],[-0.5,'-.5'],[3.14159,' 3.14159'],[0.1,' .1'],[0.01,' .01'],[0.001,' .001'],[0.0001,' 1E-04'],[1e9,' 1E+09'],[1.5e10,' 1.5E+10'],[1234567890,' 1.23456789E+09'],[2.5,' 2.5'],[100.25,' 100.25'],[1e38,' 1E+38'],[1e-30,' 1E-30'],[123456.789,' 123456.789'],[-7.25,'-7.25'],[1/3,' .333333333']];
for (const [v, want] of fo) {
  L.pokeN(t, FP1, L.pack(v)); const out = L.callr(t, S.FOUT);
  chk('FOUT ' + v, out === want, [out, want]);
}
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
