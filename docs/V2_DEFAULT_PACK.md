# V2 Default Map Pack

`src/v2/data/default-map-pack.zip.1` and `.zip.2` are consecutive binary pieces
of the same source ZIP. Keeping them split stays below GitHub's file size
limit. Vite serves or publishes a catalogue and individual, content-hashed
images from this source, so browsers do not download the archive on startup.
The map downloads its own image when opened. Editor imports and exports still
use a single standard ZIP. Untouched defaults are not saved to IndexedDB;
edited drafts keep local image copies and can reopen without the public pack.

The pack keeps the **Sky Added** (v0.3) Sky and Skyloft areas and Ray's
**SSHD-Lanayru-V18** region with its Past/Present annotations. On 2026-11-22,
Faron and Eldin were replaced from **Faron-Mapping-V5.zip** and **Eldin.zip**.
On 2026-11-24, Lehonno's **Silent-Realm-and-Sky-Keep.zip** added three maps:
Sky Keep, the Goddess's Silent Realm and Din's Silent Realm. The 310 checks moved
from Skyloft and Eldin Volcano remain counted by those parent maps in vanilla.
Ray's **Faron-V6.zip** replaced the Faron placements except for Farore's Silent
Realm. The other provinces, Skyloft and Lehonno's three new maps are unchanged.
Existing child links are preserved so the Faron overview still counts 5,875
checks.
Ray's **Realms-V2.zip** then replaced only Farore's and Nayru's Silent Realm
layouts. The individual markers are kept as authored; shuffled relic positions
are not verified per seed. Both trial returns now have physical game links.
On 2026-11-25, Ray's **Refresh-V3.zip** replaced the full layout, merged both
Knight Academy floors and added the boss and reward maps for Earth Temple and
Fire Sanctuary. The Academy's six arrivals now share one map. Six links were
marked as children so the province and dungeon totals still include the
detailed maps; Skyloft now also counts 11 previously unaggregated Academy checks.
On 2026-11-29, Ray's **UpdateV2.zip** added Thunderhead, Bamboo Island, Beedle's
Island, Beedle's Airshop, Inside the Goddess Statue and Isle of Songs. It also
updated The Sky, Bug Heaven and Fire Dragon's Lair artwork, adjusted Fire
Sanctuary placements, and added the Owlan delivery note. Ray's full hierarchy
is preserved, including Hall of Robots under LMF Boss Room and Volcano Caves
under Volcano Summit.
The rust-client catalogue at e767692 uses 14,881 AP locations. The tracker
includes 34 additional logic entries. The default pack places 14,723 distinct
checks across 83 maps. Fresh workspaces and **New pack** use this layout.
All 83 images were preserved. Edited local drafts remain separate.

### Catalogue migration at e767692

- Keep existing marker IDs for the same physical objects across renames.
  Both generators use `scripts/sshdStableChecks.json` for renamed checks and
  reused names. Compare stage, room, layer and object before updating this
  table. Blade IDs follow their parent patch. Remove retired references.
- On Skyloft, check the estimated position of Central Skyloft Grass Patch 29
  and its 77 blades at (795, 230) in game. Sign 7 shares the Bazaar marker
  at (908, 700). Verify both against Wesley's screenshots.
- The previous marker at (325, 878) also contained patch 5. Place it in
  Waterfall Cave with patches 27 and 28 after verifying their positions.
  Lanayru Mine patches 10, 11, 18, 44 through 47, 49, 57, 62 and 63
  also need placement and Past/Present verification. These 14 patches
  and 178 blades remain available in the editor's unplaced list.
- Wesley confirmed Sealed Temple pots 1 through 12 are all in the present.
  Keep their existing markers and IDs. Only the four Temple of Hylia pots
  require access to the past.
- No new entrance bindings or player-following rules. The audit still finds
  74 of 310 links bound, 55 to verify, 26 to add, 187 of 188 arrivals mapped
  and 111 rules on 79 maps. See the checklist below for exclusions.

Existing IndexedDB drafts take precedence, including older default packs.
Updating the deployed ZIP never replaces an existing local draft. Export a
backup before intentionally replacing a draft with **New pack**.

The V1 tracker does not load this archive.

V2 markers scale with the available viewport and zoom, independently of image
resolution. Their minimum, maximum
and native sizes are in `src/v2/markerSizing.ts`. Use the Marker size slider to
reduce those rendered sizes to 50% without changing map zoom. Unfinished checks
retain their counts even on small markers; completed markers have no count.
Dense placements may still overlap at extreme zoom-out; zooming in restores
space and numeric labels without changing authored coordinates.

Current dimensions are 7 px minimum, 19 px at the reference viewport and 38 px maximum.
The reference drawing area is 843 x 465 px, excluding 48 px of canvas padding.
Twice that available width and height produces 38 px markers. All maps use the
same reference dimensions, regardless of their actual image resolution.
Increase the maximum to allow more growth on large displays without changing
small viewports. Changing the native size affects all viewport scales.

Existing interaction tests use a frozen V1 layout fixture. Separate bundled-pack
browser tests exercise the contributor default, resizing, New pack and draft
preservation.

The editor's map hierarchy is separate from map links. The default pack fills
in missing geographic parents via `src/v2/defaultPackHierarchy.ts` so every
map rolls up to The Sky. When merging another layout, check new or renamed
maps and reparented branches. The hierarchy determines which checks roll up;
entrance links still resolve to their actual destination before counting.

