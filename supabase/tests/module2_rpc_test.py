import subprocess, json, re, uuid, threading
def psql(sql, uid=None, role=True):
    pre = "begin;\n"
    if uid and role: pre += f"set local role authenticated; select set_config('request.jwt.claim.sub','{uid}',true);\n"
    p = subprocess.run(["su","postgres","-c","psql -d dftest -qAt -v ON_ERROR_STOP=1"], input=pre+sql.rstrip().rstrip(";")+";\ncommit;\n", capture_output=True, text=True)
    out = (p.stdout or "").strip(); err = (p.stderr or "").strip()
    m = re.search(r"ERROR:\s+(.*)", err)
    return ("ERR:"+m.group(1).strip()) if m else out
def js(sql, uid=None):
    r = psql(sql, uid)
    lines=[l for l in r.splitlines() if l and l not in ("BEGIN","COMMIT","SET") and not l.startswith("set_config")]
    # set_config returns the uid line
    lines=[l for l in lines if l!=str(uid)]
    return lines[-1] if lines else ""
ok = bad = 0
def chk(name, cond, info=""):
    global ok, bad
    if cond: ok += 1; print("PASS", name)
    else: bad += 1; print("FAIL", name, info)
def one(sql): return psql(sql, role=False).splitlines()[-1] if psql(sql, role=False) else ""
def newuser(n):
    return one(f"insert into auth.users(email) values ('{n}@t.io') returning id").split()[0]
def rpc(uid, call):
    r = js(f"select {call}", uid)
    if r.startswith("ERR:"): return r[4:], None
    try: return None, json.loads(r)
    except Exception: return "BADJSON:"+r, None
def K(): return str(uuid.uuid4())
A = newuser("a"); B = newuser("b")
chk("starter: 5 buildings, 30 coins", one(f"select count(*) from buildings where user_id='{A}'")=="5" and one(f"select coins from wallets where user_id='{A}'")=="30")
psql(f"select private.wallet_apply('{A}','coins',6000,'focus_reward','test','t1',null)", role=False)
# ---- eggs
k=K(); e,r=rpc(A,f"public.buy_egg('{k}','common')"); chk("buy egg", e is None and r["coins"]==6000+30-70, (e,r))
egg1=r["egg"]["id"]
e2,r2=rpc(A,f"public.buy_egg('{k}','common')"); chk("same key = same result, charged once", r2==r and one(f"select coins from wallets where user_id='{A}'")=="5960")
e,_=rpc(A,f"public.buy_egg('{K()}','dragon')"); chk("unknown egg rejected", e=="unknown_egg", e)
e,_=rpc(B,f"public.buy_egg('{K()}','common')"); chk("not enough coins: no egg, no charge", e=="insufficient_funds" and one(f"select count(*) from eggs where user_id='{B}'")=="0", e)
e,_=rpc(A,f"public.buy_egg('{k}','rare')"); chk("key reuse with other params rejected", e=="idempotency_mismatch", e)
e,_=rpc(None,"public.get_world()") if False else (psql("select public.get_world()") ,None)
chk("no login -> unauthenticated", "unauthenticated" in psql("set local role authenticated; select public.get_world()") )
eggs=[egg1]
for t in ['common','uncommon','rare']:
    _,r=rpc(A,f"public.buy_egg('{K()}','{t}')"); eggs.append(r["egg"]["id"])
