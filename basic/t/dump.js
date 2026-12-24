const B = require('./basic.js'), L = require('./lib.js'); const t = B.session();
B.run(t, process.argv[2].replace(/\\n/g,'\r') + '\r');
for (const [n,a] of [['A',0xA800],['B',0xA800+55],['C',0xA800+110]]) console.log(n, L.peekN(t,a,5).map(x=>x.toString(16).padStart(2,'0')).join(' '));
