// node t/layout.js  -- limits of the step 3 layout: program and arrays share 4000-79FF, strings above the image
const B = require('./basic.js'), L = require('./lib.js');
const M = L.M;
let t;
const send = line => {
  let o = B.run(t, line + '\r');
  for (let i = 0; i < 400 && !/(OK|MEMORY|SPACE)\n$/.test(o) && !/^\d/.test(line); i++) { const k = t.o.length; L.settle(t); o += Buffer.from(t.o.slice(k)).toString('latin1').replace(/\r/g, ''); }
  return o;
};
const has = (name, line, want) => B.chk(name, send(line), want);

// room = ARYTOP - (PROG + 2); a number array A(n) takes 5*(n+1)+7 bytes
const max = Math.floor((M.ARYTOP - M.PROG - 2 - 7) / 5) - 1;
t = B.session();
has('largest array fits', `K=5:DIM A(${max}):A(${max})=3:PRINT A(${max});K`, ' 3  5 \nOK');
t = B.session();
has('one element more does not', `DIM A(${max + 1})`, '?OUT OF MEMORY');

t = B.session();
send('K=5:DIM A(10):A(10)=9'); send('10 REM SMALL');
has('edit clear of the arrays keeps variables', 'PRINT K;A(10)', ' 5  9 \nOK');
t = B.session();
send(`K=5:DIM A(${max})`); send('10 REM THIS LINE NEEDS THE ARRAY SPACE');
has('edit into the arrays clears variables', 'PRINT K', ' 0 \nOK');
has('the line was stored', 'LIST', '10 REM THIS LINE NEEDS THE ARRAY SPACE');
has('the array space was released', 'DIM A(100):PRINT A(100)', ' 0 \nOK');

t = B.session();
let n = 0, out = '';
while (n < 300 && !out.includes('MEMORY')) { n++; out = send(`${n} REM ${'x'.repeat(100)}`); }
B.chk('program stops at the top of the window', out, '?OUT OF MEMORY');
B.chk('more than 130 such lines fit', String(n > 130), 'true');
B.chk('program end is below ARYTOP', String(Buffer.from(L.peekN(t, M.PEND, 2)).readUInt16BE(0) + 2 <= M.ARYTOP), 'true');
has('variables still work with a full program', 'K=7:Z9=8:PRINT K;Z9', ' 7  8 \nOK');
has('no room for an array', 'DIM B(100)', '?OUT OF MEMORY');
has('first line intact', 'LIST 1', '1 REM xxxx');

t = B.session();
send('A$="0123456789":FOR I=1 TO 4:A$=A$+A$:NEXT');
has('collector moves strings owned by arrays in the window',
  'DIM S$(20):FOR J=1 TO 8:FOR I=0 TO 20:S$(I)=A$+CHR$(65+I):NEXT:NEXT:PRINT RIGHT$(S$(0),2);RIGHT$(S$(20),2);LEN(S$(7))', '9A9U 161 \nOK');
has('string heap has a ceiling', 'DIM T$(80):FOR I=0 TO 80:T$(I)=A$+"!":NEXT', '?OUT OF STRING SPACE');
has('strings intact after out of memory', 'PRINT RIGHT$(S$(20),2);LEN(A$)', '9U 160 \nOK');

// warm start selects bank 0 again: a stub sets bank 1, then jumps to 8003
t = L.boot(require('fs').readFileSync(__dirname + '/../basic.bin'));     // ROM kept: reset needs it
L.go(t, L.M.BASORG);
send('10 PRINT 6*7');
t.m.reset(); L.send(t, '\r');
L.pokeN(t, 0xE000, [0xE2, 0xF8, 0x01, 0x52, 0x65, 0x22, 0xC0, 0x80, 0x03]);
L.go(t, 0xE000);
has('warm start returns to bank 0', 'RUN', ' 42 \nOK');

console.log(B.fails() ? B.fails() + ' FAILED' : 'all passed'); process.exit(B.fails() ? 1 : 0);
