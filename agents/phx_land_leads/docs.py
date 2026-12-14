"""Public recorded-document links per lead -> phx-land-leads/docs.json ({apn: {...}}).

Source: the county's open parcel GIS layer (same one find_leads.py uses; no login, no bot check).
 - plat:  recorded subdivision map (MCR book/page) on the Recorder's site = the recorded survey of the subdivision
 - deed:  last recorded deed
 - assessor / maps: the Assessor's parcel page and parcel map
Soil: USDA NRCS Soil Data Access (public) gives the mapped soil unit at each lot centroid: a screening summary, NOT a geotech report
(those are private and not on county sites).
"""
import json, re, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
URL = "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3/query"
REC = "https://recorder.maricopa.gov/recording/"


def load_apns():
    s = (ROOT / "phx-land-leads" / "data.js").read_text()
    return [l["apn"] for l in json.loads(s[s.index("{"):s.rindex("}") + 1])["leads"] if l.get("apn")]


def fetch(apns):
    where = "APN IN (%s)" % ",".join("'%s'" % a for a in apns)
    q = urllib.parse.urlencode(dict(where=where, outFields="APN,MCR_BOOK,MCR_PAGE,MCRNUM,DEED_NUMBER,SUBNAME,BOOK,MAP,LATITUDE,LONGITUDE", returnGeometry="false", f="json"))
    with urllib.request.urlopen(URL + "?" + q, timeout=60) as r:
        return [f["attributes"] for f in json.load(r).get("features", [])]


SDA = "https://sdmdataaccess.sc.egov.usda.gov/Tabular/post.rest"
SOIL_CACHE = Path(__file__).with_name("soil_cache.json")   # {apn: mukey|null}: centroids don't move, so only new leads are queried
WSS = "https://websoilsurvey.nrcs.usda.gov/app/WebSoilSurvey.aspx"


def sda(q):
    req = urllib.request.Request(SDA, data=json.dumps({"query": q, "format": "JSON"}).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r).get("Table", [])


def mukey_at(lat, lon):
    try:
        rows = sda(f"SELECT DISTINCT mukey FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('POINT({lon:.6f} {lat:.6f})')")
        return rows[0][0] if rows else None
    except Exception:
        return "ERR"   # transient: retried next run


def soil_units(mukeys):
    """mukey -> screening summary from the unit's components and bedrock restrictions."""
    out = {}
    ids = ",".join(f"'{m}'" for m in mukeys)
    comps = sda(f"SELECT m.mukey, m.muname, c.cokey, c.compname, c.comppct_r, c.slope_r, c.hydgrp FROM mapunit m JOIN component c ON c.mukey=m.mukey WHERE m.mukey IN ({ids})")
    res = sda(f"SELECT c.cokey, r.reskind, r.resdept_r FROM component c JOIN corestrictions r ON r.cokey=c.cokey WHERE c.mukey IN ({ids}) AND r.reskind LIKE '%bedrock%'")
    depth = {}
    for cokey, kind, d in res:
        if d is not None:
            depth[cokey] = min(depth.get(cokey, 999), int(d))
    for mukey, name, cokey, comp, pct, slope, hyd in comps:
        u = out.setdefault(mukey, dict(name=name, rockPct=0, bedrockIn=None, hydgrp=None, slopePct=None, major=-1))
        pct = int(pct or 0)
        if "rock outcrop" in (comp or "").lower():
            u["rockPct"] += pct
        if cokey in depth:
            u["bedrockIn"] = min(depth[cokey], u["bedrockIn"] if u["bedrockIn"] is not None else 999)
        if pct > u["major"] and "rock outcrop" not in (comp or "").lower():
            u.update(major=pct, hydgrp=hyd, slopePct=int(float(slope)) if slope not in (None, "") else None)
    for u in out.values():
        u.pop("major")
    return out


def add_soil(rows, docs):
    cache = json.loads(SOIL_CACHE.read_text()) if SOIL_CACHE.exists() else {}
    todo = [(a["APN"], a["LATITUDE"], a["LONGITUDE"]) for a in rows if a.get("LATITUDE") and a.get("LONGITUDE") and cache.get(a["APN"], "ERR") == "ERR"]
    with ThreadPoolExecutor(6) as ex:
        for (apn, _, _), mk in zip(todo, ex.map(lambda t: mukey_at(t[1], t[2]), todo)):
            cache[apn] = mk
    SOIL_CACHE.write_text(json.dumps(cache, separators=(",", ":"), sort_keys=True))
    keys = sorted({m for m in cache.values() if m and m != "ERR"})
    units = {}
    for i in range(0, len(keys), 150):
        units.update(soil_units(keys[i:i + 150]))
    for apn, d in docs.items():
        d["soilMap"] = WSS
        u = units.get(cache.get(apn))
        if u:
            d["soil"] = u


def entry(a):
    apn = a["APN"]
    out = {"assessor": f"https://mcassessor.maricopa.gov/mcs/?q={apn}&mod=pd",
           "maps": f"http://maps.mcassessor.maricopa.gov/?esearch={apn}&slayer=0&exprnum=0"}
    book, page = str(a.get("MCR_BOOK") or "").strip(), str(a.get("MCR_PAGE") or "").strip()
    if book.isdigit() and page.isdigit() and int(book) > 0:
        out["plat"] = f"{REC}map-results.html?book={int(book)}&page={int(page)}"
        out["mcr"] = f"{int(book)}-{int(page)}"
    deed = str(a.get("DEED_NUMBER") or "").strip()
    if re.fullmatch(r"\d{8,}", deed):
        out["deed"] = f"{REC}document-details.html?recordingNumber={deed}&suffix="
    if a.get("SUBNAME"):
        out["subdivision"] = a["SUBNAME"]
    return apn, out


def main():
    apns = load_apns()
    docs, rows = {}, []
    for i in range(0, len(apns), 100):
        for a in fetch(apns[i:i + 100]):
            k, v = entry(a)
            docs[k] = v
            rows.append(a)
    if len(docs) < len(apns) * 0.9:
        raise SystemExit(f"only {len(docs)}/{len(apns)} parcels returned; leaving docs.json unchanged")
    try:
        add_soil(rows, docs)
    except Exception as e:   # soil is a bonus: never lose the plat/deed links over it
        print("soil step failed, continuing without soil:", e)
    (ROOT / "phx-land-leads" / "docs.json").write_text(json.dumps(docs, separators=(",", ":"), sort_keys=True))
    print(f"docs.json: {len(docs)}/{len(apns)} leads, {sum('plat' in v for v in docs.values())} with a recorded plat, {sum('deed' in v for v in docs.values())} with a deed, {sum('soil' in v for v in docs.values())} with soil")


if __name__ == "__main__":
    main()
