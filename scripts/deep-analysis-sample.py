"""Deterministic UI audit sample from a matched pair of daily exchange files."""
import csv, io, random, sys, zipfile
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv)>1 else "Historical Data")
day = sys.argv[2] if len(sys.argv)>2 else "20261223"
by_id = {}
for venue in ("NSE","BSE"):
    path, = root.glob(f"BhavCopy_{venue}_CM_0_0_0_{day}_F_0000.*")
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            member, = z.namelist()
            data = z.read(member)
    else:
        data = path.read_bytes()
    for row in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
        if row["Src"] != venue or row["TradDt"].replace("-","") != day:
            raise ValueError("Mismatched venue or date")
        if row["FinInstrmTp"]=="STK" and row["ISIN"].startswith("INE"):
            by_id.setdefault(row["ISIN"],{}).setdefault(venue,[]).append(row)
fixed = set("CAMS HDFCBANK OLECTRA ADVANIHOTR WALCHANNAG ARE&M BOMDYEING".split())
ids = sorted(by_id)
random.Random(20261228).shuffle(ids)
used = set()
for group in ["NSE","BSE","DUAL-NSE","DUAL-BSE"]:
    venue = group.split("-")[-1]
    batch = []
    for isin in ids:
        listings = by_id[isin]
        if isin in used or len(listings)!=(2 if "-" in group else 1) or len(listings.get(venue,[]))!=1:
            continue
        if any(r["TckrSymb"] in fixed for rows in listings.values() for r in rows):
            continue
        row = listings[venue][0]
        if venue=="NSE" and row["SctySrs"]!="EQ":
            continue
        if isin[7:9]!="01" or len(row["TckrSymb"])<3 or int(row["TtlTradgVol"])<=0:
            continue
        used.add(isin)
        batch.append(row["TckrSymb"])
        if len(batch)==25:
            break
    print(group,len(batch)," ".join(batch))
