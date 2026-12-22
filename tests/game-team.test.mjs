// The browser game: a team in one mission, its rounds, rescues and copies in other browsers.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'fs';import {world,perform,pack,unpack,adopt,glide} from '../site/game/sync.js';import {AGENT} from '../site/game/mission.js';
const map=JSON.parse(readFileSync(new URL('../site/game/map.json',import.meta.url))),S={...structuredClone(AGENT)},A={...S,name:'Wren',stealth:99},B={...S,name:'Atlas',ghost:false,quick:false,silent:false,ac:15,hp:25,stealth:-99,med:20,cls:'Bruiser'};
const ok=(n,c,x='')=>test(n,()=>assert.ok(c,JSON.stringify(x)));
const mk=()=>{const w=world(map,[structuredClone(A),structuredClone(B)]),{g,m,p}=w,h=m.watch[1],v=m.watch[0];m.off={camera:true};const post=(q,x,y,a)=>Object.assign(q,{f:0,x,px:x,y,py:y,path:[],there:true,wait:999,at:0,beat:[{x,y,f:0,look:[[a,999]]}],want:a,ang:a});post(h,16,9,Math.PI/2);post(v,4,5,0);
 const put=(i,x,y)=>p.run(i,()=>{Object.assign(g,{x,y,px:x,py:y,steps:1,sneak:true});g.look()});put(0,11,14);put(1,12,14);g.open.w00n30=true;p.sight(true);
 const run=(t,u)=>{for(let i=0;i<t*20&&!m.over&&!(u&&u());i++)p.tick(.05)};const at=i=>p.run(i,()=>({x:g.x,y:g.y,f:g.f,hp:m.hp,ask:!!m.ask,mine:m.fight?.mine&&{...m.fight.mine},down:m.down,dead:m.dead,held:m.watch.map(q=>q.held),job:g.job?.label,sneak:g.sneak,ac:AGENT.ac}));return{...w,h,v,put,run,at}};
