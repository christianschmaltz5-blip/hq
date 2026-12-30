#!/usr/bin/env python3
"""Last step before publishing: move owner names/mailing addresses out of the PUBLIC data.js.
Writes them to ~/Documents/phx-lead-notes/owners.json (private, local, never in the repo) and strips them from data.js.
owners.enc.json (encrypted, same Keychain passphrase as contacts) is made by encrypt_owners.mjs; the page decrypts it in the browser.
Keeps the flags the pipeline needs without names: ownerUnlikely (owner penalty). Safe to re-run: already-stripped leads are skipped."""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verdict

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "phx-land-leads" / "data.js"
PRIVATE = Path.home() / "Documents" / "phx-lead-notes" / "owners.json"
FIELDS = ("ownerName", "ownerMailAddress", "registeredAgent")


def compact(d):
    """The published file: no indentation (a third smaller to load), one lead per line so daily git diffs stay readable."""
    J = lambda v: json.dumps(v, separators=(",", ":"))
    head = ",".join(f"{J(k)}:{J(v)}" for k, v in d.items() if k != "leads")
    return "{" + head + (",\n" if head else "") + '"leads":[\n' + ",\n".join(J(l) for l in d["leads"]) + "\n]}"


def main():
    text = DATA.read_text()
    m = re.search(r"window\.PHX_LAND_LEADS = (\{.*\});", text, re.S)
    d = json.loads(m.group(1))
    owners = json.loads(PRIVATE.read_text()) if PRIVATE.exists() else {}
    n = 0
    for l in d["leads"]:
        if not any(l.get(k) for k in FIELDS):
            continue
        owners[l["apn"]] = {k: l[k] for k in FIELDS if l.get(k)}
        if verdict.owner_penalized(l):
            l["ownerUnlikely"] = True
        name = l.get("ownerName")
        if name:   # reasons text quotes the owner name
            l["reasons"] = [r.replace(name, "this owner") for r in l.get("reasons") or []]
        for k in FIELDS:
            l.pop(k, None)
        n += 1
    PRIVATE.parent.mkdir(parents=True, exist_ok=True)
    PRIVATE.write_text(json.dumps(owners))
    DATA.write_text(text[:m.start(1)] + compact(d) + text[m.end(1):])
    print(f"stripped owner info from {n} leads; {len(owners)} owners in {PRIVATE}")


if __name__ == "__main__":
    main()
