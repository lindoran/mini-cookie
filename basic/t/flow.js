// node t/flow.js  -- ON..GOTO/GOSUB, ELSE, RUN "name"
const B = require('./basic.js'), L = require('./lib.js'), fs = require('fs'), cp = require('child_process');
const sh = c => cp.execSync(c, { cwd: '/tmp', stdio: 'pipe' });
function card(files) {
  sh('rm -f w.img; truncate -s 16M w.img; mkfs.fat -F 16 -s 2 w.img >/dev/null');
  files.forEach(([n, d], i) => { fs.writeFileSync('/tmp/w' + i, d); sh(`mcopy -i w.img w${i} '::${n}'`); });
  return new Uint8Array(fs.readFileSync('/tmp/w.img'));
}
let t = B.session();
const run = (...l) => B.run(t, l.join('\r') + '\r');
// output of RUN, waiting for the final OK or error (programs may compute quietly)
const go = (cmd = 'RUN') => { const k0 = t.o.length; run(cmd); let o = '';
  for (let i = 0; i < 100; i++) { o = Buffer.from(t.o.slice(k0)).toString('latin1').replace(/\r/g, '');
    if (/(^|\n)(OK|\?[A-Z].*)\n/.test(o)) break; L.settle(t); }
  return o.replace(cmd + '\n', ''); };
const eq = (name, got, want) => B.chk(name + (got === want ? '' : '  got ' + JSON.stringify(got)), got === want ? 'y' : 'n', 'y');
const prog = (name, lines, want) => { run('NEW', ...lines); eq(name, go(), want); };
const direct = (name, line, want) => eq(name, go(line), want);

// ---- ELSE
direct('true takes THEN', 'IF 1 THEN PRINT "A" ELSE PRINT "B"', 'A\nOK\n');
direct('false takes ELSE', 'IF 0 THEN PRINT "A" ELSE PRINT "B"', 'B\nOK\n');
direct('PRINT ends at ELSE', 'IF 1 THEN PRINT 7 ELSE PRINT 8', ' 7 \nOK\n');
direct('a ; before ELSE holds the line', 'IF 1 THEN PRINT "A"; ELSE PRINT "B"', 'A\nOK\n');
direct('several statements each side', 'IF 0 THEN PRINT 1:PRINT 2 ELSE PRINT 3:PRINT 4', ' 3 \n 4 \nOK\n');
direct('THEN part skips the ELSE part', 'IF 1 THEN PRINT 1:PRINT 2 ELSE PRINT 3:PRINT 4', ' 1 \n 2 \nOK\n');
direct('colon before ELSE', 'IF 1 THEN A=5:ELSE A=6', 'OK\n');
direct('  and A', 'PRINT A', ' 5 \nOK\n');
direct('assignment in ELSE', 'IF 0 THEN A=5 ELSE A=6', 'OK\n');
direct('  and A', 'PRINT A', ' 6 \nOK\n');
direct('ELSE in a string is text', 'IF 0 THEN PRINT "X ELSE Y" ELSE PRINT "Z"', 'Z\nOK\n');
direct('ELSE after REM is comment', 'IF 0 THEN REM ELSE PRINT 1', 'OK\n');
direct('empty THEN part', 'IF 1 THEN ELSE PRINT 1', 'OK\n');
for (const [a, b, w] of [[1, 1, 'x'], [1, 0, 'y'], [0, 1, 'z'], [0, 0, 'z']])
  direct(`nested IF ${a}${b}`, `IF ${a} THEN IF ${b} THEN PRINT "x" ELSE PRINT "y" ELSE PRINT "z"`, w + '\nOK\n');
direct('inner ELSE is not the outer one', 'IF 0 THEN IF 1 THEN PRINT 1 ELSE PRINT 2', 'OK\n');
const L2 = ['100 PRINT "hundred":END', '200 PRINT "two hundred":END'];
for (const [v, w] of [[1, 'hundred'], [0, 'two hundred']]) {
  prog('THEN n ELSE n ' + v, [`10 A=${v}:IF A THEN 100 ELSE 200`, ...L2], w + '\nOK\n');
  prog('GOTO n ELSE GOTO n ' + v, [`10 A=${v}:IF A GOTO 100 ELSE GOTO 200`, ...L2], w + '\nOK\n');
}
prog('GOSUB returns past the ELSE', ['10 FOR I=0 TO 1:IF I THEN GOSUB 100 ELSE GOSUB 200', '20 NEXT:END',
  '100 PRINT "one":RETURN', '200 PRINT "zero":RETURN'], 'zero\none\nOK\n');
prog('FOR and NEXT before ELSE', ['10 IF 1 THEN FOR I=1 TO 3:PRINT I;:NEXT ELSE PRINT "no"', '20 PRINT "end"'], ' 1  2  3 end\nOK\n');
prog('STOP-free fallthrough to next line', ['10 IF 0 THEN PRINT 1', '20 PRINT 2'], ' 2 \nOK\n');
run('NEW', '10 if a then print 1 else on a gosub 2,3');
eq('LIST shows ELSE and ON', go('LIST'), '10 IF a THEN PRINT 1 ELSE ON a GOSUB 2,3\nOK\n'.replace(/ a /g, ' A '));

