#!/bin/sh
# Drives the real Worker under `npm run dev`: a node one-liner is the tab, curl is the agent.
# Usage: sh smoke.sh [base], base defaults to http://127.0.0.1:8787. Takes about 30 s.
set -u
base=${1:-http://127.0.0.1:8787}
secret="smoke-$$-$(date +%s)"
token=$(node -e 'console.log(require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex").slice(0, 32))' "$secret")
room="$base/r/$token"
dir=$(mktemp -d)
fail=0

check() {
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted $2, got $3"; fail=1; fi
}

status() {
  curl -s -o /dev/null -w '%{http_code}' "$@"
}

# The fake tab: proves the room, answers every call with a fixed document, never answers a wait.
# With "quit" it closes its own socket once proved, and prints how the close ended and how long it took.
tab() {
  exec node -e '
    const ws = new WebSocket(process.argv[1]);
    const at = { quit: 0 };
    ws.onopen = () => ws.send(process.argv[2]);
    ws.onclose = (e) => {
      if (!at.quit) return console.log("closed", e.code, e.reason);
      console.log("quit", e.code, e.wasClean, Date.now() - at.quit < 1000 ? "fast" : "slow");
    };
    ws.onmessage = (m) => {
      const frame = JSON.parse(m.data);
      if (frame.proved && process.argv[3] === "quit") {
        at.quit = Date.now();
        return ws.close(1000, "bye");
      }
      if (frame.proved) return console.log("proved");
      if (frame.path.endsWith("/wait")) return;
      ws.send(JSON.stringify({ id: frame.id, status: 200, type: "text/markdown", body: "# Smoke\n" }));
    };
  ' "$(echo "$room" | sed 's/^http/ws/')/host" "$1" "${2:-}"
}

until_line() {
  for _ in 1 2 3 4 5 6 7 8 9 10; do grep -q "$2" "$1" 2>/dev/null && return 0; sleep 0.5; done
  return 1
}

check "unknown path answers 404" 404 "$(status "$base/nope")"
check "no tab answers 503" 503 "$(status "$room/doc")"

tab wrong >"$dir/wrong" &
until_line "$dir/wrong" closed
check "a wrong secret is refused" "closed 4003 refused" "$(cat "$dir/wrong")"
check "after a refusal calls still answer 503" 503 "$(status "$room/doc")"

# 500,001 two-byte characters: 1,000,002 bytes, half the cap in characters.
node -e 'process.stdout.write("é".repeat(500001))' >"$dir/big"
node -e 'process.stdout.write("é".repeat(500000))' >"$dir/full"
check "a long body is refused by its length before the room" 413 "$(status -X PUT --data-binary @"$dir/big" "$room/doc")"

tab "$secret" quit >"$dir/quit" &
until_line "$dir/quit" quit
check "a tab closing its own socket ends clean and fast" "quit 1000 true fast" "$(cat "$dir/quit")"

tab "$secret" >"$dir/tab" &
pid=$!
until_line "$dir/tab" proved
check "the tab proves the room" proved "$(head -1 "$dir/tab")"
check "a call is answered by the tab" "# Smoke" "$(curl -s "$room/doc")"
check "the answer keeps the tab's type" "text/markdown" "$(curl -s -o /dev/null -w '%{content_type}' "$room/doc")"
check "no CORS header" 0 "$(curl -si "$room/doc" | grep -ci '^access-control')"

check "an answer is not sniffed" nosniff "$(curl -si "$room/doc" | tr -d '\r' | sed -n 's/^x-content-type-options: //ip')"
check "an answer is sandboxed" sandbox "$(curl -si "$room/doc" | tr -d '\r' | sed -n 's/^content-security-policy: //ip')"
check "a chunked body of 1,000,002 bytes is counted in the room" 413 "$(status -X PUT -H 'transfer-encoding: chunked' --data-binary @"$dir/big" "$room/doc")"
check "a body of exactly 1,000,000 bytes passes" 200 "$(status -X PUT --data-binary @"$dir/full" "$room/doc")"

sleep 12
check "after 12 s idle the room still reaches the tab" "# Smoke" "$(curl -s "$room/doc")"

status "$room/wait" >"$dir/first" &
sleep 1
check "a newer wait takes over and is held, for=3 answers 204" 204 "$(status "$room/wait?for=3")"
check "the older wait answers 409" 409 "$(cat "$dir/first")"

status "$room/wait?for=30" >"$dir/held" &
waiter=$!
sleep 1
kill "$pid"
wait "$waiter"
check "killing the tab mid-wait answers 503" 503 "$(cat "$dir/held")"

rm -rf "$dir"
exit "$fail"
