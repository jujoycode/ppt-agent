# Chat-Driven Presentation Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 하나의 자연어 요청으로 표·차트·지도·사진·슬라이드 편집 도구를 호출하고, 확인한 변경만 적용해 편집 가능한 PPTX로 내보낸다.

**Architecture:** Nest는 OpenAI 호환 `tool_calls`를 읽어 허용된 읽기 도구와 편집 명령을 검증한다. React는 같은 덱 버전에서 명령을 순서대로 미리 실행하고, 사용자가 적용한 결과만 저장한다. 새 콘텐츠는 기존 16:9 렌더링·저장·PPTX 경로를 확장하며, 사진과 지도 자산은 호스트 쪽에서 처리한다.

**Tech Stack:** Node.js 22.12+, npm workspaces, NestJS 11, Zod, React 19, TanStack Query, IndexedDB, GeoServer WMS, PptxGenJS, `node:test`, Playwright Core Chromium.

**Spec:** `docs/superpowers/specs/2026-12-31-chat-presentation-tools-design.md`

## Global Constraints

- 사용자가 채팅으로 준 값, 현재 프로젝트로 첨부한 PNG/JPEG, 등록된 WMS와 내장 지명 목록만 사용한다. 문서·PPTX 읽기, OCR, 사진 생성, 외부 검색과 임의 URL/명령/파일 접근은 제외한다.
- 지도는 발표용 공개 도시·민간 공항 또는 직접 입력 좌표의 점 표식이다. 내장 목록에 없는 곳, 동명, 프레임 밖 점은 조용히 추정하거나 생략하지 않는다. 모델에는 기존 지도 데이터·배경 URL·사진 원본·사진/지도 캡처를 보내지 않는다.
- 최대 12장. 명시적 새 덱 시작 없이 비어 있지 않은 덱을 교체하지 않는다. 도구에 삭제·덱 전체 교체를 제공하지 않는다. 요청당 하나의 변경 초안만 저장하며 적용은 사용자 동작이다.
- 모델의 도구 미지원과 일반 텍스트 요청을 구분한다. 미지원 도구 요청을 텍스트 성공으로 처리하지 않는다. 기존 텍스트·지도 저장 데이터, 지원 지도 예문, `/design` 및 수동 편집이 유지된다.
- 사용자 수치·장소·자산을 모델이 추가로 만들어내지 않는다. 시안에서만 쓰는 임시 ID에 쓰기 권한이 없고, 미리보기보다 덱/프로젝트가 바뀌면 다시 요청해야 한다.
- 검증은 로컬 모델 모의 서버, 로컬 WMS, 설치형 Chromium 호스트로 재현한다. 실제 모델·운영 GeoServer·데스크톱 PowerPoint 확인은 별도로 구분한다. 커밋할 때는 `commit.draft()` → `draft.only(...)` → `draft.commit(...)`을 사용한다. 원격에 push/publish하지 않는다.

## Review Focus

1. 빈 덱이든 기존 덱이든 “지도에 서울 가상공항 위치를 보여주고 …”가 텍스트 초안 또는 서울 점으로 바뀌지 않는다. → 작업 1의 `unsupported map phrasing never falls through`.
2. 모델이 차트의 `-2.5`를 `2.5`로 바꾸거나 질문에 나온 `19`를 사용자가 입력한 값으로 위조하면 부분 초안도 적용되지 않는다. → 작업 2의 `tool arguments must match user evidence`.
3. “2장을 뒤로 옮기고 2장 제목을 바꿔줘”는 요청 당시 2장에 적용하며, 미리보기 도중 다른 편집이나 프로젝트 전환이 있으면 저장하지 않는다. → 작업 3의 `slide references survive draft moves`, `stale previews cannot commit`.
4. 다른 프로젝트에 같은 이름의 사진이 있어도 현재 요청에 허용된 ID만 쓸 수 있고, 자산 저장 오류 시 텍스트 변경도 함께 취소한다. → 작업 5의 `photo keys and failed writes stay project-scoped`.
5. 사진과 지도 렌더링 실패는 정상 PPTX 다운로드로 보고되지 않는다. → 작업 6의 `missing assets never download a partial deck`.

---

## 파일 구조와 작업 순서