// ---- ON
const onp = (kind, v) => [`10 ON ${v} ${kind} 100,200,300`, '20 PRINT "next":END',
  ...[1, 2, 3].map(i => `${i}00 PRINT ${i}:${kind === 'GOTO' ? 'END' : 'RETURN'}`)];
for (const [v, w] of [['1', ' 1 '], ['2', ' 2 '], ['3', ' 3 '], ['2.9', ' 2 ']]) {
  prog(`ON ${v} GOTO`, onp('GOTO', v), w + '\nOK\n');
  prog(`ON ${v} GOSUB`, onp('GOSUB', v), w + '\nnext\nOK\n');
}
for (const v of ['0', '4', '255', '.5']) for (const k of ['GOTO', 'GOSUB']) prog(`ON ${v} ${k} falls through`, onp(k, v), 'next\nOK\n');
for (const v of ['-1', '256', '70000']) prog(`ON ${v} is illegal`, onp('GOTO', v), '\n?ILLEGAL QUANTITY IN 10\n');
prog('ON with expression, spaces, then colon', ['10 X=1:ON X+1 GOSUB 100 , 200 :PRINT "back"', '20 END',
  '100 PRINT "a":RETURN', '200 PRINT "b":RETURN'], 'b\nback\nOK\n');
prog('ON GOSUB inside FOR', ['10 FOR I=1 TO 3:ON I GOSUB 100,200,300:NEXT:END', '100 PRINT "a";:RETURN',
  '200 PRINT "b";:RETURN', '300 PRINT "c";:RETURN'], 'abc\nOK\n');
prog('ON in THEN, ELSE after the list', ['10 IF 1 THEN ON 2 GOSUB 100,200 ELSE PRINT "no"', '20 PRINT "end":END',
  '100 PRINT 1:RETURN', '200 PRINT 2:RETURN'], ' 2 \nend\nOK\n');
prog('ON falls through to ELSE', ['10 IF 1 THEN ON 9 GOTO 100 ELSE PRINT "no"', '20 PRINT "end":END', '100 END'], 'end\nOK\n');
prog('chosen line missing', ['10 ON 1 GOTO 999'], '\n?UNDEFINED LINE IN 10\n');
prog('unchosen missing line is fine', ['10 ON 1 GOTO 20,999', '20 PRINT "ok"'], 'ok\nOK\n');
for (const [n, s] of [['no GOTO', 'ON 1 PRINT'], ['no list', 'ON 1 GOTO'], ['trailing comma', 'ON 1 GOTO 20,'], ['name in list', 'ON 1 GOTO A']])
  prog('ON syntax: ' + n, ['10 ' + s, '20 END'], '\n?SYNTAX ERROR IN 10\n');
prog('ON needs a number', ['10 ON "1" GOTO 10'], '\n?TYPE MISMATCH\n'.replace('\n?TYPE MISMATCH\n', '\n?TYPE MISMATCH IN 10\n'));

// ---- RUN "name"
const file = s => Buffer.from(s.join('\r\n') + '\r\n');
t = B.session(card([
  ['TWO.BAS', file(['10 PRINT "two";A;B$', '20 END'])],
  ['ONE.BAS', file(['10 A=5:B$="x":PRINT "one"', '20 RUN "TWO"', '30 PRINT "not reached"'])],
  ['PING', file(['10 PRINT "no extension"'])],
  ['EMPTY.BAS', Buffer.from('')],
  ['BAD.BAS', file(['10 PRINT 1', '70000 PRINT 2'])],
]));
direct('RUN "name" loads and runs', 'RUN "TWO"', 'two 0 \nOK\n');
eq('the program stays loaded', go('LIST'), '10 PRINT "two";A;B$\n20 END\nOK\n');
direct('chain from a program; variables cleared', 'RUN "ONE.BAS"', 'one\ntwo 0 \nOK\n');
run('NEW', '10 FOR I=1 TO 2:GOSUB 100:NEXT', '100 RUN "TWO"');
eq('chain out of FOR and GOSUB', go(), 'two 0 \nOK\n');
direct('THEN RUN "name" ELSE', 'IF 1 THEN RUN "TWO" ELSE PRINT "no"', 'two 0 \nOK\n');
run('NEW', '10 RUN "NOPE"');
eq('missing file names the line', go(), '\n?FILE NOT FOUND IN 10\n');
eq('  and keeps the program', go('LIST'), '10 RUN "NOPE"\nOK\n');
direct('empty file', 'RUN "EMPTY"', 'OK\n');
run('NEW', '10 RUN "BAD"');
eq('bad line in the file: no stale line number', go(), '\n?ILLEGAL QUANTITY\n');
direct('files are closed: LOAD works again', 'LOAD "TWO"', 'OK\n');
direct('plain RUN still works', 'RUN', 'two 0 \nOK\n');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
