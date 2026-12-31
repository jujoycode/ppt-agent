# GeoServer Airspace Slides Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 위경도 리스트로 공역·경로·항공기를 배치한 한반도 지도 슬라이드를 편집하고, GeoServer 배경과 편집 가능한 도형을 PPTX로 내보낸다.

**Architecture:** React에 기존 텍스트 슬라이드와 별개인 지도 슬라이드를 추가한다. 좌표 목록은 WGS 84로 저장하고 EPSG:3857로 투영한 지도 장면을 OpenLayers 편집 미리보기, 정적 슬라이드와 PPTX가 공유한다. GeoServer 단일 이미지 WMS는 배경만 제공하며 기존 NestJS 생성·검토 계약은 바꾸지 않는다.

**Tech Stack:** Node.js 22.12+, React 19, Vite, TanStack Query v5, OpenLayers 10.11, GeoServer WMS, PptxGenJS 4, `node:test`, Playwright Core Chromium.

**Spec:** `docs/superpowers/specs/2026-12-30-geoserver-airspace-slides-design.md`

## Global Constraints

- 기존 16:9 슬라이드와 12장 한도 유지. 텍스트 슬라이드의 기존 JSON, 저장, 생성, 내보내기 동작 유지.
- WGS 84 `{ lat, lon }` 저장. 입력은 `위도,경도` 및 축약 도·분·초. 투영과 잘라내기는 표시 단계에서만 적용하며 원본 좌표는 수정하지 않는다.
- 기본 배경은 동일 출처 또는 CORS를 허용한 등록 GeoServer의 `GetMap` / `EPSG:3857`. 슬라이드에는 배경 ID만 저장. 운영 URL 고정, 브라우저 자격 증명 입력, 범용 프록시 추가 금지.
- 기본 화면에 한반도 북쪽부터 제주·독도까지 포함. 별도 확대창 없이 같은 지도에 표시. 공식 공역 수집·자동 갱신, 항법용 판단, 항공기 실시간 위치·애니메이션, 자유 그리기는 범위 밖.
- PPTX는 지도 배경 이미지를 포함하고 오버레이는 개별 편집 가능해야 한다. 배경 오류를 빈 지도 성공으로 처리하지 않는다. 지도 이미지·좌표·WMS URL은 모델 요청에 포함하지 않는다.
- 각 작업은 저장된 핵심 동작과 필요한 오류 경로를 검증한다. Chromium 테스트는 기존 `CHROMIUM_PATH` 환경 설정 사용. 작업별 커밋은 `commit.draft()` → `draft.only(...)` → `draft.commit(...)`로 선택한 변경만 커밋한다.

## Review Focus

1. 입력의 뒤쪽 한 행만 잘못되어도 부분 저장하지 않으며, 범위 내에서 순서를 판별할 수 없는 두 값은 사용자가 지정한 순서를 그대로 쓴다. → 작업 1의 `coordinate rows are atomic and never swapped`.
2. 지도 프레임을 걸친 오목한 공역이 두 조각으로 나뉘면 클리핑 경계에 가짜 연결선을 그리지 않는다. → 작업 2의 `concave polygon clips into disconnected parts`.
3. GeoServer가 HTTP 200으로 XML 예외를 반환하거나 연속 선택 중에 이전 배경 응답이 늦게 와도 오류 표시에 실패하거나 오래된 지도를 덮어쓰지 않는다. → 작업 3의 `stale WMS completion cannot replace the selected source` 및 작업 6의 내보내기 오류 테스트.
4. 지도 사이에 끼인 일반 슬라이드를 수정할 때 검토 응답의 압축된 번호가 다른 장을 덮어쓰지 않는다. → 작업 5의 `review indices round-trip across interleaved map slides`.
5. 수평·수직 경로는 한 축의 좌표 범위가 0이어도 정상적인 편집 가능 도형으로 열린다. → 작업 6의 `PPTX preserves map registration and native objects`.

---

## 파일 구조와 의존 순서

