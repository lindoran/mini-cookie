// node t/trans.js  -- SIN COS ATN LOG EXP and ^ against Math
const B = require('./basic.js'), L = require('./lib.js');
const t = B.session();
const ask = cmd => { const k = t.o.length; B.run(t, cmd + '\r'); let o = '';
  for (let i = 0; i < 100; i++) { o = Buffer.from(t.o.slice(k)).toString('latin1').replace(/\r/g, '');
    if (/(^|\n)(OK|\?[A-Z].*)\n/.test(o)) break; L.settle(t); }
  return o.slice(cmd.length + 1).replace(/\nOK\n$/, '').trim(); };
let worst = {};
// ex: BASIC expression, want: value; tol is relative, or absolute near zero
function near(name, ex, want, tol = 4e-9) {
  const got = ask('PRINT ' + ex), v = Number(got), err = Math.abs(v - want) / Math.max(Math.abs(want), 1);
  const rel = want ? Math.abs(v - want) / Math.abs(want) : Math.abs(v);
  const e = Math.min(err, rel); worst[name] = Math.max(worst[name] || 0, e);
  if (!(e <= tol)) B.chk(`${ex} = ${want}, got ${got}`, 'n', 'y');
}
for (const x of [0, .001, .5, .785398163, 1, 1.5707963, 2, 3, 3.14159265, 4, 5, 6.283185307, 10, 100, -.5, -2, -7, 1000]) {
  near('SIN', `SIN(${x})`, Math.sin(x)); near('COS', `COS(${x})`, Math.cos(x)); }
for (const x of [0, .001, .2, .2679, .3, .5, 1, 1.0001, 2, 10, 1000, 1e20, -.5, -1, -30]) near('ATN', `ATN(${x})`, Math.atan(x));
for (const x of [1e-30, .001, .5, .7, .7072, .999, 1, 1.001, 1.4142, 2, 2.718281828, 10, 12345, 1e37]) near('LOG', `LOG(${x})`, Math.log(x));
for (const x of [0, 1e-9, .3, .35, .5, 1, -1, 2, 10, -10, 20, -30, 50, 80, 88, -87]) near('EXP', `EXP(${x})`, Math.exp(x), 2e-8);
for (const [x, y] of [[2, .5], [10, .5], [2, 2.5], [2, -.5], [.5, 1.5], [100, .25], [7, 3.3], [1.1, 300], [.99, 1000], [2, -127], [10, -38]])
  near('^', `${x}^${y < 0 ? '-' + -y : y}`, Math.pow(x, y), 3e-8);
console.log('worst relative error:', Object.entries(worst).map(([k, v]) => k + ' ' + v.toExponential(1)).join(', '));
const is = (ex, want) => { const got = ask('PRINT ' + ex); B.chk(`${ex} -> ${want}` + (got === want ? '' : ' got ' + JSON.stringify(got)), got === want ? 'y' : 'n', 'y'); };
is('SIN(0)', '0'); is('COS(0)', '1'); is('EXP(0)', '1'); is('LOG(1)', '0'); is('ATN(0)', '0');
is('2^10', '1024'); is('3^0', '1'); is('0^0', '1'); is('0^2', '0'); is('0^.5', '0'); is('2^-2', '.25');
is('(0-2)^3', '-8'); is('(0-1)^1001', '-1'); is('(0-1)^1000', '1'); is('EXP(-200)', '0'); is('EXP(-89)', '0');
is('10^-50', '0'); is('.5^1E37', '0'); is('2^-1E37', '0'); is('SIN(COS(0))-SIN(1)', '0');
for (const ex of ['LOG(0)', 'LOG(-1)', '(0-8)^.5', 'SIN(1E8)']) is(ex, '?ILLEGAL QUANTITY');
for (const ex of ['EXP(89)', 'EXP(1000)', '10^40', '10^400', '1.5^300', '2^1E37']) is(ex, '?OVERFLOW');
for (const ex of ['0^-1', '0^-.5']) is(ex, '?DIVISION BY ZERO');
B.run(t, 'NEW\r10 FOR I=1 TO 2:PRINT INT(SIN(1)*1000);ATN(1)*4;EXP(LOG(5));2^.5*2^.5:NEXT\r');
console.log(ask('RUN')); console.log(ask('LIST'));
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
