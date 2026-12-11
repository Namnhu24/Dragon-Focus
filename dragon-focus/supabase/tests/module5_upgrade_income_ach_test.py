import json, uuid, os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'module4_farm_care_test.py')).read().split("give(U, 5000)")[0])
U = newuser("m5a"); V = newuser("m5b")
give(U, 20000); F = farm(U)
def stock(u, c, n): psql(f"insert into food_inventory(user_id,crop,quantity) values ('{u}','{c}',{n}) on conflict (user_id,crop) do update set quantity={n}", role=False)
def lvl(u): return int(one(f"select level from buildings where id='{farm(u)}'"))
# --- farm upgrade costs Coins and food, atomically
c0 = coins(U); e,_ = r(U, f"public.upgrade_building('{K()}','{F}')")
chk("farm upgrade without food is rejected", e and "insufficient_food" in e and lvl(U) == 1 and coins(U) == c0, (e, lvl(U), coins(U)-c0))
stock(U, "corn", 10); k = K(); e,_ = r(U, f"public.upgrade_building('{k}','{F}')")
chk("level 1 -> 2 takes 10 corn and Coins", e is None and lvl(U) == 2 and food(U, "corn") == 0 and coins(U) < c0, (e, lvl(U), food(U,'corn')))
r(U, f"public.upgrade_building('{k}','{F}')"); chk("replayed upgrade key charges once", lvl(U) == 2 and food(U, "corn") == 0)
for need, crop in ((15, "rice"), (20, "veg"), (20, "fruit")):
    stock(U, crop, need - 1); e,_ = r(U, f"public.upgrade_building('{K()}','{F}')")
    chk(f"{crop}: {need-1} is not enough", e and "insufficient_food" in e, e); stock(U, crop, need)
    e,_ = r(U, f"public.upgrade_building('{K()}','{F}')"); chk(f"{crop}: {need} upgrades the farm", e is None and food(U, crop) == 0, e)
chk("farm reached level 5", lvl(U) == 5)
e,_ = r(U, f"public.upgrade_building('{K()}','{F}')"); chk("level 5 is the maximum", e and "max_level" in e, e)
# --- feed rule: hunger must be below 90
D = dragon(U, "leaf"); stock(U, "corn", 5)
psql(f"update dragon_status set hunger=90 where dragon_id='{D}'", role=False)
e,_ = r(U, f"public.feed_dragon('{K()}','{D}','corn')"); chk("hunger 90 refuses food, nothing consumed", e and "dragon_not_hungry" in e and food(U, "corn") == 5, e)
psql(f"update dragon_status set hunger=89 where dragon_id='{D}'", role=False)
e,_ = r(U, f"public.feed_dragon('{K()}','{D}','corn')"); chk("hunger 89 accepts food", e is None and food(U, "corn") == 4, e)
# --- income preview equals the real claim and does not pay by itself
psql(f"update profiles set last_income_at=now()-interval '3 days' where user_id='{U}'", role=False) if one("select count(*) from information_schema.columns where table_name='profiles' and column_name='last_income_at'") == "1" else None
c0 = coins(U); e,f = r(U, "public.get_farm()"); pend = f["income_pending"]
chk("get_farm shows income_pending and pays nothing", e is None and pend >= 0 and coins(U) == c0, (e, pend))
e,a = r(U, f"public.claim_income('{K()}')"); chk("claim pays exactly the previewed amount", e is None and a["paid"] == pend, (e, a.get("paid"), pend))
# --- achievements
e,a = r(V, "public.claim_achievements()"); chk("new player earns nothing", e is None and a["earned"] == [], (e, a))
psql(f"update profiles set total_focus_minutes=520, streak=7 where user_id='{V}'", role=False); g0 = int(one(f"select gems from wallets where user_id='{V}'"))
e,a = r(V, "public.claim_achievements()"); chk("520 min + streak 7 pays t100, t500, s7 (25 gems)", e is None and sorted(a["earned"]) == ["s7","t100","t500"] and a["gems"] == g0 + 25, (e, a))
e,a = r(V, "public.claim_achievements()"); chk("second claim pays nothing more", e is None and a["earned"] == [] and a["gems"] == g0 + 25, (e, a))
for sp in ("fire","water","leaf","ice","earth"): dragon(V, sp)
psql(f"update dragons set evolution=2 where user_id='{V}' and species='fire'", role=False)
e,a = r(V, "public.claim_achievements()"); chk("5 species and an adult pay d5 + adult", e is None and sorted(a["earned"]) == ["adult","d5"] and a["gems"] == g0 + 50, (e, a))
chk("gems ledger matches wallet", one(f"select (select gems from wallets where user_id='{V}') = (select coalesce(sum(amount),0) from game_transactions where user_id='{V}' and currency='gems')") == "t")
chk("client cannot write achievements", psql(f"insert into achievements(user_id,achievement_key) values ('{V}','x')", V).startswith("ERR"))
print(f"\n{ok} passed, {bad} failed"); import sys; sys.exit(1 if bad else 0)
