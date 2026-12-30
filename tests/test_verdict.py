"""Offline underwriting and GIS failure tests: python3 -m unittest discover -s tests."""
import json
from datetime import date
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agents" / "phx_land_leads"))
import comps
import offer
import verdict
from house_comp_policy import HOUSE_COMP_POLICY

FIXTURES = json.loads((Path(__file__).with_name("underwriting-fixtures.json")).read_text())["cases"]
CLOUD_OVERRIDE = verdict.OVERRIDES["20338004C"]


OLD_COSTS = dict(hard=(275, 325), sell=0.03)   # the hand-checked cases below were worked out at these; the live defaults are pinned in test_default_build_and_selling_costs


def lead():
    return dict(apn="20338004C", landUseClass="residential", currentZoning="R1-10", landSf=145627,
                parcelStatus="improved", defaultDemoCost=45000, floodKnown=True,
                valuation={"mostLikelyValue": 900000}, assessedValue=168400,
                lat=33.8, lng=-112.1,
                houseComps={"psf": 600, "n": 5, "radiusMi": 1, "retrievedAt": "2026-10-17T12:00:00Z",
                            "selectionPolicy": HOUSE_COMP_POLICY["id"]},
                newBuild={"psf": 450, "n": 12, "radiusMi": 1, "selectionPolicy": HOUSE_COMP_POLICY["id"]})


