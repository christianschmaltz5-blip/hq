#!/usr/bin/env python3
"""Stamp residential leads with the dashboard's underwriting screen.

home_econ and supportable_land mirror the page's homeEcon/supportableLand.
Call underwrite(lead, fetch_comps=False) to recalculate stored data offline.
Build cost (published 2026 builder ranges, not bids) and site work remain placeholders until real bids are available.
"""
import argparse
import hashlib
import json
import math
import re
import statistics
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from comps import MARICOPA_PARCELS, _esri_query, _haversine_mi
from house_comp_policy import HOUSE_COMP_POLICY, eligible_home_sale, filter_stored_house_comps, sold_after_built

def _parse_num(value):
    try:
        number = float(re.sub(r"[$,\s]", "", str(value)))
        return number if math.isfinite(number) else 0
    except (ValueError, TypeError):
        return 0

A = dict(sf=HOUSE_COMP_POLICY["planSf"], hard=(400, 500), luxury_hard=(400, 650, 800), soft=0.20, site=65_000, fin=0.07, sell=0.055, close=0.01, cont=0.15, hold=20_000,
         adu=dict(n=0, sf=800, hard=350, site=15_000, value=0),
         split_cost=25_000, haircut=0.8, min_lot=14_375, usable=0.85, good=0.10, maybe=0.05,
         splits=False)   # ONE house per lot by default; --splits opts in to pricing lot splits (also changes assumptionsVersion)
# Lead score = residual land value vs the land benchmark (0..100) minus OWNER_PENALTY for owners unlikely to sell; owner signals add nothing.
# residualLand / land benchmark -> 0..100, piecewise linear. Anchors are meaningful, not fitted to a mean (748 verdicts: median ratio 0.22, only 8% reach 1.0):
# 1.0 = the deal just works at the 10% target margin (every Good verdict has ratio >= 1.0), so 70; 0.5 = land would have to be half its price, 15; <= 0 = 0.
RATIO_CURVE = ((0, 0), (0.5, 15), (1.0, 70), (1.5, 90), (2.0, 100))   # ratio <= 0 (negative residual) scores 0, >= 2.0 scores 100
OWNER_PENALTY = 25   # points off for owners unlikely to sell (below); LLC/trust/estate owners are NOT penalised
# Conservative whole-word match on ownerName: government, utilities, schools, churches, HOAs/common areas, institutional/REIT owners.
UNLIKELY_SELLER = re.compile(
    r"\b(CITY OF|TOWN OF|COUNTY OF|STATE OF|UNITED STATES|U ?S ?A|GOVERNMENT|DEPT|DEPARTMENT OF|BUREAU|AUTHORITY|"
    r"SCHOOL|UNIFIED|IRRIGATION|FLOOD CONTROL|WATER (?:CO|COMPANY|DISTRICT|USERS)|SALT RIVER PROJECT|ARIZONA PUBLIC SERVICE|SOUTHWEST GAS|ELECTRIC COOP\w*|"
    r"CHURCH|CHURCHES|DIOCESE|PARISH|MINISTRIES|MINISTRY|CONGREGATION|SYNAGOGUE|MOSQUE|LATTER[- ]DAY|"
    r"ASSOC|ASSN|HOUSING ALLIANCE|COUNTRY CLUB|HOMEOWNERS?|HOME OWNERS|PROPERTY OWNERS|COMMUNITY ASSN|COMMUNITY ASSOCIATION|MASTER ASSN|MASTER ASSOCIATION|HOA|COMMON AREAS?|"
    r"REIT|INVITATION HOMES|AMERICAN HOMES 4 RENT|PROGRESS RESIDENTIAL|OPENDOOR|PENSION|INSURANCE|CREDIT UNION)\b")
RECENT_BUYER_PENALTY = 15   # points off when the owner bought under 2 years ago (just bought, likely building); replaces, never stacks on, OWNER_PENALTY
RECENT_SALE_YEARS, RECENT_BUYER_YEARS = 5, 2
AREA_REF_MAX_ACRES = 1.5   # the area-average score benchmark prices at most this many acres
ASSESSED_TO_MARKET = 1.4   # county assessed value understates land: median reliable land-comp value / assessed = 1.40 over 374 leads (2026-11-30)
# ponytail: placeholder extra site/engineering cost per lot by mean slope %, replace with real civil bids; (min slope, $ per lot)
HILLSIDE_SITE = ((25, 150_000), (20, 100_000), (15, 60_000), (10, 25_000))
SLOPE_DIR = Path(__file__).resolve().parents[2] / "phx-land-leads" / "slope"