| 작업 | 소유 영역 | 선행 |
| --- | --- | --- |
| 1. 모델·입력 | `types.ts`, `deck.js`, `map-input.js`: 지도 스키마, 원본 좌표와 저장 | 없음 |
| 2. 장면 계산 | `map-scene.js`: 투영, 클리핑, 지도 프레임과 오버레이 | 1 |
| 3. WMS·정적 표시 | `map-source.js`, 지도 컴포넌트와 Provider: 등록된 배경, WMS 요청, 썸네일·발표 | 2 |
| 4. 편집 | OpenLayers 지도 편집기와 데모 레지스트리: 좌표 붙여넣기, 저장·취소 | 3 |
| 5. 모델 경계 | `map-agent-deck.js`, `workflow.js`: AI 입력 분리 및 번호 환산 | 1, 통합 검증은 4 |
| 6. PPTX | `export.js`, `map-pptx.js`: 배경 포함과 네이티브 도형 | 2, 3, 통합 검증은 4 |

브라우저 검증은 `apps/demo/tests/map.mjs`에서 `preview`, `editor`, `agent`, `pptx` 그룹을 선택해 실행한다. 공통 호스트 생성은 기존 설치 검증에서 추출해 각 그룹이 자체 브라우저 컨텍스트와 WMS 응답을 사용하게 한다.

### Task 1: 지도 슬라이드와 좌표 입력을 저장 가능하게 만들기

**파일:** 생성 `packages/react/src/map-input.js`, `packages/react/test/map-input.test.mjs`. 변경 `packages/react/src/types.ts`, `packages/react/src/deck.js:25-42`, `packages/react/src/index.ts`, `packages/react/package.json`, `package-lock.json`.

**인터페이스:** `TextSlide`는 현재 `Slide` 필드와 선택적 `kind?: 'text'`. `MapSlide`는 공통 슬라이드 필드와 `kind: 'map'`, `map: MapData`. `Slide = TextSlide | MapSlide`. `MapData = { sourceId: string; extent: MapExtent; features: MapFeature[]; showReferenceLabels: boolean }`. `MapExtent = [minX, minY, maxX, maxY]`(EPSG:3857). `LatLon = { lat: number; lon: number }`. `MapFeature`는 공통 `id`, `label`, `color`와 종류별 필드를 가진다: `point` → `position`; `route` → `points`, `showAircraft`; `polygon` → `points`, 선택적 `altitude`; `circle` → `center`, `radiusNm`, 선택적 `altitude`; `aircraft` → `position`, 선택적 `headingDeg`. `isMapSlide(slide: Slide): slide is MapSlide`, `parseCoordinateRows(input: string): { ok: true; points: LatLon[] } | { ok: false; errors: { row: number; message: string }[] }`, `normalizeMapData(input: unknown): MapData | null`.

- [ ] **RED 테스트 작성.** `coordinate rows are atomic and never swapped`: `37.5,127`와 `373000N 1270000E`는 모두 `[{lat:37.5,lon:127}]`; `373000S 1270000W`는 `[{lat:-37.5,lon:-127}]`; `45,60`은 그대로; `37.5,127\n127,37.5`는 `ok === false`이고 첫 오류는 2행; `Infinity,127`, `37.5,181`, `90,127`, 도·분·초의 60분과 호 지시 행은 실패. `map data survives project normalization`: 유효한 지도를 `JSON.stringify` → `JSON.parse` → `normalizeSlide`하면 `map`이 동등하고, 활 모양 자기교차 다각형, 같은 직선에 있는 세 점, 두 점이 같은 경로, 반경 0, 뒤집힌 extent는 잘못된 값으로 거절되며 기존 `cover` 입력의 정규화 결과는 유지된다.
  ```js
  assert.deepEqual(parseCoordinateRows('37.5,127\n373000N 1270000E'), {
    ok: true, points: [{ lat: 37.5, lon: 127 }, { lat: 37.5, lon: 127 }],
  });
  const invalid = parseCoordinateRows('37.5,127\n127,37.5');
  assert.equal(invalid.ok, false);
  assert.deepEqual(invalid.errors.map(error => error.row), [2]);
  ```
