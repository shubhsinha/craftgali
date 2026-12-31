"""Builds src/data/pincodes.json: one centroid per Indian pincode.

Source: GeoNames postal codes for India, https://download.geonames.org/export/zip/IN.zip
(CC BY 4.0 - credit www.geonames.org on the site; the web footer does).

    python3 -I scripts/build-pincodes.py IN.txt src/data/pincodes.json

Output: {"411045": [lat, lng, area, district], ...}. A pincode's point is the
median of its post offices' coordinates; the office nearest it names the area.
Positions are approximate (GeoNames estimates many of them).
"""
import csv, json, statistics, sys, collections
src, out = sys.argv[1], sys.argv[2]
rows = collections.defaultdict(list)
with open(src, encoding="utf-8") as f:
    for r in csv.reader(f, delimiter="\t"):
        code, place, district = r[1], r[2], r[5]
        if not (len(code) == 6 and code.isdigit()) or not r[9] or not r[10]:
            continue
        rows[code].append((float(r[9]), float(r[10]), place, district))
table = {}
for code, items in sorted(rows.items()):
    lat = round(statistics.median(i[0] for i in items), 4)
    lng = round(statistics.median(i[1] for i in items), 4)
    if not (6 <= lat <= 37.5 and 68 <= lng <= 97.5):
        continue
    # the office nearest the median names the area
    near = min(items, key=lambda i: (i[0]-lat)**2 + (i[1]-lng)**2)
    table[code] = [lat, lng, near[2].strip(), near[3].strip()]
json.dump(table, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
print(len(table), "pincodes")
for c in ["400050", "110001", "560001", "411045", "700001"]:
    print(c, table.get(c))
