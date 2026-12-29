// node t/strings.js  -- string variables, functions, errors and the heap collector
const B = require('./basic.js');
const t = B.session();
const run = (...l) => B.run(t, l.join('\r') + '\r');
const is = (name, line, want) => B.chk(name, run(line), line + '\n' + want + '\nOK');
const err = (line, msg) => B.chk(msg + ': ' + line, run(line), msg);
is('literal and variable', 'A$="HELLO":PRINT A$;" ";A$', 'HELLO HELLO');
is('concat', 'B$=A$+", "+"WORLD":PRINT B$;LEN(B$)', 'HELLO, WORLD 12 ');
is('self concat', 'A$=A$+A$:PRINT A$', 'HELLOHELLO');
is('separate from numbers', 'A=5:A$="X":A1$="Y":PRINT A;A$;A1$', ' 5 XY');
is('unset is empty', 'PRINT "[";Z9$;"]";LEN(Z9$)', '[] 0 ');
is('LEFT RIGHT', 'PRINT LEFT$(B$,5);"|";RIGHT$(B$,5);"|";LEFT$(B$,0);"|";RIGHT$(B$,99)', 'HELLO|WORLD||HELLO, WORLD');
is('MID', 'PRINT MID$(B$,8,3);"|";MID$(B$,8);"|";MID$(B$,50);"|";MID$(B$,12,9)', 'WOR|WORLD||D');
is('nested', 'PRINT MID$(LEFT$(B$+"!",13),LEN("ABCDEFG"),ASC(CHR$(2)))+RIGHT$("XYZ",1)', ' WZ');
is('CHR ASC', 'PRINT CHR$(65);CHR$(66);ASC("A");ASC(B$)', 'AB 65  72 ');
is('STR', 'PRINT "["+STR$(42)+"]";"["+STR$(-1.5)+"]";LEN(STR$(1E10))', '[ 42][-1.5] 6 ');
is('VAL', 'PRINT VAL("12");VAL(" -3.5");VAL("ABC");VAL("");VAL("1E3")+1;VAL("+7X")', ' 12 -3.5  0  0  1001  7 ');
is('compare', 'PRINT "A"="A";"A"<"B";"AB"<"A";"A"<"AB";""="";"B">="A";"A"<>"A"', '-1 -1  0 -1 -1 -1  0 ');
is('string test in IF', 'IF LEFT$(B$,1)="H" AND LEN(B$)>3 THEN PRINT "YES"', 'YES');
is('paren', 'PRINT ("A"+"B")="AB";("Q")', '-1 Q');
err('PRINT "A"+1', '?TYPE MISMATCH');
err('PRINT 1+"A"', '?TYPE MISMATCH');
err('A$=1', '?TYPE MISMATCH');
err('A="X"', '?TYPE MISMATCH');
err('PRINT "A"*2', '?TYPE MISMATCH');
err('PRINT -"A"', '?TYPE MISMATCH');
err('PRINT LEN(1)', '?TYPE MISMATCH');
err('IF "A" THEN PRINT 1', '?TYPE MISMATCH');
err('FOR A$=1 TO 2', '?TYPE MISMATCH');
err('PRINT ASC("")', '?ILLEGAL QUANTITY');
err('PRINT CHR$(256)', '?ILLEGAL QUANTITY');
err('PRINT MID$("A",0)', '?ILLEGAL QUANTITY');
err('A$="0123456789":FOR I=1 TO 6:A$=A$+A$:NEXT', '?STRING TOO LONG');
let k = run('10 INPUT "NAME";N$,A', '20 PRINT "HI ";N$;A', 'RUN', 'DAVID B', '7'); B.chk('INPUT', k, 'HI DAVID B 7 ');
k = run('RUN', '"A, B"', '1'); B.chk('INPUT quoted', k, 'HI A, B 1 ');
k = run('LIST'); B.chk('LIST', k, '10 INPUT "NAME";N$,A');
run('NEW', '10 K$="KEEP"+"ME":E$="":M$=MID$("ABCDEF",2,3)', '20 FOR I=1 TO 1500:A$=A$+CHR$(65+I-INT(I/26)*26)',
  '30 IF LEN(A$)>60 THEN A$=RIGHT$(A$,3)', '40 B$=LEFT$(A$,1)+K$:NEXT', '50 PRINT K$;" ";M$;" ";LEN(A$);" ";LEN(B$);LEN(E$)');
k = run('RUN'); for (let i = 0; i < 100 && !k.includes('OK\n'); i++) { L = require('./lib.js'); L.settle(t); k = Buffer.from(t.o).toString('latin1').replace(/\r/g, '').split('RUN\n').pop(); }
B.chk('collector keeps live strings (about 90K allocated)', k, 'KEEPME BCD ');
// fill the heap with live strings
const names = []; for (const a of 'ABCDEFGHIJ') for (let d = 0; d < 6; d++) names.push(a + d + '$');
run('NEW', '10 A$="0123456789":FOR I=1 TO 4:A$=A$+A$:NEXT:A$=A$+LEFT$(A$,80)', ...names.map((n, i) => `${20 + i} ${n}=A$`));
k = run('RUN'); B.chk('full heap is reported', k, '?OUT OF STRING SPACE');
B.chk('still usable', run('A0$="":A1$="":PRINT LEFT$(A$,4)'), '0123');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
