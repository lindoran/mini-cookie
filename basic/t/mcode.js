// node t/mcode.js -- CALL and USR with a BLOADed routine (needs asl, p2bin, dosfstools and mtools)
const B = require('./basic.js'), fs = require('fs'), cp = require('child_process');
const sh = c => cp.execSync(c, { cwd: '/tmp', stdio: 'pipe' });
sh(`asl -q -i ${__dirname} -o ml.p ${__dirname}/mlrt.asm`); sh('p2bin -q -r \'$-$\' ml.p ml.bin');
const len = fs.statSync('/tmp/ml.bin').size;
B.chk('the test routine fits F230-F2FF', String(len <= 208), 'true');
sh('rm -f m.img && truncate -s 16M m.img && mkfs.fat -F 16 -s 2 m.img && mcopy -i m.img ml.bin ::ML.BIN');
const t = B.session(new Uint8Array(fs.readFileSync('/tmp/m.img')));
const run = (...l) => B.run(t, l.join('\r') + '\r');
const prog = (name, lines, want) => { run('NEW', ...lines); B.chk(name, run('RUN'), want); };
run('BLOAD "ML.BIN",62000');
B.chk('USR with an argument', run('PRINT USR(62000,21)'), ' 42 \nOK');
B.chk('no argument is 0', run('PRINT USR(62000)'), ' 0 \nOK');
B.chk('the result is signed', run('PRINT USR(62000,-5);USR(62000,20000);USR(62000,65535)'), '-10 -25536 -2 \nOK');
B.chk('lowest argument', run('PRINT USR(62008,-32768)'), 'ML 8000\n-32768 \nOK');
B.chk('CALL, and entry table calls from the routine', run('CALL 62008,4660'), 'ML 1234\nOK');
B.chk('nested, inside an expression', run('PRINT 1+USR(62000,USR(62000,3)+1)*2'), ' 29 \nOK');
prog('BASIC carries on after registers are clobbered', ['10 A$="x"+"y":FOR I=1 TO 3', '20 CALL 62016:N=USR(62016)+USR(62000,I):PRINT A$;N;:NEXT', '30 PRINT " done"'],
  // TRASH leaves RF = A5A5 = -23131
  'xy-23129 xy-23127 xy-23125  done\nOK');
prog('address and argument from variables; CALL before : and ELSE', ['10 A=62000:CALL A,1:IF A THEN CALL A+8,A ELSE CALL A', '20 PRINT "k"'], 'ML F230\nk\nOK');
prog('a routine can leave by E_WARM', ['10 PRINT "a":CALL 62024:PRINT "no"'], 'a\n');   // a warm start prints no OK
B.chk('and the program is still there', run('LIST'), 'LIST\n10 PRINT "a":CALL 62024:PRINT "no"\nOK');
for (const s of ['CALL -1', 'CALL 65536', 'CALL 62000,65536', 'PRINT USR(62000,-32769)']) B.chk(s, run(s), '?ILLEGAL QUANTITY');
for (const s of ['CALL', 'PRINT USR 1', 'USR(1)', 'PRINT USR(62000,1']) B.chk(s, run(s), '?SYNTAX ERROR');
B.chk('still usable', run('PRINT USR(62000,4)'), ' 8 \nOK');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
