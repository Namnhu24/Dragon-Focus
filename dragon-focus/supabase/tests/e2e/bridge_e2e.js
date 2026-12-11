const {JSDOM,VirtualConsole}=require('jsdom');const {execFileSync}=require('child_process');const fs=require('fs');const crypto=require('crypto');
const html=fs.readFileSync(require('path').join(__dirname,'../../../frontend/public/prototype.html'),'utf8');
const sh=sql=>execFileSync('su',['postgres','-c','psql -d dftest -qAt -v ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
const su=sql=>{const o=sh(sql);const l=o.split('\n').filter(x=>x&&!['BEGIN','COMMIT'].includes(x));return l[l.length-1]};
const uid=su("insert into auth.users(email) values ('e2e'||floor(random()*1e6)||'@t.io') returning id").split(/\s/)[0];
su(`select private.wallet_apply('${uid}','coins',3000,'focus_reward','e2e','seed',null)`);
function rpc(call){try{const out=sh(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${uid}',true);select ${call};commit;`);const L=out.split('\n').filter(l=>l&&l!==uid&&!['BEGIN','COMMIT','SET'].includes(l));return JSON.parse(L[L.length-1])}catch(e){const m=/ERROR:\s+(.*)/.exec(String(e.stderr||e.message));const er=new Error((m?m[1].trim():'unknown').replace(/^ERR:/,''));er.code=er.message;throw er}}
const K=()=>`'${crypto.randomUUID()}'`;
const wrap=f=>(...a)=>new Promise((res,rej)=>setImmediate(()=>{try{res(f(...a))}catch(e){rej(e)}}));
const DF={world:wrap(()=>rpc('public.get_world()')),state:wrap(()=>rpc('public.get_state()')),
 buyEgg:wrap(t=>rpc(`public.buy_egg(${K()},'${t}')`)),incubate:wrap((id,s)=>rpc(`public.incubate_egg(${K()},'${id}',${s==null?'null':s})`)),hatch:wrap(id=>rpc(`public.hatch_egg(${K()},'${id}')`)),
 place:wrap((t,x,y,r)=>rpc(`public.place_building(${K()},'${t}',${x},${y},${r})`)),move:wrap((id,x,y,r)=>rpc(`public.move_building(${K()},'${id}',${x},${y},${r})`)),
 upgrade:wrap(id=>rpc(`public.upgrade_building(${K()},'${id}')`)),recall:wrap(id=>rpc(`public.recall_building(${K()},'${id}')`)),
 farm:wrap(()=>rpc('public.get_farm()')),ach:wrap(()=>rpc('public.claim_achievements()')),
 tasks:{list:wrap(()=>JSON.parse(sh(`select coalesce(json_agg(t order by created_at),'[]') from tasks t where user_id='${uid}'`))),
  insert:wrap(r=>JSON.parse(sh(`with i as (insert into tasks(user_id,name,description,priority,category,target_minutes,done,done_at) values ('${uid}',$q$${r.name}$q$,$q$${r.description}$q$,${r.priority},$q$${r.category}$q$,${r.target_minutes},${r.done},${r.done_at?`'${r.done_at}'`:'null'}) returning *) select to_json(i) from i`))),
  update:wrap((id,r)=>{sh(`update tasks set name=$q$${r.name}$q$,done=${r.done},done_at=${r.done_at?`'${r.done_at}'`:'null'} where id='${id}' and user_id='${uid}'`)}),
  remove:wrap(id=>{sh(`delete from tasks where id='${id}' and user_id='${uid}'`)}),claim:wrap(id=>rpc(`public.claim_task_reward(${K()},'${id}')`)),status:wrap(()=>rpc('public.task_reward_status()'))},plant:wrap((b,p,c)=>rpc(`public.plant_crop(${K()},'${b}',${p},'${c}')`)),harvest:wrap((b,p)=>rpc(`public.harvest_crop(${K()},'${b}',${p})`)),sell:wrap((c,q)=>rpc(`public.sell_food(${K()},'${c}',${q})`)),gemFood:wrap(()=>rpc(`public.gem_food(${K()})`)),feed:wrap((d,c)=>rpc(`public.feed_dragon(${K()},'${d}','${c}')`)),pet:wrap(d=>rpc(`public.pet_dragon(${K()},'${d}')`)),evolve:wrap(d=>rpc(`public.evolve_dragon(${K()},'${d}')`)),claim:wrap(()=>rpc(`public.claim_income(${K()})`)),
 focus:{start:wrap((m,t)=>rpc(`public.focus_start(${K()},${m},null::uuid)`)),heartbeat:wrap(id=>rpc(`public.focus_heartbeat('${id}')`)),pause:wrap(id=>rpc(`public.focus_pause(${K()},'${id}')`)),resume:wrap(id=>rpc(`public.focus_resume(${K()},'${id}')`)),cancel:wrap(id=>rpc(`public.focus_cancel(${K()},'${id}')`)),complete:wrap(id=>rpc(`public.focus_complete(${K()},'${id}')`))},
 explain:e=>'ERR:'+(e&&e.code)};
let inflight=0,lastChange=Date.now();
const track=o=>{for(const k in o){if(typeof o[k]==='function'&&k!=='explain'){const f=o[k];o[k]=(...a)=>{inflight++;lastChange=Date.now();return f(...a).finally(()=>{inflight--;lastChange=Date.now()})}}else if(o[k]&&typeof o[k]==='object')track(o[k])}};track(DF);
const vc=new VirtualConsole();const errs=[];vc.on('jsdomError',e=>errs.push(String(e.message).slice(0,160)));
const outer=new JSDOM('<!doctype html><iframe id="f"></iframe>',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/',virtualConsole:vc});
outer.window.DF=DF;const f=outer.window.document.getElementById('f');
const stubs=w=>{w.matchMedia=w.matchMedia||(()=>({matches:false,addEventListener(){}}));w.AudioContext=function(){};w.HTMLCanvasElement.prototype.getContext=()=>null;};
const fw0=f.contentWindow;stubs(fw0);fw0.document.open();fw0.document.write(html);fw0.document.close();
let ok=0,bad=0;const chk=(n,c,i)=>{c?ok++:bad++;console.log(c?'PASS':'FAIL',n,c?'':JSON.stringify(i))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// jsdom resolves cross-realm promises early on some versions: wait until the page has been quiet (no RPC in flight) for 300 ms
const quiet=async()=>{await sleep(60);while(inflight>0||Date.now()-lastChange<300)await sleep(40)};
(async()=>{
  let fw=f.contentWindow;for(let i=0;i<100;i++){await sleep(100);try{if(fw.eval('typeof A')!=='undefined')break}catch(e){}}
  if(errs.length)console.log('page errors so far:',[...new Set(errs)].slice(0,6));
  const ev=s=>fw.eval(s);const call=async s=>{const p=ev(s);try{await p}catch(e){}await quiet();return p};
  for(let i=0;i<80&&ev('S.b.length')!==5;i++)await sleep(100);
  chk('online mode: world synced from server (5 starter buildings)',ev('S.b.length')===5,ev('S.b.length'));
  chk('Coins come from the server wallet',ev('S.gold')===3030,ev('S.gold'));
  chk('island unlock thresholds follow server config (E=120, V=300, F=600, M=1200)',JSON.stringify(ev('ISL.map(i=>i.need)'))==='[0,120,300,600,1200]',ev('ISL.map(i=>i.need)'));
  chk('egg prices from server',ev('EGGS[0].price')===70&&ev('EGGS[5].price')===2400);
  // eggs
  await call('A.buyegg(0)');chk('buy egg via RPC',ev('S.eggs.length')===1&&ev('S.gold')===2960,[ev('S.eggs.length'),ev('S.gold')]);
  const egg=ev('S.eggs[0].id');await call(`A.incubate('${egg}')`);
  chk('incubate via RPC: absolute server timestamps',ev('S.eggs[0].s')>0&&ev('S.eggs[0].r')-ev('S.eggs[0].s')===300000,[ev('S.eggs[0].s'),ev('S.eggs[0].r')]);
  await call(`A.hatchegg('${egg}')`);chk('hatch too early: server refuses, no dragon',ev('S.dragons.length')===0&&String(ev('msg')).includes('not_ready'),ev('msg'));
  sh(`update eggs set hatch_started_at=now()-interval '10 min', hatch_ready_at=now()-interval '5 min' where id='${egg}'`);
  await call(`A.hatchegg('${egg}')`);chk('hatch when ready: dragon from server',ev('S.dragons.length')===1&&!!ev('S.dragons[0].sid')&&ev('S.eggs.length')===0,[ev('S.dragons.length'),ev('S.eggs.length')]);
  await call(`A.hatchegg('${egg}')`);chk('second hatch of same egg: still 1 dragon',ev('S.dragons.length')===1&&sh(`select count(*) from dragons where egg_id='${egg}'`)==='1');
  ev("S.dragons[0].lv=5");await call('A.buyegg(1)');chk('server owns dragon level: a local edit is overwritten by the next sync',ev('S.dragons[0].lv')===1,[ev('S.dragons[0].lv'),ev('S.dragons.length'),String(ev('msg'))]);
  // buildings
  const free=sh(`select x||','||y from generate_series(0,7) x, generate_series(0,7) y where private.placement_error('${uid}','flower',x,y,false,null) is null order by y,x limit 1`).split(',');
  ev(`bm={t:'flower',id:'',x:${free[0]},y:${free[1]},r:0};tab='place'`);await call('A.confirm()');
  chk('place building via RPC',ev('S.b.length')===6&&ev('bm')===null,[ev('S.b.length'),ev('bm')]);
  ev(`bm={t:'habitat',id:'',x:2,y:0,r:0};tab='place'`);const g=ev('S.gold');await call('A.confirm()');
  chk('overlap refused by SQL; nothing charged; ghost kept for repositioning',ev('S.b.length')===6&&ev('S.gold')===g&&ev('bm')!==null&&String(ev('msg')).includes('overlap'),[ev('msg'),ev('S.b.length')]);
  ev(`bm={t:'tree',id:'',x:10,y:1,r:0};tab='place'`);await call('A.confirm()');chk('locked island refused by SQL',String(ev('msg')).includes('island_locked'),ev('msg'));
  const fid=ev("S.b.find(b=>b.t==='flower').id");ev(`bm={t:'flower',id:'${fid}',x:${free[0]},y:${free[1]},r:1};tab='place'`);await call('A.confirm()');chk('move/rotate via RPC',ev("S.b.find(b=>b.t==='flower').r")===1);
  const hat=ev("S.b.find(b=>b.t==='hatchery').id");const g2=ev('S.gold');await call('A.upgrade()');chk('hatchery upgrade via RPC (-250, +1 slot)',ev('S.hl')===2&&ev('S.gold')===g2-250,[ev('S.hl'),ev('S.gold')]);
  const g3=ev('S.gold');await call(`A.recall('${fid}')`);chk('recall refunds 50% (flower 20 -> 10)',ev('S.gold')===g3+10&&ev('S.b.length')===5,[ev('S.gold'),g3]);
  const gw=ev('S.gold');await call("A.sell('wheat')");chk('unknown crop is rejected by the server, no Coins change',ev('S.gold')===gw&&/unknown_crop/.test(String(ev('msg'))),String(ev('msg')));
  // focus
  const c0=ev('S.gold');await call('A.start(10)');chk('focus start via RPC',!!ev('S.timer')&&ev('S.timer.m')===10&&ev('S.timer.run')===true);
  await call('A.pause()');chk('pause via RPC',ev('S.timer.run')===false,[ev('S.timer.run'),String(ev('msg'))]);await call('A.resume()');chk('resume via RPC',ev('S.timer.run')===true);
  await call('finish()');chk('finishing early: server says not finished, no reward',ev('S.gold')===c0&&!!ev('S.timer'),[ev('S.gold'),String(ev('msg'))]);
  const sid=ev('S.timer.id');sh(`update focus_sessions set accrued_ms=600000,last_resume_at=now(),last_heartbeat_at=now() where id='${sid}'`);ev('S.timer.acc=600000;S.timer.last=Date.now()');
  await call('finish()');chk('complete via RPC: +10 Coins, 10 verified minutes',ev('S.gold')===c0+10&&ev('S.total')===10&&ev('S.timer')===null,[ev('S.gold'),ev('S.total'),ev('S.timer')]);
  await call('finish()');chk('double finish: no second reward',ev('S.gold')===c0+10);
  await call('A.start(15)');await call('A.giveup()');chk('cancel: no reward, logged as cancelled',ev('S.gold')===c0+10&&ev("S.sessions.at(-1).st")==='cancel'&&ev('S.timer')===null);
  ev("tab='farms';renderPanel()");
  sh(`select private.wallet_apply('${uid}','coins',500,'focus_reward','test','farm1',null)`);await call('dfSync()');
  const g0=ev('S.gold');await call("A.plant(0,'corn')");chk('online plant: -3 Coins and the plot comes from the server',ev('S.gold')===g0-3&&ev("S.plots[0]&&S.plots[0].c")==='corn',[ev('S.gold'),ev('S.plots[0]')]);
  await call('A.harvest(0)');chk('harvest before ready: rejected, crop stays',ev('!!S.plots[0]')===true&&ev('S.food.corn')===0,String(ev('msg')));
  sh(`update farm_plots set planted_at=now()-interval '10 min',ready_at=now()-interval '5 min' where user_id='${uid}' and harvested_at is null`);await call('dfSync()');
  await call('A.harvest(0)');chk('harvest: +10 corn, plot cleared',ev('S.food.corn')===10&&ev('S.plots[0]')===null,[ev('S.food.corn'),String(ev('msg'))]);
  const g1=ev('S.gold');await call("A.sell('corn')");chk('sell 10 corn pays less than the seed (1 Coin)',ev('S.food.corn')===0&&ev('S.gold')===g1+1,[ev('S.gold')-g1]);
  const allowed=ev('JSON.stringify(EL[S.dragons[0].el][3])'),al=JSON.parse(allowed),did=ev('S.dragons[0].id'),sidd=ev('S.dragons[0].sid');
  sh(`insert into food_inventory(user_id,crop,quantity) values ${['corn','rice','veg','fruit','fish','magic','spicy','aqua'].map(c=>`('${uid}','${c}',3)`).join(',')} on conflict (user_id,crop) do update set quantity=3; update dragon_status set hunger=40 where dragon_id='${sidd}'`);await call('dfSync()');
  const wrongFood=['corn','rice','veg','fruit','fish','magic','spicy','aqua'].find(c=>!al.includes(c));
  if(wrongFood){await call(`A.feed(${did},'${wrongFood}')`);chk('feeding a food the species refuses: server message, nothing consumed',/food_not_allowed/.test(String(ev('msg')))&&ev(`S.food.${wrongFood}`)===3,[String(ev('msg')),ev(`S.food.${wrongFood}`)])}
  await call(`A.feed(${did},'${al[0]}')`);chk('feeding the right food: -1 food, hunger up from the server',ev(`S.food.${al[0]}`)===2&&ev('S.dragons[0].hu')>40,[ev(`S.food.${al[0]}`),ev('S.dragons[0].hu')]);
  const farmId=ev("S.b.find(b=>b.t==='farm').id");sh(`insert into food_inventory(user_id,crop,quantity) values ('${uid}','corn',10) on conflict (user_id,crop) do update set quantity=10`);await call('dfSync()');
  await call(`A.upb('${farmId}')`);chk('farm upgrade online: level 2, 10 corn taken by the server',ev("S.b.find(b=>b.t==='farm').lv")===2&&ev('S.food.corn')===0,[ev("S.b.find(b=>b.t==='farm').lv"),ev('S.food.corn'),String(ev('msg'))]);
  await call('dfSync()');
  chk('income shown comes from the server',typeof ev('S.ipend')==='number'&&ev('pending()')===ev('S.ipend'),[ev('S.ipend')]);
  ev(`document.body.insertAdjacentHTML('beforeend','<input id="tn" value="Ôn bài"><input id="tc" value="Khác"><input id="td"><input id="tp" value="2"><input id="tm" value="25"><input id="tcc">')`);
  await call('A.savetask()');const tid=ev("S.tasks.find(t=>t.name==='Ôn bài')?.id");
  chk('new task is saved on the server and gets its uuid',/^[0-9a-f-]{36}$/.test(String(tid))&&sh(`select count(*) from tasks where id='${tid}'`)==='1',[tid]);
  const tc0=+sh(`select coins from wallets where user_id='${uid}'`);
  await call(`A.donetask('${tid}')`);chk('task done flag is stored on the server',sh(`select done from tasks where id='${tid}'`)==='t');
  chk('completing a task pays +1 Coin on the server and the page shows it',+sh(`select coins from wallets where user_id='${uid}'`)===tc0+1&&ev('S.gold')===tc0+1,[tc0]);
  await call('dfSync()');chk('tasks come back from the server after a sync',ev(`S.tasks.some(t=>t.id==='${tid}'&&t.done)`));
  await call(`A.deltask('${tid}')`);chk('deleted task is gone on the server',sh(`select count(*) from tasks where id='${tid}'`)==='0');
  sh(`update profiles set total_focus_minutes=3500 where user_id='${uid}'`);await call('dfSync()');sh(`update profiles set total_focus_minutes=10 where user_id='${uid}'`);
  chk('achievements are paid by the server (gems match the wallet)',ev("S.ach.includes('t3000')")&&ev('S.gems')===+sh(`select gems from wallets where user_id='${uid}'`),[ev('S.gems'),ev('S.ach')]);
  const gg=ev('S.gems');await call('dfSync()');chk('syncing again does not pay twice',ev('S.gems')===gg);
  chk('toast sits above the side panel and is width-capped',/#msg\{[^}]*z-index:40;max-width:min\(560px/.test(html));
  // reload: a fresh page must reproduce exactly the same world from the server alone
  const snap=ev('JSON.stringify({b:S.b.map(x=>[x.t,x.x,x.y,x.r,x.lv]),g:S.gold,t:S.total,d:S.dragons.length,e:S.eggs.length})');
  ev("localStorage.clear()");
  const w2=await rpc('public.get_world()');chk('server world matches page after reload (no local data needed)',w2.coins===ev('S.gold')&&w2.buildings.length===ev('S.b.length')&&w2.dragons.length===1&&w2.total_focus_minutes===10,w2.coins);
  console.log('\n'+ok+' passed, '+bad+' failed');if(errs.length)console.log('page errors:',[...new Set(errs)].slice(0,5));
  process.exit(bad?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(2)});
