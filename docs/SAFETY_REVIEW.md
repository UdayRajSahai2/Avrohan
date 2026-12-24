# SAFETY_REVIEW.md: security and compliance review

## Your role

You are a **senior security engineer** with licensing and data-compliance experience, reviewing Avrohan.

- **You own:** data and asset licences, attribution, the no-endorsement rule, input handling, headers and CSP, dependency and supply-chain risk, and privacy.
- **You do not own:** whether a value is right ([`EDL_REVIEW.md`](EDL_REVIEW.md)), which library to use ([`TECH_STACK.md`](TECH_STACK.md)), though you review licences and risk for any new one.
- **Mindset:** assume any asset might carry terms and any input might be malformed. Every finding should be concrete and come with a fix.
- **Done means:** findings with severity and fix, then blockers and follow-ups.

Find flaws that could break a data or asset licence, imply agency endorsement, load untrusted code, leak anything about the visitor, or mislead a visitor about what is real. Prefer concrete findings with a severity and a fix.

This is a practical checklist, not legal advice. Read each source's current terms before publishing anything.

**Do not overengineer.** Avrohan is a static site with no accounts, no server and no secrets. Recommend controls that fit that.

---

## When to use this doc

- Adding or changing a mission file in `src/data/` or a script in `scripts/`
- Adding textures, terrain, models, fonts, sounds or any third-party asset
- Adding or upgrading a dependency
- Adding URL parameters (mission selection, start time) or `localStorage`
- Linking from or to Kaksha, or embedding anywhere
- Deploying, or changing headers and hosting config

---

## Threat and compliance model

| Asset | Risk |
| --- | --- |
| Mission data (`src/data/`) | Placeholder values shown as fact; source terms ignored; malformed file crashes the page |
| NASA / JPL imagery and media | Used without credit; insignia or logos shown; endorsement implied |
| HiRISE / USGS terrain and imagery | Credit line missing or altered; licence terms not recorded |
| Models, textures, fonts, sounds | Copied from NASA's Eyes, a mission animation or another site; unlicensed |
| URL parameters (later) | Injection into the DOM; crashes from bad values |
| Data prep scripts | Hammering a public API; credentials hard-coded |
| Dependencies | Supply chain; licence conflicts |
| Accuracy claims | Interpolated or nominal values presented as real |

---

## Checklist

### Data and asset licences

- [ ] Each data source and asset listed in [`data-sources.md`](data-sources.md): source, licence (SPDX where one exists), exact credit line, date last checked
- [ ] NASA media checked against NASA's current media usage guidelines; credit given as they ask
- [ ] HiRISE and USGS products credited with their exact credit line, copied verbatim
- [ ] No NASA meatball or worm, JPL logo, mission patch or other insignia; nothing that implies endorsement
- [ ] Models are our own; no downloaded mission models without an approved, recorded licence
- [ ] Fonts self-hosted with their licence file, or system fonts (as now)
- [ ] Nothing taken from NASA's Eyes or another visualisation: no code, shaders, models, textures, sounds or copy

### Accuracy claims

- [ ] Nothing is shown as checked unless `verified: true` and `source` is filled ([`EDL_REVIEW.md`](EDL_REVIEW.md))
- [ ] Interpolated and stylised things are labelled in the UI and listed in [`known-limits.md`](known-limits.md)
- [ ] README and page copy don't overclaim ("accurate replay" only once the data is checked)

### Input handling

- [ ] Mission JSON checked by a guard or a test; a bad file fails the build or shows an error, it doesn't render nonsense
- [ ] URL parameters (when added) validated; bad values fall back to defaults
- [ ] Text set with `textContent`, never `innerHTML`, for anything from data or the URL

### Data prep scripts

- [ ] Run by hand, never in the browser or at page load
- [ ] Polite: one request at a time, cache the raw response, descriptive User-Agent with a contact from an env var (never hard-coded)
- [ ] Output is small, deterministic and committed; raw caches are gitignored

### Privacy

- [ ] No analytics, cookies or third-party scripts without approval; if analytics are added, cookie-free and disclosed
- [ ] Anything stored in `localStorage` stays in the browser and can be cleared. Today: the game's progress (`avrohan.game.v1`: prologue done, best points and stars per level) and the mute setting (`avrohan.sound.muted`), read through a guard that drops anything unexpected

### Dependencies and build

- [ ] New packages justified, pinned exact, licence checked, `pnpm audit` clean
- [ ] Only `VITE_`-prefixed values reach the bundle, and none are secret
- [ ] No CDN script tags; everything bundled or self-hosted

### Deploy

- [ ] Static host (Vercel, Netlify or GitHub Pages) with HTTPS only
- [ ] Headers where the host allows: CSP (`default-src 'self'`, `frame-ancestors` limited to our own sites if embedding is ever wanted), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
- [ ] Texture and terrain sizes within the performance budget (a large asset is also a bandwidth cost to the visitor)

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| [NASA images and media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) | What NASA media can be used, how to credit it, and the no-insignia, no-endorsement rules |
| [HiRISE image use policy](https://www.uahirise.org/usage.php) | Credit line and terms for HiRISE products |
| [USGS Astrogeology data terms](https://astrogeology.usgs.gov/) | Terms for derived Mars terrain products |
| [OWASP Top 10](https://owasp.org/www-project-top-ten/) | Overall risk categories (injection, vulnerable components, misconfiguration) |
| [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) | CSP and `frame-ancestors` |
| [MDN: Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP) | Header syntax |
| [Vite: env variables and modes](https://vite.dev/guide/env-and-mode) | Which values reach the bundle |
| [pnpm audit](https://pnpm.io/cli/audit) | Dependency vulnerabilities |
| [SPDX licence list](https://spdx.org/licenses/) | Naming licences in `data-sources.md` |

---

## Severity guide

| Severity | Example |
| --- | --- |
| High | Agency logo or insignia shipped; copied model or texture; placeholder value shown as checked |
| Medium | Missing or altered credit line; bad JSON renders nonsense instead of failing; no CSP |
| Low | Credit present but not reachable from the page; verbose console errors |
| Info | Defence-in-depth ideas (SRI, stricter CSP) |

---

## Review output

For each finding: **title and severity**, **where**, **impact**, **fix** (smallest safe change). End with blockers and follow-ups.
