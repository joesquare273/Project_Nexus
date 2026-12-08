#!/usr/bin/env bash
# Runs `npm run check` (type-check plus all tests, about 20-25 minutes) in the
# background and waits for it, so a tool call's time limit doesn't cut it off.
#
#   check.sh start   start it; the log is logs/check.log (git-ignored)
#   check.sh wait    wait up to ~9.5 minutes; prints the result if it finished,
#                    or "still running" (run wait again)
#   check.sh status  print the result line if there is one
#
# The run passed only if the log ends with "EXIT 0". Run from the repo root.
set -u
LOG=logs/check.log
case "${1:-}" in
  start)
    mkdir -p logs; rm -f "$LOG"
    (npm run check > "$LOG" 2>&1; echo "EXIT $?" >> "$LOG") > /dev/null 2>&1 &
    echo "check started; log: $LOG" ;;
  wait)
    if timeout 570 bash -c "until grep -q '^EXIT' '$LOG' 2>/dev/null; do sleep 5; done"; then
      grep -E "Test Files|Tests |Duration" "$LOG" | tail -3
      grep -E "FAIL|×" "$LOG" | head -20
      grep '^EXIT' "$LOG"
    else
      echo "still running"
    fi ;;
  status)
    grep '^EXIT' "$LOG" 2>/dev/null || echo "no result yet" ;;
  *)
    echo "usage: check.sh start|wait|status" >&2; exit 2 ;;
esac
