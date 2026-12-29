// node t/data.js  -- DATA, READ, RESTORE
const B = require('./basic.js'), L = require('./lib.js');
const t = B.session();
const run = (...l) => B.run(t, l.join('\r') + '\r');
const prog = (name, lines, want) => {
  run('NEW', ...lines); let k = run('RUN');
  for (let i = 0; i < 100 && !k.includes('OK\n') && !k.includes('?'); i++) { L.settle(t); k = Buffer.from(t.o).toString('latin1').replace(/\r/g, '').split('RUN\n').pop(); }
  B.chk(name, k, want);
};
prog('numbers', ['10 DATA 1, -2.5 ,1E3,+4,', '20 READ A,B,C,D,E:PRINT A;B;C;D;E'], ' 1 -2.5  1000  4  0 ');
prog('strings keep case and commas in quotes', ['10 READ A$,B$,C$,D$:PRINT "[";A$;"|";B$;"|";C$;"|";D$;"]"', '20 data Hello There  , "a,b:c" ,print,'], '[Hello There|a,b:c|print|]');
prog('across lines and statements', ['10 FOR I=1 TO 5:READ A:PRINT A;:NEXT:PRINT', '20 DATA 1,2:REM DATA 99', '30 PRINT "DATA":DATA 3', '40 IF 0 THEN DATA 4', '50 DATA 5'], ' 1  2  3  4  5 ');
prog('statement after DATA runs', ['10 DATA "x:y":PRINT "AFTER"'], 'AFTER');
prog('arrays and RESTORE', ['10 FOR I=0 TO 2:READ A(I),N$(I):NEXT:RESTORE:READ X', '20 RESTORE 50:READ Y:PRINT A(2);N$(2);X;Y', '30 DATA 1,ONE,2,TWO', '40 DATA 3,THREE', '50 DATA 7'], ' 3 THREE 1  7 ');
prog('out of data', ['10 DATA 1', '20 READ A,B'], '?OUT OF DATA IN 20');
B.chk('again', run('READ Q'), '?OUT OF DATA');
prog('bad number names the DATA line', ['10 READ A', '20 DATA ABC'], '?SYNTAX ERROR IN 20');
prog('text after a quoted string', ['10 READ A$', '20 DATA "A"B'], '?SYNTAX ERROR IN 20');
prog('RESTORE to a missing line', ['10 RESTORE 99'], '?UNDEFINED LINE IN 10');
run('NEW', '10 DATA 5,6'); B.chk('direct mode', run('READ A:PRINT A'), ' 5 ');
run('5 DATA 4'); B.chk('editing restarts the data', run('READ A:PRINT A'), ' 4 ');
B.chk('LIST', run('LIST'), '5 DATA 4\n10 DATA 5,6');
B.chk('VAL unchanged', run('PRINT VAL(" -12.5X");VAL("Z")'), '-12.5  0 ');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