| 작업 | 소유 영역 | 선행 |
| --- | --- | --- |
| 1 | 기존 덱 보존, 지명 검증·패키지 설치 | 없음 |
| 2 | Nest 네이티브 도구 호출과 네트워크 계약 | 1 |
| 3 | React 채팅·슬라이드 편집 트랜잭션 | 2 |
| 4 | 표·차트 콘텐츠, 지도 도구와 렌더링 | 3 |
| 5 | 사진 첨부, 저장, 렌더링 | 3 |
| 6 | 검토·다운로드·네이티브 PPTX와 배포 검증 | 4, 5 |

작업 4·5는 작업 3의 명령과 콘텐츠 계약을 공유한다. 직접 실행에서는 표·지도 분기를 먼저 붙이고, 사진 분기에서 기존 편집·저장 호출자를 함께 갱신한다. 최종 배포 설정 전까지 새 도구 기능은 기존 호스트에서 기본 비활성이다.

### Task 1: 기존 덱 보존과 지명 배포

**Files:** Modify `packages/places/{index.js,index.d.ts,test/place-deck.test.mjs}`, `packages/agents/src/design.service.ts`, `packages/react/src/{workflow.js,map-agent-deck.js,review.js}`, `packages/react/test/map-agent-deck.test.mjs`, `apps/demo/tests/{map.mjs,embed.mjs}`, `apps/demo-api/test/api.test.cjs`. Update `packages/react/{package.json,README.md}`, `packages/agents/README.md`, `package-lock.json`. Create `scripts/test-packed-hosts.mjs`.

**Interfaces:** Add `lookupPlace(query: string): { kind:'found', place:Place } | { kind:'ambiguous', candidates:readonly Place[] } | { kind:'missing' }` and `getPlaceById(id: string): Place | undefined` in `@ppt-agent/places`. Rename existing internal `assertMapSafePlan(deck, active, operation)` to `assertSafePlan(deck, active, operation)` and update callers.

- [ ] **1.1 RED 테스트 작성.** `unsupported map phrasing never falls through` → `지도에 서울 가상공항 위치를 보여주고 서울 가상공항을 설명하는 PPT를 만들어줘` returns rejected in shared parser, not `text`, and saved decks remain equal before/after in demo and remote. `Mark Seoul on the map, then explain Busan in a PPT.` → `multiple`; `기존 덱에 추가 말고 새 덱으로 만들어줘` → `needs-append`; `전라남도 순천`·`평안남도 순천` → different `country`. `a text-only deck cannot be replaced by a plan frame` → nonempty + `operation:'deck'` refuses; explicit empty New deck still creates. Valid Seoul map-ID + wrong headline/claims from mock stream → final description uses `placeExplanation` for Seoul. Protected demo review on numbered kicker must not report a change it cannot apply. Package smoke fixture packs to a temporary directory outside the repo, installs locally with its own `package.json`, then imports `@ppt-agent/react` and calls Nest `/design` for a place request without any workspace symlinks or public package lookup.
  ```js
  assert.equal(resolvePlaceDeckRequest(unsupportedMap, 0, 12).kind, 'rejected');
  assert.deepEqual(savedDeckAfter, savedDeckBefore);
  ```

- [ ] **1.2 RED 실행.** `node --test packages/places/test/place-deck.test.mjs packages/react/test/map-agent-deck.test.mjs` and `npm run test:map --workspace @ppt-agent/demo -- --group=place-chat`; expect missing safety/lookup or wrong deck. `node scripts/test-packed-hosts.mjs` must show existing documented standalone install missing the catalogue before fixing it; use built consumer packages.
- [ ] **1.3 레거시 위치 확인 구현.** Split recognition of explicit map-placement intent from extraction of an exact subject. Do not classify “지도 슬라이드 만드는 법을 설명하는 PPT” as a marker request. Accept `then explain`, a parsed same-place reference, and the two existing Seoul prompts; refuse a different/second/unresolved target. Add each real region-qualified alias before lookup. Match an affirmative append instruction, not the token `추가`. Keep supported legacy demo map requests without claiming general interpretation. Expose `lookupPlace` on the same index and `getPlaceById` on the same catalogue.
- [ ] **1.4 교체 방지와 설명 보존 구현.** In Nest, do not emit a `deck` plan for nonempty input, even if the planner infers it. In React, enforce the same at plan receipt for existing hosts. Preserve append and single-text-slide edit. For place drafts load all factual fields from `placeExplanation` under the validated ID; only read layout/theme from the stream. Protected demo review checks measurement and styles, not immutable kicker text. Adapt existing API/embed fixtures that create a fresh deck to use an actually empty one.
- [ ] **1.5 설치 계약 복구.** React bundles the catalogue at build time, so move its place dependency to `devDependencies` only after the standalone runner confirms exported declarations and runtime imports do not require the external package. Nest keeps its runtime dependency and documents installing the local `places` tarball alongside the Nest tarball. Use `npm pack --pack-destination <temp>` and `npm install --offline` with the package tarballs and already available third-party dependencies; resolve the installed module from the temp host, not the repository. No npm publication or registry fallback. Remove temporary directories in `finally`.
- [ ] **1.6 GREEN.** `npm run build:packages && npm run build --workspace @ppt-agent/demo-api`, then run the tests from 1.2 and `node --test apps/demo-api/test/api.test.cjs`; verify PASS for pack smoke and legacy/unsafe inputs.
- [ ] **1.7 커밋.** `fix: preserve decks on unrecognized map requests`.

