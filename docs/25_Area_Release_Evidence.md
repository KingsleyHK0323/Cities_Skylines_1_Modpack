# Evidence required for a 25-area startup release

Status: planning and static reference analysis only. The intended first phase is an ordinary new city with all 25 native areas unlocked without debiting city funds. Existing-save and scenario behavior remain undecided; 81-area expansion is a separate phase. The current `StartupSnapshots.PrepareNativeSubmission` always refuses; the main project's additional `DisabledNativeStartupSubmission` also refuses, while the hosted workflow's direct source list omits that additional type. No hosted artifact or following game observation or write has been verified.

## Minimum paths and trade-offs

| Path | Minimum programming | Evidence and limits | Risk and authorization |
| --- | --- | --- | --- |
| Static reference review and synthetic checks | No new product code is needed merely to review the inspected reference or existing fake cases. The production unlock adapter is still missing. | Can examine the selected reference version's code paths and behavior under modeled inputs. Cannot establish actual game behavior, all 25 unlocks, absence of real debits, persistence, or compatibility. | Continue within the authorized local scope; no game or Steam launch is implied. A reference or fake result is not game acceptance. |
| Staged observation and, later, controlled writes in an isolated new city | Initial visual observation needs no new program. Testing this mod's automatic no-debit unlock requires a reviewed native adapter, credible current-city and execution-context boundaries, one-area-at-a-time result confirmation, and failure protection. Whether the area maximum or milestone needs intervention depends on the actual setup. A diagnostic UI is optional. | A controlled run can establish observations for its particular version, city and mod configuration. A native UI operation tests that operation, not this mod's automatic unlock. Observations alone do not establish every debit, hidden side effect, rollback or compatibility claim. | Game and Steam may change settings, autosaves, cloud state or achievements even when the mod only observes. Specify and authorize the environment and observation separately from any native setter, unlock, milestone intervention or other write; stop on an unknown result or unexpected effect without automatic retry or cleanup. |
| Player observes the game screen | No new program is required simply to look, provided the relevant area and balance information is visible. The mod still needs the actual adapter before its automatic 25-area result can be observed. | The player can report visible tiles and balance at particular times. Equal displayed balances do not exclude a debit offset by another transaction, rounding, delayed activity, or incomplete rollback. The screen alone does not prove hidden state or persistence. | The player may observe and report locally. Assistant-operated game access, screenshots or sharing require their own agreed scope; game and Steam side effects remain possible. |

Recommended sequence: retain the disabled submission while reviewing the smallest native adapter and its safety boundaries. If the user separately authorizes a suitable isolated environment, start with the observations that can actually be made there; use a diagnostic interface only if a selected question needs it. Only after a reviewable design and separate write authorization, test the actual adapter in stages, confirming each outcome and investigating the real transaction and side-effect paths before making a no-debit or rollback claim.

The independently reviewed reference exposes concrete `UIHelper.self` and `UILabel.text` access. That does not establish safe UI-thread use or panel lifetime in a running game, and it does not make a diagnostic UI a prerequisite for visual observation.

## Lifecycle and provenance, read-only first

- In an explicitly authorized disposable environment, establish the loading, provider, scheduler, unload and release behavior needed for an ordinary new city, including risks from duplicate, delayed, overlapping and replaced extensions. Consider a separate loaded city, scenario or editor only as needed to establish fail-closed behavior or support an explicitly authorized claim. A local event number or matching wrapper is not proof of the originating city.
- Establish a trustworthy current-city and provider identity, a generation boundary, and a way to reject stale or unregistered instances. The currently inspected callbacks do not provide authenticated city identity, so observing a few clean runs or all registered releases cannot establish this property. Keep submission disabled if the boundary cannot be proved.
- Verify scheduler submission, inline versus queued callback, cancellation, unload and exception ordering. Independently authenticate the actual simulation thread and complete pause state, including forced pause. `QueueSimulationThread` returning and the ordinary pause flag being false are insufficient. The inspected singleton lookup can create objects; it is not an established side-effect-free authentication method.
- If the optional diagnostic candidate is chosen for a live trace, establish a user-visible, default-off control and safe Unity UI-thread and panel-lifetime handling before using it. The candidate currently has neither activation nor display. Its fixed event codes and local labels can still encode identifying information; do not upload them or assume other game components cannot observe UI text. Other forms of authorized observation do not require this UI.

