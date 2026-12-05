# Default V2 map pack merges

Whenever a contributor pack is merged or the default V2 pack is replaced,
follow and update the merge checklist and open issues in
[`docs/V2_DEFAULT_PACK.md`](docs/V2_DEFAULT_PACK.md). This includes auditing both
player-following rules and game-entrance bindings, not only images/checks.
Report newly assigned, missing and uncertain associations to Symon each time.
Regenerate [`docs/V2_PACK_CHECKLIST.md`](docs/V2_PACK_CHECKLIST.md) with
`npm run audit:v2Pack` and link to that complete report in the handoff.

# Commit message handoff

After any change ready to commit and push, include a suggested commit message
in the handoff without waiting for a request. Check the full working tree
against `HEAD` so the message covers all pending changes, not just the current
task. Use a concise English title and, when needed, a short description with
one change per line, no leading hyphens and no trailing periods. Do not commit
or push unless requested.
