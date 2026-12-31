// node t/math.js  -- RND, SQR, TAB, CLS
const B = require('./basic.js'), L = require('./lib.js');
const t = B.session();
const run = (...l) => B.run(t, l.join('\r') + '\r');
const wait = (k0) => { let k = k0; for (let i = 0; i < 400 && !/(OK\n|\?[A-Z].*\n)/.test(k); i++) { L.settle(t);
  k = Buffer.from(t.o).toString('latin1').replace(/\r/g, '').split('RUN\n').pop(); } return k; };
const prog = (name, lines, want) => { run('NEW', ...lines); B.chk(name, wait(run('RUN')), want); };
const nums = s => s.split('\n').slice(1).join(' ').replace(/OK.*/s, '').trim().split(/\s+/).map(Number);

// ---- SQR
B.chk('SQR basics', run('PRINT SQR(0);SQR(1);SQR(4);SQR(2);SQR(.25);SQR(1E10)'), ' 0  1  2  1.41421356  .5  100000 ');
prog('SQR of squares 1..150 is exact', ['10 FOR I=1 TO 150:IF SQR(I*I)<>I THEN PRINT \"BAD\";I', '20 NEXT:PRINT \"DONE\"'], 'RUN\nDONE');
for (const x of ['3', '10', '.001', '12345.678', '1E30', '1E-30']) {
  const got = nums(run(`PRINT SQR(${x})`))[0], want = Math.sqrt(+x);
  B.chk(`SQR(${x}) = ${got}`, String(Math.abs(got / want - 1) < 5e-9), 'true'); }
B.chk('SQR negative', run('PRINT SQR(-1)'), '?ILLEGAL QUANTITY');
B.chk('SQR in an expression', run('PRINT 2^2+SQR(SQR(16))*3'), ' 10 ');
B.chk('SQR wants a number', run('PRINT SQR(\"4\")'), '?TYPE MISMATCH');

// ---- RND against the same generator in JS
const step = s => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; return s >>> 0; };
let s = 0x92D68CA2; const ref = [];
for (let i = 0; i < 6; i++) { s = step(s); ref.push(s / 2 ** 32); }
const t2 = B.session(), got = nums(B.run(t2, 'PRINT RND(1);RND(1);RND(5);RND(1);RND(1);RND(1)\r'));
B.chk('RND follows xorshift32 from the boot seed ' + got[0], String(got.length === 6 && got.every((v, i) => Math.abs(v - ref[i]) < 2e-9)), 'true');
B.chk('RND(0) repeats', run('A=RND(1):PRINT A=RND(0);A=RND(0);A=RND(1)'), '-1 -1  0 ');
B.chk('negative seed repeats a sequence', run('X=RND(-7):A=RND(1):B=RND(1):X=RND(-7):PRINT A=RND(1);B=RND(1)'), '-1 -1 ');
B.chk('different seeds differ', run('X=RND(-1):A=RND(1):X=RND(-2):PRINT A=RND(1)'), ' 0 ');
prog('RND stays in range and spreads', ['10 DIM C(5):FOR I=1 TO 600:R=RND(1):IF R<0 OR R>=1 THEN PRINT \"RANGE\"', '20 K=INT(R*6):C(K)=C(K)+1:NEXT',
  '30 FOR K=0 TO 5:IF C(K)<60 OR C(K)>140 THEN PRINT \"SKEW\";K;C(K)', '40 NEXT:PRINT \"DONE\"'], 'RUN\nDONE');

// ---- TAB
B.chk('TAB', run('PRINT TAB(5);\"A\";TAB(10)\"B\"'), '\n     A    B\n');
B.chk('TAB behind the cursor does nothing', run('PRINT \"HELLO\";TAB(2);\"X\";TAB(6)\"Y\"'), '\nHELLOXY\n');
B.chk('TAB(0) and a number', run('PRINT TAB(0);7;TAB(8);8'), '\n 7       8 \n');
prog('TAB at the end holds the line', ['10 PRINT \"A\";TAB(4)', '20 PRINT \"B\"'], '\nA   B\n');
B.chk('TAB range', run('PRINT TAB(256)'), '?ILLEGAL QUANTITY');
B.chk('TAB negative', run('PRINT TAB(-1)'), '?ILLEGAL QUANTITY');
B.chk('TAB outside PRINT', run('A=TAB(3)'), '?SYNTAX ERROR');
B.chk('CLS in an expression', run('PRINT CLS'), '?SYNTAX ERROR');

// ---- CLS
let k = t.o.length; L.send(t, 'CLS\r');
B.chk('CLS sends erase and home', Buffer.from(t.o.slice(k)).toString('latin1'), '\x1b[2J\x1b[H');
B.chk('column is 0 after CLS', run('PRINT \"ABC\";:CLS:PRINT TAB(2)\"Z\"'), '\x1b[2J\x1b[H  Z\n');
prog('CLS after THEN and before a colon', ['10 IF 1 THEN CLS:PRINT \"HI\"'], '\x1b[2J\x1b[HHI\n');
B.chk('keywords LIST back', run('NEW', '10 cls:print tab(3);sqr(2);rnd(1)', 'LIST'), '10 CLS:PRINT TAB(3);SQR(2);RND(1)');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