## Area state and native gates

- With separate approval for in-memory city-state reads in a disposable ordinary new city, check that each raw x and z is independently in 0–4, that the expected 25 distinct coordinates map to the inspected native indices, and that the area count and two passes agree. Retain only approved pass, fail or unknown summaries, not coordinates, tile flags, counts or city names. Matching reads alone do not prove atomicity or origin; establish a stable snapshot boundary and independently verify provenance.
- Investigate native eligibility and its ordering for already-owned, adjacent and nonadjacent tiles, the maximum area count and the relevant milestone. An eligibility preflight is not established as read-only: in the inspected reference it can initialize a zero maximum and invoke extension callbacks, and a later unlock invokes the native eligibility path again. An extension can change the computed adjacency Boolean after earlier checks. Check approved compatibility cases with other extensions and patches; a global milestone override is not an area-only solution.
- The inspected `IAreas.maxAreaCount = 25` setter is itself a game write and may dispatch milestone updates. Its timing, listeners, other-mod effects and failure behavior require separate design and explicit write authorization; merely observing the current maximum cannot prove that setting it is safe.
- Before proposing a scoped milestone intervention, prove exact call-site and nested-invocation identity, version compatibility, exception unwinding and behavior with other patches. A supplied Boolean, coordinates or claimed thread cannot exclude an unrelated nested call. No intervention is currently enabled.

## Evidence that read-only work cannot establish

- The `IAreas.UnlockArea(x, z, false)` call is void and may queue; it does not confirm success, establish unchanged funds, or prove causation. The inspected concrete `GameAreaManager.UnlockArea(index)` has a synchronous Boolean result, but `false` or an exception does not prove complete rollback and `true` does not prove same-city causation, no debit or persistence. Future native submission would need one authenticated adjacent candidate at a time, a confirmed newer same-city observation, and terminal handling for unknown or conflicting outcomes without automatic retry.
- Testing no debit, area-count and zone changes, terrain-patch failures, achievement effects, partial rollback, save/reload and compatibility requires a separately designed and expressly authorized controlled game-write phase. Funds and individual grid values must not be placed in the lifecycle diagnostic. A fail, crash, stale identity, unexpected side effect or uncertain outcome must stop the experiment; preserve the test state rather than cleaning or retrying automatically.
- The inspected native path can update zones and trigger an achievement before a later terrain result; a restored grid alone does not prove rollback. Any proposed handling of Steam, achievements or real save files needs its own scope, protection and authorization.

Only after these boundaries are supported by an implementable design, appropriate synthetic and reference checks, and separately authorized game evidence should Main consider a production adapter. Read-only observation by itself cannot establish safe writes, no debit or save compatibility.

Signature: OpenAI-Codex_Full_Map_Unlock_And_Expansion

## Single controlled write acceptance

Status: Not ready and not authorized. This contract records a future go/no-go gate only. No game or Steam operation was performed. The native submission entry remains unavailable.

### Preconditions

Do not begin a game session until every item below is satisfied:

