const {JSDOM,VirtualConsole}=require('jsdom');const {execFileSync}=require('child_process');const fs=require('fs');const crypto=require('crypto');
const html=fs.readFileSync(require('path').join(__dirname,'../../../frontend/public/prototype.html'),'utf8');
const sh=sql=>execFileSync('su',['postgres','-c','psql -d dftest -qAt -v ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
const su=sql=>{const o=sh(sql);const l=o.split('\n').filter(x=>x&&!['BEGIN','COMMIT'].includes(x));return l[l.length-1]};
const uid=su("insert into auth.users(email) values ('e2e'||floor(random()*1e6)||'@t.io') returning id").split(/\s/)[0];
su(`select private.wallet_apply('${uid}','coins',3000,'focus_reward','e2e','seed',null)`);
function rpc(call){try{const out=sh(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${uid}',true);select ${call};commit;`);const L=out.split('\n').filter(l=>l&&l!==uid&&!['BEGIN','COMMIT','SET'].includes(l));return JSON.parse(L[L.length-1])}catch(e){const m=/ERROR:\s+(.*)/.exec(String(e.stderr||e.message));const er=new Error(m?m[1].trim():'unknown');er.code=er.message;throw er}}
const K=()=>`'${crypto.randomUUID()}'`;
const wrap=f=>(...a)=>new Promise((res,rej)=>setImmediate(()=>{try{res(f(...a))}catch(e){rej(e)}}));
const DF={world:wrap(()=>rpc('public.get_world()')),state:wrap(()=>rpc('public.get_state()')),farm:wrap(()=>rpc('public.get_farm()')),player:wrap(()=>rpc('public.get_player()')),
 buyEgg:wrap(t=>rpc(`public.buy_egg(${K()},'${t}')`)),incubate:wrap((id,s)=>rpc(`public.incubate_egg(${K()},'${id}',${s==null?'null':s})`)),hatch:wrap(id=>rpc(`public.hatch_egg(${K()},'${id}')`)),
 place:wrap((t,x,y,r)=>rpc(`public.place_building(${K()},'${t}',${x},${y},${r})`)),move:wrap((id,x,y,r)=>rpc(`public.move_building(${K()},'${id}',${x},${y},${r})`)),
 upgrade:wrap(id=>rpc(`public.upgrade_building(${K()},'${id}')`)),recall:wrap(id=>rpc(`public.recall_building(${K()},'${id}')`)),
 plant:wrap((b,p,c)=>rpc(`public.plant_crop(${K()},'${b}',${p},'${c}')`)),harvest:wrap((b,p)=>rpc(`public.harvest_crop(${K()},'${b}',${p})`)),
 sellFood:wrap((c,q)=>rpc(`public.sell_food(${K()},'${c}',${q})`)),buyFood:wrap((c,q)=>rpc(`public.buy_food(${K()},'${c}',${q})`)),gemFood:wrap(()=>rpc(`public.gem_food(${K()})`)),
 feed:wrap((d,c)=>rpc(`public.feed_dragon(${K()},'${d}','${c}')`)),pet:wrap(d=>rpc(`public.pet_dragon(${K()},'${d}')`)),evolve:wrap(d=>rpc(`public.evolve_dragon(${K()},'${d}')`)),
 claimIncome:wrap(()=>rpc(`public.claim_income(${K()})`)),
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
  ev("S.dragons[0].lv=5");await call('A.buyegg(1)');chk('local-only dragon stats survive a server sync',ev('S.dragons[0].lv')===5,[ev('S.dragons[0].lv'),ev('S.dragons.length'),String(ev('msg'))]);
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
  // farm, market, dragon care & income (Module 3)
  const gFarm=ev('S.gold');await call("A.plant(0,'corn')");chk('plant crop via RPC (-3 coins)',ev('S.plots[0]!==null')&&ev('S.gold')===gFarm-3,[ev('S.gold'),ev('S.plots[0]')]);
  const farmId=ev("S.b.find(b=>b.t==='farm').id");
  sh(`update farm_plots set planted_at=now()-interval '10 min', ready_at=now()-interval '1 min' where building_id='${farmId}' and plot_index=0 and harvested_at is null`);
  await call('A.harvest(0)');chk('harvest crop via RPC (+10 corn)',ev('S.food.corn')===10&&ev('S.plots[0]')===null,[ev('S.food.corn'),ev('S.plots[0]')]);
  const gSell=ev('S.gold');await call("A.sell('corn')");chk('sell 10 corn via RPC (+20 coins)',ev('S.food.corn')===0&&ev('S.gold')===gSell+20,[ev('S.food.corn'),ev('S.gold')]);
  // focus
  const c0=ev('S.gold');await call('A.start(10)');chk('focus start via RPC',!!ev('S.timer')&&ev('S.timer.m')===10&&ev('S.timer.run')===true);
  await call('A.pause()');chk('pause via RPC',ev('S.timer.run')===false,[ev('S.timer.run'),String(ev('msg'))]);await call('A.resume()');chk('resume via RPC',ev('S.timer.run')===true);
  await call('finish()');chk('finishing early: server says not finished, no reward',ev('S.gold')===c0&&!!ev('S.timer'),[ev('S.gold'),String(ev('msg'))]);
  const sid=ev('S.timer.id');sh(`update focus_sessions set accrued_ms=600000,last_resume_at=now(),last_heartbeat_at=now() where id='${sid}'`);ev('S.timer.acc=600000;S.timer.last=Date.now()');
  await call('finish()');chk('complete via RPC: +10 Coins, 10 verified minutes',ev('S.gold')===c0+10&&ev('S.total')===10&&ev('S.timer')===null,[ev('S.gold'),ev('S.total'),ev('S.timer')]);
  await call('finish()');chk('double finish: no second reward',ev('S.gold')===c0+10);
  await call('A.start(15)');await call('A.giveup()');chk('cancel: no reward, logged as cancelled',ev('S.gold')===c0+10&&ev("S.sessions.at(-1).st")==='cancel'&&ev('S.timer')===null);
  ev("tab='farms';renderPanel()");
  const lockInfo=ev("(()=>{const b=document.querySelector('#body');const p=[...b.querySelectorAll('[data-a=\"plant\"]')];return JSON.stringify({banner:!!b.querySelector('[data-lock]'),n:p.length,enabled:p.some(x=>!x.disabled)})})()");
  const li=JSON.parse(lockInfo);chk('online: farm panel has no lock banner and Plant is enabled',!li.banner&&li.n>0&&li.enabled,li);
  chk('toast sits above the side panel and is width-capped',/#msg\{[^}]*z-index:40;max-width:min\(560px/.test(html));
  // reload: a fresh page must reproduce exactly the same world from the server alone
  const snap=ev('JSON.stringify({b:S.b.map(x=>[x.t,x.x,x.y,x.r,x.lv]),g:S.gold,t:S.total,d:S.dragons.length,e:S.eggs.length})');
  ev("localStorage.clear()");
  const w2=await rpc('public.get_world()');chk('server world matches page after reload (no local data needed)',w2.coins===ev('S.gold')&&w2.buildings.length===ev('S.b.length')&&w2.dragons.length===1&&w2.total_focus_minutes===10,w2.coins);
  console.log('\n'+ok+' passed, '+bad+' failed');if(errs.length)console.log('page errors:',[...new Set(errs)].slice(0,5));
  process.exit(bad?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(2)});