class EconomicsTests(unittest.TestCase):
    def test_shared_numeric_fixtures(self):
        for case in FIXTURES:
            with self.subTest(case=case["name"]):
                actual = verdict.home_econ(case["input"])
                actual["maxLand"] = verdict.supportable_land(case["input"], case["target"])
                for key, expected in case["expected"].items():
                    self.assertAlmostEqual(actual[key], expected, delta=1e-6, msg=key)
                # The signed land budget must reproduce the requested margin.
                at_offer = verdict.home_econ({**case["input"], "land": actual["maxLand"]})
                self.assertAlmostEqual(at_offer["margin"], case["target"], places=10)

    def test_screen_costs_hand_checked(self):
        x = dict(sf=3800, hard=325, soft=0.08, site=65000, cont=0.10, close=0.01, hold=20000, fin=0.07, sell=0.03,
                 land=500000, n=1, psf=600, haircut=0.8, splitCost=0)
        e = verdict.home_econ(x)
        self.assertAlmostEqual(e["cost"], 2208137.6, places=4)   # (1,538,680 + 505,000 + 20,000) x 1.07
        self.assertAlmostEqual(e["profit"], 3462.4, places=4)
        at_offer = verdict.home_econ({**x, "land": verdict.supportable_land(x, 0.1)})
        self.assertAlmostEqual(at_offer["margin"], 0.1, places=10)

    def test_maybe_requires_high_cost_break_even(self):
        self.assertEqual(verdict.verdict_label(-1, -0.00001, 0.20, "Low"), "Pass")
        self.assertEqual(verdict.verdict_label(0, 0, 0.10, "Low"), "Maybe")
        self.assertEqual(verdict.verdict_label(1, 0.05, 0.01, "High"), "Maybe")
        self.assertEqual(verdict.verdict_label(1, 0.049, 0.099, "Low"), "Pass")
        self.assertEqual(verdict.verdict_label(100, 0.10, 0.20, "Medium"), "Good")

    def test_underwrite_matches_split_fixture_and_signed_offer(self):
        parcel = lead()
        with patch.object(verdict, "_esri_query") as network, patch.dict(verdict.A, **OLD_COSTS, soft=0.08, close=0, cont=0, hold=0, site=10_000, splits=True):   # the fixture predates the screen costs
            result = verdict.underwrite(parcel, fetch_comps=False)
        network.assert_not_called()
        self.assertEqual(result["strategy"], "4 homes")
        self.assertEqual(result["profit"], 624806)
        self.assertEqual(result["finished"], 7296000)
        # At the 80% split factor 4 homes still earn the most profit, but the max offer favors 1 home
        # (1-home offer 465,032 vs 4-home offer 437,062; hand-checked from the 600 $/sf fixture).
        self.assertEqual(result["supportableOffer"], 465032)
        self.assertEqual(result["offerHomes"], 1)
        self.assertEqual(result["land"], 535000)
        self.assertEqual(parcel["landPriceOverride"]["priceType"], "recorded historical sale")

    def test_screen_costs_flip_the_thin_deal(self):
        # Same parcel with closing, 10% contingency, $20k hold and $65k site work: -$34,362 build/land loss plus 45k demo x 1.07.
        with patch.object(verdict, "_esri_query"), patch.dict(verdict.A, **OLD_COSTS, soft=0.08, cont=0.10):   # fixture hand-checked at the old 8% soft / 10% contingency
            result = verdict.underwrite(lead(), fetch_comps=False)
        self.assertEqual((result["strategy"], result["label"], result["profit"]), ("1 custom home", "Pass", -82512))

    def test_luxury_scenarios_hand_checked(self):
        # $650/sf: (650*3800*1.2 + 65000)*1.15 + 20000 = 3,503,350 before land; needPsf clears a 10% margin after 5.5% selling and 7% financing.
        with patch.object(verdict, "_esri_query"):
            l = verdict.underwrite(lead(), fetch_comps=False)
        s = {x["hardPsf"]: x for x in l["luxury"]}
        self.assertEqual(list(s), [400, 650, 800])
        self.assertGreater(s[400]["profit"], s[650]["profit"])
        self.assertGreater(s[650]["profit"], s[800]["profit"])
        cost = ((650 * 3800 * 1.2 + 65_000 + l["hillsideSitePerLot"]) * 1.15 + l["land"] * 1.01 + 20_000 + 45_000) * 1.07   # + the fixture parcel's 45k demolition
        self.assertAlmostEqual(s[650]["needPsf"], cost / (3800 * (1 - .055 - .10)), delta=2)

    def test_max_build_is_the_exact_cost_limit(self):
        with patch.object(verdict, "_esri_query"):
            l = lead(); l.update(parcelStatus="vacant"); v = verdict.underwrite(l, fetch_comps=False)
        x = dict(sf=3800, soft=.2, site=65000 + v["hillsideSitePerLot"], cont=.15, close=.01, hold=20000, fin=.07, sell=.055, land=v["land"], n=1, psf=v["maxBuildSalePsf"], haircut=.8, splitCost=0)
        self.assertAlmostEqual(verdict.home_econ({**x, "hard": verdict.max_build(x, .10)})["margin"], .10, places=9)
        self.assertAlmostEqual(verdict.home_econ({**x, "hard": verdict.max_build(x, 0)})["profit"], 0, places=4)
        self.assertEqual(v["maxBuildPsf"], round(verdict.max_build(x, .10)))
        self.assertEqual(verdict.comps_score({**v, "maxBuildPsf": 350}), 70)   # 350 / 500
        self.assertEqual(verdict.comps_score({**v, "maxBuildPsf": -20}), 0)
        self.assertEqual(verdict.comps_score({**v, "maxBuildPsf": 700}), 100)

    def test_default_build_and_selling_costs(self):
        self.assertEqual((verdict.A["hard"], verdict.A["sell"]), ((400, 500), 0.055))
        page = (Path(__file__).resolve().parents[1] / "phx-land-leads.html").read_text()   # the page must use the same numbers
        self.assertIn("SCREEN_BUILD = 500, SCREEN_BUILD_LOW = 400, SCREEN_SELL = 0.055", page)
        self.assertIn('id="hcHard" type="number" value="500"', page)
        self.assertIn('id="hcSell" type="number" value="5.5"', page)
        # 8540 E Double Eagle at its $804/sf median: 3,055,200 x .945 - ((500 x 3,800 x 1.2 + 90,000) x 1.15 + 399,863 x 1.01 + 20,000) x 1.07
        e = verdict.home_econ(dict(sf=3800, hard=500, soft=.2, site=90000, cont=.15, close=.01, hold=20000, fin=.07, sell=.055, land=399863, n=1, psf=804, haircut=.8, splitCost=0))
        self.assertAlmostEqual(e["profit"], 2887164 - 3369804, delta=100)

    def test_default_soft_and_contingency_are_luxury(self):
        self.assertEqual((verdict.A["soft"], verdict.A["cont"]), (0.20, 0.15))

    def test_terrain_risk_points_from_slope(self):
        self.assertEqual([verdict.terrain_risk({"esl": {"slopePct": x}}) for x in (None, 9.9, 10, 14.9, 15, 24.3)], [0, 0, 1, 1, 2, 2])
        self.assertEqual(verdict.terrain_risk({}), 0)   # no ESL data (non-Scottsdale): no penalty
        with patch.object(verdict, "_esri_query"):
            flat, steep = lead(), lead()
        steep["esl"] = {"slopePct": 24.3}
        with patch.object(verdict, "_esri_query"):
            a, b = verdict.underwrite(flat, fetch_comps=False), verdict.underwrite(steep, fetch_comps=False)
        order = ["Low", "Medium", "High"]
        self.assertGreaterEqual(order.index(b["risk"]), order.index(a["risk"]))

    def test_commercial_zoning_blocks_residential_verdict(self):
        parcel = lead()
        parcel["currentZoning"] = "CP/GCP"
        self.assertIsNone(verdict.underwrite(parcel, fetch_comps=False))

    def test_split_cap_and_shared_usable_area(self):
        self.assertEqual(verdict.split_n({"currentZoning": "R1-10", "landSf": 1000000}), (4, True))
        self.assertEqual(verdict.split_n({"currentZoning": "R1-10", "landSf": 23529}), (1, True))
        self.assertEqual(verdict.split_n({"landSf": 145627}), (1, False))   # no R1-/RE- size and no minLotSf: no 14,375 sf guess

    def test_east_min_lot_and_byright_units(self):
        import find_leads
        self.assertEqual(find_leads.min_lot_sf("NO CITY/TOWN", "RU-43"), (43560, True))
        self.assertEqual(find_leads.min_lot_sf("SCOTTSDALE", "R1-70 ESL FO"), (70000, False))
        self.assertEqual(find_leads.min_lot_sf("SCOTTSDALE", "HC ESL"), (None, False))
        self.assertEqual(find_leads.byright_units_from_min_lot(2.58, 43560), 2)   # floor(2.58*0.85)
        self.assertEqual(find_leads.byright_units_from_min_lot(1.0, 190000), 1)   # undersized lot of record
        self.assertEqual(verdict.split_n({"currentZoning": "RU-43", "minLotSf": 43560, "landSf": 112385}), (2, True))