### Task 2: 실제 네이티브 도구 호출과 사용자 값 확인

**Files:** Create `packages/agents/src/{chat-contracts.ts,chat-tools.service.ts,chat-evidence.ts}`. Modify `packages/agents/src/{model.service.ts,slides.controller.ts,ppt-agent.module.ts,options.ts}`, `apps/demo-api/{src/main.ts,.env.example,test/api.test.cjs}`.

**Interfaces:** `PptAgentOptions.toolCalling?: boolean` (default off), demo `LLM_TOOL_CALLS=1` opt-in; `/status` adds `toolCalls: true` only when opted-in and connected. `POST /chat` request has `{ prompt, clarification?: { previousPrompt, question }, revision, slides:[{ id,title,kind }], activeId?, photos:[{ id,name }], mapAvailable }`. Same NDJSON abort/error contract as `/design`. Frames are `tool-status {name}`, exactly one terminal `tool-plan { revision, actions } | clarify { question } | text-design`, then `done`; errors end the stream. `text-design` can only come from a standalone `write_text_deck` call on a connected model.

Model-facing tool names are the eight in the spec plus terminal `ask_user` and `write_text_deck`. Write actions have these exact wire fields:

- `edit_slides`: `{ op:'add', draftId, afterId?, title, details? } | { op:'move', slideId, afterId:string|null } | { op:'set_text', slideId, title?, subtitle?, details? } | { op:'theme', slideId, theme, layout? }`. `afterId:null` moves to the start; a missing insert anchor appends.
- `ContentTarget = { draftId, afterId? } | { targetId, replaceContent?:true }`. `add_table`: `ContentTarget & { title, headers:string[], rows:string[][] }`; `add_chart`: `ContentTarget & { title, chartType:'bar'|'line', unit?, categories:string[], series:[{name,values:number[]}] }`. Replacement of an occupied slot requires `replaceContent:true` and original target evidence; an existing photo is never removed by these commands.
- `add_map`: `{ draftId, afterId?, title, points:[{placeId:string}|{label:string, lat:number, lon:number}] }`. `lookup_place` returns a transient reference server-side; `add_map` can only emit place IDs already looked up from user evidence during this run. Direct numeric coordinates are validated against the user input before emission.
- `place_photo`: `{ slideId, photoId, replacePhoto?:true }`; `check_deck` and `prepare_pptx` take no write arguments. All carry the discriminant `tool`; lookup, clarify, and text routing are not write actions.

- [ ] **2.1 RED 테스트 작성.** In `apps/demo-api/test/api.test.cjs`, expand the existing OpenAI-compatible fixture to respond with `choices[0].message.tool_calls` and `content:null`. `chat uses native tool calls` inspects actual `tools[]` and no `response_format`, verifies lookup tool result precedes `add_map`, and only one complete plan is emitted for a paraphrase. `tool arguments must match user evidence` supplies `A -2.5` but model returns `A 2.5`, and supplies an assistant question containing `19` but no user answer of `19`; assert no `tool-plan`. Test unknown tool, duplicated call ID, missing photo, out-of-range coordinate, rejected `tool_choice`, disconnected request and ordinary `write_text_deck` routing. Model request bodies must omit photo bytes, storage keys, WMS URL, and existing map features.
  ```js
  assert.equal(providerRequest.response_format, undefined);
  assert.ok(providerRequest.tools.some(entry => entry.function.name === 'add_chart'));
  assert.ok(!forgedValueFrames.some(frame => frame.type === 'tool-plan'));
  ```