OVERRIDES = json.loads(Path(__file__).with_name("overrides.json").read_text())
COMP_SOURCE = "Maricopa County Assessor nearby home sales"
FALLBACK_SOURCE = "Maricopa County Assessor stored new-build sales"


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def validate_override(value):
    """A price needs a positive amount, named source, URL and explicit dates."""
    if not isinstance(value, dict):
        raise ValueError("Price override must include its source and dates")
    amount = value.get("landCost")
    if isinstance(amount, bool) or not isinstance(amount, (int, float)) or not math.isfinite(amount) or amount <= 0:
        raise ValueError("Price override landCost must be a positive finite number")
    for field in ("source", "sourceUrl", "observedAt", "priceDate", "priceType"):
        if not isinstance(value.get(field), str) or not value[field].strip():
            raise ValueError(f"Price override requires {field}")
    url = urlsplit(value["sourceUrl"])
    if url.scheme not in ("https", "http") or not url.netloc:
        raise ValueError("Price override sourceUrl must be an HTTP(S) source")
    for field in ("observedAt", "priceDate"):
        try:
            parsed = date.fromisoformat(value[field])
        except ValueError as exc:
            raise ValueError(f"Price override {field} must be YYYY-MM-DD") from exc
        if parsed.isoformat() != value[field]:
            raise ValueError(f"Price override {field} must be YYYY-MM-DD")
    return dict(value)


def stamp_land_override(l, overrides=None):
    """Clear stale numeric overrides and expose any invalid source metadata."""
    entry = (OVERRIDES if overrides is None else overrides).get(l.get("apn"))
    l["landOverride"] = None
    l["landPriceOverride"] = None
    l.pop("landPriceOverrideError", None)
    if entry is not None:
        try:
            l["landPriceOverride"] = validate_override(entry)
            l["landOverride"] = l["landPriceOverride"]["landCost"]
        except ValueError as exc:
            l["landPriceOverrideError"] = str(exc)
    return l["landPriceOverride"]


def _comp_metadata(result=None, retrieved_at=None):
    result = dict(result or {})
    result.setdefault("source", COMP_SOURCE)
    result.setdefault("sourceUrl", MARICOPA_PARCELS)
    result.setdefault("retrievedAt", retrieved_at)
    result.setdefault("fellBack", False)
    result.setdefault("error", None)
    result.setdefault("fallbackReason", None)
    return result