1. Obtain separate explicit approval naming the game and subscribed build, the isolated disposable test environment, the exact mod deployment and activation method, the permitted native writes, the evidence to retain, and any save or Steam side effects. This document alone grants no permission.
2. Implement and review the production adapter and the one-run activation/status control. It must stop by default, accept only an ordinary new-game session, authenticate the current city/provider and lifecycle, establish the actual simulation thread and complete pause state, and make unload/cancellation atomic with the authorization check and native call. A supplied request field, wrapper reference, generation counter or queued callback is not proof of these properties.
3. Verify the exact game and ICities versions against the reference files used to build the exact reviewed source commit. Until this is independently demonstrated, GameVersionVerified remains false and the acceptance gate is closed. Do not use the single-tile research DLL or another diagnostic artifact as the production candidate.
4. Use a fresh disposable ordinary new city on a base 25-area map. Do not use a loaded save, scenario, editor, existing player data or the separate 81-area expansion. Record the initial unlocked count as B; do not assume it is one. If the grid is not exactly 25 distinct coordinates in the range 0–4, stop before any write.
5. Run only the reviewed candidate and required dependencies in the approved test setup. Identify other extensions or patches that can change eligibility, prices, milestones, area state or funds. If their effects cannot be isolated or accounted for, do not start.
6. Before the first call, verify the city mode, current city/provider, area count and all 25 tile states through a reviewed same-city observation. Establish a trustworthy baseline for city funds and a way to detect a land-purchase transaction. If any baseline is missing, inconsistent or unauthenticated, stop before writing.
7. Confirm that one target can be submitted at a time with requireMoney=false, with a fresh observation after each call. Do not change maxAreaCount, milestone arrays, global eligibility or other shared state as an implicit part of this test. Any such intervention requires a separate design and approval.

### One-run procedure and observable outcomes

The run is limited to this one disposable new city. Let B be its verified initial unlocked count; no more than 25 - B distinct area calls may be issued. Select only an adjacent locked area. After each native call, wait for a newer authenticated observation from the same city and provider before considering another call. A void return, successful queue submission, callback entry or displayed status is not itself a successful unlock.

Mark the run Pass for this exact build, version and city only if all of the following are observed:

- The session stayed in ordinary NewGame, and the same authenticated city/provider remained current for the entire sequence.
- Each call used requireMoney=false, targeted a previously locked in-range area, and was followed by a newer observation showing exactly that one target became unlocked and the unlocked count increased by one.
- The final observation shows 25 distinct in-range areas unlocked, with no unrelated area, zone or city change attributable to the test.
- The baseline and final funds match, and the reviewed transaction evidence confirms that the tested native path did not debit city funds. Equal displayed balances alone are insufficient; if transaction effects cannot be distinguished from other activity, the result is Unknown, not Pass.
- There was no unexpected payment prompt, exception, stale callback, duplicate submission, milestone change or other side effect.

Any failed or uncertain condition makes the run Fail or Unknown and prevents a release claim. Do not save or reload as part of this run; persistence and save compatibility require a separately approved test. Do not generalize one pass to other game versions, mod combinations, existing saves, scenarios or the 81-area expansion.

### Immediate stop conditions

Stop before issuing a call if the game version, mode, city/provider, thread, pause state, baseline or authorization is unknown. During the run, immediately issue no further calls if any target is not confirmed, a balance or transaction changes, area count and grid disagree, any unexpected state changes, an exception or timeout occurs, a callback is stale or duplicated, the city unloads or changes, another extension interferes, or the user asks to stop.

On a stop, treat an issued or queued call with no confirmed outcome as Unknown. Do not retry it, replay a callback, roll back shared state, continue to another tile, save over the test state, or clean up automatically. Preserve the disposable test state and report only the approved pass/fail/unknown summary. Keep player data, raw game logs and private research local; do not upload game DLLs or research artifacts.

### Current implementation gate

The production source does not meet these preconditions: StartupSnapshots.PrepareNativeSubmission always returns Unavailable; DisabledNativeStartupSubmission always refuses; there is no in-game activation/status control or production writer. The experimental adapter's ordinary Submit also always returns Unavailable; its private Core is not a production entry and its fake-provider checks do not authenticate a real city, simulation thread, lifecycle or transaction. The current 25-area sequence is not connected to a native game writer. The reference manifest still has GameVersionVerified=false.

Therefore the safe implementation boundary today is the read-only snapshot and pure candidate calculation. Enabling IAreas.UnlockArea, setting the area maximum, changing milestones, or connecting a scheduler would cross an unverified host and transaction boundary. Keep all such writes disabled until the preconditions and separate approval above are met.

Signature: OpenAI-Codex
