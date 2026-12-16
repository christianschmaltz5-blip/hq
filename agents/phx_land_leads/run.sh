#!/bin/bash
# Daily North Phoenix land-leads pull — public GIS/Assessor records only,
# no browser dependency (same reliability profile as phx_permits).
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cd /Users/christianschmaltz/hq || exit 1

LOG=/tmp/hq-phx-land-leads.log
notify() { osascript -e "display notification \"$1\" with title \"Phoenix Land Leads\"" 2>/dev/null; }

echo "=== phx-land-leads run $(date) ==="
if ! python3 agents/phx_land_leads/find_leads.py; then
  notify "Pull FAILED or came back empty — data left unchanged. See $LOG"
  exit 1
fi

# Skip-trace step only runs once a real provider key is configured — put it in
# agents/phx_land_leads/.env (gitignored, never committed). No-op until then.
if [ -f agents/phx_land_leads/.env ]; then
  set -a
  source agents/phx_land_leads/.env
  set +a
fi
if [ -n "$SKIPTRACE_API_KEY" ]; then
  echo "--- skip-trace: key found, tracing top leads ---"
  (cd agents/phx_land_leads && python3 run_skip_trace.py) || { echo "skip-trace step failed, continuing"; notify "Skip-trace step failed (pull itself OK)"; }
else
  echo "--- skip-trace: no SKIPTRACE_API_KEY set, skipping ---"
fi

python3 agents/phx_land_leads/esl.py || echo "esl.py failed, continuing (leads keep no ESL stats this run)"   # Scottsdale ESL/NAOS estimate; slope cached by APN   # runs before verdict.py so slope risk is scored
if ! python3 agents/phx_land_leads/verdict.py; then   # don't publish data.js with missing/stale verdicts
  notify "verdict.py FAILED — nothing pushed. See $LOG"
  exit 1
fi
python3 agents/phx_land_leads/slope.py || echo "slope.py failed, continuing (leads keep no stored slope this run)"   # incremental USGS slope -> slope/<apn>.json; page falls back to live fetch
node agents/phx_land_leads/site_cache.mjs || echo "site_cache.mjs failed, continuing (page falls back to live parcel/site/zoning calls)"   # parcel+buildings+roads+zoning -> site/<apn>.json for new leads
python3 agents/phx_land_leads/track.py || echo "track.py failed, continuing"
python3 agents/phx_land_leads/make_slim.py || echo "make_slim.py failed, continuing (page just skips the early list preview)"   # slim.js = list-preview index for fast first paint
python3 agents/phx_land_leads/docs.py || echo "docs.py failed, continuing (page just omits the plat/deed links)"   # recorded plat/deed links per lead -> docs.json
python3 agents/phx_land_leads/audit.py | tee /tmp/hq-phx-land-audit.txt || true   # nightly top-10 self-check -> phx-land-leads/audit.md
python3 agents/phx_land_leads/strip_owners.py && node agents/phx_land_leads/encrypt_owners.mjs || { echo "owner strip FAILED, not publishing"; notify "Owner-info strip FAILED, nothing pushed. See $LOG"; exit 1; }   # owner names/addresses never go into the public repo
git add phx-land-leads/slope phx-land-leads/site 2>/dev/null   # new per-lead files (untracked dirs); never fail the job
if ! git diff --quiet -- phx-land-leads/audit.md phx-land-leads/data.js phx-land-leads/slim.js phx-land-leads/history.jsonl phx-land-leads/docs.json phx-land-leads/owners.enc.json || ! git diff --cached --quiet -- phx-land-leads/slope phx-land-leads/site || [ -n "$(git ls-files -o --exclude-standard phx-land-leads/history.jsonl)" ]; then
  git add phx-land-leads/audit.md phx-land-leads/data.js phx-land-leads/slim.js phx-land-leads/history.jsonl phx-land-leads/docs.json phx-land-leads/owners.enc.json agents/phx_land_leads/esl_cache.json
  git commit -m "phx-land-leads: daily pull $(date +%Y-%m-%d)"
  git push || notify "Pull OK but git push FAILED — dashboard not updated"
fi
python3 agents/phx_land_leads/summarize.py
echo "=== phx-land-leads done $(date) ==="