def house_comps(l):
    """Find 5 matching home sales; use 2nd-highest $/sf, retaining failure details."""
    retrieved_at = _now()
    lat, lng, yr = l.get("lat"), l.get("lng"), date.today().year
    if lat is None or lng is None:
        return _comp_metadata({"n": 0, "error": "Parcel coordinates unavailable"}, retrieved_at)
    years = " OR ".join(f"SALE_DATE LIKE '%/{y}'" for y in (yr, yr - 1, yr - 2))
    for miles in (1, 2, 3):
        try:
            r = _esri_query({
                "geometry": json.dumps({"x": lng, "y": lat, "spatialReference": {"wkid": 4326}}), "geometryType": "esriGeometryPoint",
                "inSR": "4326", "distance": miles * 1609.34, "units": "esriSRUnit_Meter", "spatialRel": "esriSpatialRelIntersects",
                "where": f"SALE_PRICE IS NOT NULL AND SALE_PRICE <> '0' AND PUC LIKE '01%' AND ({years})",
                "outFields": "APN,SALE_DATE,SALE_PRICE,LAND_SIZE,LIVING_SPACE,CONST_YEAR,LATITUDE,LONGITUDE,PHYSICAL_ADDRESS", "resultRecordCount": 1000})
        except Exception as exc:
            return _comp_metadata({"n": 0, "error": f"County GIS request failed: {type(exc).__name__}: {exc}", "radiusMi": miles}, retrieved_at)
        if r.get("_failed") or r.get("error"):
            error = r.get("_error") or r.get("error") or "County GIS query failed"
            if isinstance(error, dict):
                error = error.get("message") or str(error)
            print(f"house_comps: county query failed for {l.get('apn')} ({miles} mi); fallback will be marked")
            return _comp_metadata({"n": 0, "error": str(error), "radiusMi": miles}, retrieved_at)
        rows, seen = [], set()
        for feature in r.get("features") or []:
            a = feature.get("attributes") or {}
            if not eligible_home_sale(_parse_num(a.get("LIVING_SPACE")), _parse_num(a.get("SALE_PRICE"))):
                continue
            apn = a.get("APN")
            if apn and (apn == l.get("apn") or apn in seen):
                continue
            try:
                sold = datetime.strptime(a["SALE_DATE"], "%m/%d/%Y").date()
                comp_lat, comp_lng = float(a["LATITUDE"]), float(a["LONGITUDE"])
                if (sold > date.today() or sold.year < yr - 2 or not sold_after_built(a["SALE_DATE"], _parse_num(a.get("CONST_YEAR"))) or not math.isfinite(comp_lat) or not math.isfinite(comp_lng)
                        or not -90 <= comp_lat <= 90 or not -180 <= comp_lng <= 180):
                    continue
            except (ValueError, TypeError, KeyError):
                continue
            if apn:
                seen.add(apn)
            rows.append(a)
        if len(rows) >= 10:
            break
    sub_lot, out = l.get("landSf") or 43560, []
    for a in rows:
        sf, price, lot, built = (_parse_num(a.get(k)) for k in ("LIVING_SPACE", "SALE_PRICE", "LAND_SIZE", "CONST_YEAR"))
        try:
            sold = datetime.strptime(a["SALE_DATE"], "%m/%d/%Y").date()
            d = _haversine_mi(lat, lng, float(a["LATITUDE"]), float(a["LONGITUDE"]))
        except (ValueError, TypeError, KeyError):
            continue
        score = d + abs(math.log((lot or 1) / sub_lot)) * 0.7 + (yr - (built or yr - 40)) / 15 + (date.today() - sold).days / 30.4 / 18
        out.append((score, price, price / sf, (a.get("PHYSICAL_ADDRESS") or "").split("  ")[0].strip(), a["SALE_DATE"], round(sf), a.get("APN"), round(built) if built else None, round(d, 3)))
    out.sort(key=lambda t: t[0])
    out = out[:5]
    return _comp_metadata(filter_stored_house_comps({"radiusMi": miles,
             "comps": [{"address": t[3], "sold": t[4], "price": round(t[1]), "sf": t[5], "apn": t[6], "yearBuilt": t[7], "distanceMi": t[8]} for t in out]}), retrieved_at)


def resolve_house_comps(l, result):
    """Keep lookup errors visible even when the stored new-build model is usable."""
    hc = _comp_metadata(filter_stored_house_comps(result))
    if hc.get("psf"):
        return hc
    fallback = l.get("newBuild") or {}
    if (not fallback.get("psf") or fallback.get("selectionPolicy") != HOUSE_COMP_POLICY["id"]
            or fallback.get("error") or (l.get("newBuildLookup") or {}).get("error")):
        return hc
    reason = hc.get("error") or hc.get("fallbackReason") or "No stored nearby home-sales comps are available"
    return _comp_metadata(filter_stored_house_comps({**fallback,
        "source": fallback.get("source") or FALLBACK_SOURCE,
        "sourceUrl": fallback.get("sourceUrl") or MARICOPA_PARCELS,
        "retrievedAt": fallback.get("retrievedAt"),
        "lookupAttemptedAt": hc.get("retrievedAt"),
        "fellBack": True, "error": hc.get("error"), "fallbackReason": reason}))


def home_econ(x):
    """Pure per-parcel economics, using the same input names as JS homeEcon."""
    k = 1 + (x.get("cont") or 0)
    C = (x["hard"] * x["sf"] * (1 + x["soft"]) + x["site"]) * k
    n, multi = x["n"], x["n"] > 1
    a = x.get("adu") if not multi and x.get("adu") and x["adu"].get("n", 0) > 0 else None
    adu_cost = a["n"] * (a["sf"] * a["hard"] * (1 + x["soft"]) + a["site"]) * k if a else 0
    finished = n * x["psf"] * x["sf"] * (x["haircut"] if multi else 1) + (a["value"] if a else 0)
    cost = (n * C + x["land"] * (1 + (x.get("close") or 0)) + n * (x.get("hold") or 0) + (x.get("demo") or 0) + ((n - 1) * x["splitCost"] if multi else 0) + adu_cost) * (1 + x["fin"])
    profit = finished * (1 - x["sell"]) - cost
    return dict(C=C, finished=finished, cost=cost, profit=profit, aduCost=adu_cost, margin=profit / finished if finished else 0)