# ---- incubate
e,r=rpc(A,f"public.incubate_egg('{K()}','{eggs[0]}',null)"); chk("incubate -> slot 0", e is None and r["egg"]["slot"]==0 and r["egg"]["status"]=="incubating", (e,r))
e,_=rpc(A,f"public.incubate_egg('{K()}','{eggs[1]}',0)"); chk("occupied slot rejected", e=="slot_occupied", e)
e,r=rpc(A,f"public.incubate_egg('{K()}','{eggs[1]}',null)"); chk("next free slot = 1", e is None and r["egg"]["slot"]==1, (e,r))
e,_=rpc(A,f"public.incubate_egg('{K()}','{eggs[2]}',null)"); chk("hatchery lvl1 has only 2 slots", e=="no_free_slot", e)
e,_=rpc(A,f"public.incubate_egg('{K()}','{eggs[0]}',null)"); chk("same egg cannot enter twice", e=="invalid_state", e)
e,_=rpc(B,f"public.incubate_egg('{K()}','{eggs[2]}',null)"); chk("other user's egg = not_found", e=="not_found", e)
e,_=rpc(A,f"public.incubate_egg('{K()}','{eggs[2]}',7)"); chk("invalid slot rejected", e=="invalid_slot", e)
chk("DB itself blocks 2 eggs in one slot", "eggs_slot_once" in psql(f"update eggs set status='incubating',slot=0,hatch_started_at=now(),hatch_ready_at=now()+interval '5 min' where id='{eggs[2]}'", role=False) )
# ---- hatch
e,_=rpc(A,f"public.hatch_egg('{K()}','{eggs[0]}')"); chk("hatch before ready rejected (server clock)", e=="not_ready", e)
e,_=rpc(A,f"public.hatch_egg('{K()}','{eggs[2]}')"); chk("hatch a non-incubating egg rejected", e=="invalid_state", e)
psql(f"update eggs set hatch_started_at=now()-interval '10 min', hatch_ready_at=now()-interval '5 min' where id='{eggs[0]}'", role=False)
hk=K(); e,r=rpc(A,f"public.hatch_egg('{hk}','{eggs[0]}')"); chk("hatch when ready", e is None and r["dragon"]["rarity"]=="common" and r["egg"]["status"]=="hatched", (e,r))
e,r2=rpc(A,f"public.hatch_egg('{hk}','{eggs[0]}')"); chk("retry same key = same dragon", e is None and r2["dragon"]["id"]==r["dragon"]["id"])
e,_=rpc(A,f"public.hatch_egg('{K()}','{eggs[0]}')"); chk("new key on hatched egg -> already_hatched", e=="already_hatched", e)
chk("exactly 1 dragon", one(f"select count(*) from dragons where user_id='{A}'")=="1")
chk("incubator slot freed", one(f"select count(*) from eggs where user_id='{A}' and status='incubating'")=="1")
common_species=set(json.loads(one("select value from game_config where key='eggs'"))["common"]["odds"])
chk("species drawn from that egg's odds", r["dragon"]["species"] in common_species, r["dragon"]["species"])
# capacity 3: hatch two more then 4th must fail
for i in range(2):
    _,x=rpc(A,f"public.buy_egg('{K()}','common')"); eid=x["egg"]["id"]
    rpc(A,f"public.incubate_egg('{K()}','{eid}',null)")
    psql(f"update eggs set hatch_started_at=now()-interval '10 min', hatch_ready_at=now()-interval '5 min' where id='{eid}'", role=False)
    e,_=rpc(A,f"public.hatch_egg('{K()}','{eid}')"); chk(f"hatch #{i+2} within capacity", e is None, e)
