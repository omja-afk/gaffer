"""Harvest official club-crest and nation-flag image URLs from EA's public ratings API.

The URLs carry a content hash, so they cannot be derived from an id -- they have to be
collected. One pass over the ratings list yields every club and nation EA ships artwork for.
Output: tools/raw/badges.json  {"clubs": {name: url}, "nations": {name: url}}
"""
import json, os, time, urllib.request

OUT = os.path.join(os.path.dirname(__file__), "raw", "badges.json")
API = "https://drop-api.ea.com/rating/ea-sports-fc?locale=en&limit=100&offset={}"
HDRS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}

clubs, nations, leagues = {}, {}, {}
offset, total = 0, None
while total is None or offset < total:
    req = urllib.request.Request(API.format(offset), headers=HDRS)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                data = json.load(r)
            break
        except Exception as e:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    total = data.get("totalItems", 0)
    items = data.get("items", [])
    if not items:
        break
    for it in items:
        t = it.get("team") or {}
        if t.get("label") and t.get("imageUrl"):
            clubs.setdefault(t["label"], t["imageUrl"])
        n = it.get("nationality") or {}
        if n.get("label") and n.get("imageUrl"):
            nations.setdefault(n["label"], n["imageUrl"])
        lg = it.get("leagueName")
        if lg:
            leagues.setdefault(lg, 0)
            leagues[lg] += 1
    offset += 100
    print(f"{offset}/{total}  clubs={len(clubs)} nations={len(nations)}", flush=True)
    time.sleep(0.25)

json.dump({"clubs": clubs, "nations": nations, "leagues": sorted(leagues)},
          open(OUT, "w"), indent=0, ensure_ascii=False)
print("wrote", OUT, len(clubs), "clubs", len(nations), "nations")
