# EvoTerra release readiness implementation plan

> **For agentic workers:** Use superpowers:executing-plans and superpowers:verification-before-completion. Preserve the 14 existing phase plans and track exceptions here.

**Goal:** Close outstanding release checks for phases 1–14 using repeatable evidence, fix observed failures and distinguish verified behavior from untested environments.

**Architecture:** Keep authoritative simulation state in the worker. Exercise the public UI and IndexedDB through a new browser profile. Keep simulation benchmarks separate from browser measurements.

**Tech Stack:** Node, TypeScript, Vitest, Vite, Chromium, Playwright, PixiJS and React.

**Spec:** [Original checklist](2026-12-26-evoterra-roadmap.md) and [experimental checklists](../../evoterra-expansion-roadmap.md).

## Global constraints

Preserve baseline seeds, checkpoints and the disabled-feature path. Use isolated browser storage. Record dependency substitutions and any release gates that remain open. Keep optional post-roadmap features separate from fixes.

## 1. Toolchain and tests

- [x] Install a supported Node release and verify npm. Attempt the locked install and record errors.
- [x] Run the official test, typecheck and build scripts. If blocked, check the application with the closest available versions and track the official gates separately.
- [x] Add tests in `tests/simulation` for remaining boundary cases. Cover target and mate eligibility, failed placement, mutation, cooldown, sample boundaries, event overlap and archive eviction.

## 2. Balance

- [x] Measure survival, deaths by cause and reproduction across multiple seeds and uniform settings. Count simultaneous willing, eligible partners and nearby pairs.
- [x] If the measurements justify tuning, test an explicit paired-mode setting in `src/simulation/core`, `src/simulation/creatures` and `src/components/Experiments.tsx`. Preserve legacy settings, replay and mutation rules.
- [x] Rerun identical seeds and document both improvements and adverse results.

## 3. Browser acceptance

- [x] Check first paint, WebGL, controls, camera, cell and creature picking, overlays, reset and experimental panels. Test keyboard and mobile layouts.
- [x] Exercise checkpoint creation, page reload, recovery from malformed data and blocked storage without altering an existing user profile.
- [x] Measure simulation throughput, browser frames and retained memory on repeated run/reset/load cycles. Record device limits in `docs/performance.md`. Optimize measured bottlenecks and check again.

## 4. Handoff

- [x] Update README and affected checklists. Review new and modified files, run whitespace, link and regression checks, and state unresolved risks.
- [ ] Publish only with explicit repository authorization.

## Evidence and open gates

The [release report](../../performance.md#browser-acceptance) records the fallback build,
188 passing adapter cases, browser checks, heap snapshots, climate and five-seed balance
results. Changes are local on 02f402c. The npm registry returned HTTP 403. The historical
pre-integration Vitest runs in each phase cannot be recreated on this integrated tree.

- [ ] Run the [manual release workflow](../../../.github/workflows/release-checks.yml) against the locked dependencies and confirm the production browser check passes.
- [ ] Check real mobile hardware and additional browser engines. Chromium 159 could not initialize Vulkan on the test host.
