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

A = newuser("g1"); B = newuser("g2"); C = newuser("g3")
def coins(u): return int(one(f"select coins from wallets where user_id='{u}'"))
# ---- (1) heartbeat cap
_,r=rpc(A,f"public.focus_start('{K()}',1,null)"); sid=r["id"]
psql(f"update focus_sessions set started_at=now()-interval '61 s', last_resume_at=now()-interval '61 s', last_heartbeat_at=now()-interval '10 s' where id='{sid}'", role=False)
e,r=rpc(A,f"public.focus_complete('{K()}','{sid}')"); chk("complete 10 s after the last heartbeat is accepted", e is None and r["credited_minutes"]==1, (e,r))
_,r=rpc(A,f"public.focus_start('{K()}',1,null)"); sid2=r["id"]
psql(f"update focus_sessions set started_at=now()-interval '30 s', last_resume_at=now()-interval '30 s', last_heartbeat_at=now()-interval '10 s' where id='{sid2}'", role=False)
e,r=rpc(A,f"public.focus_pause('{K()}','{sid2}')"); chk("pause keeps time up to now (>= 29 s, not 20 s)", e is None and r["elapsed_ms"]>=29000, (e,r))
e,_=rpc(A,f"public.focus_complete('{K()}','{sid2}')"); chk("early complete is still rejected", e=="not_finished", e)
# A device that vanished: 4-minute plan, resumed 5 min ago, last heartbeat 3 min ago. Only the 2 minutes up to the last heartbeat
# are verified, so Complete must be refused. (The old version of this check used a 1-minute plan, which 2 verified minutes legitimately satisfy.)
rpc(A,f"public.focus_cancel('{K()}','{sid2}')")
_,r=rpc(A,f"public.focus_start('{K()}',4,null)"); sid3=r["id"]
psql(f"update focus_sessions set state='running', last_resume_at=now()-interval '5 min', last_heartbeat_at=now()-interval '3 min', accrued_ms=0, pause_reason=null where id='{sid3}'", role=False)
e,_=rpc(A,f"public.focus_complete('{K()}','{sid3}')"); chk("stale device (no heartbeat for 3 min) cannot complete a longer session", e=="not_finished", e)
rpc(A,"public.get_state()")   # a refused Complete rolls back its own settle step; the next read settles and saves it
st=one(f"select state||'|'||accrued_ms from focus_sessions where id='{sid3}'").split('|')
chk("the stale session was frozen at the last heartbeat (about 2 min verified, not 5)", st[0]=="paused" and 115000<=int(st[1])<=125000, st)
# worse case: a 10-minute plan abandoned 9 minutes ago must not pay out on a late Complete
rpc(A,f"public.focus_cancel('{K()}','{sid3}')")
_,r=rpc(A,f"public.focus_start('{K()}',10,null)"); sid4=r["id"]
psql(f"update focus_sessions set state='running', last_resume_at=now()-interval '10 min', last_heartbeat_at=now()-interval '9 min', accrued_ms=0 where id='{sid4}'", role=False)
c0=coins(A); e,_=rpc(A,f"public.focus_complete('{K()}','{sid4}')"); chk("abandoned 10-minute session: Complete refused and no Coins paid", e=="not_finished" and coins(A)==c0, (e,coins(A)-c0))
rpc(A,f"public.focus_cancel('{K()}','{sid4}')")
# ---- (2) legacy import
H="0123456789abcdef0123"
c0=coins(B); e,r=rpc(B,f"public.import_legacy_state('v1','{H}',1000000000,5000)")
chk("legacy: 1 billion claimed -> 500 granted, flagged capped", e is None and r["legacy_coins"]==500 and r["claimed_coins"]==1000000000 and r["capped"], (e,r))
chk("legacy: wallet = starter + 500", coins(B)==c0+500, coins(B))
chk("legacy: ledger row is flagged is_legacy", one(f"select count(*) from game_transactions where user_id='{B}' and type='legacy_import' and is_legacy")=="1")
e,_=rpc(B,f"public.import_legacy_state('v1','{H}',100,10)"); chk("legacy: second import rejected", e=="legacy_already_imported", e)
psql(f"select private.wallet_apply('{C}','coins',300,'focus_reward','test','g3',null)", role=False)
c1=coins(C); e,r=rpc(C,f"public.import_legacy_state('v1','{H}',100,10)")
chk("legacy: small claim is ADDED (earned Coins are kept)", e is None and coins(C)==c1+100 and not r["capped"], (e,r,coins(C)))
e,_=rpc(A,"public.import_legacy_state('','',5,5)"); chk("legacy: empty payload rejected", e=="invalid_legacy_payload", e)
print(f"\nmodule 6 fixes: {ok} passed, {bad} failed")
raise SystemExit(1 if bad else 0)