## Required checks on every pack merge

Use the [exhaustive association checklist](V2_PACK_CHECKLIST.md) as the working
list. It distinguishes source markers to add, existing markers to verify,
arrivals without a map, and player-following rules to check in game.

1. Audit the newly merged maps against `src/v2/defaultPackTracking.ts`. Use the
   APWorld stage table and documented room/layer conditions, not map names alone.
   Move broad province rules to detailed maps when justified and retain safe
   fallbacks for unidentified rooms. A layer is not necessarily a floor.
2. Audit `src/v2/defaultPackEntrances.ts` against the new map names, physical
   markers and the checked-in SSHD logic dump. Check both directions: the source
   marker uses the AP exit ID; the destination map owns the AP arrival ID. Use
   APWorld entrance spawn/exit metadata where needed. Preserve contributor-authored
   entrance IDs. Never bind a shortcut, a duplicate door, or a generic marker by
   matching its destination name alone. Check the actual marker position or leave
   it fixed until confirmed. Several arrivals can share one destination map.
3. Run `npm run audit:v2Pack` to regenerate the complete checklist from the
   merged default and its curated associations. Keep manual findings and
   decisions in this file or the curated tables, not in the generated report.
   Verify the totals and real default pack tests, including vanilla routing,
   unknown/shuffled destinations, and aggregated check counts. Update this ledger
   and tell Symon what changed, what is missing and what still needs in-game
   verification. Include a link to the checklist. `npm run check:code` rejects
   a stale report. Do not overwrite IndexedDB drafts.

Both curated tables are applied to the bundled default without rewriting the ZIP
images. They are part of the pack for fresh workspaces, **New pack**, and exports
thereof. Imported packs and existing local drafts are not retroactively edited.

## Open association checks

### Player following

- Current baseline: 79 of 83 maps (111 rules), excluding the Eldin Province
  navigation overview and three gameplay maps. Validate with a real Rust build
  that publishes `tracker_location`, especially full stage suffixes, room/layer
  updates, and a snapshot when the tracker connects after Link is already in game.
- Verify that `S000`, `S200` and all nine `D003_*` stages open the new maps.
  Sky Keep is one authored image for all of its rooms.
- Follow Player for the revised Silent Realms still uses `S100` and `S300`.
  Verify entry and return in a real trial shuffle seed.
- Thunderhead uses `F023`; Isle of Songs interior uses `F010r`. Bug Heaven
  shares `F023`: layer 13 is referenced during the minigame, but a normal
  landing discriminator is not confirmed, so use Thunderhead as the fallback.
- The statue interior uses `F008r` and Beedle's Airshop uses `F002r`. Use
  `F019r` for Bamboo Island interior. The exteriors of Bamboo Island, Beedle's
  Island and Lumpy Pumpkin share `F020` and fall back to The Sky. Lumpy Pumpkin
  interior still uses `F011r`. Confirm these transitions with live telemetry.
- Ancient Cistern B1 now uses `D101` room 4, based on its four placed checks.
  Verify it live and look for additional basement rooms. Sandship B3 still has
  no rule. Sandship's
  escape stage stays on the province fallback; verify any remaining unclassified
  rooms in the three dungeons with split floors.
- Knight Academy now uses `F001r` for both floors, including shared room 0.
  Confirm the transition between Skyloft and both floors in game. Verify the
  four room-specific stages `B200`, `B210`, `B201` and `B201_1` on entry
  and return from the new boss and reward maps.

### Entrance randomizer

- Current baseline: 74 physical links out of 310, and 187 arrival IDs out of
  188. The rest of the map links include navigation shortcuts, not 236 missing
  connections. Both manual and compatible Rust discoveries route verified
  links; see [V2 Autotracking](V2_AUTOTRACKING.md).
- Confirm the six new directions for Sky Keep and the two Silent Realms in a
  real dungeon/trial ER seed, including their returns.
- Check marker positions before binding the individual doors in Knight Academy,
  Sparring Hall, Bazaar, Waterfall Cave, Lumpy Pumpkin, the Great Tree, Mogma
  Turf, Temple of Time north/south, Construction Bay upper/lower and Pirate
  Stronghold top/side. Their arrivals are already assigned where the map exists.
  Knight Academy's generic Skyloft link is fixed until each physical door can
  be identified. The new boss and reward links are fixed dungeon routes.
- Add or verify actual source markers for the Sandship exit, Lake Floria return
  and Volcano Summit toward Fire Sanctuary's exterior. The
  existing map overview and **Back to** shortcuts are not those exits. Bird
  statue landings are mapped as destinations; the province links are not treated
  as individual dives. The spawn itself does not have a physical map marker.
- Verify both statue door directions in an interior ER seed. The Bamboo Island
  and Isle of Songs maps each own both their interior and exterior arrivals
  because they cover both sets of checks. Add or confirm four physical door
  markers for these two entrances and their returns; the inter-map shortcuts
  are not the doors. Beedle's Airshop is not in the current shuffle pool.
- The ten Skyloft house arrivals use Skyloft as a coarse destination. Their
  individual door markers and dedicated interior maps are still missing. The
  synthetic SSHD Start Entrance is intentionally excluded. Test both coupled
  and decoupled ER in game.
- Verify province landings in a real session: the randomizable region entrance
  is logical and does not have physical exit metadata in the current APWorld.
  Do not infer the original landing from a later visit to a bird statue.
