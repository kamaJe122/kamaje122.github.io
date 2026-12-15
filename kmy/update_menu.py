#!/usr/bin/env python3
"""從肚肚 dudoo 線上點餐抓金茂宜咖啡（蘆洲店）最新菜單，整理成 kmy/menu.json。

只保留「目前開放」的餐點：停售（disabled）、售完、僅限 POS、非販售的品項與選項都會被排除。
菜單內容沒變時不會改寫檔案，GitHub Actions 就不會產生多餘的 commit。
"""
import datetime
import http.cookiejar
import json
import os
import re
import sys
import urllib.parse
import urllib.request

STORE_ID = "8a67694587ee49ba93b9a9c5c638e024"
TABLE_ID = "00012508-e000d2d3-90f1-4e61-b340-1329739ed888"
BASE = "https://store.dudooeat.com"
PAGE_URL = f"{BASE}/orderv2/menu/{STORE_ID}?tableID={TABLE_ID}"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "menu.json")
UA = "Mozilla/5.0 (menu-sync)"


def fetch_raw():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    opener.addheaders = [("User-Agent", UA)]
    html = opener.open(PAGE_URL, timeout=60).read().decode("utf-8", "replace")
    m = re.search(r'name="csrf-token" content="([^"]+)"', html)
    if not m:
        raise RuntimeError("找不到 csrf-token，肚肚頁面可能改版了")
    body = urllib.parse.urlencode({
        "storeID": STORE_ID, "meal_time_id": "", "platform": "web",
        "menuType": "kiosk", "orderType": "onsite", "lang": "zh-TW",
    }).encode()
    req = urllib.request.Request(f"{BASE}/order/getMenu", data=body, headers={
        "X-CSRF-TOKEN": m.group(1), "X-Requested-With": "XMLHttpRequest",
        "Referer": PAGE_URL, "User-Agent": UA,
    })
    return json.loads(opener.open(req, timeout=60).read().decode("utf-8"))


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return 0


def on(x):
    """品項 / 分類是否開放販售。"""
    return (not x.get("disabled") and not x.get("stock_disabled")
            and str(x.get("deleted", "0")) == "0" and str(x.get("pos_only", "0")) == "0"
            and str(x.get("non_sale", "0")) == "0")


def build(d):
    price_of = {}
    for p in sorted(d["price"], key=lambda p: p.get("sort_index", 0)):
        if p.get("disabled") or str(p.get("deleted", "0")) != "0":
            continue
        price_of.setdefault(p["item_id"], num(p["price"]))

    labels_by_group = {}
    for lb in sorted(d["label"], key=lambda x: num(x["sort_index"])):
        if lb.get("disabled") or str(lb.get("pos_only", "0")) != "0":
            continue
        labels_by_group.setdefault(lb["item_label_group_id"], []).append([lb["text"], num(lb["price"])])

    opts_by_item = {}
    for g in sorted(d["label_group"], key=lambda x: num(x["sort_index"])):
        if str(g.get("pos_only", "0")) != "0" or str(g.get("non_sale", "0")) != "0":
            continue
        choices = labels_by_group.get(g["item_label_group_id"])
        if not choices:
            continue
        multi = str(g["options"]) == "1"
        opts_by_item.setdefault(g["item_id"], []).append({
            "n": g["name"],
            "req": str(g["required"]) == "1",
            "multi": multi,
            "max": num(g["max"]) if multi else 1,
            "c": choices,
        })

    raw_items = {i["item_id"]: i for i in d["item"]}
    live = {k for k, i in raw_items.items() if on(i)}
    photos = d.get("item_photo") or {}

    set_prices = {}
    for sp in d["set_item_price"]:
        if not sp.get("disabled"):
            set_prices.setdefault(sp["set_item_id"], num(sp["price"]))

    sets = {}
    for sc in sorted(d["set_category"], key=lambda x: x["sort_index"]):
        choices = []
        for si in sorted((s for s in d["set_item"] if s["set_category_id"] == sc["set_category_id"]),
                         key=lambda s: s["sort_index"]):
            iid = str(si["item_id"])
            if iid in live and si["set_item_id"] in set_prices:
                choices.append([iid, set_prices[si["set_item_id"]]])
        if choices:
            sets.setdefault(str(sc["item_id"]), []).append({
                "n": sc["category_name"], "num": max(1, num(sc["num"])), "c": choices,
            })

    items = {}
    for iid in live:
        i = raw_items[iid]
        it = {
            "n": i["item_name"].strip(),
            "p": price_of.get(iid, num(i.get("starting_price"))),
        }
        if (i.get("intro") or "").strip():
            it["d"] = i["intro"].strip()
        if photos.get(iid):
            it["img"] = photos[iid]
        if opts_by_item.get(iid):
            it["o"] = opts_by_item[iid]
        if str(i["is_set"]) == "1":
            if iid not in sets:
                continue  # 套餐沒有任何可選內容 → 視同未開放
            it["p"] = num(i.get("starting_price"))
            it["set"] = sets[iid]
        items[iid] = it

    cats = []
    for c in sorted(d["category"], key=lambda c: num(c["sort_index"])):
        if str(c.get("deleted", "0")) != "0" or str(c.get("pos_only", "0")) != "0":
            continue
        ids = [i["item_id"] for i in sorted(d["item"], key=lambda i: num(i["sort_index"]))
               if i["category_id"] == c["category_id"] and i["item_id"] in items]
        if ids:
            cats.append({"id": c["category_id"], "n": c["category_name"], "items": ids})

    # 只保留分類裡或套餐裡用得到的品項，檔案小一點
    used = {x for c in cats for x in c["items"]}
    for x in list(used):
        for g in items[x].get("set", []):
            used.update(cid for cid, _ in g["c"])
    items = {k: v for k, v in items.items() if k in used}

    hours = {str(t["day"] % 7): [t["startTime"][:5], t["endTime"][:5]] for t in d.get("store_time", [])}
    return {
        "store": d.get("name", "金茂宜咖啡"),
        "source": PAGE_URL,
        "fee": num((d.get("config") or {}).get("charge_fee_rate")),
        "hours": hours,
        "cats": cats,
        "items": items,
    }


def main():
    data = build(fetch_raw())
    if not data["cats"]:
        sys.exit("抓到的菜單是空的，保留舊檔不覆蓋")
    old = None
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
        old.pop("updated", None)
    if old == data:
        print("菜單沒有變動")
        return
    tw = datetime.timezone(datetime.timedelta(hours=8))
    data = {"updated": datetime.datetime.now(tw).strftime("%Y-%m-%d %H:%M"), **data}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    n = sum(len(c["items"]) for c in data["cats"])
    print(f"已更新：{len(data['cats'])} 個分類、{n} 項餐點")


if __name__ == "__main__":
    main()
