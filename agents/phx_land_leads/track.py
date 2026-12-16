#!/usr/bin/env python3
"""Daily outcome tracker: snapshot every shown lead, flag ones whose owner/sale date changed
since the last snapshot ("someone got there first"). Backtest source: phx-land-leads/history.jsonl."""
import hashlib
import json, re
from datetime import date
from pathlib import Path

HIST = Path(__file__).resolve().parents[2] / "phx-land-leads" / "history.jsonl"
DATA = HIST.with_name("data.js")


def track():
    d = json.loads(re.search(r"= (\{.*\});", DATA.read_text(), re.S).group(1))
    today = d["updated"]
    rows = [json.loads(x) for x in HIST.read_text().splitlines()] if HIST.exists() else []
    done = {r["apn"] for r in rows if r.get("date") == today and "apn" in r}   # APNs already snapshotted today (a re-run adds only the new ones)
    prev = {r["apn"]: r for r in rows if r.get("score") is not None and "apn" in r}  # each APN's own last snapshot (rows are chronological)
    # Carried-over (stale) leads were not observed today: don't snapshot them, so their last real observation date stays.
    live = [l for l in d["leads"] if not l.get("stale") and l["apn"] not in done]
    snap = [{"date": today, "apn": l["apn"], "score": l["score"], "saleDate": l.get("saleDate"),
             "owner": hashlib.sha1((l.get("ownerName") or "").encode()).hexdigest()[:10] if l.get("ownerName") else None} for l in live]   # hashed: no names in the public repo
    events = [{"date": today, "event": "changed", "apn": s["apn"], "address": l["address"].split("  ")[0],
               "scoreWas": prev[s["apn"]]["score"], "ownerChanged": True}
              for s, l in zip(snap, live) if s["apn"] in prev
              and (s["saleDate"], s["owner"]) != (prev[s["apn"]]["saleDate"], prev[s["apn"]]["owner"])
              and prev[s["apn"]].get("saleDate") is not None]  # old snapshots lacked saleDate -> skip
    with HIST.open("a") as f:
        for r in snap + events:
            f.write(json.dumps(r) + "\n")
    return events


if __name__ == "__main__":
    ev = track()
    print(f"tracked; {len(ev)} leads changed hands since last snapshot")
