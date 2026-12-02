"""Writes phx-land-leads/slim.js: an index of the top PREVIEW_N leads (fields the list preview needs, ~5 KB gzipped), so the page can
show the first lead cards before the 8 MB data.js has arrived. data.js is only read, never changed.
Run: python3 make_slim.py   (daily run.sh calls it after verdict.py)"""
import json, re
from pathlib import Path

PREVIEW_N = 60   # the page previews 25; kept small so it never competes with data.js for bandwidth
ROOT = Path(__file__).resolve().parents[2] / "phx-land-leads"


def slim(d):
    rows = []
    for l in d["leads"]:
        if re.search(r"\b(PHOENIX CITY OF|CITY OF PHOENIX)\b", l.get("ownerName") or "", re.I):
            continue   # same filter the page applies
        v, e = l.get("verdict") or {}, l.get("esl") or {}
        rows.append({"apn": l.get("apn"), "address": l.get("address"), "score": l.get("score"), "verdict": v.get("label"),
                     "acres": l.get("landAcres"), "zoning": l.get("currentZoning"), "owner": l.get("ownerName"),
                     "lat": l.get("lat"), "lng": l.get("lng"), "profit": v.get("profit"), "marginPct": v.get("marginPct"),
                     "needsCivil": v.get("needsCivil"), "inEsl": e.get("inEsl")})
    rows.sort(key=lambda r: -(r["score"] or 0))
    rows = rows[:PREVIEW_N]
    return {"updated": d.get("updated"), "lotSplits": d.get("lotSplits"), "underwrittenAt": d.get("underwrittenAt"), "leads": rows}


def main():
    d = json.loads(re.search(r"= (\{.*\});", (ROOT / "data.js").read_text(), re.S).group(1))
    out = slim(d)
    tmp = ROOT / "slim.js.tmp"
    tmp.write_text("window.PHX_SLIM = " + json.dumps(out, separators=(",", ":")) + ";\n")
    tmp.replace(ROOT / "slim.js")
    print("slim.js:", len(out["leads"]), "leads")


if __name__ == "__main__":
    main()
