#!/bin/bash
# Diagnosis only, issue #238. Repeats the failed job's two tests side by side until the time is up.
# loop.sh <limits test file> <minutes> [with|alone]
end=$((SECONDS+$2*60)); n=0; bad=0; mkdir -p diag/out
while [ $SECONDS -lt $end ]; do
 n=$((n+1)); left=$((end-SECONDS+60)); other=
 if [ "$3" = with ]; then timeout $left node docs/testing/zoom_to_selection_browser_test.js . --browsers=chromium --drawing=svg >diag/out/sel.txt 2>&1 & other=$!; fi
 s=$SECONDS
 DEBUG=pw:protocol DEBUG_FILE=diag/out/protocol.txt timeout $left node -r ./diag/click_probe.js "$1" . --browsers=chromium --drawing=svg >diag/out/run.txt 2>&1; code=$?
 echo "run $n: exit $code in $((SECONDS-s)) s"
 grep -a PROBE diag/out/run.txt | cut -c1-1800
 if [ $code -ne 0 ] && [ $code -ne 124 ]; then
  bad=$((bad+1)); grep -av PROBE diag/out/run.txt | tail -20; mkdir -p diag/keep; tail -c 6000000 diag/out/protocol.txt | gzip > diag/keep/protocol-$n.txt.gz
 fi
 rm -f diag/out/protocol.txt; [ -n "$other" ] && { kill $other 2>/dev/null; wait $other 2>/dev/null; }
done
echo "TOTAL runs $n, failed $bad"; [ $bad -eq 0 ]
