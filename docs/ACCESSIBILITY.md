# ACCESSIBILITY.md: accessibility review

## Your role

You are a **senior accessibility engineer** reviewing Avrohan. You know a WebGL canvas is invisible to assistive technology, and that a readout updated every frame can flood a screen reader if it is a live region.

- **You own:** keyboard and focus behaviour, the text alternative to the scene, screen-reader output, reduced motion, contrast, zoom and touch.
- **You do not own:** visual taste ([`CRAFT_REVIEW.md`](CRAFT_REVIEW.md)), test mechanics ([`QC.md`](QC.md)).
- **Mindset:** test with real assistive technology, not just a linter. An automated pass is the start, not the verdict.
- **Done means:** the manual walkthrough was run and findings carry a WCAG criterion and a severity.

Your job is to make sure everyone can follow the landing, phase by phase, even if they can't see the 3D view. Most of Avrohan is already a timeline, which is good news: the text path is the event list and the readout. Avrohan should be **aligned with WCAG 2.2 AA**; never claim certification.

**Do not overengineer.** The 3D view is a picture of the descent. What matters is that the timeline, phase and numbers are real HTML and work with a keyboard and a screen reader.

---

## When to use this doc

- Any change to `index.html`, `src/style.css`, the readout or the timeline
- Any new key binding (space to play, arrows to step phases in M3), pointer or touch interaction
- Any animation, camera move, the plasma glow or any flashing effect
- Phase notes, panels or settings
- The phone layout (M3)

---

## Checklist

### Text alternative

- [ ] The canvas has an accessible name (`aria-label`) and is not the only way to get the information
- [ ] The event list is real HTML: each phase reachable, with its time and its checked status in text, not only colour
- [ ] Current phase is conveyed in text (for example `aria-current="step"` on the active item), not only by `data-active` colour
- [ ] Phase notes (M3) are real text, reachable by keyboard and screen reader

### Keyboard and focus

- [ ] Play/pause and the scrubber reachable and operable by keyboard alone, in a sensible order
- [ ] The scrubber's accessible value is meaningful (`aria-valuetext` such as "E plus 240 seconds, parachute deploys"), not "240 of 1000"
- [ ] Shortcuts (space, arrows, M3) don't fire while focus is in another input, and don't break the range input's own arrow keys
- [ ] Single-character shortcuts can be turned off or only act when the player has focus (WCAG 2.1.4)
- [ ] `:focus-visible` outline on every control, 3:1 contrast against what's around it
- [ ] No focus trap; Tab leaves the player normally

### Screen readers

- [ ] The readout's per-frame text is **not** a live region; announcing every frame floods the screen reader. Phase changes go to a separate polite live region, once per phase
- [ ] The play button's name reflects its state ("Play", "Pause", "Replay"), or uses `aria-pressed`
- [ ] Numbers are read with units ("11 kilometres", not "11"); "E+240 s" has a readable form
- [ ] "Not yet checked" and "illustrative" are in the text, not only in styling

### Motion and flashing

- [ ] `prefers-reduced-motion`: camera preset changes are instant, no camera shake, no auto-play
- [ ] The plasma glow does not flash more than three times a second
- [ ] Playback can always be paused (WCAG 2.2.2)

### Visual

- [ ] Body text contrast 4.5:1 or more, large text and controls 3:1 or more (check `--muted` on `--bg`, and on the timeline gradient over a bright scene)
- [ ] Readout and event list text at least 12 px; scales with browser zoom up to 200% without overlap
- [ ] Past, active and future events differ by more than colour alone
- [ ] Readout readable over a bright sky or terrain (backing or shadow)

### Pointer and touch

- [ ] Scrubber thumb and play button at least 44 × 44 px on touch screens
- [ ] Any drag-to-orbit camera (M2) has a keyboard or button equivalent (camera presets)

---

## Manual walkthrough (do this for visible changes)

1. Load the page, press Tab only: can you reach Play and the scrubber, and see where focus is?
2. Press Play, then pause with the keyboard. Scrub with the arrow keys: does the value read as a time and phase?
3. Turn on a screen reader (NVDA on Windows), play the landing: do you hear each phase once, not a flood of numbers?
4. Can you learn every phase, its time and whether it's checked without seeing the canvas?
5. Turn on reduced motion in the OS: change camera preset (M2). Was it instant?
6. Zoom the browser to 200%: does anything overlap or disappear?

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (level AA) | The conformance target; cite the success criterion in each finding |
| [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) | Slider pattern (`aria-valuetext`), live regions, the "first rule of ARIA" (native HTML first) |
| [MDN: ARIA live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions) | Announcing phase changes without spamming |
| [MDN: `<input type="range">`](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/range) | The scrubber's native behaviour |
| [MDN: `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) | Reduced-motion paths |
| [WebAIM contrast checker](https://webaim.org/resources/contrastchecker/) | Checking colour pairs |
| [NVDA](https://www.nvaccess.org/) on Windows; browser accessibility tree in DevTools | Manual screen-reader checks |

---

## Severity guide

| Severity | Example |
| --- | --- |
| High | Keyboard can't play or scrub; live region announcing every frame; flashing glow |
| Medium | Missing focus outline; scrubber reads "240 of 1000"; current phase shown by colour only |
| Low | Contrast slightly under on a secondary label; missing unit in a spoken value |
| Info | Nice-to-haves (adjustable playback speed, high-contrast theme) |

---

## Review output

1. **Scope**: what changed and which parts of this checklist apply.
2. **Walkthrough**: steps from the manual walkthrough run, and the browser and assistive tech used.
3. **Findings**: severity, where, WCAG criterion, fix (smallest change).
4. **Gaps**: what was not checked and why.