class ScoreTests(unittest.TestCase):
    def test_comps_score_and_final_score(self):
        self.assertEqual(verdict.comps_score({"label": "Pass", "residualRatio": 0.5}), 15)
        self.assertEqual(verdict.comps_score({"label": "Pass", "residualRatio": 0}), 0)
        self.assertEqual(verdict.comps_score({"label": "Pass", "residualRatio": 1.0}), 70)
        self.assertEqual(verdict.comps_score({"label": "Pass", "residualRatio": -3}), 0)
        self.assertEqual(verdict.comps_score({"label": "Good", "residualRatio": 2.0}), 100)
        self.assertEqual(verdict.comps_score({"label": "Good", "residualRatio": 4}), 100)
        self.assertEqual(verdict.comps_score({"label": "Good", "residualRatio": 1.5}), 90)
        self.assertEqual(verdict.comps_score(None), 50)
        self.assertEqual(verdict.comps_score({}), 50)
        stress = {"residualRatio": 0.0, "fragile": True}   # score uses the average of base and median-psf stress ratios
        self.assertEqual(verdict.comps_score({"label": "Good", "residualRatio": 2.0, "medianStress": stress}), 70)
        l = {"score": 130, "verdict": {"label": "Good", "residualRatio": 2.0}}
        verdict.rescore(l)
        self.assertEqual((l["score"], l["compsScore"], l["signalScore"], l["peakScore"]), (100, 100, 130, 100))
        verdict.rescore(l)   # idempotent: signalScore is not overwritten by the final score
        self.assertEqual(l["signalScore"], 130)
        l = {"score": 50, "verdict": None}
        verdict.rescore(l)
        self.assertEqual(l["score"], 50)   # neutral 50, signal adds nothing
        l = {"score": -40, "verdict": {"label": "Pass", "residualRatio": -0.3}}
        verdict.rescore(l)
        self.assertEqual(l["score"], 0)


class ReviewRegressionTests(unittest.TestCase):
    def test_shared_risk_cases(self):
        cases=json.loads((Path(__file__).with_name("underwriting-fixtures.json")).read_text())["riskCases"]
        for case in cases:
            with self.subTest(case=case["name"]):
                parcel=lead()
                parcel.update(currentZoning="R1-100",landSf=10000,floodKnown=case["floodKnown"],jurisdiction=case.get("jurisdiction"))
                parcel["houseComps"].update(psf=case["psf"],n=case["n"])
                self.assertEqual(verdict.underwrite(parcel,fetch_comps=False)["risk"],case["risk"])

    @patch.dict(verdict.A, **OLD_COSTS)
    def test_median_stress_does_not_change_primary_verdict(self):
        parcel=lead(); parcel["houseComps"].update(psf=700,medPsf=300)
        result=verdict.underwrite(parcel,fetch_comps=False)
        self.assertEqual(result["salePsf"],700)
        self.assertTrue(result["medianStress"]["fragile"])
        self.assertFalse(result["capacityConfirmed"])

    def test_land_lookup_error_remains_distinct_from_no_sales(self):
        with patch.object(comps,"_esri_query",return_value={"_failed":True,"_error":"HTTP 503"}):
            result=comps.build_comps_for_lead(lead())
        self.assertIsNone(result["valuation"])
        self.assertEqual(result["error"],"HTTP 503")
        self.assertTrue(result["retrievedAt"])
        with patch.object(comps,"_esri_query",return_value={"features":[]}):
            empty=comps.build_comps_for_lead(lead())
        self.assertIsNone(empty["error"])

    def test_failed_new_build_result_is_stored_without_usable_price(self):
        parcel=lead(); parcel["score"]=100
        with patch.object(offer,"_esri_query",return_value={"_failed":True,"_error":"HTTP 503"}):
            offer.attach_new_build_values([parcel])
        self.assertIsNone(parcel["newBuild"])
        self.assertEqual(parcel["newBuildLookup"]["error"],"HTTP 503")


