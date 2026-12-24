const B = require('./basic.js'); const t = B.session();
const src = process.argv.slice(2).join(' ').replace(/\\n/g, '\r');
console.log(JSON.stringify(B.run(t, src + '\r')));