- [ ] **2.2 RED 실행.** `npm run build --workspace @ppt-agent/nest && npm run build --workspace @ppt-agent/demo-api && node --test --test-name-pattern='chat uses native|tool arguments|chat rejects' apps/demo-api/test/api.test.cjs`; expect missing route/plan contract.
- [ ] **2.3 네이티브 전송 구현.** Add `ModelService.callTools(model, messages, tools, signal)` using the configured `/chat/completions`, `tools` and `tool_choice:'required'`; parse only the provider's `function` calls and correlate a tool response by `tool_call_id`. Keep `generate` unchanged for legacy. In `ChatToolsService.run(input, model, signal, emit)` permit at most 3 model turns and 12 calls per request; execute only catalogue lookups on the server. Collect writes as an ordered proposal. Clarification discards every accumulated action; text routing cannot be mixed with lookups or writes. Explicit upstream tool-not-supported errors emit `{type:'error',code:'unsupported_tools',error}` and terminate, not a legacy response.
- [ ] **2.4 도구 검증 구현.** Place closed Zod input schemas and JSON-schema registrations in `chat-contracts.ts`. Require the model to quote the user data phrase for each category/value, coordinate pair and place; normalize numbers including grouping, signs, decimals and units without changing magnitude. Validate value and label together in the quoted source so slide numbers and other series cannot be substituted. The only evidence texts are `prompt` and optional `clarification.previousPrompt`, never assistant `question`, title, filename or model output. Validate current snapshot IDs, ordered draft references, map/source availability, and local photo ID metadata. Bounds: 12 actions, 8 map points, 6 table columns × 12 data rows, 12 chart categories × 3 series; numbers finite, chart series rectangular, same explicit unit per axis. Missing/ambiguous user inputs → `clarify`; invalid model output → `error`; neither yields any pending mutation.
- [ ] **2.5 GREEN.** `npm run build --workspace @ppt-agent/nest && npm run build --workspace @ppt-agent/demo-api && node --test apps/demo-api/test/api.test.cjs` → native tool transport and unchanged `/design`/`/review` tests PASS.
- [ ] **2.6 커밋.** `feat(nest): plan chat slide actions with native tool calls`.

### Task 3: 편집 트랜잭션·미리보기와 채팅 UI

**Files:** Create `packages/react/src/{chat-actions.js,useChatTools.js}` and `packages/react/test/chat-actions.test.mjs`; modify `packages/react/src/{types.ts,runtime.tsx,useProject.js,useDesigner.js,workflow.js,queries.js}` and `apps/demo/src/components/ppt-agent/{DeckChat.tsx,PptEditor.tsx}`. Create `apps/demo/tests/{chat-tools.mjs,chat-tools-host.jsx}` using `embedded-host.mjs`; add `test:chat-tools` to `apps/demo/package.json` (registry build before test).

**Interfaces:** `createChatSnapshot(deck, activeIndex, revision)` returns `{ revision, slides:[{id,title,kind}], activeId?, idsByIndex }`; IDs are request-scoped, never persisted by older slides or inferred again after movement. `prepareChatDraft({ deck, snapshot, actions, mapSources, photoIds })` returns `{ revision, deck, effects:string[], selectedIndex, intent:'edit'|'check'|'download', assetIds:string[] }` or a typed error, with no I/O. `useChatTools` exposes pending draft, `apply()`, `discard()`, and one committed-tool `undo()`. `useProject` adds `commitToolProject(next:Project)` to persist before publishing when `storageKey` is set, and otherwise publish to the host without claiming durable storage. Tool status events report proposal activity; no authoring operation succeeds from a partial or interrupted stream.

- [ ] **3.1 RED 테스트 작성.** `slide references survive draft moves` compares `['1','2','3']` → move original 2 behind original 3, rename original 2 to `편집됨` → `['1','3','편집됨']`, and source remains identical. `stale previews cannot commit` changes the draft base or switches `storageKey`, then Apply refuses; Stop while streaming has no preview/commit. `one apply and undo preserve the entire project` compares committed deck equality before preview, after cancel and after undo; no photo/text side effects from rejected plans. One unsupported chart request in a blank demo must display unavailable, not create plain slides. Explicit text-only consent still runs legacy; a connected `text-design` frame in an ordinary request continues as before.
  ```js
  assert.deepEqual(draft.deck.slides.map(slide => slide.title), ['1', '3', '편집됨']);
  assert.deepEqual(currentDeckAfterStaleApply, newerCommittedDeck);
  ```

