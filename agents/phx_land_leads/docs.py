"""Public recorded-document links per lead -> phx-land-leads/docs.json ({apn: {...}}).

Source: the county's open parcel GIS layer (same one find_leads.py uses; no login, no bot check).
 - plat:  recorded subdivision map (MCR book/page) on the Recorder's site = the recorded survey of the subdivision
 - deed:  last recorded deed
 - assessor / maps: the Assessor's parcel page and parcel map
Soil/geotech reports are NOT on the Assessor or Recorder sites, so none are listed here.
"""
import json, re, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
URL = "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3/query"
REC = "https://recorder.maricopa.gov/recording/"


def load_apns():
    s = (ROOT / "phx-land-leads" / "data.js").read_text()
    return [l["apn"] for l in json.loads(s[s.index("{"):s.rindex("}") + 1])["leads"] if l.get("apn")]


def fetch(apns):
    where = "APN IN (%s)" % ",".join("'%s'" % a for a in apns)
    q = urllib.parse.urlencode(dict(where=where, outFields="APN,MCR_BOOK,MCR_PAGE,MCRNUM,DEED_NUMBER,SUBNAME,BOOK,MAP", returnGeometry="false", f="json"))
    with urllib.request.urlopen(URL + "?" + q, timeout=60) as r:
        return [f["attributes"] for f in json.load(r).get("features", [])]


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
    docs = {}
    for i in range(0, len(apns), 100):
        for a in fetch(apns[i:i + 100]):
            k, v = entry(a)
            docs[k] = v
    if len(docs) < len(apns) * 0.9:
        raise SystemExit(f"only {len(docs)}/{len(apns)} parcels returned; leaving docs.json unchanged")
    (ROOT / "phx-land-leads" / "docs.json").write_text(json.dumps(docs, separators=(",", ":"), sort_keys=True))
    print(f"docs.json: {len(docs)}/{len(apns)} leads, {sum('plat' in v for v in docs.values())} with a recorded plat, {sum('deed' in v for v in docs.values())} with a deed")


if __name__ == "__main__":
    main()
