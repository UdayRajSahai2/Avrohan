# TECH_STACK.md: the stack, its docs, and how to use them

## Your role

You are a **senior front-end platform engineer** who owns Avrohan's dependencies.

- **You own:** what is installed, at which version, why it was chosen, and how agents look up each library's API.
- **You do not own:** where code lives ([`SOFTWARE_ARCHITECT.md`](SOFTWARE_ARCHITECT.md)), licence and supply-chain review ([`SAFETY_REVIEW.md`](SAFETY_REVIEW.md)).
- **Mindset:** fewer dependencies, pinned exactly, used the way their current official docs say. Memory, old blog posts and AI-generated snippets are not a source of truth for an API.
- **Done means:** every library in `package.json` is in the table below, with its version, docs link and reason.

Read this before adding, upgrading or using an unfamiliar part of any library.

---

## The stack

| Piece | Pinned | Licence | Why | Official docs (read these) | Changes between versions |
| --- | --- | --- | --- | --- | --- |
| Node.js | 24 LTS (`.nvmrc`) | MIT | Same runtime as Kaksha and Vicharan | [nodejs.org/docs](https://nodejs.org/docs/latest-v24.x/api/) | [Node releases](https://nodejs.org/en/about/previous-releases) |
| pnpm | per lockfile | MIT | Same as Kaksha and Vicharan; strict, fast installs | [pnpm.io](https://pnpm.io/) | [pnpm releases](https://github.com/pnpm/pnpm/releases) |
| TypeScript | 7.0.2 | Apache-2.0 | Strict types; units in names | [typescriptlang.org/docs](https://www.typescriptlang.org/docs/) | [TS release notes](https://www.typescriptlang.org/docs/handbook/release-notes/overview.html) |
| Vite | 8.3.7 | MIT | Dev server, JSON import and static build; no config needed | [vite.dev/guide](https://vite.dev/guide/) | [Vite migration guide](https://vite.dev/guide/migration) |
| three.js | 0.187.0 (r187) | MIT | Plain WebGL renderer we control; no wrapper; same as Vicharan | [threejs.org/docs](https://threejs.org/docs/) and [threejs.org/manual](https://threejs.org/manual/) | [three.js migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide) and [releases](https://github.com/mrdoob/three.js/releases) |
| @types/three | 0.187.0 | MIT | Types matching three exactly | Installed `.d.ts` files | Must always equal the three version |
| Vitest | 5.1.1 (dev) | MIT | Unit tests for `timeline/` and every mission file; reuses the Vite config; same version as Vicharan. Approved 2026-12-15 | [vitest.dev/guide](https://vitest.dev/guide/) | [Vitest releases](https://github.com/vitest-dev/vitest/releases) |
| uPlot | 1.6.32 | MIT | Altitude against time for all missions (`src/chart/compare.ts`), loaded only when the comparison opens; same version as Kaksha. Approved 2026-12-16 | [github.com/leeoniya/uPlot](https://github.com/leeoniya/uPlot) and the installed `dist/uPlot.d.ts` | [uPlot releases](https://github.com/leeoniya/uPlot/releases) |

### Planned (on the roadmap, not installed; still needs approval)

None at the moment. When one is approved and installed, add it to the table above with its pinned version and licence.

uPlot notes: its `JoinNullMode` and `Distr` are `const enum`s in the typings, which Vite's per-file compilation cannot import, so `uPlot.join` is not used (`alignAltitudes` in `timeline/` lines the series up) and the arcsinh scale is passed as the literal `distr: 4`. With an axis `filter`, the axis `values` function receives the filtered splits with `null`s in them.

Scripts in `scripts/` run with Node 24's built-in TypeScript type stripping (`node scripts/x.ts`); they are not typechecked by `tsc`, so keep them thin and put the logic in `src/timeline/` where it is typed and tested.

Platform references used everywhere: [MDN Web Docs](https://developer.mozilla.org/) for DOM, CSS, `requestAnimationFrame`, `ResizeObserver`, `<input type="range">` and keyboard events.

---

## Library docs protocol (every agent, every time)

1. **Find the installed version.** Read `package.json`, or `node_modules/<pkg>/package.json` for the exact one.
2. **Read the current official docs** from the table above for the API you're about to use. Docs, not memory.
3. **Check what changed** between the pinned version and the latest release (migration guide, release notes). three.js changes its API almost every release, so do this for every three.js API you haven't used in this repo before.
4. **Use the installed types as ground truth.** The `.d.ts` files in `node_modules` show exactly what the pinned version accepts. If the docs and types disagree, the types win for the code, and you mention the difference.
5. **Prefer the non-deprecated form.** If the latest docs mark an API as deprecated or replaced, use the replacement as long as the pinned version supports it. If it doesn't, use the old form, add a short comment naming the replacement, and suggest an upgrade. Don't upgrade on your own.
6. **Follow the docs' recommended patterns**, for example three.js's disposal and colour-management guidance, Vite's handling of env variables, JSON and `public/`, and TypeScript's `strict` settings.
7. **Cite what you used.** When you introduce a new API, put the docs link in your summary (and in a code comment if the behaviour is subtle).
8. **If you can't reach the docs, say so** rather than guessing.

---

## Upgrade policy

- Pin exact versions (`pnpm add --save-exact`). `three` and `@types/three` move together.
- No major upgrades as a side effect of another change. An upgrade is its own change: read the migration guide, run `pnpm build`, run the QC pass in [`QC.md`](QC.md) and measure the frame rate again.
- If pnpm refuses a package for being too new (`minimumReleaseAge`), pin the previous release rather than overriding the rule.
- Keep three.js on the same version as Vicharan where practical, so scene code and fixes can move between the two.

---

## Not in the stack (ask first)

| Not used | Why not (for now) |
| --- | --- |
| React / react-three-fiber | The overlay is a readout and a timeline. Revisit if panels grow complex |
| WebGPURenderer | WebGL covers the target laptop. Revisit after M2 |
| Post-processing (bloom, SSAO) | Frame budget on the GTX 1050; the plasma glow is a cheap shader |
| Physics or flight dynamics engines | This is a replay of published events, not a simulation |
| Model loaders and downloaded mission models | Models are our own simple shapes (M2); a loader comes only with an approved asset |
| Tailwind / UI kits | A small hand-written stylesheet with CSS variables is enough |
| State libraries | One playback clock and a few DOM nodes |
| Analytics, CDN scripts | Privacy and CSP ([`SAFETY_REVIEW.md`](SAFETY_REVIEW.md)) |
