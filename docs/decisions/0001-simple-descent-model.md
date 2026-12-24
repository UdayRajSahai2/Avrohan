# 1. A simple descent model for the M5 game

Date: 2026-12-20

## Status

Accepted (2026-12-20)

## Context

Avrohan replays published landing events. The visitor can only play, pause, scrub and change the camera, which a video does as well. To give a reason to use it rather than watch a video, M5 lets the visitor make the landing's decisions (when to open the parachute, drop the heat shield, start the engines, where to touch down) and see what follows. That needs something that answers "what if", which the published events alone can't. Until now the project rules forbade any flight dynamics simulation.

## Decision

Add one simple descent model, nothing more:

- A point mass over flat ground at the landing site, with drag from a fixed coefficient per configuration (aeroshell, parachute, powered descent), a simple density-against-height curve, and engine thrust.
- Pure TypeScript with no DOM, three.js or clock, unit-tested like `timeline/`.
- Tuned so that taking the real decision times reproduces the sourced flight (times, altitudes, speeds) within a tolerance stated in the tests.
- Every value it produces is labelled on screen as a model, not a measurement. The sourced replay is unchanged.
- No 6-DOF dynamics, no guidance logic, no detailed atmosphere model, no physics engine dependency.

## Consequences

- The visitor gets agency, and the sourced data becomes the answer key in the scorecard.
- "True first" now covers a model: its limits go in `docs/known-limits.md`, and the EDL review checks its fit to the sourced flight.
- More code to maintain: one new pure module and its tests.
