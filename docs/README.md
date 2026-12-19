# Agent review docs

These guides tell AI coding agents how to work on **Avrohan**. They sit next to the root [`AGENTS.md`](../AGENTS.md) and follow the same pattern as Kaksha's and Vicharan's.

Every specialist doc is role-based. Each opens with a **Your role** block (who you are, what you own, what you hand off, mindset, what "done" means) and lists the **standards and official docs** that role follows. See [`ROLES.md`](ROLES.md) for the full persona map and hand-off order.

## Read order

| Doc | Role | When to read |
| --- | --- | --- |
| [`../AGENTS.md`](../AGENTS.md) | How to build in this repo | Always, before coding |
| [`ROLES.md`](ROLES.md) | Which persona to adopt, in what order | When choosing a review or design pass |
| [`SOFTWARE_ARCHITECT.md`](SOFTWARE_ARCHITECT.md) | System architect | Something new; "where does this live?"; mission file format |
| [`TECH_STACK.md`](TECH_STACK.md) | Front-end platform engineer | Before adding, upgrading or first using any library API |
| [`EDL_REVIEW.md`](EDL_REVIEW.md) | EDL and trajectory engineer | Event times, altitudes, speeds, interpolation, scene scale, any number on screen |
| [`QC.md`](QC.md) | Senior QA engineer | Before finishing a feature or bugfix; when asked to test |
| [`CODE_QUALITY.md`](CODE_QUALITY.md) | Senior software engineer (quality) | After writing code; before claiming done |
| [`CRAFT_REVIEW.md`](CRAFT_REVIEW.md) | Product / craft engineer | Readout, timeline, phase notes, copy, colour, models, camera, motion |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md) | Accessibility engineer | Controls, focus, text alternatives, reduced motion, mobile |
| [`SAFETY_REVIEW.md`](SAFETY_REVIEW.md) | Security and compliance engineer | Mission data, imagery, terrain, models, licences, dependencies, deploy |

Reference docs (content, not roles):

| Doc | Holds |
| --- | --- |
| [`ROADMAP.md`](ROADMAP.md) | Milestones M0 to M4 and Later; what is in scope now |
| [`data-sources.md`](data-sources.md) | Where every number and asset must come from, its licence and credit line |
| [`known-limits.md`](known-limits.md) | What is interpolated, simplified or stylised; mirrored in the app from M3 |

## Rule

Agents must not skip these docs because a task "looks small." One placeholder flipped to `verified: true` without a source tells every visitor something false, and one copied model or texture breaks the project's originality rule.