class OverrideTests(unittest.TestCase):
    def test_valid_cloud_source_dates(self):
        self.assertEqual(verdict.validate_override(CLOUD_OVERRIDE), CLOUD_OVERRIDE)
        self.assertEqual(CLOUD_OVERRIDE["landCost"], 535000)
        self.assertEqual(CLOUD_OVERRIDE["priceDate"], "2026-04-01")
        self.assertEqual(CLOUD_OVERRIDE["observedAt"], "2026-10-18")

    def test_invalid_override_is_visible_and_clears_stale_number(self):
        for patch_value in ({"source": ""}, {"sourceUrl": "javascript:alert(1)"}, {"priceDate": "04/01/2026"},
                            {"observedAt": "2026-02-30"}, {"landCost": -1}, {"landCost": float("nan")}, {"landCost": True}):
            with self.subTest(patch_value=patch_value):
                parcel = lead()
                parcel["landOverride"] = 1
                result = verdict.underwrite(parcel, fetch_comps=False,
                                           overrides={parcel["apn"]: {**CLOUD_OVERRIDE, **patch_value}})
                self.assertIsNone(parcel["landOverride"])
                self.assertIsNone(parcel["landPriceOverride"])
                self.assertTrue(parcel["landPriceOverrideError"])
                self.assertEqual(result["land"], 900000)

    def test_legacy_unsourced_override_is_rejected(self):
        with self.assertRaises(ValueError):
            verdict.validate_override({"landCost": 535000, "note": "legacy unsourced number"})

    def test_override_stamped_even_without_comps(self):
        parcel = lead()
        parcel.pop("houseComps")
        parcel.pop("newBuild")
        self.assertIsNone(verdict.underwrite(parcel, fetch_comps=False))
        self.assertEqual(parcel["landOverride"], 535000)
        self.assertEqual(parcel["landPriceOverride"]["sourceUrl"], CLOUD_OVERRIDE["sourceUrl"])

    def test_unreliable_valuation_uses_assessed_reference_not_a_price(self):
        parcel = lead()
        parcel["valuation"]["unreliable"] = True
        v = verdict.underwrite(parcel, fetch_comps=False, overrides={})
        self.assertEqual((v["landBenchmarkSource"], v["landVerified"], v["land"]), ("assessed x 1.4", False, round(168400 * verdict.ASSESSED_TO_MARKET)))
        self.assertNotEqual(v["label"], "Good")
        parcel["assessedValue"] = None
        self.assertIsNone(verdict.underwrite(parcel, fetch_comps=False, overrides={}))   # no benchmark and no area average: no verdict


class CachedGuardTests(unittest.TestCase):
    def test_recalc_flags_wide_comp_range_and_blocks_fallback_split(self):
        wide = lead()
        wide["valuation"] = {"mostLikelyValue": 900000, "rangeLow": 200000, "rangeHigh": 980000}   # 4.9x spread (40850 N 32nd shape)
        wide["equityMarginPct"] = 300
        verdict.recalculate_data({"leads": [wide]}, cached=True)
        self.assertTrue(wide["valuation"]["unreliable"])
        self.assertIsNone(wide["equityMarginPct"])
        self.assertTrue(wide["verdict"] is None or wide["verdict"].get("preliminary") or wide["verdict"].get("label") != "Good")
        other = lead()
        other.update(currentZoning="C-2", landSf=145627)   # no R1-/RE- size: provisional 1 home, not the 14,375 sf guess
        self.assertEqual(verdict.split_n(other), (1, False))


class AreaAverageLandTests(unittest.TestCase):
    AREAS = {"east": 400000, "phx": 300000}

    def test_area_median_with_small_area_fallback(self):
        leads = [{"area": None, "landAcres": 1, "valuation": {"mostLikelyValue": v}} for v in (100, 200, 300, 400, 10_000)]
        leads += [{"area": "east", "landAcres": 2, "valuation": {"mostLikelyValue": 2000}},
                  {"area": None, "landAcres": 1, "valuation": {"mostLikelyValue": 9e9, "unreliable": True}}]
        self.assertEqual(verdict.area_land_per_acre(leads), {"phx": 300, "east": 350})   # east has 1 sample: all-lead median
        self.assertEqual(verdict.area_land_per_acre([]), {})

    def test_area_average_only_when_no_reliable_land(self):
        parcel = lead()
        parcel.update(landAcres=1)
        result = verdict.underwrite(parcel, fetch_comps=False, area_per_acre=self.AREAS)
        self.assertEqual(result["land"], 535000)   # override wins
        self.assertNotIn("landBasis", result)
        result = verdict.underwrite(parcel, fetch_comps=False, overrides={}, area_per_acre=self.AREAS)
        self.assertEqual(result["land"], 900000)   # reliable valuation wins
        self.assertNotIn("preliminary", result)

    def test_area_average_is_last_resort_benchmark_and_high_risk(self):
        parcel = lead()
        parcel.update(currentZoning="R1-100", landSf=10000, landAcres=2, area="east", assessedValue=None)
        parcel["valuation"]["unreliable"] = True
        result = verdict.underwrite(parcel, fetch_comps=False, overrides={}, area_per_acre=self.AREAS)
        self.assertEqual((result["land"], result["landBasis"], result["preliminary"], result["risk"]), (800000, "area-avg", True, "High"))
        self.assertIn("$400,000/acre", result["landBasisNote"])
        self.assertNotEqual(result["label"], "Good")
        parcel["currentZoning"] = "C-2"
        self.assertIsNone(verdict.underwrite(parcel, fetch_comps=False, overrides={}, area_per_acre=self.AREAS))

    def test_unverified_land_is_not_capped_and_owner_signals_add_nothing(self):
        l = {"score": 100, "verdict": {"label": "Maybe", "residualRatio": 2.0, "preliminary": True}}
        verdict.rescore(l)
        self.assertEqual((l["score"], l["compsScore"], l["signalScore"]), (100, 100, 100))
        l = {"score": 100, "verdict": {"label": "Maybe", "residualRatio": 1.0}}
        verdict.rescore(l)
        self.assertEqual(l["score"], 70)   # break-even deal = 70, no signal bonus
        l["signalScore"] = 0
        verdict.rescore(l)
        self.assertEqual(l["score"], 70)

    def test_owner_penalty_only_for_unlikely_sellers(self):
        v = {"label": "Maybe", "residualRatio": 1.0}
        for name, hit in (("CITY OF SCOTTSDALE", True), ("PHOENIX CITY OF", True), ("EAGLE CREST ASSOC", True), ("TROON GOLF & COUNTRY CLUB INC", True),
                          ("LENNAR ARIZONA", True), ("FIRST BAPTIST CHURCH", True), ("ARIZONA STATE CREDIT UNION", True),
                          ("SMITH FAMILY TRUST", False), ("DESERT HOLDINGS LLC", False), ("JOHN ESTATE OF DOE", False), ("MILLER & ASSOCIATES LTD", False), ("LINCOLN SMITH", False)):
            l = {"ownerName": name, "reasons": [], "verdict": v}
            verdict.rescore(l); verdict.rescore(l)   # idempotent reason
            self.assertEqual((name, l["score"], len(l["reasons"])), (name, 45 if hit else 70, 1 if hit else 0))


