// node t/files.js  -- BASIC file commands against a real FAT16 card image (needs the ROM with fs.inc)
const B = require('./basic.js'), fs = require('fs'), cp = require('child_process');
const sh = c => cp.execSync(c, { cwd: '/tmp', stdio: 'pipe' }).toString();
function card(files) {
  sh('rm -f v.img; truncate -s 16M v.img; mkfs.fat -F 16 -s 2 v.img >/dev/null');
  files.forEach(([n, d], i) => { fs.writeFileSync('/tmp/g' + i, d); sh(`mcopy -i v.img g${i} '::${n}'`); });
  return new Uint8Array(fs.readFileSync('/tmp/v.img'));
}
const fromcard = (t, n) => { fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image)); try { return cp.execSync(`mcopy -i chk.img '::${n}' -`, { cwd: '/tmp', stdio: 'pipe' }).toString('latin1'); } catch (e) { return null; } };
const fsck = (t, l) => { fs.writeFileSync('/tmp/chk.img', Buffer.from(t.m.sd.image)); let r = ''; try { r = sh('fsck.fat -n chk.img 2>&1'); } catch (e) { r = String(e.stdout); } okc(l + ': fsck clean', /chk.img: \d+ files/.test(r) && !/Dirty|lost|differ/i.test(r), r.slice(0, 200)); };
const okc = (n, c, x) => B.chk(n + (c ? '' : '  ' + x), c ? 'y' : 'n', 'y');
const run = (t, ...lines) => B.run(t, lines.join('\r') + '\r');

const pc = Buffer.from('10 print "from pc"\n20\tfor i=1 to 3: ? i;: next\n\n30 end\n');
const t = B.session(card([['PC.BAS', pc], ['DATA.TXT', Buffer.from('hello')], ['CRLF.BAS', Buffer.from('10 PRINT 7*6\r\n20 END\r\n')]]));
let o;
run(t, '10 FOR I=1 TO 3', '20 PRINT "SQ";I*I', '30 NEXT I');
o = run(t, 'SAVE "PROG"'); B.chk('save prints OK', o, 'OK\n');
B.chk('SAVE wrote text, CRLF, default .BAS', fromcard(t, 'PROG.BAS'), '10 FOR I=1 TO 3\r\n20 PRINT "SQ";I*I\r\n30 NEXT I\r\n');
fsck(t, 'after SAVE');
run(t, 'NEW'); o = run(t, 'LIST'); B.chk('NEW cleared it', o, 'LIST\nOK');
o = run(t, 'LOAD "PROG"'); B.chk('LOAD ok', o, 'OK\n');
o = run(t, 'LIST'); B.chk('LOAD restored the program', o, '10 FOR I=1 TO 3\n20 PRINT "SQ";I*I\n30 NEXT I\nOK');
o = run(t, 'RUN'); B.chk('loaded program runs', o, 'SQ 1 \nSQ 4 \nSQ 9 \nOK');
o = run(t, 'LOAD "pc.bas"'); o = run(t, 'LIST');
B.chk('LOAD of a PC-made file (LF, tabs, lowercase, blank lines)', o, '10 PRINT "from pc"\n20 FOR I=1 TO 3: PRINT I;: NEXT\n30 END\nOK');
o = run(t, 'RUN'); B.chk('and it runs', o, 'from pc\n 1  2  3 \nOK');
run(t, 'LOAD "CRLF.BAS"'); B.chk('CRLF file', run(t, 'RUN'), ' 42 \nOK');
o = run(t, 'FILES');
B.chk('FILES lists names and sizes', o, 'DATA    .TXT  5\n');
B.chk('FILES lists the saved file', o, 'PROG    .BAS  ');
o = run(t, 'KILL "DATA.TXT"'); B.chk('KILL', fromcard(t, 'DATA.TXT') === null ? 'gone' : 'still there', 'gone');
fsck(t, 'after KILL');
o = run(t, 'LOAD "NOPE"'); B.chk('missing file message', o, '?FILE NOT FOUND');
o = run(t, 'KILL "NOPE.TXT"'); B.chk('KILL missing', o, '?FILE NOT FOUND');
o = run(t, 'PRINT 1+1'); B.chk('still alive after errors', o, ' 2 \nOK');
// binary
run(t, 'POKE 40000,11:POKE 40001,22:POKE 40002,33');
o = run(t, 'BSAVE "D.BIN",40000,3'); B.chk('BSAVE', o, 'OK\n');
okc('BSAVE contents', Buffer.from(fromcard(t, 'D.BIN'), 'latin1').equals(Buffer.from([11, 22, 33])), '');
run(t, 'POKE 40000,0:POKE 40001,0:POKE 40002,0'); o = run(t, 'BLOAD "D.BIN",40000');
o = run(t, 'PRINT PEEK(40000);PEEK(40001);PEEK(40002)'); B.chk('BLOAD restores memory', o, ' 11  22  33 ');
// a bigger program survives a round trip
let prog = []; for (let i = 1; i <= 60; i++) prog.push(`${i * 10} PRINT "LINE ${i} OF A LONGER PROGRAM";${i}*${i}`);
run(t, 'NEW', ...prog); const before = run(t, 'LIST'); run(t, 'SAVE "BIG.BAS"'); run(t, 'NEW'); run(t, 'LOAD "BIG.BAS"');
B.chk('60 line program round trip', run(t, 'LIST').replace(/LIST\n/, ''), before.replace(/LIST\n/, ''));
fsck(t, 'at the end');
// SAVE over an existing file replaces it
run(t, 'NEW', '10 PRINT "SHORT"'); run(t, 'SAVE "BIG.BAS"');
B.chk('SAVE replaces the old file', fromcard(t, 'BIG.BAS'), '10 PRINT "SHORT"\r\n'); fsck(t, 'after replace');
// no card
const t2 = B.session(null); o = run(t2, 'LOAD "X"'); B.chk('no card is reported, not a hang', o, '?FILE ERROR 01');
console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
