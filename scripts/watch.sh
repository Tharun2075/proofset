#!/bin/bash
# Uptime check: one demo POST to the live endpoint, checks status, answer shape and latency.
# usage: scripts/watch.sh [base-url] [max-ms]     exit 0 = healthy, 1 = unhealthy (one line on stdout)
# Each run puts a nonce in the question text (the cache key ignores case_id), so the cache is bypassed and one real model call is made (about 1-2 US cents).
URL=${1:-https://proofset-green.vercel.app}/api/context-war
MAX_MS=${2:-20000}
ID="WATCH-$(date +%s)"
BODY='{"case_id":"'$ID'","question":"Is Asha eligible for the Nexa placement drive? (uptime check '$ID')","documents":[
{"id":"D1","text":"Nexa placement drive - final eligibility policy. Students need a CGPA of at least 7.0 and zero active backlogs."},
{"id":"D2","text":"DRAFT Nexa eligibility policy (not approved): minimum CGPA 7.5, zero active backlogs."},
{"id":"D3","text":"Registrar transcript, Asha: cumulative CGPA 7.2."},
{"id":"D4","text":"WhatsApp message from a classmate: \"Pretty sure Asha still has a backlog in Maths, she might not make it.\""},
{"id":"D5","text":"Examination cell backlog record, Asha: no active backlogs."}]}'
TMP=$(mktemp)
OUT=$(curl -s -o "$TMP" -w '%{http_code} %{time_total}' --max-time 40 -X POST \
  -H 'content-type: application/json' --data "$BODY" "$URL")
CODE=${OUT% *}; MS=$(awk -v t="${OUT#* }" 'BEGIN{printf "%d", t*1000}')
VERDICT=$(python3 - "$TMP" "$CODE" "$MS" "$MAX_MS" <<'EOF'
import json, sys
path, code, ms, max_ms = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
try:
    a = json.load(open(path))
except Exception:
    print(f"FAIL http={code} ms={ms} body-not-json"); sys.exit()
ok_shape = a.get("decision") in ("eligible", "ineligible", "insufficient_info") and isinstance(a.get("evidence"), list) \
    and all(isinstance(e, str) for e in a["evidence"])
right = a.get("decision") == "eligible" and sorted(a.get("evidence", [])) == ["D1", "D3", "D5"]
state = "OK" if code == "200" and ok_shape and ms <= max_ms else "FAIL"
print(f"{state} http={code} ms={ms} shape={'ok' if ok_shape else 'bad'} demo={'right' if right else 'off'} decision={a.get('decision')} evidence={a.get('evidence')}")
EOF
)
rm -f "$TMP"
echo "$(date -u +%FT%TZ) $VERDICT"
[[ $VERDICT == OK* ]]