class ResidualLandTests(unittest.TestCase):
    @patch.dict(verdict.A, **OLD_COSTS)
    def test_larry_hughes_scored_on_residual_not_guessed_land(self):
        """APN 21911390: 5.18 ac R1-190 hillside, comps $726 psf, land comps unreliable (median $725K), assessed $411,200, area avg $455,169/ac."""
        l = dict(lead(), apn="21911390", currentZoning="R1-190 (HD/HC)", landSf=225768, landAcres=5.183, parcelStatus="vacant", defaultDemoCost=None,
                 assessedValue=411200, valuation={"mostLikelyValue": 724802, "unreliable": True}, area="east", jurisdiction="SCOTTSDALE",
                 esl=dict(inEsl=True, slopePct=22.76, usableAcres=1.814), houseComps={**lead()["houseComps"], "psf": 726, "medPsf": 609})
        v = verdict.underwrite(l, fetch_comps=False, overrides={}, area_per_acre={"east": 455169, "phx": 455169})
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"], v["landVerified"]), (682754, "area average", False))   # 455,169/ac x 1.5 ac cap beats assessed x 1.4 = 575,680
        self.assertEqual(v["areaLandRef"], 2359141)   # reference only; never priced
        self.assertEqual((v["hillsideSitePerLot"], v["usableAcres"], v["needsCivil"]), (100_000, 1.81, True))
        # residual = finished*(1-sell-target)/(1+fin) - C - hold, /(1+close), with hard $325, site 65k + 100k hillside
        c = (325 * 3800 * 1.20 + 165_000) * 1.15
        self.assertAlmostEqual(v["residualLand"], (726 * 3800 * (1 - .03 - .10) / 1.07 - c - 20_000) / 1.01, delta=1)
        self.assertEqual((v["residualLand"], v["supportableOffer"]), (325828, 325828))
        self.assertGreater(v["profit"], 0)                       # not the old -$1.54M on a $2.36M guess
        self.assertEqual(v["medianStress"]["residualLand"], -32090)   # (609*3800*.87/1.07 - 1,894,050 - 20,000)/1.01
        verdict.rescore(l := {"signalScore": 61, "verdict": v})
        self.assertTrue(v["stressFlips"])                         # median-psf stress flips Pass: risk flag only, base ratio vs capped area average sets the score
        self.assertEqual((l["compsScore"], l["score"]), (64, 64))  # affordable build at the $609 median = 64% of the $325/sf these old costs screen at; owner signals add nothing

    def test_hillside_cost_from_stored_slope(self):
        self.assertEqual([verdict.hillside_site({"esl": dict(slopePct=s)}) for s in (5, 12, 17, 22, 30)], [0, 25_000, 60_000, 100_000, 150_000])