- [ ] **RED 확인.** `node --test packages/react/test/map-input.test.mjs` — 새 지도 입력 인터페이스 또는 지원이 없어 실패.
- [ ] **구현.** `npm install --workspace @ppt-agent/react ol@^10.11.0`으로 의존성·잠금 파일을 갱신한다. 파서는 빈 행을 건너뛰되 원본 행 번호를 유지하고, `[-85.05112878, 85.05112878]` 위도 및 `[-180, 180]` 경도를 검증한다. 좌표 목록이나 정규화 중 하나라도 유효하지 않으면 부분 지도를 반환하지 않는다. 경계의 명시적 끝점 반복은 제거하고 경로의 원본 순서는 유지한다. 폴리곤 유효성은 투영된 선분의 교차 및 면적으로 판단한다. 슬라이드 정규화에서 잘못된 `kind: 'map'`을 일반 슬라이드로 내리지 않는다. 기존 훅이 `normalizeSlide`를 사용하므로 저장 스키마를 별개로 만들지 않는다.
- [ ] **GREEN 확인.** `node --test packages/react/test/map-input.test.mjs` 및 `npm run typecheck --workspace @ppt-agent/react` — 모든 단언 통과, 타입 오류 없음.
- [ ] **커밋.** `feat: add coordinate-backed map slide data`.

### Task 2: 웹과 PPTX가 공유하는 지도 장면 계산 만들기

**파일:** 생성 `packages/react/src/map-scene.js`, `packages/react/test/map-scene.test.mjs`. 변경 `packages/react/package.json`, `package-lock.json`, `packages/react/src/index.ts`.

**인터페이스:** `MAP_FRAME = { x: 56, y: 152, width: 1080, height: 675 }`는 1600×900 슬라이드 좌표. `defaultMapExtent(): MapExtent`, `fitMapExtent(extent: MapExtent): MapExtent`, `buildMapScene(slide: MapSlide): { extent: MapExtent; frame: typeof MAP_FRAME; items: MapSceneItem[]; legend: MapLegendRow[] }`. 점 기호는 `position: [x, y]`, `outline: [x, y][]` 및 선택적 `headingDeg`; 선은 `paths: [x, y][][]`; 면은 `polygons: [x, y][][][]`; 모든 항목에는 `id`, `label`, `color`, `kind`가 있다. `MapLegendRow = { id: string; label: string; kind: MapFeature['kind']; color: string; altitude?: string }`.

- [ ] **RED 테스트 작성.** `default extent fits the peninsula and islands`: 북쪽 기준 `[129.8, 43.0]`, 제주 `[126.53, 33.45]`, 독도 `[131.86956, 37.24078]`의 투영점이 프레임 안. `projected center lands at the same slide position`: extent 중앙을 역투영한 점이 `[596,489.5]`에 놓이고 y는 북쪽으로 작아짐. `concave polygon clips into disconnected parts`: 사각 범위에 한쪽 끝에서만 연결된 U자 면을 자르면 두 개의 닫힌 면이 나오고 모든 꼭짓점이 범위 안. `route segments and aircraft retain direction after clipping`: 경로가 화면 밖으로 나갔다 돌아오면 두 개의 경로 조각이며, 마지막 좌표가 반복되어도 항공기 위치는 마지막 점이고 동향 입력에서 각도는 90°에 가깝다. `circle radius is geodesic`: 중심에서 자르기 전 경계까지 `getDistance`는 `40 * 1852`m.
  ```js
  const scene = buildMapScene(croppedAirspaceSlide);
  const airspace = scene.items.find(item => item.id === 'u-shaped-airspace');
  assert.equal(airspace.polygons.length, 2);
  assert.ok(Math.abs(geodesicRadiusMeters - 74_080) < 1);
  ```
- [ ] **RED 확인.** `node --test packages/react/test/map-scene.test.mjs` — 지도 장면 함수가 없어 실패.
- [ ] **구현.** `npm install --workspace @ppt-agent/react polygon-clipping@^0.15.7`을 사용한다. 기본 지리 범위 `[117.5,32.85,137.3,43.3]`을 투영한 뒤 중심을 유지하며 가로세로를 프레임 비율 1.6에 맞춰 넓힌다. 경로는 선분별 직사각형 클리핑 후 연속 조각만 합치고, 다각형은 `polygon-clipping.intersection`으로 분리된 외곽과 내부 링을 모두 유지한다. `ol/sphere.js`의 `offset`으로 해리 반경을 96개 점에 투영한다. 항공기는 최종 구간의 투영 방향을 사용하고 별도 점 항공기의 방향 생략 시 대칭 기호를 사용한다. 도형 및 라벨 위치는 장면 좌표로 한 번만 계산한다. 제주·독도 기준 표식은 `showReferenceLabels`로 제어하고 사용자 좌표 목록 및 범례 데이터와 섞지 않는다.
- [ ] **GREEN 확인.** `node --test packages/react/test/map-scene.test.mjs` — 위치·클리핑·방향·거리 단언 모두 통과.
- [ ] **커밋.** `feat: project and clip airspace slide geometry`.

