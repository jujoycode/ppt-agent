# Place-Based Map Decks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지명 하나로 한반도 지도 표식과 장소 설명을 같은 덱에 만들고, 표식과 라벨을 각각 편집할 수 있는 PPTX를 내보낸다.

**Architecture:** React와 Nest가 작은 내장 카탈로그와 요청 해석기를 공유한다. 기존 `/design` 스트림에는 검증된 장소 ID 이벤트 한 종류를 추가하고, React는 등록 WMS를 선택해 기존 `MapSlide`를 만든다. 설명 문구는 확인된 자료에서 만들고, 모델 연결 모드의 레이아웃 선택과 텍스트 전용 검토는 기존 작성 흐름을 사용한다.

**Tech Stack:** npm workspaces, Node.js 22.12+, ESM, TypeScript, NestJS 11, Zod, React 19, Vite, OpenLayers, PptxGenJS, `node:test`, Playwright Core Chromium.

**Spec:** `docs/superpowers/specs/2026-12-31-place-based-map-decks-design.md`

## Global Constraints

- 요청당 장소 한 곳. 남한의 시 단위 도시·민간 여객공항 우선, 북한은 평양과 자료를 확인한 주요 도시·민간 여객공항. 군용 시설, 실시간 운항 정보, 항법용 데이터, 경로·공역 자동 생성은 제외한다.
- 기본 2장(지도 1장, 설명 1장). 명시한 총 장수에 지도를 포함한다. 전체 최대 12장. 기존 덱에는 명시적으로 추가하는 경우만 허용한다.
- 지도와 설명은 같은 장소를 사용한다. 좌표는 내장 목록의 WGS 84 `{ lat, lon }` 그대로 쓰며, 외부 지명 API 호출, 추정, 부분 일치, 임의 후보 선택을 금지한다.
- 기존 `MapSlide`, 첫 등록 WMS 배경, 기본 한반도 범위와 편집 가능한 PPTX 도형 경로를 재사용한다. 모델 요청에 지도 데이터·좌표·WMS 주소·지도 이미지를 보내지 않는다.
- 일반 텍스트 생성 요청, 기존 저장 형식, 수동 지도, 기존 `/design`의 일반 이벤트 형식과 `/review`의 비지도 경로를 유지한다. 중단 또는 생성 오류 시 원본 덱을 유지한다.
- 각 작업의 커밋은 `commit.draft()` → `draft.only(...)` → `draft.commit(...)`으로 해당 작업에 속한 변경만 넣는다.

## Review Focus

1. 지원 도시 뒤에 미수록 공항 표현이 붙어도 도시 표식으로 바뀌지 않는다. → 작업 1의 `unlisted airport does not become a city`.
2. 표식 절의 지명과 설명 절의 지명이 다르면 성공시키지 않는다. → 작업 1의 `map and explanation must name the same place`.
3. 악성 응답이 목록에 실제 존재하는 다른 ID를 보내도 올바른 요청을 덮어쓰지 않는다. → 작업 3의 `unexpected place ID leaves the deck unchanged`.
4. 대기 중 지도 프리뷰가 보인 뒤 취소해도 기존 덱에 임시 지도가 남지 않는다. → 작업 3의 `stop after map preview keeps the original project`.
5. 11장 덱에 지도와 설명 2장을 붙일 수 없으며, 정확히 12장이 되는 경우는 허용한다. → 작업 1의 `map counts toward append capacity`.

---

## 파일 구조와 순서

| 작업 | 소유 영역 | 선행 |
| --- | --- | --- |
| 1 | `packages/places/`: 스냅샷·검색·공통 문구와 순수 함수 테스트 | 없음 |
| 2 | `packages/agents/src/`: 장소 덱 디자인 이벤트와 텍스트 검토 계약 | 1 |
| 3 | `packages/react/src/`: 데모 스트림, 검증된 지도 조립, 안전한 저장 | 1, 2 |
| 4 | `apps/demo/tests/`, 호스트 문서: PPTX·재로딩·WMS 및 배포 확인 | 3 |

### 작업 1: 공개 지명 카탈로그와 요청 해석

**Files:** Create `packages/places/{package.json,index.js,index.d.ts,catalogue.js,README.md,test/place-deck.test.mjs}`. Modify `packages/{react,agents}/package.json`, `package-lock.json`.