- [ ] **3.2 RED 실행.** `node --test packages/react/test/chat-actions.test.mjs` and `npm run test:chat-tools --workspace @ppt-agent/demo -- --group=transaction`; expect missing draft runner and chat indicators. Build baseline React package if fixture resolution needs it.
- [ ] **3.3 순수 실행기 구현.** Resolve every existing ref through snapshot order and every new draft ref through declared insertion, not current slide number. Verify operation allowlist, valid anchors and fields and 12-slide capacity. Existing assets/content remain intact unless a supported action changes an explicitly named slot. Build one copy-on-write working deck; only deliver a full proposal if every action succeeds. Read-only operations set intent and must not produce a deck write. Implement `edit_slides` first; reject any unrecognized action rather than silently completing it.
- [ ] **3.4 React 연결 구현.** Use `/status.toolCalls === true` to select the connected chat stream within existing `useDesigner` cancellation/host isolation, and never call `/design` for a failed tool run. Disable rich tools for the current model selection after `unsupported_tools`, and allow explicit status retry. On unconnected clients reuse the legacy single-place case, block clearly requested rich tools and offer an explicit text-only follow-up; keep old plain-text entry. Track one active question/previous user request bound to project version. Show draft notes, Apply/Discard and one Undo, using the existing canvas preview for candidate decks. On stale revision, failed confirmation, storage failure or project/`queryScope` switch, leave the committed deck untouched. Route standard keyboard/form submission and leave manual edit affordances separate.
- [ ] **3.5 GREEN.** `node --test packages/react/test/chat-actions.test.mjs && npm run build --workspace @ppt-agent/react && npm run test:chat-tools --workspace @ppt-agent/demo -- --group=transaction` → order, consent, rollback and unsupported states pass.
- [ ] **3.6 커밋.** `feat(react): preview and apply a chat edit transaction`.

### Task 4: 표·차트·지도 실행과 렌더링

**Files:** Modify `packages/react/src/{types.ts,deck.js,Slide.jsx,chat-actions.js,place-deck.js,map-agent-deck.js,slide-view.tsx}`; create `packages/react/src/{data-slide.js,DataSlideView.jsx}`. Update `apps/demo/src/components/ppt-agent/PptEditor.tsx`, `packages/react/test/chat-actions.test.mjs` and the chat browser fixture.

**Interfaces:** `TableSlide` has `kind:'table', table:{headers:string[],rows:string[][]}`; `ChartSlide` has `kind:'chart', chart:{type:'bar'|'line', unit?:string, categories:string[],series:{name:string,values:number[]}[]}`. `normalizeDataSlide(value): TableSlide | ChartSlide | null`; `dataSlideFrame` defines percent geometry shared by renderer and task 6 export. `add_map` produces existing `MapSlide`, never changes saved map format; `getPlaceById` returns canonical coordinates. `buildMapScene` is the visibility check.

- [ ] **4.1 RED 테스트 작성.** `table and chart values survive draft and saved-project reads` tests Korean units, `-2.5`, `0`, multi-series and exact category/heading text. Row mismatch, `NaN`, missing unit consistency and replacement without explicit target reject without touching existing content. `map tools use catalogue points and explicit coordinates` verifies Seoul `37.566,126.9784`, same point for ICN alias via lookup, and a supplied coordinate `[36,128]`; `map tools reject hidden and missing points` covers outside-default (not clamped), unknown ID, swapped lat/lon (`128,36`) and no registered WMS. Chromium waits for both ordinary chart cells and drawn SVG/frame map, not just slide count.
  ```js
  assert.deepEqual(restoredChart.chart.series[0].values, [-2.5, 0]);
  assert.deepEqual(seoulMap.map.features[0].position, { lat: 37.566, lon: 126.9784 });
  ```

