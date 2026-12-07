// Phoenix Cap-Rate Watch — scan data
//
// This is the ONLY file the weekly scan updater should touch. Structure:
//
// window.PHX_SCAN = {
//   updated: "YYYY-MM-DD",              // date of the most recent scan
//   listingsScanned: <int>,             // how many listings were reviewed this pass
//   benchmarks: { "<class>": <cap%> },  // class -> benchmark going-in cap rate;
//                                       // a deal "qualifies" at benchmark + 1.00 (100bps)
//   qualifying: [{                      // deals that cleared benchmark + 100bps
//     name, address, zip, ask, units, cls, noi, capPct, spreadBps, confidence, notes, url
//   }],
//   nearMisses: [ /* same shape as qualifying — 50-99bps or unverifiable spread */ ],
//   disqualified: [{                    // broker-stated cap vs re-underwritten reality
//     address, statedCapPct, realCapPct, reason
//   }],
//   history: [{ date, scanned, qualifyingCount, top }]   // one row per past scan run
// };

window.PHX_SCAN = {
  updated: "2026-12-07",
  listingsScanned: 13,
  benchmarks: { "A": 4.75, "B": 4.90, "C": 5.40, "2-4 unit": 5.50 },

  qualifying: [],

  nearMisses: [
    {
      name: "Mountain View",
      address: "425 E Brown Rd, Mesa AZ 85203",
      zip: "85203",
      ask: 6600000,
      units: 30,
      cls: "B",
      noi: 365987,
      capPct: 5.55,
      spreadBps: 65,
      confidence: "LOW",
      notes: "JLL listing, 30-unit garden-style, built 1973, renovated 2024. Broker-stated 5.55% cap (NOI ~$366k); no rents or T-12 visible logged-out, so cannot re-underwrite. Pre-1980 build means 42% opex would likely pull the real cap lower. Class B assumed from vintage/renovation.",
      url: "https://www.crexi.com/properties/2781740/arizona-mountain-view"
    },
    {
      name: "2242 E Taylor St",
      address: "2242 E Taylor St, Phoenix AZ 85006",
      zip: "85006",
      ask: 639000,
      units: 5,
      cls: "C",
      noi: 40135,
      capPct: 6.28,
      spreadBps: 88,
      confidence: "LOW",
      notes: "Broker states 8.78% in the headline (+338bps, ~19% implied expense ratio = pro-forma fluff). Rents were not visible in this run's scrape; the 6.28% figure is carried from the 2026-11-23 re-underwrite (avg rent $1,214 x 5, 95% EGI, 42% opex for 1944 build) and was not reconfirmed this week. Confirm rent roll and T-12.",
      url: "https://www.crexi.com/properties/2357577/arizona-2242-e-taylor-st"
    }
  ],

  disqualified: [
    {
      address: "1017-1031 E Fairmount Ave, Phoenix AZ 85014 (8 units, 1966, $1.895M)",
      statedCapPct: 6.50,
      realCapPct: 4.27,
      reason: "Stated 6.50% implies ~$123k NOI, ~12% expense ratio. Carried from the 2026-11-23 re-underwrite (avg rent $1,528, 95% EGI, 42% opex pre-1980): NOI ~$80.8k = 4.27%, -113bps vs Class C. Rents not visible this run."
    },
    {
      address: "Mesquite Ranch RV Park, 1477 S Warner Dr, Apache Junction AZ 85120 ($1.125M, 20 sites)",
      statedCapPct: null,
      realCapPct: null,
      reason: "RV/specialty use, not conventional multifamily; no financials visible. Excluded."
    },
    {
      address: "No financials disclosed (cannot underwrite): The Mojave, 2020 W Orangewood Ave Phoenix ($3.595M, 27 units, 1986)",
      statedCapPct: null,
      realCapPct: null,
      reason: "No cap rate, NOI or rents visible in the logged-out view."
    },
    {
      address: "Outside Phoenix metro (excluded): 2447 N Fair Oaks Ave Tucson ($950k, 6 units, calculator 7.57% from $7,300/mo gross, no expenses = not a real cap); 5737 S Morris Blvd Tucson ($595k, 5 units, calculator 10.07% on gross rents); 3744 N Mountain Ave Tucson; Stone & Glenn NWC Tucson; 207 W Speedway Tucson; 3535 E Venice Dr Williams; Bouse RV Park; Lazy D Ranch RV Park & Apts Star Valley",
      statedCapPct: null,
      realCapPct: null,
      reason: "Outside the Phoenix metro; calculator 'cap rates' are gross rent / price with no expenses, and the rest have no financials or are land/RV/commercial."
    }
  ],

  history: [
    { date: "2026-07-16", scanned: 110, qualifyingCount: 2, top: "Ocotillo +185bps" },
    { date: "2026-07-23a", scanned: 12, qualifyingCount: 1, top: "2916 E Monroe St +213bps (partial spot-check, page 1 of 128 only)" },
    { date: "2026-07-23b", scanned: 19, qualifyingCount: 3, top: "Encanto Bungalows +169bps (cap-rate>=5.75% filter shortlisted 43 of 128; 16 visible without login)" },
    { date: "2026-07-23c", scanned: 37, qualifyingCount: 9, top: "5035 N 23rd Ave +178bps (logged in, unlocked 33-34 of 43 shortlisted listings via a rotating/non-paginated results feed; ~7-9 of the 43 and ~85 outside the filter remain unreviewed)" },
    { date: "2026-07-23d", scanned: 52, qualifyingCount: 11, top: "5035 N 23rd Ave +178bps (swept the unfiltered 127-listing pool via 'NOI (High to Low)' sort — confirms every listing with disclosed real financials is now covered; remainder has no NOI/cap posted at all, unscreenable without contacting the broker)" },
    { date: "2026-09-09", scanned: 3, qualifyingCount: 0, top: "Spot-check only, not a full sweep — 45 listings currently match the 5.75%+ filter (pool has moved since July) but only 3 previously-flagged addresses were reopened for reconfirmation (Maryland Ave, Rare Arcadia, Campo Bello); all three unchanged from prior findings. The July 23 qualifying/near-miss lists (Ocotillo, Monroe St, Polk Terrace, etc.) were NOT rechecked this pass and may be stale (sold/repriced) — verify before acting on them." },
    { date: "2026-09-29", scanned: 27, qualifyingCount: 0, top: "Clubhouse at Arcadia +85bps (near miss). Headless scrape returned only the unfiltered 'Recommended' feed (pages 1-3, ~25 unique listings, 437 in pool) plus 8 detail pages; no cap-rate filter and most financials login-gated. Also reviewed, no flag: Macallister 5.04% actual vs 4.48% headline (Class A, +29bps), Alegre Park Tempe 5.75% (+35bps vs C), Row 31 in lease-up (~4.6% re-underwritten at $1,587 avg rent, Class A). Prior-scan qualifying/near-miss lists not re-scraped this run and dropped - verify individually before acting." },
    { date: "2026-10-05", scanned: 9, qualifyingCount: 0, top: "No qualifiers, no near misses. Headless scrape again returned only the unfiltered 'Recommended' feed (438 in pool; 9 unique listings, most outside the Phoenix metro: Payson, Yuma, Prescott, Tucson, Williams, Casa Grande) plus 8 detail pages; no cap-rate filter and nearly all financials login-gated. Closest: Mesquite Ranch RV Park (Apache Junction) stated 6.11% = +71bps vs Class C, but 64% occupied, 20 sites, RV/MH specialty, so excluded. Prior near-miss (Clubhouse at Arcadia) and Signature 18 / Rare Arcadia / Tempe 118-unit not in this scrape and dropped - verify individually before acting." },
    { date: "2026-10-12", scanned: 19, qualifyingCount: 0, top: "No qualifiers, no near misses. Headless scrape again returned only the unfiltered 'Recommended' feed (439 in pool, 17 unique search listings plus 2 extra detail pages) with nearly all financials login-gated. Closest: 2719 W Maryland Ave (8 units, 1958) stated 7.82% but re-underwrites to 5.29% (-11bps vs Class C) at stated rents with 42% opex. Payson 2-home property stated 7.83% re-underwrites to 5.78% (+28bps, outside metro). Clubhouse at Arcadia (prior near miss) had no financials visible this run - verify individually." },
    { date: "2026-10-19", scanned: 12, qualifyingCount: 0, top: "No qualifiers, no near misses. Headless scrape again returned only the unfiltered 'Recommended' feed (430 in pool; 12 unique search listings, pages 1-2 populated, page 3 empty) plus 6 detail pages; nearly all financials login-gated. Only stated cap in feed: Rare Arcadia 9.37% (5 units), previously identified as sober-living/specialty income, excluded. Last week's 2719 W Maryland Ave and Payson 2-home property not in this scrape and dropped. Clubhouse at Arcadia (prior near miss) has no financials visible - verify individually." },
    { date: "2026-11-02", scanned: 16, qualifyingCount: 2, top: "5035 N 23rd Ave +178bps (Class C, 9 units, broker-stated 2025 NOI $122k = 7.18%, MEDIUM) and 8910-8912 N 3rd St +142bps (Class C, 10 units, 6.82% stated, LOW; calculator shows 7.85% likely pro forma). Headless scrape again returned only the unfiltered 'Recommended' feed (442 in pool; 12 unique search listings plus 4 extra detail pages); most financials login-gated and nothing independently verified. Tucson Benson Hwy 7.61% (+221bps) excluded as outside the Phoenix metro. Clubhouse at Arcadia (prior near miss) not in this scrape and dropped - verify individually." },
    { date: "2026-11-09", scanned: 18, qualifyingCount: 2, top: "2242 E Taylor St +338bps (5 units, Class C, 8.78% stated, LOW, unverified) and 1017-1031 E Fairmount Ave +110bps (8 units, 6.50% stated, LOW). Headless scrape again returned only the unfiltered 'Recommended' feed (451 in pool; 18 unique search listings, 6 detail pages all outside the metro); no financials visible, nothing independently verified. 5035 N 23rd Ave and 8910-8912 N 3rd St (last week's qualifiers) not in this scrape and dropped - verify individually." },
    { date: "2026-11-23", scanned: 14, qualifyingCount: 0, top: "No qualifiers. Near misses: 2242 E Taylor St +88bps (5 units, Class C, re-underwritten 6.28% vs 8.78% stated, MEDIUM) and Row 31 +86bps (31 units, Class A, 2026 lease-up, 5.61% vs 7.39% stated, MEDIUM). Headless scrape again returned only the unfiltered 'Recommended' feed (456 in pool; 8 unique search listings plus 6 detail pages); most financials login-gated. 1017-1031 E Fairmount Ave (last week's qualifier) re-underwrites to 4.27% (-113bps) and is disqualified; Fairmount Recovery Housing 10.67% NNN excluded as specialty." },
    { date: "2026-12-07", scanned: 13, qualifyingCount: 0, top: "No qualifiers. Near misses: 2242 E Taylor St +88bps (5 units, Class C, 8.78% stated, 6.28% per prior re-underwrite, LOW this run since rents were not visible) and Mountain View, Mesa +65bps (30 units, 1973, JLL, 5.55% stated, LOW, no rents). Headless scrape again returned only the unfiltered 'Recommended' feed (435 in pool; 12 unique search listings plus 6 detail pages, most outside the metro); financials login-gated. 1017-1031 E Fairmount Ave stays disqualified (4.27%). Row 31 and Fairmount Recovery Housing not in this scrape and dropped - verify individually." }
  ]
};