def supportable_land(x, target):
    """Signed land budget at target margin; negative means no nonnegative offer works."""
    e = home_econ(x)
    return (e["finished"] * (1 - x["sell"] - target) / (1 + x["fin"]) - x["n"] * e["C"] - x["n"] * (x.get("hold") or 0) - (x.get("demo") or 0) - (max(0, x["n"] - 1) * x["splitCost"]) - e["aduCost"]) / (1 + (x.get("close") or 0))


def max_build(x, target):
    """Highest build $/sf (hard cost) that still leaves `target` margin; home_econ is linear in `hard`. Can be negative: no build cost works."""
    e = home_econ({**x, "hard": 0})
    return (e["profit"] - target * e["finished"]) / (x["n"] * x["sf"] * (1 + x["soft"]) * (1 + (x.get("cont") or 0)) * (1 + x["fin"]))


def usable_share(l):
    """Share of the parcel left after the Scottsdale ESL NAOS estimate (estimate only); 1 when no ESL data. Keep in sync with usableShare() in phx-land-leads.html."""
    e = l.get("esl") or {}
    return min(1, e["usableAcres"] / l["landAcres"]) if e.get("inEsl") and e.get("usableAcres") is not None and l.get("landAcres") else 1


def needs_civil(l):
    """Steep / heavily NAOS-restricted: needs civil/geotech before an offer. Same slope cutoff as terrain_risk and the page's slope flag wording."""
    return slope_pct(l) >= 15 or usable_share(l) < 0.5


def slope_pct(l):
    """Mean slope %: the ESL estimate, else the stored USGS slope file (phx-land-leads/slope/<apn>.json, slope.py)."""
    s = (l.get("esl") or {}).get("slopePct")
    if s is not None:
        return s
    try:
        return json.loads((SLOPE_DIR / f"{l['apn']}.json").read_text()).get("avg") or 0
    except (OSError, KeyError, ValueError):
        return 0


def hillside_site(l):
    """Extra site/engineering $ per lot for slope. NAOS/ESL acreage loss is already in usable_share()."""
    s = slope_pct(l)
    return next((cost for floor, cost in HILLSIDE_SITE if s >= floor), 0)


def split_n(l):
    m = re.match(r"(?:R1|RE)-(\d+)", l.get("currentZoning") or "", re.I)
    # minLotSf: per-jurisdiction min lot stamped by find_leads for non-Phoenix parcels (RU-43, DR-190 ...)
    if re.match(r"(?:PAD|PUD|PCD)", (l.get("currentZoning") or "").strip(), re.I) or (l.get("minLotSf") and l.get("minLotVerified") is False):
        return 1, False   # unsupported zone or guessed min lot: provisional 1 home
    min_lot = l.get("minLotSf") or (int(m.group(1)) * 1000 if m else A["min_lot"])
    if not l.get("minLotSf") and (l.get("area") == "east" or not m): return 1, False   # no known min lot outside Phoenix: never assume a 14,375 sf split
    return max(1, min(4, math.floor((l.get("landSf") or 0) * A["usable"] * usable_share(l) / min_lot))), bool(l.get("minLotSf") or m)


def psf_flag(l):
    """Sale $/sf above this is unverified. Scottsdale custom homes routinely sell above Phoenix's $800/sf."""
    return 1000 if l.get("jurisdiction") == "SCOTTSDALE" else 800


def terrain_risk(l):
    """Risk points from slope_pct (ESL or stored USGS slope, any jurisdiction; no slope = 0). Keep in sync with terrainRisk() in phx-land-leads.html."""
    slope = slope_pct(l)
    return 2 if slope >= 15 else 1 if (slope >= 10 or usable_share(l) < 0.5) else 0


def verdict_label(high_profit, high_margin, low_margin, risk):
    if high_margin >= A["good"] and risk != "High":
        return "Good"
    return "Maybe" if high_profit >= 0 and (high_margin >= A["maybe"] or low_margin >= A["good"]) else "Pass"


def recent_sale(l, today=None):
    """(price, year, age in years) from the lead's own last sale, or None when saleDate/salePrice are missing or malformed."""
    try:
        sold = datetime.strptime(l["saleDate"], "%m/%d/%Y").date()
        price = float(l["salePrice"])
    except (KeyError, TypeError, ValueError):
        return None
    return (price, sold.year, ((today or date.today()) - sold).days / 365.25) if price > 0 else None