- [ ] **4.2 RED 실행.** `node --test packages/react/test/chat-actions.test.mjs` plus `npm run test:chat-tools --workspace @ppt-agent/demo -- --group=content` → unsupported actions or missing rendered typed content.
- [ ] **4.3 콘텐츠 적용 구현.** Add discriminated types and canonical normalization without modifying legacy text/map shape. Implement `add_table`/`add_chart` insertion and explicitly targeted replacement with limits from 2.4. Reuse `defaultMapExtent`, `buildMapScene`, existing point styles and registered first WMS ID for `add_map`. Only apply if every point exists and appears in the default frame. No model coordinates for catalogue results, and no recorded WMS URL in a slide.
- [ ] **4.4 렌더링 연결.** Add table cells with accessible headers and grouped bars/line series with baseline, axis unit and labels, including negative/zero. Render stage, presentation and thumbnails through the same discriminant; preview geometry and chart scale are deterministic. Existing manual text-dialog action must not flatten a table/chart; distinguish command-editable title/theme from dataset editing through chat. Keep generic model review of unsupported layouts from stripping their content.
- [ ] **4.5 GREEN.** `node --test packages/react/test/chat-actions.test.mjs packages/react/test/place-map.test.mjs && npm run build --workspace @ppt-agent/react && npm run test:chat-tools --workspace @ppt-agent/demo -- --group=content` → data and map frames PASS.
- [ ] **4.6 커밋.** `feat(react): render chat tables charts and maps`.

### Task 5: 사진 첨부·프로젝트 저장 범위

**Files:** Create `packages/react/src/{photo-store.js,PhotoAssets.jsx,PhotoView.jsx}` and `packages/react/test/photo-store.test.mjs`. Modify `packages/react/src/{types.ts,runtime.tsx,useChatTools.js,chat-actions.js,deck.js,Slide.jsx,slide-view.tsx}`, `apps/demo/src/components/ppt-agent/{DeckChat.tsx,PptEditor.tsx}` and the chat browser fixture.

**Interfaces:** `PhotoRef = { assetId:string; fit:'contain' }` on `TextSlide.photo?`; map/table/chart have no photo slot in v1. `PhotoStore = { get(id):Promise<Blob|undefined>; putMany(items:readonly {id:string;blob:Blob}[]):Promise<void>; removeMany(ids:readonly string[]):Promise<void> }` scoped by the host to its project; optional `RuntimeOptions.photoStore`. `validatePhoto(file: File): Promise<{blob:Blob,width:number,height:number}>`. Without a host store use `storageKey`-scoped IndexedDB, or session memory when there is no `storageKey`. `place_photo` can only target a photo-capable slide of the draft with an authorized asset ID.

- [ ] **5.1 RED 테스트 작성.** `photo keys and failed writes stay project-scoped` uses two hosts with same filename and different images; bogus cross-project ID or rejected `putMany` after a text action leaves both decks unchanged. PNG/JPEG magic bytes, real decode, 8 MiB limit, maximum 20 million pixels, and mixed valid/corrupt selection exercised. `attached photo survives reload and stays local` applies JPEG to a draft, then verifies same ID and pixels after reload; network sees metadata only. Try same-name attachments, compatible photo replacement only when explicitly authorized, and an occupied table/map target that must reject.
  ```js
  assert.equal(restoredSlide.photo.assetId, originalSlide.photo.assetId);
  assert.deepEqual(savedDeckAfterRejectedAssetWrite, originalDeck);
  ```

- [ ] **5.2 RED 실행.** `node --test packages/react/test/photo-store.test.mjs` and `npm run test:chat-tools --workspace @ppt-agent/demo -- --group=photo` → missing photo tools or storage.
- [ ] **5.3 자산·첨부 구현.** Validate sniffs and decoded dimensions in Chromium, stage at most four attachments per request; use stable opaque IDs and do not write into deck JSON or send files to Nest. Presenter only reads authorized scope; stage object URLs and release them after unmount/scope changes. `putMany` completes referenced new assets before `commitToolProject`; if the revision changes or project persistence fails, remove only the new unreferenced IDs and leave published state unchanged. Keep previously used photos through one Undo. A missing file is a visible error, not a replacement URL.
- [ ] **5.4 사진 배치 구현.** Add the attachment control to the existing tool-capable chat composer, list name/remove actions, and pass verified metadata. `place_photo` fills the dedicated layout slot, which reserves a frame using the same percentage dimensions for preview and export, never crops, and does not hide existing slide text. Keep `photo` out of map/table/chart types and normalization even where they reuse text types. Preserve photo references through reload and native text edits; prevent model image capture from including those slides.
- [ ] **5.5 GREEN.** `node --test packages/react/test/photo-store.test.mjs packages/react/test/chat-actions.test.mjs && npm run build --workspace @ppt-agent/react && npm run test:chat-tools --workspace @ppt-agent/demo -- --group=photo` → scope, persistence and decode PASS.
- [ ] **5.6 커밋.** `feat(react): attach and persist local slide photos`.

