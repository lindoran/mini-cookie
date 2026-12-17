const {MC,parseHex}=require('./core.js'),fs=require('fs');
const rom=fs.readFileSync('MC21ANSA.bin');
function run(keys){let o=[];const m=MC(rom,b=>o.push(b));m.setForce(10);
 for(const ch of keys)m.key(ch.charCodeAt(0));
 let quiet=0,last=0;
 for(let i=0;i<40000&&quiet<30;i++){m.run(20000);if(o.length===last&&m.waiting())quiet++;else quiet=0;last=o.length;}
 return Buffer.from(o).toString('latin1');}
function chk(n,k,...w){const out=run(k);const miss=w.filter(x=>!out.includes(x));console.log((miss.length?'FAIL ':'ok   ')+n,miss);if(miss.length)console.log(JSON.stringify(out.slice(-300)));}
chk('breakpoint',"\rW8000 F8 12 B3 F8 34 A3 F8 80 FE D1\rWFFE0 FF B0\rR8000\rV\r","R3 = 1234","T  = 21","D  = 00","DF = 1");
chk('basic',"\rBC\r10 PRINT 6*7\rRUN\rBYE\r","\r\n42");
chk('high eprom',"\rE8000 8000 6000\rBWLIST 1,60\r","SUPER STAR TREK");
chk('adventure',"\rP \rN\r","I'm in a forest");

{const rec=(a,t,d)=>{const b=[d.length,a>>8,a&255,t,...d];const k=(-b.reduce((x,y)=>x+y,0))&255;return ':'+[...b,k].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()};
 const txt=[rec(0x8000,0,[0xF8,0x12,0xB3]),rec(0,4,[0,0]),rec(0x0100,0,[1]),':00000001FF'].join('\r\n');
 const r=parseHex(txt);console.log((r.data.get(0x8002)===0xB3&&r.data.get(0x0100)===1&&!r.errors.length?'ok   ':'FAIL ')+'hex parse',r.errors);
 console.log((parseHex(txt.replace('F812','F813')).errors.length==1?'ok   ':'FAIL ')+'hex checksum detect')}

{const {assemble,toHex}=require('./asm.js');
 const src=fs.readFileSync('tpl.html','utf8').match(/<textarea id="aSrc"[^>]*>([\s\S]*?)<\/textarea>/)[1];
 const a=assemble(src),ref=parseHex(fs.readFileSync('test1802.hex','utf8')).data;
 let same=a.mem.size===ref.size&&!a.errs.length;for(const[k,v]of ref)if(a.mem.get(k)!==v)same=false;
 console.log((same?'ok   ':'FAIL ')+'assembler matches test1802.hex',a.errs);
 console.log((toHex(a.mem)===fs.readFileSync('test1802.hex','utf8')?'ok   ':'FAIL ')+'toHex roundtrip');
 const e=assemble(' ORG 8000h\n BR FAR\n ORG 8100h\nFAR: NOP\n BOGUS\n LDI 300\n LDI NOPE\n');
 console.log((e.errs.length===4?'ok   ':'FAIL ')+'error detection',e.errs);
 const f=assemble('X: EQU 5\n LDI X+1\n LBR $\n DW 1234h\n OUT 4\n INP 2');
 console.log((toHex(f.mem).includes(':098000')&&[...f.mem.values()].join()==='248,6,192,128,2,18,52,100,106'?'ok   ':'FAIL ')+'expr/EQU/DW/IO',[...f.mem.values()].join(),f.errs)}
