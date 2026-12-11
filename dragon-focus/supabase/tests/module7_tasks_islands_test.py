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

A = newuser("h1"); B = newuser("h2")
def coins(u): return int(one(f"select coins from wallets where user_id='{u}'"))
def mk(u, n): return one(f"insert into tasks(user_id,name,done,done_at) values ('{u}','task {n}',false,null) returning id").split()[0]
def done(tid): psql(f"update tasks set done=true, done_at=now() where id='{tid}'", role=False)
# ---- task rewards
t1=mk(A,1); e,_=rpc(A,f"public.claim_task_reward('{K()}','{t1}')"); chk("claim before the task is done is rejected", e=="task_not_done", e)
done(t1); c0=coins(A); k=K(); e,r=rpc(A,f"public.claim_task_reward('{k}','{t1}')")
chk("first completion: +1 Coin", e is None and r["rewarded"] and r["coins_awarded"]==1 and coins(A)==c0+1 and r["rewarded_today"]==1, (e,r))
e,r2=rpc(A,f"public.claim_task_reward('{k}','{t1}')"); chk("same key = same result, paid once", r2==r and coins(A)==c0+1)
e,r=rpc(A,f"public.claim_task_reward('{K()}','{t1}')"); chk("same task with a new key: no second reward", e is None and not r["rewarded"] and r["reason"]=="already_rewarded" and coins(A)==c0+1, (e,r))
e,_=rpc(B,f"public.claim_task_reward('{K()}','{t1}')"); chk("other user's task = not_found", e=="not_found", e)
for n in range(2,6):
    t=mk(A,n); done(t); e,r=rpc(A,f"public.claim_task_reward('{K()}','{t}')")
chk("5th task of the day is still paid", r["rewarded"] and r["rewarded_today"]==5 and coins(A)==c0+5, r)
t6=mk(A,6); done(t6); e,r=rpc(A,f"public.claim_task_reward('{K()}','{t6}')")
chk("6th task of the day: completed but no Coin (daily cap 5)", e is None and not r["rewarded"] and r["reason"]=="daily_cap" and coins(A)==c0+5, (e,r))
psql(f"set session_replication_role=replica; update game_transactions set created_at=created_at - interval '1 day' where user_id='{A}' and type='task_reward'", role=False)
e,r=rpc(A,f"public.claim_task_reward('{K()}','{t6}')"); chk("next day the cap resets", e is None and r["rewarded"] and r["rewarded_today"]==1, (e,r))
_,s=rpc(A,"public.task_reward_status()"); chk("status reports today's count and cap", s["rewarded_today"]==1 and s["daily_cap"]==5, s)
chk("client cannot write the wallet", "permission denied" in psql(f"update wallets set coins=999999 where user_id='{A}'", uid=A))
# ---- timezone
e,_=rpc(A,"public.set_timezone('Mars/Base')"); chk("invalid timezone rejected", e=="invalid_timezone", e)
e,r=rpc(A,"public.set_timezone('Asia/Ho_Chi_Minh')"); chk("valid timezone accepted", e is None, (e,r))
e,_=rpc(A,"public.set_timezone('Europe/Paris')"); chk("second change within 24 h rejected", e=="timezone_locked", e)
# ---- new islands
cfg=one("select jsonb_array_length(value) from game_config where key='islands'"); chk("islands config has 8 entries", cfg=="8", cfg)
psql(f"select private.wallet_apply('{B}','coins',1000,'focus_reward','test','h2',null)", role=False)
e,_=rpc(B,f"public.place_building('{K()}','tree',26,1,false)"); chk("Desert Dunes locked at the start", e=="island_locked", e)
psql(f"update profiles set total_focus_minutes=1800 where user_id='{B}'; select private.unlock_islands('{B}')", role=False)
chk("1800 verified minutes unlock Desert Dunes (D) but not Lotus Lake (L)", one(f"select string_agg(island_key,',' order by island_key) from islands where user_id='{B}'")=="D,E,F,M,S,V", one(f"select string_agg(island_key,',' order by island_key) from islands where user_id='{B}'"))
e,r=rpc(B,f"public.place_building('{K()}','tree',26,1,false)"); chk("can build on Desert Dunes after unlocking", e is None, (e,r))
e,_=rpc(B,f"public.place_building('{K()}','tree',25,0,false)"); chk("blocked scenery tile (25,0) rejected", e=="blocked_terrain", e)
e,_=rpc(B,f"public.place_building('{K()}','tree',33,0,false)"); chk("outside every island rejected", e=="outside_island", e)
print(f"\nmodule 7 tasks/islands: {ok} passed, {bad} failed")
raise SystemExit(1 if bad else 0)