def area_land_per_acre(leads):
    """Reliable land $/acre per area ('east' vs everything else = 'phx'). Median, not mean, so a few
    outlier valuations can't drag the basis; areas with <5 samples use the all-lead median."""
    by = {}
    for l in leads:
        v = l.get("valuation") or {}
        if v.get("mostLikelyValue") and not v.get("unreliable") and l.get("landAcres"):
            by.setdefault("east" if l.get("area") == "east" else "phx", []).append(v["mostLikelyValue"] / l["landAcres"])
    every = [x for xs in by.values() for x in xs]
    if not every:
        return {}
    return {a: statistics.median(by[a]) if len(by.get(a, [])) >= 5 else statistics.median(every) for a in ("east", "phx")}


def underwrite(l, *, fetch_comps=True, overrides=None, area_per_acre=None):
    override = stamp_land_override(l, overrides)
    if l.get("landUseClass") != "residential" or re.match(r"(?:C-|CP|PSC|A-|I-|IND)", (l.get("currentZoning") or "").strip(), re.I):
        return None   # commercial zoning conflicts with the county's residential class
    # Offline recalculation preserves stored retrieval dates; unknown dates remain null.
    hc = l["houseComps"] = resolve_house_comps(l, house_comps(l) if fetch_comps else l.get("houseComps"))
    if not hc.get("psf"):
        return None
    v = l.get("valuation") or {}
    land_ok = bool(override or (v.get("mostLikelyValue") and not v.get("unreliable")))
    # No reliable land comp or hand-set price: assessed value is not a price, so never use it as land.
    land = override["landCost"] if override else (v["mostLikelyValue"] if land_ok else 0)
    area_pa = (area_per_acre or {}).get("east" if l.get("area") == "east" else "phx")
    area_ref = round(area_pa * l["landAcres"]) if area_pa and l.get("landAcres") else None   # reference only
    # Land benchmark for the score: hand-set price > reliable land comps > assessed value x ASSESSED_TO_MARKET (a reference, not a price) > area-average (last resort).
    basis = "override" if override else "land comps" if land_ok else None
    if not land and l.get("assessedValue"):
        land, basis = l["assessedValue"] * ASSESSED_TO_MARKET, "assessed"
    per_acre = None
    if not land and area_ref:
        land, basis, per_acre = area_ref, "area-avg", area_pa
    if not land:
        return None
    guess = 2 if per_acre else 0
    # Score benchmark (separate from `land`, which drives the offer/profit math): verified land stays; else the HIGHEST of the vacant parcel's own sale
    # under 5 years old, assessed x ASSESSED_TO_MARKET, and the area average capped at AREA_REF_MAX_ACRES (a lower benchmark would inflate the score).
    sale = recent_sale(l)
    if land_ok:
        bench, bench_src = land, basis
    else:
        # ponytail: the residual prices ONE home, so the area reference covers at most AREA_REF_MAX_ACRES, not all the acres; no cap on assessed/sale figures
        capped = round(area_pa * min(l["landAcres"], AREA_REF_MAX_ACRES)) if area_pa and l.get("landAcres") else None
        opts = ([(sale[0], f"last sale {sale[1]}")] if sale and sale[2] < RECENT_SALE_YEARS and l.get("parcelStatus") == "vacant" else []) \
            + ([(l["assessedValue"] * ASSESSED_TO_MARKET, f"assessed x {ASSESSED_TO_MARKET}")] if l.get("assessedValue") else []) + ([(capped, "area average")] if capped else [])
        bench, bench_src = max(opts)
    recent_buyer = bool(sale and sale[2] < RECENT_BUYER_YEARS)
    hill = hillside_site(l)
    n_split, known = split_n(l) if A["splits"] else (1, False)

    def inputs(n, hard, psf=None):
        return dict(sf=A["sf"], hard=hard, soft=A["soft"], site=A["site"] + hill, fin=A["fin"], sell=A["sell"], close=A["close"], cont=A["cont"], hold=A["hold"],
                    land=land, demo=(l.get("defaultDemoCost") or 0) if l.get("parcelStatus") == "improved" else 0,
                    n=n, psf=hc["psf"] if psf is None else psf, haircut=A["haircut"], splitCost=A["split_cost"], adu=A["adu"] if l.get("currentZoning") else None)

    def run(hard, psf=None):
        return max((dict(n=n, **home_econ(inputs(n, hard, psf))) for n in sorted({1, n_split})), key=lambda result: result["profit"])

    cheap, best = run(A["hard"][0]), run(A["hard"][1])
    fallback = bool(hc.get("fellBack"))
    risk = ((0 if land_ok else 2) + guess + ((hc.get("n") or 0) < (6 if fallback else 4)) + ((hc.get("radiusMi") or 0) >= 3)
            + (2 if l.get("inFloodplain") else 1 if l.get("floodKnown") is not True or l.get("floodZone") == "D" else 0)
            + ((1 if known else 2) if best["n"] > 1 else 0)
            + (2 if hc["psf"] > psf_flag(l) else 0) + terrain_risk(l))   # unverified: sale price above the area's plausible $/sf
    risk = "Low" if risk <= 1 else "Medium" if risk <= 3 else "High"
    label = verdict_label(best["profit"], best["margin"], cheap["margin"], risk)
    if (not l.get("currentZoning") or not land_ok) and label == "Good":
        label = "Maybe"   # zoning unconfirmed or land price unverified: never Good
    median_psf = hc.get("medPsf") or (hc["psf"] if fallback else None)
    stress = None
    stress_flips = False
    if median_psf:
        med_high, med_low = run(A["hard"][1], median_psf), run(A["hard"][0], median_psf)
        med_risk_points = ((0 if land_ok else 2) + guess + ((hc.get("n") or 0) < (6 if fallback else 4)) + ((hc.get("radiusMi") or 0) >= 3)
                           + (2 if l.get("inFloodplain") else 1 if l.get("floodKnown") is not True or l.get("floodZone") == "D" else 0)
                           + ((1 if known else 2) if med_high["n"] > 1 else 0) + (2 if median_psf > psf_flag(l) else 0) + terrain_risk(l))
        med_risk = "Low" if med_risk_points <= 1 else "Medium" if med_risk_points <= 3 else "High"
        med_label = verdict_label(med_high["profit"], med_high["margin"], med_low["margin"], med_risk)
        if (not l.get("currentZoning") or not land_ok) and med_label == "Good":
            med_label = "Maybe"
        med_offer = max(supportable_land(inputs(n, A["hard"][1], median_psf), A["good"]) for n in sorted({1, n_split}))
        stress = dict(residualLand=round(med_offer), residualRatio=round(med_offer / bench, 3), salePsf=median_psf, label=med_label, profit=round(med_high["profit"]), marginPct=round(med_high["margin"]*100, 1), homes=med_high["n"],
                      fragile=med_label != label)
        stress_flips = stress["fragile"]
        if stress_flips:   # median-psf stress flips the verdict: one risk notch up; the label is re-run with it (can drop Good to Maybe); the score is unaffected
            risk = "Medium" if risk == "Low" else "High"
            label = verdict_label(best["profit"], best["margin"], cheap["margin"], risk)
            if (not l.get("currentZoning") or not land_ok) and label == "Good":
                label = "Maybe"
    # Other build-cost scenarios (info only: label and score stay on the A['hard'] screen). One custom home; needPsf = sale $/sf that clears the target margin at this land price.
    luxury = []
    for h in A["luxury_hard"]:
        e = home_econ(inputs(1, h))
        need = -home_econ(inputs(1, h, 0))["profit"] / (A["sf"] * (1 - A["sell"] - A["good"]))
        luxury.append(dict(hardPsf=h, profit=round(e["profit"]), marginPct=round(e["margin"] * 100, 1), needPsf=round(need), maxLand=round(supportable_land(inputs(1, h), A["good"]))))
    m = best["margin"]
    # What the lot can afford: one custom home at the MEDIAN nearby sale (not the 2nd-highest), so it holds up when a bid comes in.
    build_psf = median_psf or hc["psf"]
    afford = inputs(1, A["hard"][1], build_psf)
    offer, offer_n = max(((supportable_land(inputs(n, A["hard"][1]), A["good"]), n)
                         for n in sorted({1, n_split})), key=lambda item: item[0])
    acres, share = l.get("landAcres"), usable_share(l)
    return dict(label=label,
                residualLand=round(offer), residualPerAcre=round(offer / acres) if acres else None,
                residualPerBuildableAcre=round(offer / (acres * share)) if acres and share else None,
                maxBuildPsf=round(max_build(afford, A["good"])), breakEvenBuildPsf=round(max_build(afford, 0)), maxBuildSalePsf=build_psf,
                residualRatio=round(offer / bench, 3), stressFlips=stress_flips, landBenchmark=round(bench), landBenchmarkSource=bench_src, recentBuyer=recent_buyer, landVerified=land_ok,
                landCompMedian=v.get("mostLikelyValue"), assessedRef=l.get("assessedValue"), areaLandRef=area_ref,
                hillsideSitePerLot=hill, slopePct=slope_pct(l) or None,
                usableAcres=round(acres * share, 2) if acres else None,
                strategy=f"{best['n']} homes" if best["n"] > 1 else "1 custom home", land=round(land),
                finished=round(best["finished"]), profit=round(best["profit"]), marginPct=round(m * 100), marginPctAtLow=round(cheap["margin"] * 100),
                profitAtLow=round(cheap["profit"]), usableShare=round(usable_share(l), 3), needsCivil=needs_civil(l),
                landPerBuildableAcre=round(land / (l["landAcres"] * usable_share(l))) if l.get("landAcres") and usable_share(l) < 1 else None, salePsf=hc["psf"], risk=risk, medianStress=stress, luxury=luxury, capacityConfirmed=False,
                supportableOffer=round(offer), offerHomes=offer_n, offerTargetMargin=A["good"], offerHardPsf=A["hard"][1],
                compSource=hc["source"], compSourceUrl=hc["sourceUrl"], compRetrievedAt=hc["retrievedAt"],
                compFellBack=fallback, compError=hc["error"], compFallbackReason=hc["fallbackReason"],
                **(dict(landBasis=basis, preliminary=True, landBasisNote="Land price unverified: no reliable land comps; benchmark is the " + (
                        f"highest of last sale, assessed x 1.4 and area average (max {AREA_REF_MAX_ACRES} ac): {bench_src}" + (f" (${area_pa:,.0f}/acre)" if bench_src == "area average" else " (reference only)")))
                   if not land_ok else {}), **(dict(areaPerAcre=round(per_acre)) if per_acre else {}))


