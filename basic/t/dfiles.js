// node t/dfiles.js -- data files: OPEN, PRINT#, INPUT#, CLOSE, EOF (needs dosfstools and mtools)
const B = require('./basic.js'), fs = require('fs'), cp = require('child_process');
const sh = c => cp.execSync(c, { cwd: '/tmp', stdio: 'pipe' }).toString();
const card = files => { sh('rm -f d.img && truncate -s 16M d.img && mkfs.fat -F 16 -s 2 d.img');
  for (const [n, d] of files) { fs.writeFileSync('/tmp/d.in', d); sh(`mcopy -i d.img d.in '::${n}'`); }
  return new Uint8Array(fs.readFileSync('/tmp/d.img')); };
const chk = (t, n) => { fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image)); try { return cp.execSync(`mcopy -i chk.img '::${n}' -`, { cwd: '/tmp', stdio: 'pipe' }).toString('latin1'); } catch (e) { return null; } };
const clean = (t, l) => { fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image)); let r = ''; try { r = sh('fsck.fat -n chk.img 2>&1'); } catch (e) { r = String(e.stdout); }
  B.chk(l + ': fsck clean', String(/files/.test(r) && !/Dirty|lost|differ/i.test(r)), 'true'); };
const long = 'x'.repeat(130), t = B.session(card([['PLAIN.TXT', 'one\ntwo\n\nlast'], ['LONG.TXT', long + '\r\nnext\r\n']]));
const run = (...l) => B.run(t, l.join('\r') + '\r');
const prog = (name, lines, want) => { run('NEW', ...lines); B.chk(name, run('RUN'), want); };
prog('write, close, read back', ['10 OPEN "O",#1,"A.DAT"', '20 FOR I=1 TO 3:PRINT#1,I*10:PRINT#1,"item, ";I:NEXT', '30 PRINT#1:CLOSE#1',
  '40 OPEN "i",1,"a.dat"', '50 FOR I=1 TO 3:INPUT#1,N,S$:PRINT N;S$:NEXT', '60 INPUT#1,E$:PRINT LEN(E$);EOF(1):CLOSE'],
  ' 10 item,  1 \n 20 item,  2 \n 30 item,  3 \n 0 -1 \nOK');
B.chk('the file on the card', chk(t, 'A.DAT'), ' 10 \r\nitem,  1 \r\n 20 \r\nitem,  2 \r\n 30 \r\nitem,  3 \r\n\r\n');
prog('EOF loop; empty lines and a last line with no newline', ['10 OPEN "I",#2,"PLAIN.TXT"', '20 IF EOF(2) THEN CLOSE#2:PRINT "DONE":END', '30 INPUT#2,A$:PRINT "[";A$;"]":GOTO 20'],
  '[one]\n[two]\n[]\n[last]\nDONE\nOK');
prog('a long line is cut at 118', ['10 OPEN "I",#1,"LONG.TXT":INPUT#1,A$,B$:PRINT LEN(A$);B$'], ' 118 next\nOK');
prog('zones, TAB and STR$ go to the file; the screen column is kept', ['10 OPEN "O",#1,"F.DAT":PRINT "ab";', '20 PRINT#1,"x",STR$(5);TAB(20);"y";:PRINT#1,STR$(-2)', '30 PRINT ,"z"'],
  'ab            z\nOK');
B.chk('formatted as on screen', chk(t, 'F.DAT'), 'x             ' + ' 5' + '    ' + 'y-2\r\n');
prog('two files: copy', ['10 OPEN "I",#1,"PLAIN.TXT":OPEN "O",#2,"COPY.TXT"', '20 IF NOT EOF(1) THEN INPUT#1,A$:PRINT#2,A$:GOTO 20'], 'OK');
B.chk('END of program closed them', chk(t, 'COPY.TXT'), 'one\r\ntwo\r\n\r\nlast\r\n');
prog('END closes', ['10 OPEN "O",#1,"E.DAT":PRINT#1,7:END'], 'OK'); B.chk('END: on the card', chk(t, 'E.DAT'), ' 7 \r\n');
run('NEW'); run('OPEN "O",#1,"D.DAT"'); run('PRINT#1,"direct"'); run('CLOSE#1'); B.chk('direct mode', chk(t, 'D.DAT'), 'direct\r\n');
run('OPEN "O",#1,"G.DAT"'); run('PRINT#1,1'); run('10 REM'); B.chk('editing the program closes', chk(t, 'G.DAT'), ' 1 \r\n');
prog('error inside PRINT# prints on the screen and closes', ['10 OPEN "O",#1,"H.DAT":PRINT#1,"ok":PRINT#1,"a";1/0'], '?DIVISION BY ZERO IN 10\n'.replace(/\n$/, ''));
B.chk('H.DAT kept what was written', chk(t, 'H.DAT'), 'ok\r\na');
B.chk('console afterwards', run('PRINT 2'), ' 2 \nOK');
prog('reading past the end', ['10 OPEN "I",#1,"E.DAT":INPUT#1,A:INPUT#1,A'], '?FILE ERROR 08 IN 10');
prog('not open', ['10 PRINT#1,5'], '?FILE ERROR 09 IN 10');
prog('wrong mode', ['10 OPEN "I",#1,"E.DAT":PRINT#1,5'], '?FILE ERROR 0C IN 10');
prog('already open', ['10 OPEN "I",#1,"E.DAT":OPEN "I",#1,"E.DAT"'], '?FILE ERROR 05 IN 10');
prog('missing file', ['10 OPEN "I",#1,"NOPE"'], '?FILE NOT FOUND IN 10');
prog('channel 3', ['10 OPEN "I",#3,"E.DAT"'], '?ILLEGAL QUANTITY IN 10');
prog('CLOSE of a closed channel is fine', ['10 CLOSE#1,#2:CLOSE:PRINT "fine"'], 'fine\nOK');
B.chk('LIST shows the statements', (run('NEW', '10 OPEN "O",#1,"Z":PRINT#1,EOF(1):CLOSE#1'), run('LIST')), 'LIST\n10 OPEN "O",#1,"Z":PRINT#1,EOF(1):CLOSE#1\nOK');
clean(t, 'end');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
