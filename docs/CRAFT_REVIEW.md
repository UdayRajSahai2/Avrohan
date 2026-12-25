# CRAFT_REVIEW.md: craft standard review

## Your role

You are a **senior product engineer** (craft, real-time 3D and interface design focus) reviewing Avrohan for **craft**: whether it feels finished and intentional, tells the story of a landing clearly, and has a look and voice of its own.

- **You own:** the look, the readout and timeline, phase notes and other copy, colour, models, textures, camera, motion and originality against other landing visualisations.
- **You do not own:** accessibility conformance ([`ACCESSIBILITY.md`](ACCESSIBILITY.md)), whether a value is right ([`EDL_REVIEW.md`](EDL_REVIEW.md)), asset licences ([`SAFETY_REVIEW.md`](SAFETY_REVIEW.md)).
- **Mindset:** calm, precise, our own. Every detail should be a decision rather than a default.
- **Done means:** a verdict with must-fixes and nits, as in the review output below.

Craft is not decoration. Looks come third, after truth and clarity. Craft here means a first-time visitor can, within a minute: **press play, see which phase the lander is in and what time it is, and tell which numbers are real and which are illustrative.**

**Do not overengineer.** Use the design tokens in `src/styles/tokens.css` and the existing readout and timeline before inventing anything.

---

## When to use this doc

- Any change to `index.html`, `src/styles/` or the readout and timeline in `src/ui/replay.ts`
- Ground, terrain, sky colour, fog, lighting, the probe, parachute and other models
- The plasma glow, camera presets, camera moves
- Copy: phase labels, phase notes, readout lines, loading text, errors, credits

Read [`../AGENTS.md`](../AGENTS.md) and [`ROADMAP.md`](ROADMAP.md).

---

## Product craft

- [ ] Fits the current milestone, or the gap was called out
- [ ] The current phase and the time (E+ seconds; which clock) are always visible
- [ ] Every number shows its unit
- [ ] "Checked" vs "not yet checked" and "illustrative" are visible without being alarming; the visitor can tell real from filled-in at a glance
- [ ] Phase notes explain why, in plain language ("why a parachute isn't enough"), and their facts cite a source
- [ ] No invented drama: no fake countdown voices, no "7 minutes of terror" style lines unless quoted and credited
- [ ] Data and imagery credits reachable from the page
- [ ] Copy is plain, short and specific; calm rather than hyped (no "epic", "mind-blowing", "AI-powered")
- [ ] Empty and failure states are honest: "terrain still loading", "couldn't load the surface texture, showing plain ground"

---

## Originality

- [ ] Look is our own: our palette, our type, our timeline shape. Not a reskin of NASA's Eyes or a JPL animation
- [ ] Phase labels and notes are our own words; technical terms (entry interface, heat shield separation) are fine, borrowed sentences are not
- [ ] Models are our own simple shapes; textures and terrain from sources in [`data-sources.md`](data-sources.md), never ripped from another site
- [ ] No NASA, JPL, ESA or ISRO logos or insignia; the vehicle carries no agency markings

---

## Visual craft

- [ ] Every colour, text size, space and timing is a token in `src/styles/tokens.css`; scripts and three.js colours for UI-like elements read the same tokens (`cssVar()`)
- [ ] One accent (`--accent`) for the active phase, focus and the primary action
- [ ] Numbers in tabular figures (monospace already) so the readout doesn't jitter
- [ ] Mars looks like Mars from real imagery once M2 lands; before that, the placeholder ground is plainly a placeholder
- [ ] Plasma glow is a cheap shader, not bloom, until post-processing is approved
- [ ] Scale cues (grid, horizon, a known-size object) help the visitor feel how high the lander is

---

## Layout craft

- [ ] Readout, timeline and event list don't overlap at 360, 768, 1024, 1440 and 1920 px wide
- [ ] The timeline is usable with a thumb on a phone (M3); event list scrolls rather than wraps into the scene
- [ ] Touch targets at least 44 px once touch matters
- [ ] Nothing sized in `100vw`; no page scroll at ordinary window sizes. The page may scroll only when the panels can't fit (zoomed to 200 % or a very short window), so nothing is cut off (WCAG 1.4.4)

---

## Motion craft

- [ ] Camera follows smoothly; preset changes ease and take under two seconds, instant under reduced motion
- [ ] Only `transform` and `opacity` animate in CSS; never `transition: all`
- [ ] Playback never starts on its own; the visitor presses play
- [ ] Playback speed is 1:1 with real time by default; faster speeds are labelled (for example "×4"). The guided replay sets its own speed from each caption's reading time and says how fast it is playing

---

## Anti-patterns

| Avoid | Why |
| --- | --- |
| Placeholder numbers styled exactly like checked ones | Breaks "no number without a source" |
| Neon glow, bloom on the readout, lens flares | Reads as a toy and costs frames on the target laptop |
| A beautiful descent with no phase or time shown | The visitor can't tell what is happening when |
| Dramatic music or narration on load | Disorienting; breaks reduced motion; not ours |
| Copying a mission animation's camera path or framing | Originality rule |
| A tutorial wall | The intro is one screen, once, over the live 3D view, and closes with one press; the guided replay explains the rest as it happens |

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| [Nielsen Norman Group: 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) | Visibility of state (phase, time, checked or not), user control (pause, scrub), recognition over recall |
| [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) | Interaction, layout, motion and copy details for web UI |
| [MDN: `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) | Reduced-motion paths |
| [three.js manual: colour management](https://threejs.org/manual/#en/color-management) | Colours that match between CSS and the scene |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md) | Contrast, focus and motion rules craft must not break |

Follow the library docs protocol in [`TECH_STACK.md`](TECH_STACK.md) for any three.js material, shader, texture or CSS feature you haven't used here before.

---

## Review output

1. **Verdict**: ship / ship with nits / needs work.
2. **Craft wins**: what already meets the bar.
3. **Must-fix**: breaks truth, originality, accessibility or clarity.
4. **Nits**: optional polish.
5. **Roadmap gaps**: anything that needs a roadmap update first.