class CompMetadataTests(unittest.TestCase):
    def test_cached_recalculation_preserves_error_source_and_time(self):
        parcel = lead()
        parcel["houseComps"] = {"psf": 450, "n": 12, "radiusMi": 1, "source": "Stored fallback source",
                              "sourceUrl": "https://county.example/record", "retrievedAt": "2026-09-30T10:00:00Z",
                              "fellBack": True, "error": "Previous county GIS HTTP 503",
                              "fallbackReason": "Previous lookup failed", "lookupAttemptedAt": "2026-10-01T10:00:00Z",
                              "selectionPolicy": HOUSE_COMP_POLICY["id"]}
        data = {"leads": [parcel]}
        with patch.object(verdict, "_esri_query") as network:
            counts = verdict.recalculate_data(data, cached=True)
        network.assert_not_called()
        self.assertEqual(sum(counts.values()), 1)
        self.assertEqual(parcel["houseComps"]["source"], "Stored fallback source")
        self.assertEqual(parcel["houseComps"]["retrievedAt"], "2026-09-30T10:00:00Z")
        self.assertEqual(parcel["houseComps"]["lookupAttemptedAt"], "2026-10-01T10:00:00Z")
        self.assertEqual(parcel["verdict"]["compError"], "Previous county GIS HTTP 503")
        self.assertEqual(parcel["verdict"]["compFallbackReason"], "Previous lookup failed")

    def test_county_arcgis_error_survives_new_build_fallback(self):
        parcel = lead()
        with patch.object(verdict, "_esri_query", return_value={"error": {"code": 503, "message": "County GIS unavailable"}}):
            result = verdict.underwrite(parcel)
        hc = parcel["houseComps"]
        self.assertTrue(hc["fellBack"])
        self.assertEqual(hc["psf"], 450)
        self.assertEqual(hc["error"], "County GIS unavailable")
        self.assertEqual(hc["fallbackReason"], "County GIS unavailable")
        self.assertIn("stored new-build", hc["source"])
        self.assertTrue(hc["lookupAttemptedAt"])
        self.assertIsNone(hc["retrievedAt"])  # Do not invent an old fallback's retrieval time.
        self.assertTrue(result["compFellBack"])
        self.assertEqual(result["compError"], hc["error"])

    def test_no_sales_is_distinguished_from_error(self):
        parcel = lead()
        with patch.object(verdict, "_esri_query", return_value={"features": []}):
            result = verdict.underwrite(parcel)
        self.assertTrue(result["compFellBack"])
        self.assertIsNone(result["compError"])
        self.assertIn("Fewer than 3 home sales", result["compFallbackReason"])

    def test_error_without_fallback_remains_on_lead(self):
        parcel = lead()
        parcel.pop("newBuild")
        with patch.object(verdict, "_esri_query", side_effect=TimeoutError("timed out")):
            self.assertIsNone(verdict.underwrite(parcel))
        self.assertIn("TimeoutError", parcel["houseComps"]["error"])
        self.assertFalse(parcel["houseComps"]["fellBack"])

    def test_stored_success_has_metadata_without_inventing_retrieval_date(self):
        parcel = lead()
        parcel["houseComps"].pop("retrievedAt")
        result = verdict.underwrite(parcel, fetch_comps=False)
        self.assertFalse(result["compFellBack"])
        self.assertIsNone(result["compRetrievedAt"])
        self.assertTrue(result["compSourceUrl"])

    def test_fallback_uses_fallback_sample_size_for_risk(self):
        parcel = lead()
        parcel["currentZoning"] = "R1-100"
        parcel.pop("houseComps")
        parcel["newBuild"] = {"psf": 450, "n": 5, "radiusMi": 1, "selectionPolicy": HOUSE_COMP_POLICY["id"]}
        result = verdict.underwrite(parcel, fetch_comps=False)
        self.assertTrue(result["compFellBack"])
        self.assertEqual(result["risk"], "Low")
        parcel["floodKnown"] = False
        result = verdict.underwrite(parcel, fetch_comps=False)
        self.assertEqual(result["risk"], "Medium")

    def test_successful_comp_query_records_source_and_selection(self):
        parcel = lead()
        rows = [{"attributes": {"APN": f"comp-{i}", "LIVING_SPACE": 4000, "SALE_PRICE": price,
                  "LAND_SIZE": 145627, "CONST_YEAR": 2025, "LATITUDE": 33.8, "LONGITUDE": -112.1,
                  "SALE_DATE": "04/01/2026", "PHYSICAL_ADDRESS": f"{i} Sample Rd"}}
                for i, price in enumerate((800000, 900000, 1000000, 1100000, 1200000))]
        with patch.object(verdict, "_esri_query", return_value={"features": rows}):
            result = verdict.house_comps(parcel)
        self.assertEqual(result["psf"], 275)
        self.assertEqual(result["medPsf"], 250)
        self.assertEqual(result["selectionPolicy"], HOUSE_COMP_POLICY["id"])
        self.assertEqual(result["comps"][0]["apn"], "comp-0")
        self.assertEqual(result["comps"][0]["yearBuilt"], 2025)
        self.assertEqual(result["comps"][0]["distanceMi"], 0)
        self.assertFalse(result["fellBack"])
        self.assertIsNone(result["error"])
        self.assertTrue(result["retrievedAt"].endswith("Z"))


class CountyHttpTests(unittest.TestCase):
    def test_non_object_json_is_a_visible_failure(self):
        response = Mock(status=200)
        response.read.return_value = b'[]'
        connection = Mock()
        connection.getresponse.return_value = response
        with patch.object(comps, "_get_conn", return_value=connection):
            result = comps._esri_query({})
        self.assertTrue(result["_failed"])
        self.assertIn("instead of a result object", result["_error"])

    def test_non_200_status_is_failure(self):
        response = Mock(status=503, reason="Service Unavailable")
        response.read.return_value = b'{"features": []}'
        connection = Mock()
        connection.getresponse.return_value = response
        with patch.object(comps, "_get_conn", return_value=connection):
            result = comps._esri_query({})
        self.assertTrue(result["_failed"])
        self.assertIn("HTTP 503", result["_error"])

    def test_http_200_arcgis_error_is_failure(self):
        response = Mock(status=200)
        response.read.return_value = b'{"error": {"code": 400, "message": "Invalid geometry"}}'
        connection = Mock()
        connection.getresponse.return_value = response
        with patch.object(comps, "_get_conn", return_value=connection):
            result = comps._esri_query({})
        self.assertTrue(result["_failed"])
        self.assertEqual(result["_error"], "Invalid geometry")


