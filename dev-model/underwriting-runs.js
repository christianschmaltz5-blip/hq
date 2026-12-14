// Auto-underwriting results — written by agents/auto_underwrite/run.js
// (a plain scheduled script, not an LLM agent — this is deterministic math,
// same calc.js the browser page uses, run against every phx_cap_scan deal).
//
// window.UNDERWRITING_RUNS = {
//   updated: "YYYY-MM-DD",
//   runs: [{ name, address, zip, units, askingPrice, inPlaceNOI,
//            currentAvgRent, currentAvgRentSource, rentPremium, rentPremiumSource,
//            TAC, stabilizedValue, valueAddProfit, profitMargin, cashOnCash,
//            equityMultiple, noiVarianceFlag, verdict, sourceUrl }],
//   history: [{ date, dealsRun, pencilCount, topDeal }]
// };

window.UNDERWRITING_RUNS = {
  "updated": "2026-12-14",
  "runs": [
    {
      "name": "2242 E Taylor St",
      "address": "2242 E Taylor St, Phoenix AZ 85006",
      "zip": "85006",
      "bucket": "nearMiss",
      "units": 5,
      "askingPrice": 639000,
      "inPlaceNOI": 40135,
      "currentAvgRent": 1000,
      "currentAvgRentSource": "default",
      "rentPremium": 85,
      "rentPremiumSource": "default",
      "TAC": 766993,
      "stabilizedValue": 634869,
      "valueAddProfit": -132124,
      "profitMargin": -0.1723,
      "cashOnCash": -0.0005,
      "equityMultiple": 0.24,
      "noiVarianceFlag": true,
      "verdict": "INSUFFICIENT RENT DATA (zip not scanned yet)",
      "sourceUrl": "https://www.crexi.com/properties/2357577/arizona-2242-e-taylor-st"
    },
    {
      "name": "Mountain View",
      "address": "425 E Brown Rd, Mesa AZ 85203",
      "zip": "85203",
      "bucket": "nearMiss",
      "units": 30,
      "askingPrice": 6600000,
      "inPlaceNOI": 365987,
      "currentAvgRent": 1000,
      "currentAvgRentSource": "default",
      "rentPremium": 85,
      "rentPremiumSource": "default",
      "TAC": 7336399,
      "stabilizedValue": 3809214,
      "valueAddProfit": -3527185,
      "profitMargin": -0.4808,
      "cashOnCash": -0.0577,
      "equityMultiple": -0.87,
      "noiVarianceFlag": true,
      "verdict": "INSUFFICIENT RENT DATA (zip not scanned yet)",
      "sourceUrl": "https://www.crexi.com/properties/2781740/arizona-mountain-view"
    }
  ],
  "history": [
    {
      "date": "2026-08-05",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-05",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-05",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-10",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-17",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-20",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-24",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-08-31",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-09-07",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-09-14",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-09-21",
      "dealsRun": 25,
      "pencilCount": 0,
      "topDeal": "2916 E Monroe St ($-87,530)"
    },
    {
      "date": "2026-10-05",
      "dealsRun": 1,
      "pencilCount": 0,
      "topDeal": "Clubhouse at Arcadia ($-8,001,389)"
    },
    {
      "date": "2026-10-12",
      "dealsRun": 0,
      "pencilCount": 0,
      "topDeal": null
    },
    {
      "date": "2026-10-19",
      "dealsRun": 0,
      "pencilCount": 0,
      "topDeal": null
    },
    {
      "date": "2026-11-02",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "3rd Street Apartments ($-245,196)"
    },
    {
      "date": "2026-11-09",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "2242 E Taylor St ($-132,124)"
    },
    {
      "date": "2026-11-16",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "2242 E Taylor St ($-132,124)"
    },
    {
      "date": "2026-11-23",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "2242 E Taylor St ($-132,124)"
    },
    {
      "date": "2026-12-07",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "2242 E Taylor St ($-132,124)"
    },
    {
      "date": "2026-12-14",
      "dealsRun": 2,
      "pencilCount": 0,
      "topDeal": "2242 E Taylor St ($-132,124)"
    }
  ]
};
