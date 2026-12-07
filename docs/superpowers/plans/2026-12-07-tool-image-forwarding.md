# Tool Image Forwarding Implementation Plan

> **For agentic workers:** Execute inline with the executing-plans skill. Steps use checkbox syntax for tracking.

**Goal:** Forward resolved tool-result pictures through Trae's supported user-image path, publish a patch release, install it in DSH, and submit the catalog update PR.

**Architecture:** Retain pictures internally while repairing tool-call history, then move matched tool pictures into explicitly labelled user-role carriers after the entire contiguous result batch. Orphan results retain their pictures when demoted. Unresolved pictures get one omission note per missing attachment. No credential, pool, retry, or model-capability changes.

**Tech Stack:** TypeScript, esbuild, Node 20+, node:test, GitHub CLI, DSH plugin_manager.

## Task 1: Regression first

Files: modify `test/internals.test.mjs`; create `test/tool-images.test.mjs`; register it in `package.json`.

- [x] Keep the existing user-picture assertions and replace the old intentional tool-omission assertions with carrier and pairing assertions.
- [x] Add checks for multiple contiguous tool results, image-only results, missing ids, duplicate/orphan results, unanswered calls, multiple pictures, mixed readable/missing pictures, text-only routes, repeated serialization and immutability.
- [x] Build the test bundle and run the focused tests against unchanged production code; record failures that prove tool pixels are lost.

## Task 2: Minimal wire repair

Files: modify `src/trae/wire.ts`; rebuild `lib/index.js`.

- [x] Give `textOf` the resolved-image map so it emits `[image omitted]` only for missing attachments.
- [x] Resolve tool pictures just as user pictures are resolved, keeping them on the internal `TraeMessage.images` field until history repair finishes.
- [x] Preserve `images` in `demote`.
- [x] Add a post-repair pass that strips images from tool messages and queues user carriers labelled with `tool_call_id`; flush carriers only after all contiguous tool results. Keep input objects unchanged.
- [x] Run focused tests, typecheck, full tests, build, privacy checks, and independent diff review. Use esbuild's memory-output API if this host's native subprocess cannot write the isolated worktree.

## Task 3: Document, publish and install

Files: modify `package.json`, `README.md`, `CHANGELOG.md`, `docs/DEVELOPMENT.md`, current image limitation docs; create a dated validation record.

- [x] Version the correction as 0.16.3. Explain carriers and distinguish transport proof from vision/CAPTCHA accuracy.
- [x] Review the final source/bundle diff and audit staged files, history and the exact release tarball.
- [x] Commit the focused fix, fast-forward maintained main after checking the remote, push, await this commit's CI, tag, and publish the audited tarball plus SHA-256.
- [x] Upgrade using `plugin_manager install_bundle` with the published, audited tarball and follow its authoritative application result. Read back installed version and compare the installed bundle byte for byte with the release bundle.
- [x] Run the configured Trae model on neutral images through actual tool results, with a user-image positive control and an image-free control; record visible answers and transport evidence separately. No CAPTCHA or login actions.
- [x] Run `tools/sync-market.mjs` first in preview, then with `--apply`; read back PR target, changed file and versioned tarball. Do not auto-merge the catalog PR.

## Completion evidence

Record commit, tag, release, package hash, installed version/application status, test totals and any validation limitations on the task and in the user response. Catalog submission remains pending maintainer merge until GitHub says merged.

Completed on 2026-12-07 (Asia/Shanghai):

- Fix: `9bc9926994b337f9ae61449444ae3b08fee77acd`; full tests 254/254, typecheck and independent wire review passed; [exact-commit CI](https://github.com/Luckyre/dsh-trae-pat-pool/actions/runs/47803997136) succeeded.
- [Release v0.16.3](https://github.com/Luckyre/dsh-trae-pat-pool/releases/tag/v0.16.3) contains the audited 163844-byte tarball and its SHA-256 file. Tarball SHA-256: `6091dc8a139733367fd253ac77d3d0a07357a5b43ba6290a1108f3c414421871`.
- DSH installation returned `application: applied`; installed version is 0.16.3 and bundle SHA-256 is `55109ecb35aad391087639e6866b1e7e3fea40682bd21902e578da7885ee6f3f`, identical to the release bundle. The package manager's incidental billion-context update was restored to the original 0.1.218 through the same manager.
- [Six-request ordinary-image record](../../tool-image-verification-2026-12-07.md): constructed tool-result messages passed through the production serializer and real Trae endpoint. Both repaired-carrier answers matched; both image-free controls returned nulls. One direct-image control answered correctly; the other ended in tool calls with no final answer. The full GUI `read_image` operation chain and CAPTCHA recognition were not measured.
- [Catalog PR #21586](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/21586) is open against `main`; its only change is this plugin's versioned tarball line. No automatic merge.
- Studio report and checklist are recorded under REQ-2026-009 / BUG-001. Cloud archival could not run because the host lacks `lark-cli`; the report remains available in Studio and GitHub.
