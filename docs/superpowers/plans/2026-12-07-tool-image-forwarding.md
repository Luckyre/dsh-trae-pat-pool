# Tool Image Forwarding Implementation Plan

> **For agentic workers:** Execute inline with the executing-plans skill. Steps use checkbox syntax for tracking.

**Goal:** Forward resolved tool-result pictures through Trae's supported user-image path, publish a patch release, install it in DSH, and submit the catalog update PR.

**Architecture:** Retain pictures internally while repairing tool-call history, then move matched tool pictures into explicitly labelled user-role carriers after the entire contiguous result batch. Orphan results retain their pictures when demoted. Unresolved pictures get one omission note per missing attachment. No credential, pool, retry, or model-capability changes.

**Tech Stack:** TypeScript, esbuild, Node 20+, node:test, GitHub CLI, DSH plugin_manager.

## Task 1: Regression first

Files: modify `test/internals.test.mjs`; create `test/tool-images.test.mjs`; register it in `package.json`.

- [ ] Keep the existing user-picture assertions and replace the old intentional tool-omission assertions with carrier and pairing assertions.
- [ ] Add checks for multiple contiguous tool results, image-only results, missing ids, duplicate/orphan results, unanswered calls, multiple pictures, mixed readable/missing pictures, text-only routes, repeated serialization and immutability.
- [ ] Build the test bundle and run the focused tests against unchanged production code; record failures that prove tool pixels are lost.

## Task 2: Minimal wire repair

Files: modify `src/trae/wire.ts`; rebuild `lib/index.js`.

- [ ] Give `textOf` the resolved-image map so it emits `[image omitted]` only for missing attachments.
- [ ] Resolve tool pictures just as user pictures are resolved, keeping them on the internal `TraeMessage.images` field until history repair finishes.
- [ ] Preserve `images` in `demote`.
- [ ] Add a post-repair pass that strips images from tool messages and queues user carriers labelled with `tool_call_id`; flush carriers only after all contiguous tool results. Keep input objects unchanged.
- [ ] Run focused tests, typecheck, full tests, build, privacy checks, and independent diff review. Use esbuild's memory-output API if this host's native subprocess cannot write the isolated worktree.

## Task 3: Document, publish and install

Files: modify `package.json`, `README.md`, `CHANGELOG.md`, `docs/DEVELOPMENT.md`, current image limitation docs; create a dated validation record.

- [ ] Version the correction as 0.16.3. Explain carriers and distinguish transport proof from vision/CAPTCHA accuracy.
- [ ] Review the final source/bundle diff and audit staged files, history and the exact release tarball.
- [ ] Commit the focused fix, fast-forward maintained main after checking the remote, push, await this commit's CI, tag, and publish the audited tarball plus SHA-256.
- [ ] Upgrade using `plugin_manager install_bundle` with the published tag and follow its authoritative application result. Read back installed version and source behavior.
- [ ] Run the configured Trae model on neutral images through actual tool results, with a user-image positive control and an image-free control; record visible answers and transport evidence separately. No CAPTCHA or login actions.
- [ ] Run `tools/sync-market.mjs` first in preview, then with `--apply`; read back PR target, changed file and versioned tarball. Do not auto-merge the catalog PR.

## Completion evidence

Record commit, tag, release, package hash, installed version/application status, test totals and any validation limitations on the task and in the user response. Catalog submission remains pending maintainer merge until GitHub says merged.
