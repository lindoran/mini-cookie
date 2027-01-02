// node t/docs.js -- runs every `basic` example in doc/basic.md (needs dosfstools and mtools), and checks that the
// document names every keyword of KWTAB and every error message of the interpreter.
const B = require('./basic.js'), fs = require('fs'), cp = require('child_process');
const read = f => fs.readFileSync(__dirname + '/' + f, 'latin1');
const doc = read('../../doc/basic.md'), asm = read('../basic.asm');
cp.execSync(`rm -f doc.img && truncate -s 16M doc.img && mkfs.fat -F 16 -s 2 doc.img && mcopy -i doc.img ${__dirname}/../basic.bin ::BASIC.BIN`, { cwd: '/tmp' });
const card = fs.readFileSync('/tmp/doc.img');
const tidy = s => s.replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
// a basic block, then optionally "You type:" and an input block, then "It prints:" and an output block
const re = /```basic\n([\s\S]*?)```\n\s*(?:You type:\s*```input\n([\s\S]*?)```\n\s*)?It prints:\s*```output\n([\s\S]*?)```/g;
let m, n = 0;
while ((m = re.exec(doc))) {
  const lines = m[1].split('\n').filter(Boolean), input = (m[2] || '').split('\n').filter(Boolean);
  if (lines.every(l => /^\d/.test(l))) lines.push('RUN');
  const t = B.session(new Uint8Array(card));
  let out = '';
  lines.forEach((l, i) => {
    let o = B.run(t, l + '\r');
    if (i === lines.length - 1) for (const x of input) o += B.run(t, x + '\r');
    out += o.slice(l.length + 1).replace(/(^|\n)OK\n$/, '$1');     // drop the echo and the closing OK
  });
  n++; B.chk(`doc/basic.md example ${n} (${lines[0]})`, String(tidy(out) === tidy(m[3])), 'true');
  if (tidy(out) !== tidy(m[3])) console.log('  printed: ' + JSON.stringify(tidy(out)) + '\n  says:    ' + JSON.stringify(tidy(m[3])));
}
B.chk('every `basic` block has an output block', String(n === doc.split('```basic\n').length - 1), 'true');
const code = (doc.match(/```[\s\S]*?```|`[^`\n]+`/g) || []).join('\n').toUpperCase();
const table = asm.slice(asm.indexOf('\nKWTAB:'), asm.indexOf('\nPRKW:'));
const words = [...table.matchAll(/db\s+"([^"]+)",'(.)'\+80h/g)].map(x => x[1] + x[2]);
B.chk('keywords found in KWTAB', String(words.length > 50), 'true');
const gone = words.filter(w => !new RegExp('(^|[^A-Z])' + w.replace('$', '\\$') + (w.endsWith('$') ? '' : '($|[^A-Z$])'), 'm').test(code)).join(' ');
B.chk('keywords missing from the document: ' + (gone || 'none'), String(gone === ''), 'true');
const src = fs.readdirSync(__dirname + '/..').filter(f => /\.(asm|inc)$/.test(f)).map(f => read('../' + f)).join('\n');
const errs = [...new Set([...src.matchAll(/db\s+CR,LF,"(\?[^"]+?) ?"/g)].map(x => x[1]))];
const lost = errs.filter(e => !doc.includes(e)).join(', ');
B.chk('error messages found in the source', String(errs.length > 15), 'true');
B.chk('error messages missing from the document: ' + (lost || 'none'), String(lost === ''), 'true');
console.log(B.fails() ? B.fails() + ' FAILED' : `all passed (${n} examples, ${words.length} keywords, ${errs.length} error messages)`);
process.exit(B.fails() ? 1 : 0);