def comps_score(v):
    """0-100 via RATIO_CURVE from the average of the BASE and median-psf-stress residualLand / land benchmark ratios (a lead must work at median prices too). No verdict = neutral 50."""
    if not v or not v.get("label") or v.get("residualRatio") is None:
        return 50
    if v.get("maxBuildPsf") is not None:   # score = share of the screen build cost this lot can afford at the target margin: 100 = works at A["hard"][1], 70 = needs a build 30% cheaper
        return max(0, min(100, 100 * v["maxBuildPsf"] / A["hard"][1]))
    top = RATIO_CURVE[-1][0]   # each ratio is capped at the curve's ceiling first, so one huge base ratio can't average away a failed stress case (21911145: 3.77 and -0.21 scored 96)
    r = min(v["residualRatio"], top)
    stress = (v.get("medianStress") or {}).get("residualRatio")
    if stress is not None:
        r = (r + min(stress, top)) / 2
    for (x0, y0), (x1, y1) in zip(RATIO_CURVE, RATIO_CURVE[1:]):
        if r <= x1:
            return max(0, y0 + (y1 - y0) * (r - x0) / (x1 - x0))
    return 100


def owner_penalized(l):
    """True when ownerName looks like an owner unlikely to sell: government/utility/school/church/HOA/institution or a big builder."""
    from find_leads import BUILDER_OWNER_KEYWORDS   # lazy: find_leads imports this module
    if l.get("ownerUnlikely"):   # owner names are stripped from the public data.js; this flag keeps the penalty
        return True
    name = (l.get("ownerName") or "").upper()
    return bool(UNLIKELY_SELLER.search(name) or any(k in name for k in BUILDER_OWNER_KEYWORDS))