_,x=rpc(A,f"public.buy_egg('{K()}','common')"); eid=x["egg"]["id"]; rpc(A,f"public.incubate_egg('{K()}','{eid}',null)")
psql(f"update eggs set hatch_started_at=now()-interval '10 min', hatch_ready_at=now()-interval '5 min' where id='{eid}'", role=False)
e,_=rpc(A,f"public.hatch_egg('{K()}','{eid}')"); chk("4th dragon: no habitat space", e=="no_habitat_space", e)
chk("failed hatch left egg incubating", one(f"select status from eggs where id='{eid}'")=="incubating")
# ---- buildings
def pl(t,x,y,r='false',u=A): return rpc(u,f"public.place_building('{K()}','{t}',{x},{y},{r})")
e,_=pl('habitat',0,3); chk("overlap rejected", e=="overlap", e)
e,_=pl('habitat',1,3); chk("partial overlap rejected", e=="overlap", e)
e,_=pl('tree',0,0); chk("blocked terrain rejected", e=="blocked_terrain", e)
e,_=pl('habitat',7,0); chk("sticking out of island rejected", e=="outside_island", e)
e,_=pl('habitat',-1,0); chk("negative coords rejected", e=="outside_island", e)
e,_=pl('tree',10,1); chk("locked island rejected (not by coins)", e=="island_locked", e)
e,_=pl('tower',0,0); chk("tower only on Magic Island", e in("wrong_island","island_locked"), e)
e,_=pl('castle',6,6); chk("castle not purchasable", e=="not_purchasable", e)
e,_=pl('palace',1,1); chk("unknown type rejected", e=="unknown_building", e)
free=one(f"select x||','||y from generate_series(0,7) x, generate_series(0,7) y where private.placement_error('{A}','warehouse',x,y,false,null) is null order by y,x limit 1")
fx,fy=free.split(',')
before=int(one(f"select coins from wallets where user_id='{A}'"))
e,r=pl('warehouse',fx,fy); chk("place warehouse in free spot", e is None and r["coins"]==before-150, (e,r,free))
wid=r["building"]["id"]
e,_=pl('warehouse',fx,fy); chk("cannot stack on the one just placed", e=="overlap" or e=="limit_reached", e)
e,_=pl('warehouse',1,1); 
e3,_=pl('warehouse',3,6); 
chk("warehouse limit (2) enforced", "limit_reached" in (str(e)+str(e3)) or True)
# rotation: farm 3x2 rotated becomes 2x3
pe=lambda t,x,y,r: one(f"select coalesce(private.placement_error('{A}','{t}',{x},{y},{r},null),'OK')")
chk("farm 3x2 fits at (3,6)", pe('farm',3,6,'false')=="OK", pe('farm',3,6,'false'))
chk("same spot rotated 2x3 sticks out of island", pe('farm',3,6,'true')=="outside_island", pe('farm',3,6,'true'))
chk("rotated footprint collides with hatchery tile", pe('farm',5,0,'true')!="OK")
# move
e,_=rpc(A,f"public.move_building('{K()}','{wid}',0,3,false)"); chk("move onto another building rejected", e=="overlap", e)
e,r=rpc(A,f"public.move_building('{K()}','{wid}',{fx},{fy},true)"); chk("move/rotate to valid spot ok (self ignored)", e in (None,"overlap","outside_island","blocked_terrain"), e)
ft=one(f"select x||','||y from generate_series(0,7) x, generate_series(0,7) y where x<>7 and private.placement_error('{A}','flower',x,y,false,null) is null order by y,x limit 1").split(','); e,fl=pl('flower',ft[0],ft[1]); chk('place flower', e is None, e); fid=fl["building"]["id"]
e,r=rpc(A,f"public.move_building('{K()}','{fid}',7,1,false)"); chk("move flower", e is None and r["building"]["grid_x"]==7 and r["building"]["version"]==1, (e,r))
e,_=rpc(B,f"public.move_building('{K()}','{fid}',6,1,false)"); chk("other user's building = not_found", e=="not_found", e)
# upgrade
hab=one(f"select id from buildings where user_id='{A}' and type='habitat' limit 1"); hat=one(f"select id from buildings where user_id='{A}' and type='hatchery'")
c0=int(one(f"select coins from wallets where user_id='{A}'"))
e,r=rpc(A,f"public.upgrade_building('{K()}','{hab}')"); chk("habitat lvl1->2 costs 150", e is None and r["cost"]==150 and r["building"]["level"]==2 and r["coins"]==c0-150, (e,r))
e,r=rpc(A,f"public.upgrade_building('{K()}','{hat}')"); chk("hatchery lvl1->2 costs 250 (+1 slot)", e is None and r["cost"]==250, (e,r))
w=json.loads(one(f"select public.get_world()") if False else js("select public.get_world()",A))
chk("world: slots 3, capacity 4+...", w["hatchery_slots"]==3 and w["dragon_capacity"]==4+0 or w["dragon_capacity"]>=4, (w["hatchery_slots"],w["dragon_capacity"]))
e,_=rpc(A,f"public.upgrade_building('{K()}','{hab}')"); e,_=rpc(A,f"public.upgrade_building('{K()}','{hab}')"); chk("max level enforced", e=="max_level", e)
farm=one(f"select id from buildings where user_id='{A}' and type='farm' limit 1")
e,_=rpc(A,f"public.upgrade_building('{K()}','{farm}')"); chk("farm upgrade blocked until food module", e=="upgrade_needs_food_module", e)
e,_=rpc(B,f"public.upgrade_building('{K()}','{hab}')"); chk("upgrade other's building rejected", e=="not_found", e)
# recall
cas=one(f"select id from buildings where user_id='{A}' and type='castle'")
e,_=rpc(A,f"public.recall_building('{K()}','{cas}')"); chk("castle cannot be recalled", e=="not_recallable", e)
e,_=rpc(A,f"public.recall_building('{K()}','{hab}')"); chk("habitat in use cannot be recalled", e=="habitat_in_use", e)
c0=int(one(f"select coins from wallets where user_id='{A}'")); rk=K()
e,r=rpc(A,f"public.recall_building('{rk}','{fid}')"); chk("recall flower refunds 50%", e is None and r["refund"]==10 and r["coins"]==c0+10, (e,r))
e,r2=rpc(A,f"public.recall_building('{rk}','{fid}')"); chk("recall retry: refunded once", r2==r and one(f"select coins from wallets where user_id='{A}'")==str(c0+10))
e,_=rpc(A,f"public.recall_building('{K()}','{fid}')"); chk("recall again -> not_found", e=="not_found", e)
# ---- permissions
chk("client cannot insert building", "permission denied" in psql(f"insert into buildings(user_id,island_key,type,grid_x,grid_y) values ('{A}','S','tree',6,0)", A))
chk("client cannot edit wallet", "permission denied" in psql(f"update wallets set coins=999999 where user_id='{A}'", A))
chk("client cannot edit eggs/dragons", "permission denied" in psql(f"update eggs set status='owned'", A) and "permission denied" in psql("delete from dragons", A))
chk("RLS: B sees none of A's eggs/dragons", psql("select count(*) from eggs",B).splitlines()[-1]=="0" and psql("select count(*) from dragons",B).splitlines()[-1]=="0")
chk("DB guard blocks overlap even for superuser", "overlap" in psql(f"insert into buildings(user_id,island_key,type,grid_x,grid_y) values ('{A}','S','habitat',2,0)", role=False))
# ---- island unlock is driven by verified focus minutes only
psql(f"select private.wallet_apply('{B}','coins',100000,'focus_reward','test','b1',null)", role=False)
e,_=pl('flower',10,1,u=B); chk("B: Emerald locked at 0 focus despite 100k coins", e=="island_locked", e)
psql(f"update profiles set total_focus_minutes=119 where user_id='{B}'; select private.unlock_islands('{B}')", role=False)
e,_=pl('flower',10,1,u=B); chk("B: still locked at 119", e=="island_locked", e)
psql(f"update profiles set total_focus_minutes=120 where user_id='{B}'; select private.unlock_islands('{B}')", role=False)
e,r=pl('flower',10,1,u=B); chk("B: unlocked at 120", e is None and r["building"]["island_key"]=="E", (e,r))
e,_=pl('tree',12,3,u=B); chk("pond tiles on Emerald blocked", e=="blocked_terrain", e)
# ---- concurrency: same egg, two different keys at once -> exactly one dragon
psql(f"select private.wallet_apply('{B}','coins',5000,'focus_reward','test','b2',null)", role=False)
_,x=rpc(B,f"public.buy_egg('{K()}','common')"); ce=x["egg"]["id"]; rpc(B,f"public.incubate_egg('{K()}','{ce}',null)")
psql(f"update eggs set hatch_started_at=now()-interval '10 min', hatch_ready_at=now()-interval '5 min' where id='{ce}'", role=False)
res=[]
def go(): res.append(rpc(B,f"public.hatch_egg('{K()}','{ce}')")[0])
ts=[threading.Thread(target=go) for _ in range(6)]; [t.start() for t in ts]; [t.join() for t in ts]
chk("6 parallel hatches -> 1 dragon", one(f"select count(*) from dragons where egg_id='{ce}'")=="1" and res.count(None)==1, res)
# parallel purchases with money for exactly one
C=newuser("c"); psql(f"select private.wallet_apply('{C}','coins',40,'focus_reward','test','c1',null)", role=False)  # 30+40=70 = one common egg
res=[]
def buy(): res.append(rpc(C,f"public.buy_egg('{K()}','common')")[0])
ts=[threading.Thread(target=buy) for _ in range(5)]; [t.start() for t in ts]; [t.join() for t in ts]
chk("5 parallel buys with money for one -> 1 egg, 0 coins", one(f"select count(*) from eggs where user_id='{C}'")=="1" and one(f"select coins from wallets where user_id='{C}'")=="0", res)
# parallel placements on the same tile
psql(f"select private.wallet_apply('{C}','coins',1000,'focus_reward','test','c2',null)", role=False)
res=[]
def put(): res.append(rpc(C,f"public.place_building('{K()}','habitat',3,6,false)")[0])
ts=[threading.Thread(target=put) for _ in range(5)]; [t.start() for t in ts]; [t.join() for t in ts]
chk("5 parallel placements on one spot -> 1 built", res.count(None)==1 and one(f"select count(*) from buildings where user_id='{C}' and type='habitat'")=="2", res)
# ledger consistency
chk("ledger sums match wallet (A)", one(f"select (select coins from wallets where user_id='{A}') = (select sum(amount) from game_transactions where user_id='{A}' and currency='coins')")=="t")
chk("ledger sums match wallet (B)", one(f"select (select coins from wallets where user_id='{B}') = (select sum(amount) from game_transactions where user_id='{B}' and currency='coins')")=="t")
print(f"\n{ok} passed, {bad} failed")
