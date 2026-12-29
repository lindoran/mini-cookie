// node t/arrays.js  -- DIM, numeric and string arrays
const B = require('./basic.js'), L = require('./lib.js');
const t = B.session();
const run = (...l) => B.run(t, l.join('\r') + '\r');
const is = (name, line, want) => B.chk(name, run(line), line + '\n' + want + '\nOK');
const err = (line, msg) => B.chk(msg + ': ' + line, run(line), msg);
const prog = (name, lines, want) => {
  run('NEW', ...lines); let k = run('RUN');
  for (let i = 0; i < 200 && !k.includes('OK\n'); i++) { L.settle(t); k = Buffer.from(t.o).toString('latin1').replace(/\r/g, '').split('RUN\n').pop(); }
  B.chk(name, k, want);
};
is('auto dim', 'A(3)=7:PRINT A(3);A(10);A', ' 7  0  0 ');
is('string array', 'DIM N$(3):N$(0)="ZERO":N$(3)="THREE":N$="S":PRINT N$(0);N$(3);N$;LEN(N$(2))', 'ZEROTHREES 0 ');
is('dim list, 2D', 'DIM M(3,4),C$(1,1):M(3,4)=34:M(0,4)=4:M(1,0)=10:C$(1,0)="Q":PRINT M(3,4);M(0,4);M(1,0);M(0,0);C$(1,0)', ' 34  4  10  0 Q');
is('4D', 'DIM Q(2,2,2,2):Q(2,1,0,1)=5:PRINT Q(2,1,0,1);Q(1,1,0,1)', ' 5  0 ');
is('nested subscripts', 'I(1)=2:I(2)=3:B(3)=9:PRINT B(I(I(1)));B (I(1)+1)', ' 9  9 ');
is('functions in subscripts', 'W$(LEN("AB"))="HI":PRINT LEFT$(W$(2^1),VAL("1"))+W$(2 AND 3)', 'HHI');
is('DIM from expression', 'K=4:DIM Z9(K*2):Z9(8)=1.5:PRINT Z9(8)', ' 1.5 ');
is('POKE with ^ in the value', 'POKE 28672,2^3:PRINT PEEK(28672)', ' 8 ');
err('PRINT M(4,0)', '?BAD SUBSCRIPT');
err('PRINT M(1)', '?BAD SUBSCRIPT');
err('X(11)=1', '?BAD SUBSCRIPT');
err('PRINT Q(1,1,1,1,1)', '?BAD SUBSCRIPT');
err('PRINT M(-1,0)', '?ILLEGAL QUANTITY');
err('DIM M(2)', "?REDIM'D ARRAY");
err('DIM H(5000)', '?OUT OF MEMORY');
err('DIM H(200,200,200)', '?OUT OF MEMORY');
err('A(1)="X"', '?TYPE MISMATCH');
err('N$(1)=1', '?TYPE MISMATCH');
err('FOR A(1)=1 TO 2', '?SYNTAX ERROR');
err('DIM A', '?SYNTAX ERROR');
prog('program + INPUT into element', ['10 DIM S$(5),V(5)', '20 FOR I=1 TO 5:S$(I)=CHR$(64+I)+"-":V(I)=I*I:NEXT', '30 FOR I=5 TO 1 STEP -1:PRINT S$(I);V(I);:NEXT:PRINT'], 'E- 25 D- 16 C- 9 B- 4 A- 1 ');
run('NEW', '10 INPUT E$(2),V(2):PRINT E$(2);V(2)'); B.chk('INPUT', run('RUN', 'YES', '12'), 'YES 12 ');
prog('collector with string arrays', ['10 DIM S$(50):FOR I=0 TO 50:S$(I)="ITEM"+STR$(I):NEXT',
  '20 FOR J=1 TO 800:A$=S$(J-INT(J/51)*51)+"............................":NEXT',
  '30 B=0:FOR I=0 TO 50:IF S$(I)<>"ITEM"+STR$(I) THEN B=B+1', '40 NEXT:PRINT "BAD";B;" ";S$(50)'], 'BAD 0  ITEM 50');
prog('array created late, under full load', ['10 K$="KEEP":FOR J=1 TO 150:A$=A$+"X":NEXT', '20 DIM H(1500):H(1500)=2:PRINT K$;LEN(A$);H(1500)'], 'KEEP 150  2 ');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