class NewBuildMetadataTests(unittest.TestCase):
    def test_fresh_new_build_result_records_actual_retrieval_time(self):
        rows = [{"attributes": {"LIVING_SPACE": 4000, "SALE_PRICE": price,
                 "CONST_YEAR": 2025, "LATITUDE": 33.8, "LONGITUDE": -112.1,
                 "SALE_DATE": "04/01/2026", "PHYSICAL_ADDRESS": f"{i} Sample Rd"}}
                for i, price in enumerate((800000, 900000, 1000000, 1100000))]
        with patch.object(offer, "_esri_query", return_value={"features": rows}) as network:
            result = offer.new_build_values(lead())
        network.assert_called_once()
        self.assertEqual(result["psf"], 238)
        self.assertEqual(result["selectionPolicy"], HOUSE_COMP_POLICY["id"])
        self.assertEqual(result["sourceUrl"], comps.MARICOPA_PARCELS)
        self.assertIn("new-build", result["source"])
        self.assertTrue(result["retrievedAt"].endswith("Z"))
        self.assertFalse(result["fellBack"])
        self.assertIsNone(result["error"])
        # Verdict fallback keeps this real source timestamp instead of inventing one.
        parcel = lead()
        parcel.pop("houseComps")
        parcel["newBuild"] = result
        verdict.underwrite(parcel, fetch_comps=False)
        self.assertEqual(parcel["houseComps"]["retrievedAt"], result["retrievedAt"])
        self.assertTrue(parcel["houseComps"]["fellBack"])

    def test_failed_new_build_query_stops_before_larger_radii(self):
        with patch.object(offer, "_esri_query", return_value={"error": {"message": "GIS unavailable"}}) as network:
            self.assertEqual(offer.new_build_values(lead())["error"], "{'message': 'GIS unavailable'}")
        network.assert_called_once()


class ScottsdaleTests(unittest.TestCase):
    def test_unverified_psf_flag_is_higher_in_scottsdale(self):
        self.assertEqual(verdict.psf_flag({"jurisdiction": "SCOTTSDALE"}), 1000)
        self.assertEqual(verdict.psf_flag({"jurisdiction": "PHOENIX"}), 800)


class LotSplitSwitchTests(unittest.TestCase):
    """Default is ONE house; splits on must match the independent Decimal fixture (= the old behaviour)."""
    def test_modes_match_shared_fixture(self):
        case = json.loads(Path(__file__).with_name("underwriting-fixtures.json").read_text())["lotSplitCases"][0]
        for mode in ("off", "on"):
            with self.subTest(mode=mode):
                parcel = {**lead(), "landSf": case["lead"]["landSf"], "currentZoning": case["lead"]["currentZoning"]}
                parcel["houseComps"] = {**parcel["houseComps"], "psf": case["lead"]["psf"]}
                parcel["valuation"] = {"mostLikelyValue": case["lead"]["land"]}
                with patch.dict(verdict.A, soft=0.08, close=0, cont=0, hold=0, site=10_000, **OLD_COSTS, splits=mode == "on"), \
                        patch.dict(verdict.OVERRIDES, clear=True):
                    result = verdict.underwrite(parcel, fetch_comps=False)
                want = case["expected"][mode]
                self.assertEqual(result["offerHomes"], want["offerN"])
                self.assertEqual(result["profit"], round(want["profit"]))
                self.assertEqual(result["supportableOffer"], round(want["maxLand"]))
                self.assertEqual(result["strategy"], "4 homes" if want["n"] > 1 else "1 custom home")
                self.assertNotIn("split", result["strategy"].lower() if mode == "off" else "")

    def test_switch_changes_assumptions_version_and_is_stamped(self):
        stamps = {}
        for on in (False, True):
            with patch.dict(verdict.A, splits=on):
                data = {"leads": []}
                verdict.recalculate_data(data, cached=True)
                stamps[on] = (data["assumptionsVersion"], data["lotSplits"])
        self.assertNotEqual(stamps[False][0], stamps[True][0])
        self.assertEqual((stamps[False][1], stamps[True][1]), (False, True))
        self.assertIs(verdict.A["splits"], False)   # default OFF