def rescore(l):
    """Score = deal quality only (base-case residual land vs land benchmark), minus OWNER_PENALTY for owners unlikely to sell.
    signalScore (find_leads.score_lead) stays on the lead for display/outreach but adds no points."""
    l.setdefault("signalScore", l.get("score") or 0)
    c = comps_score(l.get("verdict"))
    l["compsScore"] = round(c)
    recent = bool((l.get("verdict") or {}).get("recentBuyer"))
    pen = OWNER_PENALTY if owner_penalized(l) else RECENT_BUYER_PENALTY if recent else 0   # one deduction, never stacked
    l["ownerPenalty"] = -pen
    l["reasons"] = [r for r in l.get("reasons") or [] if not r.startswith(("owner unlikely to sell", "recent buyer"))]
    if pen == OWNER_PENALTY:
        l["reasons"].append(f"owner unlikely to sell (government/utility/school/church/HOA/builder/institution): {l.get('ownerName')} (-{pen} pts)")
    elif pen:
        l["reasons"].append(f"recent buyer: bought {l.get('saleDate')} for ${l.get('salePrice'):,.0f}, likely building (-{pen} pts)")
    l["score"] = max(0, min(100, round(c - pen)))
    l["peakScore"] = max(l["score"], l.get("peakScore") or 0)