### Task 6: 검토·네이티브 PPTX·배포 검증

**Files:** Modify `packages/react/src/{export.js,runtime.tsx,useChatTools.js,capture.jsx,map-agent-deck.js}`, `apps/demo/src/components/ppt-agent/{DeckChat.tsx,PptEditor.tsx}` and `apps/demo/tests/chat-tools.mjs`; update `README.md`, `packages/{react,agents}/README.md` with opt-in, attachments, host storage and supported tools. Create `packages/react/src/check-deck.js` and `packages/react/test/check-deck.test.mjs`.

**Interfaces:** `checkDeck(deck, { mapSources, photoStore, signal }): Promise<{ issues:{slideIndex, code, severity:'warning'|'error', message}[] }>` validates the exact approved version (structure, visibility, photos and WMS). `exportDeck(deck, mapSources, photoStore?)` remains compatible with existing two-argument hosts. `prepare_pptx` returns an explicitly clicked, version-bound Download action; old Toolbar export uses the same validation and renderer.

- [ ] **6.1 RED 테스트 작성.** `mixed chat deck downloads with separate native objects` attaches a photo plus `A -2.5, B 0` chart, one table and Seoul map in one authorized change, reloads, confirms and clicks Download. In the decompressed PPTX assert `a:tbl` cell contents, `c:chart` category/value caches and embedded workbook with signed values; photo `p:pic` and map `p:pic` both use internal relationships, and Seoul named shape and its label are separate `p:sp` objects. `missing assets never download a partial deck` uses failed WMS/image storage and confirms numbered error and no download. `preview never leaks photo captures` inspects model and review payloads, including mixed deck review indexes and text-only captures. Keep prior map native-path and embed tests unchanged except the deliberate creation protection from task 1.
  ```js
  assert.deepEqual(extractChartValues(chartXml), [-2.5, 0]);
  assert.equal(mapRelationships.includes('TargetMode=\"External\"'), false);
  assert.equal(downloadsAfterMissingAsset.length, 0);
  ```

- [ ] **6.2 RED 실행.** `node --test packages/react/test/check-deck.test.mjs` plus `npm run test:chat-tools --workspace @ppt-agent/demo -- --group=pptx`; expect validation or native content missing.
- [ ] **6.3 검토·다운로드 구현.** Reuse `captureDeck` layout measurements for eligible non-photo text and local tests for data/photo/map overflow. Filter maps and photo-bearing slides before collecting either text- or vision-review payloads; keep original deck index mapping and skip model review if no eligible targets remain. Local validation reports missing/unreadable image, missing/failed WMS, invalid data and overflow with correct slide numbers; errors stop downloads, layout warnings do not rewrite values. Use registered source and authorized photo store to assemble assets; reject a download link for an outdated revision. Export uses `addTable`, `addChart` (native workbook), contain placement for attached photos, and existing `appendMapSlide`. The downloaded file works without a model connection.
- [ ] **6.4 통합 검증과 문서.** Document model opt-in and unsupported behavior, supported shapes, manual/legacy paths and 12-slide limit. Run `npm run build:packages && npm run build --workspace @ppt-agent/demo-api`; then `node --test packages/places/test/place-deck.test.mjs packages/react/test/chat-actions.test.mjs packages/react/test/photo-store.test.mjs packages/react/test/check-deck.test.mjs packages/react/test/map-agent-deck.test.mjs apps/demo-api/test/api.test.cjs`. Run `npm run test:chat-tools --workspace @ppt-agent/demo`, the `agent`, `place-chat` and `pptx` groups via `npm run test:map --workspace @ppt-agent/demo -- --group=<group>`, `npm run test --workspace @ppt-agent/demo`, and `npm run typecheck --workspace @ppt-agent/demo`. Verify `node scripts/test-packed-hosts.mjs` again with the release-shaped outputs. Open the real Chromium editor, attach PNG/JPEG, trigger a paraphrased compound call, inspect the preview, apply once, and download. Use an explicitly configured compatible model if available; report mock-only coverage if none. Run actual GeoServer and PowerPoint desktop only if the approved environment is available.
- [ ] **6.5 커밋.** With the checks in 6.4 green, commit `feat: review and export chat-built presentation decks`.
