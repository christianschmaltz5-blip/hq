#!/usr/bin/env python3
"""Nightly self-check of the land-leads score (the "hand-verify top 10" routine, automated).
Writes phx-land-leads/audit.md; prints a one-line verdict (summarize.py shows it). Exit 0 always."""
import json, re, statistics
from datetime import date, datetime
from pathlib import Path

from verdict import A   # cost assumptions only; the formula below stays independent

HQ = Path(__file__).resolve().parents[2]
d = json.loads(re.search(r"window.PHX_LAND_LEADS = (\{.*\});", (HQ / "phx-land-leads/data.js").read_text(), re.S).group(1))
leads = [l for l in d["leads"] if l.get("verdict") and not l.get("stale")]
top = sorted(leads, key=lambda l: -l["score"])[:10]
short = lambda l: l["address"].split("  ")[0].title()

def yrs(s):
    try: return (date.today() - datetime.strptime(s, "%m/%d/%Y").date()).days / 365
    except Exception: return None

def residual(v):  # independent recompute of residual land from the documented formula
    C = (A["hard"][1] * 3800 * 1.20 + 65000 + (v.get("hillsideSitePerLot") or 0)) * 1.15
    return (v["salePsf"] * 3800 * (1 - A["sell"] - .10) / 1.07 - C - 20000) / 1.01

rows, problems = [], 0
owners = {}
for l in top: owners.setdefault(l.get("ownerName"), []).append(short(l))
for l in top:
    v, flags = l["verdict"], []
    if v.get("salePsf") and abs(residual(v) - v["residualLand"]) > 1500: flags.append("MATH MISMATCH")
    if not l.get("zoningKnown"): flags.append("zoning unknown")
    elif not l.get("byRightUnits") and not str(v.get("strategy","")).startswith("1 "): flags.append("0 by-right units")
    if v.get("landBenchmarkSource") != "land comps": flags.append(f"benchmark guessed ({v.get('landBenchmarkSource')})")
    y = yrs(l.get("saleDate"))
    if y is not None and y < 2: flags.append(f"bought {l['saleDate']}")
    if v.get("risk") == "High": flags.append("High risk")
    if l.get("inFloodplain"): flags.append("floodplain")
    if len(owners[l.get("ownerName")]) > 1: flags.append("same owner as another top-10 lot")
    problems += any(f in ("MATH MISMATCH",) for f in flags)
    rows.append(f"| {l['score']} | {short(l)} | {v['label']} | {v.get('risk')} | {', '.join(flags) or 'clean'} |")

# calibrate the 1.4 assessed->market factor: vacant leads sold in last 3y, sale price / assessed
ratios = [l["salePrice"] / l["assessedValue"] for l in leads
          if l.get("parcelStatus") == "vacant" and l.get("salePrice") and l.get("assessedValue")
          and (yrs(l.get("saleDate")) or 99) < 3]
med = statistics.median(ratios) if len(ratios) >= 10 else None
drift = med and abs(med / 1.4 - 1) > .15

clean = sum(r.endswith("clean |") for r in rows)
out = ["# Land-leads nightly audit", f"{date.today()} - {len(leads)} leads, top 10 below", "",
       "| Score | Lot | Label | Risk | Flags |", "|---|---|---|---|---|", *rows, "",
       f"Assessed-to-market factor: using 1.4; recent vacant sales imply "
       + (f"{med:.2f} (n={len(ratios)}){' - DRIFT, revisit ASSESSED_TO_MARKET' if drift else ' - ok'}" if med else "n/a (too few sales)")]
(HQ / "phx-land-leads/audit.md").write_text("\n".join(out) + "\n")
print(f"Audit: {clean}/10 top leads clean, {problems} math errors" + (f", 1.4 factor drifting to {med:.2f}" if drift else ""))