class ScoreBenchmarkTests(unittest.TestCase):
    def uw(self, area=500_000, **kw):
        l = {**lead(), "apn": "TESTAPN", "valuation": {}, "landAcres": 1, "parcelStatus": "vacant", "assessedValue": 100000, **kw}
        return l, verdict.underwrite(l, fetch_comps=False, area_per_acre={"phx": area})

    def test_unverified_benchmark_is_higher_of_assessed_and_area(self):
        _, v = self.uw()
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"]), (500_000, "area average"))
        l, v = self.uw(assessedValue=1_000_000)
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"]), (1_400_000, "assessed x 1.4"))
        self.assertEqual(v["land"], 1_400_000)   # offer/profit math keeps the old land figure

    def test_recent_sale_is_benchmark_and_recent_buyer_penalised(self):
        yr = date.today().year
        l, v = self.uw(area=200_000, saleDate=f"01/01/{yr}", salePrice=380_000.0)
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"], v["recentBuyer"]), (380_000, f"last sale {yr}", True))
        l["verdict"] = v
        verdict.rescore(l)
        self.assertEqual(l["ownerPenalty"], -verdict.RECENT_BUYER_PENALTY)
        self.assertTrue(any(r.startswith("recent buyer") for r in l["reasons"]))
        old = f"01/01/{yr - 3}"   # 3 years: benchmark yes, buyer penalty no
        _, v = self.uw(area=200_000, saleDate=old, salePrice=380_000.0)
        self.assertEqual((v["landBenchmark"], v["recentBuyer"]), (380_000, False))
        _, v = self.uw(area=200_000, saleDate=f"01/01/{yr}", salePrice=380_000.0)   # sale joins the max: wins only when highest
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"]), (380_000, f"last sale {yr}"))
        _, v = self.uw(area=100_000, saleDate=f"01/01/{yr}", salePrice=380_000.0, parcelStatus="improved")
        self.assertEqual(v["landBenchmarkSource"], "assessed x 1.4")
        _, v = self.uw(landAcres=5)   # 5 acres: area benchmark capped at 1.5 acres
        self.assertEqual((v["landBenchmark"], v["landBenchmarkSource"]), (750_000, "area average"))


class SlopeAndClusterTests(unittest.TestCase):
    def test_terrain_risk_uses_stored_slope_for_any_jurisdiction(self):
        with patch.object(verdict, "slope_pct", return_value=16):
            l = {"apn": "x", "jurisdiction": "FOUNTAIN HILLS"}
            self.assertEqual(verdict.terrain_risk(l), 2)
            self.assertTrue(verdict.needs_civil(l))
        with patch.object(verdict, "slope_pct", return_value=11):
            self.assertEqual(verdict.terrain_risk({"apn": "x"}), 1)

    def test_owner_cluster_stamps_size_and_rank_without_changing_scores(self):
        mk = lambda apn, owner, lat, score: dict(apn=apn, ownerName=owner, jurisdiction="PHX", lat=lat, lng=-112.0, score=score)
        ls = [mk("a", "SMITH", 33.0, 40), mk("b", "SMITH", 33.001, 70), mk("c", "SMITH", 33.1, 10), mk("d", "JONES", 33.0, 5)]
        verdict.stamp_owner_clusters(ls)
        self.assertEqual([l.get("ownerCluster") for l in ls], [{"size": 2, "rank": 2}, {"size": 2, "rank": 1}, None, None])
        self.assertEqual([l["score"] for l in ls], [40, 70, 10, 5])


class UsableShareTests(unittest.TestCase):
    def test_naos_cuts_split_capacity_and_flags_civil(self):
        l = dict(currentZoning="R1-7", landSf=43560, landAcres=1.0, minLotSf=7000, esl=dict(inEsl=True, slopePct=5, usableAcres=0.4))
        self.assertEqual(verdict.usable_share(l), 0.4)
        self.assertEqual(verdict.split_n(l)[0], 2)                  # 43560*.85*.4/7000 = 2.1 -> 2 (4 without NAOS)
        self.assertEqual(verdict.split_n({**l, "esl": None})[0], 4)
        self.assertTrue(verdict.needs_civil(l))                     # usable < 50%
        self.assertEqual(verdict.terrain_risk(l), 1)
        self.assertEqual(verdict.usable_share({**l, "esl": dict(inEsl=False)}), 1)   # outside ESL unchanged
        self.assertFalse(verdict.needs_civil({**l, "esl": dict(inEsl=True, slopePct=5, usableAcres=0.9)}))


class SlimIndexTests(unittest.TestCase):
    def test_slim_applies_page_filter_and_sorts(self):
        from make_slim import slim
        d = {"updated": "x", "lotSplits": False, "leads": [
            {"apn": "a", "score": 1, "ownerName": "BOB"}, {"apn": "b", "score": 9, "ownerName": "CITY OF PHOENIX", "verdict": {"label": "Good"}},
            {"apn": "c", "score": 5, "ownerName": "AL", "verdict": {"label": "Good", "needsCivil": True}, "esl": {"inEsl": True}}]}
        r = slim(d)["leads"]
        self.assertEqual([x["apn"] for x in r], ["c", "a"])
        self.assertTrue(r[0]["needsCivil"] and r[0]["inEsl"])
        self.assertIsNone(r[1]["verdict"])
        many = {"leads": [{"apn": str(i), "score": i} for i in range(200)]}
        self.assertEqual(len(slim(many)["leads"]), 60)


if __name__ == "__main__":
    unittest.main()