### Task 3: 등록된 WMS 배경과 정적 슬라이드 표시 연결하기

**파일:** 생성 `packages/react/src/map-source.js`, `packages/react/src/MapSources.jsx`, `packages/react/src/MapSlideView.jsx`, `apps/demo/tests/embedded-host.mjs`, `apps/demo/tests/map-host.jsx`, `apps/demo/tests/map.mjs`. 변경 `packages/react/src/types.ts`, `packages/react/src/runtime.tsx:1-32`, `packages/react/src/Slide.jsx`, `packages/react/src/slide-view.tsx`, `packages/react/src/style.css`, `apps/demo/package.json`, `apps/demo/tests/embed.mjs:1-52`.

**인터페이스:** `MapSource = { id: string; name: string; url: string; layers: string; styles?: string; attribution?: string }`; `RuntimeOptions.mapSources?: readonly MapSource[]`; `SlideViewProps.mapSources?: readonly MapSource[]`(Provider 밖 렌더링용). `createMapImageLoader(source: MapSource, signal?: AbortSignal)`은 OpenLayers `ImageObjectPromiseLoader`. `loadMapBackground(source: MapSource, extent: MapExtent, pixelWidth: number, signal?: AbortSignal): Promise<HTMLImageElement>`. 테스트 `startEmbeddedHost({ hostEntry, base })`는 `url` 및 리소스를 해제하는 `close()`를 반환한다.

- [ ] **테스트 호스트 준비.** `embed.mjs`의 독립 호스트·레지스트리 설치 부분을 `embedded-host.mjs`로 추출해 기존 `host.jsx`와 새 `map-host.jsx`에서 재사용한다. `@ppt-agent/demo`에 `"test:map": "node scripts/build-registry.mjs && node tests/map.mjs"`를 추가한다. `map.mjs`의 페이지별 WMS 라우트는 요청의 범위·크기를 읽어 식별 가능한 고정 색상 PNG 또는 WMS 예외 XML을 보낸다. 운영 WMS에는 접속하지 않는다.
- [ ] **RED 테스트 작성.** `preview uses the same map bounds at different sizes`: `GetMap`의 `CRS=EPSG:3857`, `LAYERS=test:peninsula`, `WIDTH/HEIGHT=1.6`, 미리보기와 썸네일의 `BBOX` 동일, 지도 범례와 독도 라벨 표시. `stale WMS completion cannot replace the selected source`: 먼저 선택한 지도의 응답을 지연시키고 두 번째 레이어를 먼저 표시한 뒤, 이전 응답을 풀어도 현재 레이어가 유지됨. `WMS XML exception and removed source are visible`: `status 200` XML은 배경 오류 메시지이며, 설정에서 빠진 ID는 WMS 요청 없이 지도 오류를 표시한다. 텍스트 호스트에서 WMS 호출은 없음.
  ```js
  assert.equal(previewParams.get('CRS'), 'EPSG:3857');
  assert.equal(previewParams.get('LAYERS'), 'test:peninsula');
  assert.equal(Number(previewParams.get('WIDTH')) / Number(previewParams.get('HEIGHT')), 1.6);
  assert.deepEqual(previewParams.get('BBOX').split(',').map(Number),
    thumbnailParams.get('BBOX').split(',').map(Number));
  ```
