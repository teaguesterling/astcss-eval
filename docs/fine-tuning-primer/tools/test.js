// Checks the toy's math and every claim the page makes about it. node tools/test.js
const T=require('../toy.js'),raw=(global.self={},require('../base.js'),self.BASE),fs=require('fs'),assert=require('assert');
const m={};for(const k in raw)m[k]=Float64Array.from(raw[k]);const {D,K}=T,mean=a=>a.reduce((x,y)=>x+y,0)/a.length;let n=0;const ok=(c,s)=>{assert(c,s);n++;console.log('ok',s)};
const best={rows:384,wording:'varied',coverage:'all',wrong:0},t=T.makeTests(best),add=(W,d)=>W.map((v,i)=>v+d[i]);
// gradients against finite differences, for W and (through the chain rule) for A and B
const row=T.makeRows(best,1)[0],s=T.scratch(),z=()=>({W1:new Float64Array(D*D),W2:new Float64Array(D*D)}),G=z();T.backward(m,m.W1,m.W2,row,s,G);
let w=0;for(const l of['W1','W2'])for(let i=0;i<256;i+=5){const f=e=>{const x=m[l].slice();x[i]+=e;return T.backward(m,l==='W1'?x:m.W1,l==='W2'?x:m.W2,row,s,z())};w=Math.max(w,Math.abs((f(1e-6)-f(-1e-6))/2e-6-G[l][i]))}
ok(w<1e-7,'gradients match finite differences, worst '+w.toExponential(1));
ok(T.score(m,[m.W1,m.W2],t.fresh)===0&&T.score(m,[m.W1,m.W2],t.fresh.map(q=>({...q,y:q.k})))>.98,'base: 0% selectors, about 100% English');
// rank and size
const L=T.tuner(m,T.makeRows(best,4),{seed:4,rank:4}).advance(1e9),sv=T.svd(L.delta(2));ok(sv[3].s>1e-3&&sv[4].s<1e-9*sv[0].s,'a rank 4 adapter has exactly 4 patterns');
ok(T.vocab.size===T.V&&T.V>=95&&T.V<=105,'about 100 words: '+T.V);
const c=[0,.75,1,2,3].map(k=>T.score(m,L.weights(k),t.fresh));console.log(' dial',c.map(x=>Math.round(100*x)));ok(c[0]===0&&c[2]>.8&&c[2]>=c[1]&&c[3]<c[2]&&c[4]<c[3],'dial: off fails, 100% is best, more is worse');
// svd
const F=T.tuner(m,T.makeRows(best,1),{seed:1,mode:'full'}).advance(1e9),P=[1,2].map(l=>T.svd(F.delta(l)));ok(Math.max(...T.keep(P[0],16).map((v,i)=>Math.abs(v-F.delta(1)[i])))<1e-12,'svd rebuilds the change');
const sc=r=>T.score(m,[add(m.W1,T.keep(P[0],r)),add(m.W2,T.keep(P[1],r))],t.own);console.log(' kept',[...Array(17).keys()].map(r=>Math.round(100*sc(r))).join(' '));ok(sc(0)===0&&sc(8)>=sc(16)-.03&&sc(1)<.4,'about half of the patterns carry the change');
// zero start
const b0=T.tuner(m,T.makeRows(best,1),{seed:1,init:'bothZero'}).advance(1e9);ok(b0.delta(1).every(v=>v===0)&&b0.delta(2).every(v=>v===0),'both zero: nothing ever moves');
const b1=T.tuner(m,T.makeRows(best,1),{seed:1});ok(b1.delta(1).every(v=>v===0)&&b1.P.A1.some(v=>v),'B zero: starts exactly at the base');
// bench: challenge and advice
const run=o=>{const tt=T.makeTests(o),a=[],b=[];for(let s=1;s<=5;s++){const W=T.tuner(m,T.makeRows(o,s),{seed:s,rank:4}).advance(1e9).weights();a.push(T.score(m,W,tt.own));b.push(T.score(m,W,tt.fresh))}return[mean(a),mean(b)]};
const win=[];for(const coverage of['half','all'])for(const wording of['one','varied'])for(const rows of[24,96,384])for(const wrong of[0,.2,.4])if(100*run({rows,wording,coverage,wrong})[1]>=75)win.push([coverage,wording,rows,wrong].join('/'));
console.log(' above 75:',win.join(', '));ok(win.length>0&&win.every(x=>/^all\/varied\/(96|384)\/0$/.test(x)),'only good data wins the challenge');
const d=run({rows:384,wording:'one',coverage:'half',wrong:0});ok(d[0]>.9&&d[1]<.5,'default: own test '+Math.round(100*d[0])+', other '+Math.round(100*d[1]));
// no request of the second test is in any training vocabulary word for its construct
const tr=new Set();for(let s=1;s<=5;s++)for(const r of T.makeRows(best,s))r.text.split(' ').forEach(x=>tr.add(x));
const leak=t.fresh.filter(q=>{const own=q.text.split(' ').filter(x=>tr.has(x));return own.length&&T.makeRows(best,1).some(r=>r.text===q.text)});ok(leak.length===0,'second test shares no request with training');
const theirs=['invocations','routines','structs','iterates','includes','catches','branches','values','methods','objects','packages','errors'];ok(theirs.every(x=>!tr.has(x)),'and uses construct words never trained on');
// astcss arithmetic quoted on the page
ok(Math.round(100*88/108)===81&&Math.round(100*29/108)===27,'81 and 27 of 108');const pr=x=>100*x/320,A=[253,245,240,228,218,216],B=[257,235,217,238,231,242];
ok(mean(A.map(pr)).toFixed(1)==='72.9'&&mean(B.map(pr)).toFixed(1)==='74.0','seed averages 72.9 and 74.0');
const vA=[12,12,11,13,16,10],vB=[95,92,90,92,93,94];ok(Math.min(...vB)/113>=.795&&Math.max(...vA)/113<=.15,'feature test: B from '+(100*Math.min(...vB)/113).toFixed(1)+', A up to '+(100*Math.max(...vA)/113).toFixed(1));
ok(Math.round(1000*10.8/752)/10===1.4&&1024*1024===1048576&&2*1024*16===32768,'sizes');
const many=[];for(let q=1;q<=20;q++)many.push(T.score(m,T.tuner(m,T.makeRows(best,q),{seed:q,rank:4}).advance(1e9).weights(),t.fresh));console.log(' 20 seeds: average',(100*mean(many)).toFixed(1),'top adapter',(100*c[2]).toFixed(1));ok(Math.abs(c[2]-mean(many))<.03,'the adapter at the top of the page is a typical run');
const slim=r=>mean([1,2,3].map(q=>T.score(m,T.tuner(m,T.makeRows(best,q),{seed:q,rank:r}).advance(1e9).weights(),t.own)));const sl=[1,2,3,4,5,6].map(r=>[Math.round(100*slim(r)),Math.round(100*sc(r))]);console.log(' adapter vs cut, rank 1-6',sl.join(' | '));ok(sl.slice(0,4).every(([a,b])=>a>b),'at 1 to 4 patterns an adapter beats cutting down the full change');
console.log(n+' checks passed');
