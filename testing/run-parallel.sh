#!/usr/bin/env bash
# The whole kit in parts, side by side. Each part gets its own sealed-off copy of everything it touches: network
# (so the ports don't clash), processes, /tmp, database, .env.local and Next's cache. Build the app first
# (npm run build). Needs root on Linux.
#   testing/run-parallel.sh [parts, default 4]       results: /tmp/padelmate-parts/part-N.log
#   ONLY="roles hire" testing/run-parallel.sh 2      just these browser tests, split over the parts
#   CMD="node testing/store-shots.mjs" testing/run-parallel.sh    one command of your own against one sealed copy
# phone-speed measures time, so it runs by itself at the end.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); N=${1:-4}; OUT=/tmp/padelmate-parts${CMD:+-cmd-$$}; rm -rf "$OUT"; mkdir -p "$OUT"
[ -x /tmp/postgrest ] && cp /tmp/postgrest "$OUT/postgrest"
touch "$ROOT/.env.local"
part() { # name, command
  unshare --net --mount --pid --ipc --fork --mount-proc bash -c '
    set -e; ROOT=$1; OUT=$2; NAME=$3; CMD=$4
    mkdir -p /mnt/out-$NAME; mount --bind "$OUT" /mnt/out-$NAME
    mount -t tmpfs -o mode=1777 tmpfs /tmp; mount -t tmpfs -o mode=1777 tmpfs /dev/shm
    python3 -c "import socket,fcntl,struct; s=socket.socket(); fcntl.ioctl(s,0x8914,struct.pack(\"16sH14x\",b\"lo\",0x49))" # loopback up
    [ -x /mnt/out-$NAME/postgrest ] && cp /mnt/out-$NAME/postgrest /tmp/postgrest
    mkdir -p /tmp/next-up /tmp/next-work; mount -t overlay overlay -o lowerdir="$ROOT/.next",upperdir=/tmp/next-up,workdir=/tmp/next-work "$ROOT/.next"
    cp "$ROOT/.env.local" /tmp/env.local; mount --bind /tmp/env.local "$ROOT/.env.local"
    export npm_config_prefer_offline=true npm_config_update_notifier=false
    cd "$ROOT"; bash testing/up.sh --no-build > /tmp/up.log 2>&1 || { cat /tmp/up.log; echo "PART FAILED TO START"; exit 1; }
    set +e; eval "$CMD"; code=$?; mkdir -p /mnt/out-$NAME/$NAME; cp /tmp/padelmate-*.out /tmp/padelmate-app.log /mnt/out-$NAME/$NAME/ 2>/dev/null; exit $code
  ' part "$ROOT" "$OUT" "$1" "$2" > "$OUT/$1.log" 2>&1
}
if [ -n "${CMD:-}" ]; then part cmd "$CMD"; code=$?; cat "$OUT/cmd.log"; rm -rf "$OUT"; exit $code; fi
pids=(); for i in $(seq 1 "$N"); do part "part-$i" "SHARD=$i/$N ONLY='${ONLY:-}' SKIP=phone-speed bash testing/run.sh" & pids+=($!); done
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done
if [ -z "${ONLY:-}" ]; then part speed "ONLY=phone-speed bash testing/run.sh" || bad=1; fi
grep -h "FAIL" "$OUT"/*.log
echo "Files run: $(cat "$OUT"/*.log | grep -c '  ·  ')   Not a clean pass:"; grep -h "  ·  " "$OUT"/*.log | grep -vE "^[0-9]+ passed, 0 failed|passed  ·|ok  ·|all good|checks passed"
[ $bad -eq 0 ] && echo "ALL PARTS PASSED" || echo "SOMETHING FAILED"
exit $bad