- [ ] **RED 확인.** `npm run build --workspace @ppt-agent/react` 후 `npm run test:map --workspace @ppt-agent/demo -- --group=preview` — 지도 배경 또는 지도 표시 기대값에서 실패.
- [ ] **WMS loader 구현.** `createMapImageLoader`는 `ol/source/wms.js`의 `createLoader`에 WMS 1.3.0, `FORMAT=image/png`, `ratio:1`, `EPSG:3857`, 등록 레이어·스타일을 전달한다. `load`는 `crossOrigin: 'anonymous'`가 설정된 이미지의 WMS URL을 지정하고 디코딩한다. 취소 시 해당 이미지 요청을 정리하고 지연 응답이 상태를 갱신하지 못하게 한다. XML 예외를 포함한 이미지 디코드 실패는 지도 오류로 표시한다.
- [ ] **정적 표시 연결.** Provider와 standalone `SlideView`에서 소스를 해결한다. `MapSlideView`는 로드된 배경 URL과 오버레이 SVG를 장면의 지도 사각형에 렌더링한다. 미리보기와 썸네일 WMS 요청에 각각 1080×675, 216×135 픽셀을 사용하되 같은 extent를 요청한다. 일반 슬라이드 경로는 기존 렌더러를 유지한다.
- [ ] **GREEN 확인.** 같은 빌드와 `--group=preview` — 세 경우 통과. `npm run test --workspace @ppt-agent/demo` — 기존 설치·일반 덱 브라우저 시나리오 통과. Chromium 캡처에서 지도·범례·슬라이드 측면이 잘리지 않는지 확인한다.
- [ ] **커밋.** `feat: render registered GeoServer maps in slide views`.

### Task 4: 기존 편집기에 지도 편집과 저장 흐름 추가하기

**파일:** 생성 `packages/react/src/MapViewport.tsx`, `apps/demo/src/components/ppt-agent/MapSlideEditor.tsx`. 변경 `packages/react/src/index.ts`, `packages/react/src/runtime.tsx`, `apps/demo/src/components/ppt-agent/PptEditor.tsx:69-92`, `DeckCanvas.tsx`, `DeckSlides.tsx`, `Dialogs.tsx`(모두 `apps/demo/src/components/ppt-agent/`), `apps/demo/scripts/build-registry.mjs`, `apps/demo/tests/map.mjs`, `apps/demo/tests/map-host.jsx`, `packages/react/README.md`, `apps/demo/src/main.tsx`.

**인터페이스:** `MapViewport({ slide, source, onExtentChange }: { slide: MapSlide; source: MapSource; onExtentChange: (extent: MapExtent) => void })`. `usePptAgent()`는 `mapSources` 노출. `MapSlideEditor({ slide, sources, onSave, onClose }: { slide: MapSlide; sources: readonly MapSource[]; onSave: (slide: MapSlide) => void; onClose: () => void })`.

- [ ] **RED 테스트 작성.** `installed editor round-trips a map slide`: 등록된 소스가 있을 때 `Add map slide` → `Coordinates` 입력 오류 → 올바른 `37.5,127`과 `37.7,128`로 경로 추가 → `Show aircraft` 선택 → 지도를 이동 → `Save slide`. 호스트에 공개된 프로젝트의 `map.features`에 두 좌표가 입력 순서로 있고 `showAircraft === true`; extent는 초기값과 다르며 지도 순서 이동, 새로고침, 발표에서 유지된다. `cancel does not publish map edits`: 좌표 한 행과 범위를 편집한 뒤 취소 시 `onProjectChange`의 기존 지도와 같음. `unconfigured host does not expose map creation`은 `Add map slide`가 없고 일반 `Add slide`는 가능함.
  ```js
  assert.equal(savedRoute.showAircraft, true);
  assert.deepEqual(savedRoute.points, [{ lat: 37.5, lon: 127 }, { lat: 37.7, lon: 128 }]);
  assert.notDeepEqual(savedMap.extent, defaultMapExtent());
  assert.deepEqual(restoredProject.deck.slides[mapIndex].map, savedMap);
  ```
- [ ] **RED 확인.** React 패키지 빌드 후 `npm run test:map --workspace @ppt-agent/demo -- --group=editor` — 지도 추가·편집 UI가 없어 실패.
- [ ] **대화형 지도 구현.** `MapViewport`는 마운트 동안만 OL `Map`/`View`를 유지하고 작업 3의 loader를 이미지 레이어에 연결한다. 이동 중 현재 View 범위로 작업 2의 오버레이 장면을 그려 배경과 함께 움직이게 하고, 초안의 저장 범위는 `moveend` 때만 갱신한다. 지도의 회전을 끄고 정적 프레임과 동일 비율로 맞춘다.
- [ ] **편집 대화상자 연결.** 소스가 있을 때 기존 추가 버튼에서 `Add slide`와 `Add map slide`를 고를 수 있게 한다. `MapSlideEditor`에서 객체 추가·편집·삭제, 제목·소스 선택, 좌표 오류, 공역 반경·고도, 라벨/색, 항공기 표시 및 제주·독도 기준 라벨 보이기를 연결한다. 취소는 초안만 버린다. 지도에서는 Live Draw 재생 버튼을 표시하지 않는다.
- [ ] **설치와 배포 설정 연결.** `MapSlideEditor.tsx`를 `ppt-editor` 레지스트리 파일 목록에 포함한다. 데모는 `VITE_PPT_MAP_WMS_URL` 및 `VITE_PPT_MAP_WMS_LAYERS`가 함께 설정된 때만 배경을 등록한다. 연동 가이드에 두 설정과 CORS 조건을 적는다.
- [ ] **GREEN 확인.** 같은 빌드와 `--group=editor`, `npm run typecheck --workspace @ppt-agent/demo` — 설치 호스트에서 생성, 취소, 저장, 발표와 일반 슬라이드 동작 통과. 브라우저로 실제 대화상자와 발표 화면을 확인한다.
- [ ] **커밋.** `feat: edit coordinate map slides from the slide menu`.