**Interfaces:** `Place`에는 `id`, `name`(한글), `englishName`, `kind: 'city' | 'airport'`, `country: 'KR' | 'KP'`, `region`, `position: { lat: number; lon: number }`, `aliases`, `codes?: { iata?: string; icao?: string }`, `source: { name, url, asOf }`, 검증된 소개 한 문장(`summary: { ko, en }`)을 둔다. 모듈에서 `places: readonly Place[]`를 제공한다. `resolvePlaceDeckRequest(prompt: string, existingCount: number, maxSlides: number)` → `{ kind: 'text' } | { kind: 'place', place: Place, operation: 'deck' | 'append', count: number, korean: boolean } | { kind: 'rejected', reason: 'map-only' | 'unknown' | 'ambiguous' | 'multiple' | 'capacity' | 'needs-append', message: string }`. `placeExplanation(place: Place, textCount: number, korean: boolean)` → `{ title, subtitle, kicker, footer, details: string[] }[]` (앞의 네 필드는 문자열). `count`는 지도 포함, `textCount`는 제외한다.

- [ ] **1.1 실패 테스트 작성.** 다음 값을 한 테스트 파일에 고정한다. 대표 요청은 `서울`과 `{ lat: 37.566, lon: 126.9784 }`, `deck`, `2`; `평양`은 `KP`, `geonames-1871859`; `인천국제공항`, `icn`, `RKSI` 모두 `oa-rksi`. `unlisted airport does not become a city`에서 `서울 가상공항`은 `unknown`. `map and explanation must name the same place`에서 `지도에 서울을 표시하고 부산을 설명하는 PPT`는 `multiple`. `서울과 부산`도 `multiple`, `광주`는 두 후보로 `ambiguous`, `경기 광주`·`광주광역시`는 각각 다른 ID로 성공. `서울 소개 PPT`와 `지도 제작의 역사 발표`는 `text`, `지도에 서울을 표시해줘`는 `map-only`. `map counts toward append capacity`에서 명시적 추가는 기존 10장에 2장 성공, 11장에는 `capacity`; 기존 덱에 추가 표현 없는 요청은 `needs-append`; 총 `1장`·`13장`은 거절, `3장`·`12장`은 정확히 그 수를 반환한다. 두 사용자 표현 `지도에 서울을 표시하고 서울을 설명하는 PPT를 만들어줘`와 `지도에서 서울에 표시하고 서울에 대한 설명을 ppt로 만들어봐`를 모두 고정한다. 영문 `Mark ICN on the map and explain it in a presentation`도 같은 공항에 연결한다.
- [ ] **1.2 RED:** `node --test packages/places/test/place-deck.test.mjs` → 공유 모듈이 없어 실패.
- [ ] **1.3 스냅샷 작성.** [GeoNames CC BY 4.0](https://download.geonames.org/export/dump/readme.txt)의 `KR.zip`·`KP.zip`에서 도시 대표점을 선택한다. 남한은 공식 시 목록과 대조해 중복 행정 경계·읍면을 제외하고, 북한은 평양 외의 주요 도시도 공개 기록을 확인해 넣는다. [OurAirports](https://ourairports.com/data/)의 공항 자료와 [한국공항공사 공항 안내](https://www.airport.co.kr/www/index.do), [인천공항 안내](https://www.airport.kr/ap_en/index.do) 등 공개 여객 자료를 교차 확인한다. 북한도 여객 목적이 확인되는 항목만 포함하고, 별도 군용 시설 데이터·운항 여부를 포함하지 않는다. 서울은 [`1835848`](https://www.geonames.org/1835848/seoul.html), 평양은 [`1871859`](https://www.geonames.org/1871859/pyongyang.html), 인천공항은 [`RKSI`](https://ourairports.com/airports/RKSI/)를 쓴다. 카탈로그 검사는 ID·공항 코드의 유일성, WGS 84 유효성, 출처와 기준일을 고정한다. README에 실제 수록 범위, 원본 링크, 기록 선택 기준과 갱신 절차, 변형·필터링 및 라이선스를 명시한다.
- [ ] **1.4 공유 인터페이스 구현.** JS ESM과 `types` 선언을 export하는 `@ppt-agent/places` 0.1.0 패키지를 만든다. React와 Nest의 의존성을 함께 선언하고 lockfile을 갱신한다. Vite는 기존 lib 빌드로 모듈을 포함하며, Nest의 Node16 CommonJS 컴파일에서는 ESM 모듈을 `await import('@ppt-agent/places')`로 로드한다. 런타임에는 내려받기나 워크스페이스 상대경로 읽기가 없다.
- [ ] **1.5 정확 일치로 해석하고 설명을 만든다.** `normalize('NFKC')`, 공백 접기(한글 지명 내부 공백 무시), 대소문자 정규화를 적용한다. 명시적 지도 표식 동사가 있는 절에서 대상 구절 전체를 추출하고, 구절 끝 조사와 바깥 인용부호만 벗겨낸다. 쉼표·접속사로 잇거나 둘째 설명 절에 나온 지명도 검사한다. `it`/`이 장소`는 확인된 표식 지명을 받는다. 장소를 포함한 구절을 끝까지 해석할 수 없으면 지원 형식으로 다시 쓰도록 안내하며, 일반 문장 속 지명 부분 문자열로 지도 모드를 시작하지 않는다. 후보 목록에는 국가·지역·종류, 있으면 공항 코드를 보여준다. `placeExplanation`은 첫 장에 이름·지역·종류와 소개 문장, 있으면 코드, 해당 출처를 표시한다. 추가 장은 명칭, 지역, 유형, 출처와 기준일, 코드(공항) 등 검증된 항목을 나눠 구성하며 새 통계·운항 정보를 쓰지 않는다. 1·2·11장 설명에 수록지의 이름, 출처, 요청 장수, 좌표가 없음을 확인한다.
- [ ] **1.6 GREEN:** `node --test packages/places/test/place-deck.test.mjs` → 전부 통과. `npm pack --dry-run --workspace @ppt-agent/places` → 엔트리·타입·스냅샷·출처 문서 모두 포함. 선택적 커밋: `feat(places): add sourced Korean place lookup`.

### 작업 2: 모델 연결 모드의 혼합 덱 계약

**Files:** Create `packages/agents/src/place-design.ts`. Modify `packages/agents/src/{design.service.ts,contracts.ts,review.service.ts}`, `apps/demo-api/test/api.test.cjs`, `packages/agents/README.md`.

**Interfaces:** `emitPlaceDesign(request: DesignRequest, model: string, llm: ModelService, signal: AbortSignal, emit: Emit): Promise<boolean>` — 텍스트 요청이면 `false`, 그 외는 처리를 소유한다. 혼합 스트림은 `plan` → `{type:'map-place', offset:0, placeId:string}` → 기존 `part` 프레임들 → `done`; `plan.count`는 총 장수, `part.offset`은 지도 다음 `1..count-1`. 지원하지 않는 지도 요청은 기존 `{type:'error',error:string}` 프레임으로 알린다. `/review` 본문에 선택적인 `preservePlaceCopy: true`를 추가한다. `false`나 생략은 기존 동작이다.

- [ ] **2.1 실패 테스트 작성.** `streams map place plus grounded text for a mixed request`: `지도에 서울을 표시하고 서울을 설명하는 PPT를 3장 만들어줘` → `plan.count === 3`, `map-place`는 `{ offset: 0, placeId: 'geonames-1835848' }`(좌표·URL 없음), 각 설명 오프셋에 역할별 파트 정확히 1개, 서울 소개와 출처를 담은 본문, `done` 1개. 모델이 받은 입력에 좌표·지도 객체·WMS 주소가 없어야 한다. `rejects unlisted place before generating slide parts`: `미수록공항`에 안내만 보내고 작업자 모델 호출은 없다. `grounded review cannot replace facts`: 수정 모델이 다른 지역·운항 통계를 반환해도 제목·본문·출처는 그대로이고 스타일과 측정 기반 `textScale`만 변경한다. 혼합 테스트와 기존 일반 스트림 테스트(첫 프레임 `plan`, 기존 파트 4개) 모두 사용한다.
- [ ] **2.2 RED:** `node --test --test-name-pattern='mixed request|unlisted place|grounded review' apps/demo-api/test/api.test.cjs` → 지도 이벤트 또는 보호된 검토가 없어 실패. 대상 테스트가 읽는 Nest/데모 API `dist`가 없으면 테스트 전에 두 패키지만 빌드한다.
- [ ] **2.3 `/design` 분기 구현.** `DesignService.draw`에서 일반 플래너보다 먼저 `emitPlaceDesign`을 호출한다. `resolvePlaceDeckRequest`에 현재 장수와 `MAX_SLIDES`를 전달한다. 성공 시 `map-place`에는 ID만 넣고, 지명이나 카탈로그 행을 모델 응답에서 가져오지 않는다. `placeExplanation`에서 제목·본문·라벨 파트를 만들고, 해당 내용과 텍스트 장수만 시각 역할에 전달한다. 출처는 화면·PPTX에 보이는 `details`로 내보내고, 시각 역할은 이를 보존하는 `statement`·`cards` 가운데 선택한다. 원문 좌표나 기존 지도 정보가 역할 요청에 합쳐지지 않게 한다. 새 통계나 장소를 작성할 수 있는 자유 텍스트 역할은 혼합 모드에 호출하지 않는다. 일반 요청의 플래너·텍스트 역할은 그대로 둔다.
- [ ] **2.4 `/review`의 사실 보존 구현.** `preservePlaceCopy`가 있으면 현재 텍스트 검토와 측정값을 사용하되 모델 수정은 `statement`·`cards` 레이아웃과 테마만 채택한다. `title`, `name`, `subtitle`, `kicker`, `footer`, `details`는 원본에서 유지하고 기존 `textScale` 계산을 적용한다. 시각 검토 시 텍스트 캡처만 전달하는 계약과 수정 가능 인덱스 검사를 유지한다.
- [ ] **2.5 GREEN:** `npm run build --workspace @ppt-agent/nest && npm run build --workspace @ppt-agent/demo-api && node --test apps/demo-api/test/api.test.cjs` → 기존·혼합 요청과 보호된 검토 통과. 선택적 커밋: `feat(nest): stream validated place deck designs`.

### 작업 3: React 채팅·지도 조립·취소

**Files:** Create `packages/react/src/place-deck.js`, `packages/react/test/place-map.test.mjs`. Modify `packages/react/src/{runtime.tsx,useDesigner.js,workflow.js}`, `apps/demo/tests/{map-host.jsx,map.mjs}`.

**Interfaces:** `buildPlaceMapSlide(place: Place, sourceId: string, korean: boolean): MapSlide` — 점 ID는 `place.id`, 표식 라벨은 해당 언어의 이름. `createDeck` 입력에 `mapSources?: readonly MapSource[]`를 넘기고 출력 형식은 유지한다. 혼합 `/review` 요청에만 작업 2의 `preservePlaceCopy: true`를 넣는다.

- [ ] **3.1 실패 브라우저 테스트 작성.** `map.mjs`에 `place-chat` 그룹을 추가한다. `place chat works without an API and with a model`은 빈 덱에서 서울을 입력해 저장된 `['map', text]`, 카탈로그와 같은 점 좌표, 활성 지도, 설명 문구, 유일한 표식을 검사한다. 두 모드는 같은 실제 WMS 픽스처를 쓴다. `unexpected place ID leaves the deck unchanged`는 동일 입력에 존재하지만 다른 ID, 미수록 ID, 누락·중복 지도 프레임을 각각 주입하여 오류 안내와 원본 덱 유지 확인. `stop after map preview keeps the original project`는 실제 지도 표시 뒤 텍스트/검토 스트림을 지연하고 `Stop drawing`으로 취소해 기존 덱 전체를 비교한다. `append preserves existing slides and reviews only text`에서 혼합 덱의 기존 두 장과 기존 지도 데이터를 그대로 비교하고 새 지도 다음 텍스트의 `/review` 와이어 인덱스·이미지 수를 확인한다. `place preflight keeps the previous deck`에서 배경 미설정, 미수록 지명, 지도만 요청, 장수 초과, 명시적 추가 없는 기존 덱을 확인한다. 일반 서울 소개는 기존 흐름으로만 생성되고 자동 지도가 없다.
- [ ] **3.2 기본 범위 단위 테스트 작성.** `every bundled place is inside the default map frame`에서 `@ppt-agent/places`의 `places` 각 행을 `buildPlaceMapSlide`에 넣고 `buildMapScene(slide).items`에 해당 ID가 나타나는지 검사한다. 행 순서나 원시 투영 수치 대신 실제 표식 표시를 검증한다.
- [ ] **3.3 RED:** `node --test packages/react/test/place-map.test.mjs` → 지도 생성 함수가 없어 실패. `npm run test:map --workspace @ppt-agent/demo -- --group=place-chat` → 잘못된 덱 구조 또는 호출 형식으로 실패. 실행 전 변경 전 `@ppt-agent/react`의 `dist`가 없으면 먼저 빌드한다.
- [ ] **3.4 사전 확인과 데모 이벤트 구현.** `useRuntime` → `useDesigner` → `createDeck`에 등록 배경을 넘긴다. `createDeck` 진입 시 작업 1의 해석기를 사용해 일반 요청은 기존 경로로 보내고, 지도 요청은 유일 장소와 첫 배경이 있는지 확인한다. 실패 메시지는 기존 `submit` 오류 표시와 입력 복원으로 전달한다. 데모 혼합 요청은 `placeExplanation`과 기존 `agentFields`로 작업 2와 같은 이벤트를 만든다. 생성·검토 API를 호출하지 않는다. WMS는 기존 렌더러가 요청한다.
- [ ] **3.5 스트림 조립 구현.** 기대한 혼합 `operation`/`count`, 지도 이벤트의 유일성과 `offset:0`/`placeId === place.id`를 확인한 뒤에만 `buildPlaceMapSlide`를 호출한다. 모델이 보낸 좌표·URL을 읽지 않는다. `defaultMapExtent()`와 기존 점 스타일을 쓰고 생성 지도에는 중복 가능성을 줄이기 위해 `showReferenceLabels: false`를 둔다(수동 기본값은 그대로). 오프셋 0 지도는 텍스트 커서 애니메이션 없이 미리보기로 표시하고 1부터 기존 파트 조립을 쓴다. 정규화된 완성 덱에서 텍스트 인덱스만 검토에 전달하며, 혼합 검토는 기존 본문·제목·라벨과 출처를 로컬에서도 보존한다. 성공 반환의 `first`는 새 지도 오프셋의 덱 인덱스, 취소·스트림 실패 시 `onReady`를 부르지 않는다. 일반 덱 스트림에 지도 프레임이 오면 오류로 처리한다.
- [ ] **3.6 GREEN:** `node --test packages/react/test/place-map.test.mjs && npm run build --workspace @ppt-agent/react && npm run test:map --workspace @ppt-agent/demo -- --group=place-chat && npm run test:map --workspace @ppt-agent/demo -- --group=agent` → 지도 범위, 지명 채팅과 기존 텍스트 검토 통과. 선택적 커밋: `feat(react): build map decks from place requests`.

### 작업 4: 저장 재실행·PPTX·호스트 검증

**Files:** Modify `apps/demo/tests/{map-host.jsx,map.mjs}`, `packages/react/README.md`. Export·렌더러 코드는 새 저장 모델을 추가하지 않는다.

**Interfaces:** 작업 3이 만들어 저장한 `Deck` 및 기존 `Export PPTX` 표면. `map-host.jsx`에서 혼합 덱 저장을 켠 로컬 WMS 픽스처를 사용한다.

- [ ] **4.1 생성 → 재로딩 → 내보내기 검증 추가.** `place deck survives reload and exports native marker`에서 서울 요청으로 생성하고 새로고침해 저장 데이터에서 `sourceId`, 지도 범위, 점의 좌표를 대조한다. 편집창에서 생성된 점을 선택할 수 있는지 확인한다. `jszip`으로 실제 다운로드를 열어 `slide1.xml`의 로컬 `p:pic`, `geonames-1835848` 이름의 `p:sp`, `geonames-1835848:label` 이름의 별도 서울 라벨 `p:sp`, `slide2.xml`의 서울 설명과 GeoNames 출처를 검사한다. 웹과 파일의 WMS BBOX가 일치하며 외부 이미지 관계가 없어야 한다. 동일 생성 흐름에서 배경 응답이 깨지면 오류를 확인하고 PPTX 다운로드가 없어야 한다. 기존 PPTX 픽스처의 수동 편집·내보내기도 유지한다.
- [ ] **4.2 호스트 문서 반영.** 서울 프롬프트, 지원 이름·공항 코드, 도시/공항 범위, 기존 덱에는 `추가`가 필요함, `mapSources`의 첫 WMS가 없을 때 동작, 내장 목록의 출처 링크와 항법용이 아니라는 점을 적는다. 운영 GeoServer의 배경·권한 및 PowerPoint 데스크톱의 도형 선택은 환경을 확보한 경우에만 확인 결과를 남긴다.
- [ ] **4.3 최종 검증.** `npm run test:map --workspace @ppt-agent/demo -- --group=place-chat && npm run test:map --workspace @ppt-agent/demo -- --group=pptx && npm run typecheck --workspace @ppt-agent/demo` → 재로딩·실제 다운로드·WMS 장애와 기존 내보내기 통과. 기존 설치형 호스트의 일반 채팅 경로는 `npm run test --workspace @ppt-agent/demo`로 확인한다. 사용자가 열어둔 탭을 임의로 이동하지 않고, 브라우저에서 빈 덱에 서울 요청을 입력해 지도와 설명을 확인한다. 선택적 커밋: `test(demo): verify generated map deck round trip`.