def stamp_owner_clusters(leads, metres=250):
    """ownerCluster = {size, rank} on leads sharing ownerName + jurisdiction chained within `metres` of each other (rank 1 = best score); removed otherwise. Scores untouched."""
    for l in leads:
        l.pop("ownerCluster", None)
    groups = {}
    for l in leads:
        if l.get("ownerName") and l.get("lat") is not None and l.get("lng") is not None:
            groups.setdefault((l["ownerName"], l.get("jurisdiction")), []).append(l)
    near = lambda a, b: math.hypot((a["lat"] - b["lat"]) * 111_320, (a["lng"] - b["lng"]) * 111_320 * math.cos(math.radians(a["lat"]))) <= metres   # equirectangular
    for g in groups.values():
        seen = set()
        for i, start in enumerate(g):   # ponytail: O(n^2) per owner group; fine until one owner holds thousands of parcels
            if i in seen:
                continue
            comp, todo = [], [i]
            seen.add(i)
            while todo:
                a = todo.pop()
                comp.append(g[a])
                for j, b in enumerate(g):
                    if j not in seen and near(g[a], b):
                        seen.add(j); todo.append(j)
            if len(comp) > 1:
                for k, l in enumerate(sorted(comp, key=lambda x: -x["score"]), 1):
                    l["ownerCluster"] = {"size": len(comp), "rank": k}


def recalculate_data(data, *, cached=False):
    """Recalculate in place; cached mode never requests replacement county comps."""
    from find_leads import flag_unreliable_valuation   # re-apply the current guard to stored leads, before area medians use them
    for lead in data["leads"]:
        flag_unreliable_valuation(lead)
    areas = area_land_per_acre(data["leads"])
    for lead in data["leads"]:
        lead["verdict"] = underwrite(lead, fetch_comps=not cached, area_per_acre=areas)
        rescore(lead)
    data["leads"].sort(key=lambda l: (not l.get("verdict"), -l["score"], -((l.get("verdict") or {}).get("maxBuildPsf") or 0)))   # no-verdict leads after every scored lead; equal scores (e.g. all 0) rank by affordable build cost
    stamp_owner_clusters(data["leads"])
    data["lotSplits"] = A["splits"]   # the page refuses stored verdicts whose mode differs from its switch
    data["assumptionsVersion"] = hashlib.sha1(json.dumps(A, sort_keys=True).encode()).hexdigest()[:8]   # changes whenever the cost assumptions do
    data["underwrittenAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    counts = {}
    for lead in data["leads"]:
        label = (lead["verdict"] or {}).get("label", "n/a")
        counts[label] = counts.get(label, 0) + 1
    return counts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cached", action="store_true",
                        help="recalculate stored comps offline; preserve retrieval dates and lookup errors")
    parser.add_argument("--dry-run", action="store_true", help="recalculate and print counts, but don't write data.js")
    parser.add_argument("--splits", action="store_true", help="price lot splits too (default: one house per lot)")
    args = parser.parse_args(argv)
    A["splits"] = args.splits
    p = Path(__file__).resolve().parents[2] / "phx-land-leads" / "data.js"
    d = json.loads(re.search(r"= (\{.*\});", p.read_text(), re.S).group(1))
    counts = recalculate_data(d, cached=args.cached)
    if args.dry_run:
        print("dry run, data.js not written:", counts)
        return 0
    tmp = p.with_suffix(".js.tmp")   # write then rename, so a crash can't leave a half-written data.js
    tmp.write_text("window.PHX_LAND_LEADS = " + json.dumps(d, indent=2) + ";\n")
    tmp.replace(p)
    print("verdicts (stored comps; no network):" if args.cached else "verdicts:", counts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