### Task 5: AI 요청에서 지도 데이터를 분리하고 원본 덱을 보존하기

**파일:** 생성 `packages/react/src/map-agent-deck.js`, `packages/react/test/map-agent-deck.test.mjs`. 변경 `packages/react/src/workflow.js:88-244`, `packages/react/src/useDesigner.js:34-49`, `apps/demo/tests/map.mjs`.

**인터페이스:** `designContextDeck(deck: Deck): { title: string; slides: TextSlide[] }`; `assertMapSafePlan(deck: Deck, active: number, operation: 'deck' | 'slide' | 'append'): void`; `reviewContextDeck(deck: Deck, editableSlides: number[]): { deck: { title: string; slides: TextSlide[] }; editableSlides: number[]; toWire(index: number): number; fromWire(index: number): number }`. 인덱스가 대상 덱에 없으면 변환은 오류를 반환한다. 서버 입력·응답 형식은 기존 그대로다.

- [ ] **RED 테스트 작성.** `review indices round-trip across interleaved map slides`: `[지도 A, 일반 B, 지도 C, 일반 D]`, 편집 범위 `[3]`에서 `/design`은 이미지·지리·서버 URL 없이 4장 요약, `/review`는 일반 2장만 사용, `toWire(3) === 1`, `fromWire(1) === 3`; `toWire(2)`와 `fromWire(2)`는 오류. `unsafe plans keep map slides`: 지도에 대한 `slide`와 혼합 덱 전체 `deck`은 오류, `append`와 일반 장 `slide`는 진행 가능. 브라우저 `mixed review updates only the target text slide`: 첫 검토에서 인덱스 1 지적과 수정, 둘째에서는 통과를 반환한다. 두 요청의 이미지 수는 2, 두 번째 `previous.findings[0].index`는 1이고, 수정은 원본 D만 변경하며 지도 A/C는 구조적으로 동일함.
  ```js
  const review = reviewContextDeck(mixedDeck, [3]);
  assert.deepEqual(review.editableSlides, [1]);
  assert.equal(review.fromWire(1), 3);
  assert.throws(() => review.toWire(2));
  assert.deepEqual(reviewRequests.map(body => body.images.length), [2, 2]);
  assert.equal(reviewRequests[1].previous.findings[0].index, 1);
  ```
- [ ] **RED 확인.** `node --test packages/react/test/map-agent-deck.test.mjs`; 패키지 빌드 후 `npm run test:map --workspace @ppt-agent/demo -- --group=agent` — 좌표 배제 또는 혼합 덱 번호 요구에서 실패.
- [ ] **구현.** `/design`용 지도 요약에는 현재 제목과 기존 계약이 요구하는 일반 레이아웃·테마만 넣어 12장 제한과 전체 번호를 유지한다. 로컬 및 서버 플랜에 동일한 정책을 적용하고, 지도 편집·혼합 덱 전체 교체는 초안 상태를 바꾸기 전에 안내한다. 일반 장 리뷰 시 요청 덱, `editableSlides`, 측정과 과거 지적을 축소 번호로 맞추고 모델 응답을 즉시 원본 번호로 돌려 UI·수정에 적용한다. `captureDeck`에 일반 슬라이드만 전달한다. 지도 재생을 직접 호출해도 처리하지 않는다.
- [ ] **GREEN 확인.** 새 단위 파일 및 `--group=agent` 통과. 기존 `npm run test --workspace @ppt-agent/demo` 통과. NestJS 계약과 구현에는 변경 없음.
- [ ] **커밋.** `feat: isolate map slides from AI drafting and review`.