let q=mk();ok('two agents, own sheets',q.at(0).ac===13&&q.at(1).ac===15&&q.at(1).hp===25);
perform(q,1,{k:'walk',x:12,y:16});q.run(3);ok('only the one ordered moves',q.at(0).x===11&&q.at(1).y===16);
q=mk();perform(q,0,{k:'walk',x:16,y:16});q.run(9,()=>q.m.fight);ok('one seen: everyone is in rounds',q.m.fight?.quiet&&q.at(0).mine&&q.at(1).mine,[q.m.fight,q.at(0),q.at(1)]);ok('only the one seen is asked',q.at(0).ask&&!q.at(1).ask);
perform(q,1,{k:'walk',x:12,y:16});q.run(2);ok('the other can move while they think',q.at(1).y===16,q.at(1));perform(q,0,{k:'answer',v:'stealth'});q.run(.3);ok('own roll kept',q.at(0).held[1]==='passed'&&q.at(1).held[1]===null,[q.at(0),q.at(1)]);
perform(q,0,{k:'button',v:'endTurn'});q.run(2);ok('waits for the second player',q.m.fight.side==='players');perform(q,1,{k:'button',v:'endTurn'});q.run(1,()=>q.m.fight?.side==='guards');ok('then the guards go',q.m.fight.side==='guards');ok('orders are refused then',(perform(q,1,{k:'walk',x:13,y:16}),q.at(1).y===16));q.run(6,()=>q.m.fight?.side==='players');ok('and both get the next turn',q.at(0).mine&&q.at(1).mine);
// a teammate drops out of the game mid-round
q.p.leave(1,true);perform(q,0,{k:'button',v:'endTurn'});q.run(1,()=>q.m.fight?.side==='guards');ok('nobody waits for someone who dropped out',q.m.fight?.side==='guards');q.p.leave(1,false);
// going down and getting up
q=mk();q.p.run(1,()=>{q.m.hp=1;q.m.wounds=[2]});q.m.time-=0;q.run(3);ok('bleeding out puts one agent down, mission goes on',q.at(1).down&&!q.m.over,q.at(1));const t0=q.p.agents[1].m.temp;q.run(6.2);ok('temporary HP runs down',q.p.agents[1].m.temp<t0,[t0,q.p.agents[1].m.temp]);
ok('the downed can’t act',perform(q,1,{k:'walk',x:12,y:16})===false);q.p.run(0,()=>{});S.med=1;AGENT.med=50;const men=q.p.run(0,()=>q.m.menu({mate:1}));ok('teammate gets rescue choices',men.list.some(o=>/^Stab/.test(o.n))&&men.list.some(o=>/^Carry/.test(o.n)),men.list.map(o=>o.n));
q.p.agents[0].sheet.med=50;q.p.use(1);q.p.use(0);perform(q,0,{k:'menu',h:{mate:1},n:'Stabilize them'});q.run(6,()=>!q.at(1).down);ok('stabilized: back at 1 HP',!q.at(1).down&&q.at(1).hp===1,q.at(1));
q=mk();q.p.run(1,()=>{q.m.hp=1;q.m.wounds=[1]});q.run(3);perform(q,0,{k:'menu',h:{mate:1},n:'Carry them'});q.run(3);perform(q,0,{k:'walk',x:11,y:16});q.run(5);ok('carried along',q.at(1).x===q.at(0).x&&q.at(1).y===q.at(0).y&&q.at(0).y===16,[q.at(0),q.at(1)]);q.run(130,()=>q.at(1).dead);ok('dies if nobody helps',q.at(1).dead);ok('and the other plays on',!q.m.over);q.p.run(0,()=>{q.m.hp=1;q.m.wounds=[1]});q.run(4);ok('last one down ends it',q.m.over?.result==='Downed'&&/whole team/.test(q.m.over.why),q.m.over);
// leaving
q=mk();q.m.folder=q.m.bug=true;q.put(0,16,23);q.run(.2);ok('one on the street isn’t enough',!q.m.over);q.put(1,15,23);q.run(.2);ok('everyone out: Clean',q.m.over?.result==='Clean',q.m.over);
// copies
q=mk();const c=world(map,[structuredClone(A),structuredClone(B)]);let last={};const send=full=>{const d=JSON.parse(JSON.stringify(pack(q,full))),o={};for(const k in d){const s=JSON.stringify(d[k]);if(full||last[k]!==s)o[k]=d[k];last[k]=s}unpack(c,o,full);return JSON.stringify(o).length};send(true);
perform(q,0,{k:'walk',x:16,y:16});let sum=0,n=0;for(let i=0;i<60&&!q.m.over;i++){q.run(.17);sum+=send(false);n++;glide(c,.17);const a=JSON.stringify(pack(q)),b=pack(c);if(q.p.agents.some((_,j)=>q.p.run(j,()=>!!q.m.ask))&&i%5===4)perform(q,0,{k:'answer',v:'stealth'});if(i%9===8)perform(q,1,{k:'button',v:'endTurn'})}ok('updates stay small',sum/n<2000,sum/n);
send(false);const cmp=(a,b)=>{const x=pack(a),y=pack(b);return Object.keys(x).filter(k=>{const t=s=>JSON.stringify(s,(k,v)=>typeof v==='number'?Math.round(v*10)/10:v);if(/^[aw]\d/.test(k)){const u=structuredClone(x[k]),v=structuredClone(y[k]);for(const z of[u,v]){const q=z.g||z;q[3]=q[4]=q[5]=0;if(!z.g)q[6]=0;if(z.job)z.job=1;if(z.mine)z.mine.steps=0}return t(u)!==t(v)}return t(x[k])!==t(y[k])})};
ok('the copy matches the host',!cmp(q,c).length,cmp(q,c).map(k=>[k,pack(q)[k],pack(c)[k]]));ok('team sight matches',q.g.team.every((t,k)=>t.every((v,i)=>v===c.g.team[k][i])));
const men2=c.p.run(0,()=>c.m.menu({thing:c.m.things[2]}));ok('menus work on the copy',men2.list.length>0);
// takeover
const h=pack(q,true).h;unpack(c,JSON.parse(JSON.stringify(pack(q,true))),true);adopt(c,JSON.parse(JSON.stringify(h)));let e=null;try{for(let i=0;i<400&&!c.m.over;i++){c.p.tick(.05);if(i%20===0)for(const j of[0,1])c.p.run(j,()=>c.m.ask)&&perform(c,j,{k:'answer',v:'stealth'}),perform(c,j,{k:'button',v:'endTurn'})}}catch(x){e=x}ok('the copy can take over',!e&&(c.m.over||c.m.time<h.time),e?.stack||c.m.time);


q=mk();perform(q,1,{k:'pause',on:true});ok('anyone can pause for the team',q.m.paused===1);ok('orders wait while paused',perform(q,0,{k:'walk',x:11,y:16})===false);{const c2=world(map,[structuredClone(A),structuredClone(B)]);unpack(c2,JSON.parse(JSON.stringify(pack(q,true))),true);ok('and it shows on other screens',c2.m.paused===1)}perform(q,0,{k:'pause',on:false});ok('anyone can carry on',q.m.paused===null);perform(q,1,{k:'pause',on:true});q.p.leave(1,true);ok('a pause ends when whoever paused leaves',q.m.paused===null);