### Task 6: WMS 배경과 편집 가능한 PowerPoint 개체로 내보내기

**파일:** 생성 `packages/react/src/map-pptx.js`. 변경 `packages/react/src/export.js:20-43`, `packages/react/src/runtime.tsx:97-99`, `apps/demo/tests/map.mjs`, `apps/demo/package.json`, `package-lock.json`.

**인터페이스:** `exportDeck(deck: Deck, mapSources?: readonly MapSource[]): Promise<void>`; `appendMapSlide(pptx: PptxGenJS, slide: MapSlide, source: MapSource): Promise<void>`. 배경·SVG에 쓴 `buildMapScene`, `loadMapBackground`를 재사용한다. `appendMapSlide`는 파일을 쓰지 않고 현재 덱에 한 장을 추가한다.

- [ ] **RED 테스트 작성.** `PPTX preserves map registration and native objects`: 혼합 덱 출력 ZIP의 지도 슬라이드에서 WMS 배경이 `p:pic` 하나로 포함되고, 테스트 ID로 이름 붙인 공역·수평 경로·수직 경로·항공기 기호는 각각 `p:sp/p:spPr/a:custGeom`을 가지며 표식과 라벨도 별개 개체임을 확인한다. 각 경로의 `a:path` 치수는 양수이고 좌표 변환 후 경로 시작점과 미리보기 시작점의 지도 프레임 상대 위치 차이는 1px 이하. 이미지 관계는 내부 미디어 파일만 참조하며 일반 장 텍스트가 유지된다. `WMS failure stops export without a download`: XML 예외 및 등록이 삭제된 배경에서 오류 메시지가 나오고 `download` 이벤트가 없다.
  ```js
  assert.equal(slideXml.getElementsByTagName('p:pic').length, 1);
  assert.deepEqual(nativeCustomShapeNames.sort(), ['aircraft-a1', 'area-p1', 'route-h', 'route-v']);
  assert.ok(horizontalPath.height > 0 && verticalPath.width > 0);
  assert.ok(previewAndPptxStartDeltaPixels <= 1);
  assert.equal(downloads.length, 0); // 오류 시나리오에서 메시지를 확인한 뒤
  ```
- [ ] **RED 확인.** `npm install --save-dev --workspace @ppt-agent/demo jszip@^3.10.1`; React 패키지 빌드 후 `npm run test:map --workspace @ppt-agent/demo -- --group=pptx` — 배경·편집 개체 또는 오류 처리 단언 실패.
- [ ] **구현.** 저장된 지도 범위로 `loadMapBackground`에 기본 폭의 2배를 요청하고 디코딩된 이미지의 픽셀을 canvas에 그려 PNG 데이터를 파일에 포함한다. 슬라이드 장면 좌표를 기존 13.333333×7.5in로 변환한다. 경로·경계·항공기는 `ShapeType.custGeom`과 로컬 좌표·`moveTo`·`close` 명령을 저장하며 배경·도형·라벨의 이름을 분리한다. 수평·수직 선의 경계 상자 한 축이 0이면 1 장면 단위로 보정하되 꼭짓점 위치는 그대로 둔다. WMS 오류 시 파일 쓰기 전에 종료하고 기존 편집기의 내보내기 오류 표시에 원인을 넘긴다. 테스트는 JSZip과 Chromium의 XML 파서로 실제 다운로드를 연다.
- [ ] **GREEN 확인.** 같은 `--group=pptx`에서 도형·위치·미디어·오류 단언 통과. React 및 데모의 `typecheck`, 기존 `npm run test --workspace @ppt-agent/demo` 통과. Chromium에서 저장된 파일을 만든 뒤 WMS 요청을 끄고 설치된 PowerPoint에서 열어 경로·공역·항공기·라벨을 각각 선택하고 배경이 남는지 확인한다. PowerPoint를 실행할 수 없는 환경에서는 파일 구조 검사와 수동 검증 미실행을 구분한다. 운영 GeoServer 연결은 호스트가 승인한 URL·레이어·권한을 준비한 배포 확인에서 검증한다.
- [ ] **커밋.** `feat: export GeoServer backgrounds with editable map shapes`.
