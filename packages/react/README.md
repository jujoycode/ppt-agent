# @ppt-agent/react

React 19와 TanStack Query v5 기반의 발표 편집기 런타임입니다. npm workspace 앱의 의존성에 `"@ppt-agent/react": "0.1.0"`을 추가하고 저장소 루트에서 `npm install`과 `npm run build:packages`를 실행하세요. 호스트의 QueryClientProvider가 있으면 해당 클라이언트를 사용합니다.

다른 저장소에서 시험하려면 빌드한 뒤 `npm pack --workspace @ppt-agent/react`로 tarball을 만들고 호스트 프로젝트에 설치할 수 있습니다.

## UI 가져오기

호스트는 Radix 기반 shadcn/ui와 Tailwind CSS 4를 사용합니다. 데모를 시작한 다음 호스트의 `components.json`에 레지스트리를 등록하세요. 호스트의 `@` 별칭은 소스 루트를 가리켜야 합니다.

```json
{
  "registries": {
    "@ppt-agent": "http://localhost:3000/r/{name}.json"
  }
}
```

완성형 편집기는 `npx shadcn@latest add @ppt-agent/ppt-editor`로 설치합니다. 개별 UI는 같은 명령에 아래 항목을 골라 넘깁니다. 설치된 컴포넌트는 호스트 소스에 들어가므로 레이아웃과 동작을 직접 바꿀 수 있습니다. shadcn/ui 경로는 `components/ppt-agent/ui.ts`에서 맞춥니다.

| 레지스트리 항목 | React 컴포넌트 |
| --- | --- |
| `@ppt-agent/ppt-editor` | `PptEditor` 전체 편집기 |
| `@ppt-agent/ppt-chat` | `DeckChat` 채팅과 생성·검토 상태 |
| `@ppt-agent/ppt-canvas` | `DeckCanvas` 캔버스, Live Draw, 확대 및 재생 |
| `@ppt-agent/ppt-slides` | `DeckSlides` 목록, 선택 및 순서 편집 |

호스트 페이지나 전역 스타일 진입점에서 `import '@ppt-agent/react/styles.css'`를 추가합니다. 편집기 안에서 쓸 폰트, 슬라이드 스타일과 반응형 레이아웃이 포함됩니다.

## 화면 조합

```tsx
'use client';

import '@ppt-agent/react/styles.css';
import { PptAgentProvider, usePptAgent } from '@ppt-agent/react';
import { DeckChat } from '@/components/ppt-agent/DeckChat';
import { DeckCanvas } from '@/components/ppt-agent/DeckCanvas';
import { DeckSlides } from '@/components/ppt-agent/DeckSlides';

function MyWorkspace() {
  const { panel, setPanel, downloadPptx } = usePptAgent();

  return (
    <div data-ppt-agent="editor" style={{ height: 720 }}>
      <div className="sc-workspace">
        <button type="button" onClick={downloadPptx}>PowerPoint 다운로드</button>
        <nav className="mobile-tabs" aria-label="편집기 패널">
          <button type="button" onClick={() => setPanel('chat')}>채팅</button>
          <button type="button" onClick={() => setPanel('canvas')}>캔버스</button>
          <button type="button" onClick={() => setPanel('slides')}>슬라이드</button>
        </nav>
        <div className={`studio show-${panel}`}>
          <DeckChat />
          <DeckCanvas />
          <DeckSlides />
        </div>
      </div>
    </div>
  );
}

export function MyEditor() {
  return (
    <PptAgentProvider apiBase="/api">
      <MyWorkspace />
    </PptAgentProvider>
  );
}
```

`DeckCanvas`와 `DeckSlides`에 `onAdd`와 `onEdit`를 전달하면 호스트가 만든 편집 모달을 연결할 수 있습니다. 썸네일이나 미리보기만 필요하면 `SlideView`에 슬라이드 데이터를 전달합니다.

| Provider 속성 | 용도 |
| --- | --- |
| `apiBase` | NestJS 또는 같은 스트리밍 계약을 구현한 API의 접두사입니다. 생략하면 로컬 데모 모드입니다. |
| `initialProject`, `onProjectChange` | 마운트 시 초기 프로젝트를 읽고 편집 결과를 호스트에 전달합니다. 문서를 바꿀 때는 React `key`도 변경하세요. |
| `storageKey` | 지정한 키로 브라우저에 저장합니다. 키와 초기 프로젝트가 모두 있으면 저장된 프로젝트가 우선합니다. |
| `fetcher`, `queryScope` | 세션 인증을 요청에 추가하고 사용자별 상태 조회 캐시를 구분합니다. `fetcher`는 취소용 `signal`을 전달하고 스트리밍 가능한 `Response`를 반환해야 합니다. |
| `mapSources` | 지도 슬라이드에서 사용할 GeoServer WMS 레이어 목록입니다. 설정하지 않으면 지도 도구를 쓸 수 없습니다. |
| `photoStore` | 호스트가 제공하는 프로젝트별 사진 저장소입니다. `get`, `putMany`, `removeMany`를 구현합니다. 생략하면 `storageKey`와 `queryScope`로 구분되는 IndexedDB를 사용하며, `storageKey`도 없으면 페이지 세션에만 보관합니다. |

## 채팅 도구와 첨부 사진

서버가 도구 호출을 지원하면 채팅에서 표, 막대·꺾은선 차트, 지도, 사진과 슬라이드 편집을 요청할 수 있습니다. 시안을 적용하기 전에는 저장된 덱을 바꾸지 않습니다. 덱을 검토해 다운로드를 준비하면 같은 버전에서만 다운로드할 수 있습니다.

PNG/JPEG는 한 번에 최대 4개, 파일당 8MiB 및 2,000만 화소까지 첨부할 수 있습니다. 사진은 일반 텍스트 슬라이드에 들어가며 잘리지 않습니다. 덱에는 사진 ID만 저장하고 채팅 API에는 도구 선택에 필요한 ID와 파일명만 보냅니다. 저장된 덱을 다른 브라우저나 기기로 옮겨야 한다면 호스트 저장소에 사진 원본도 함께 보관하세요.

## 공역 지도 슬라이드

호스트에서 GeoServer의 WMS 주소와 레이어를 등록합니다. `GetMap`에서 `EPSG:3857`과 PNG를 지원해야 합니다. 다른 출처의 GeoServer는 앱 출처에 CORS를 허용하세요. 인증이 필요하면 호스트에서 해당 GeoServer에 연결되는 같은 출처의 경로를 제공하고 자격 증명은 서버에 둡니다.

```tsx
<PptEditor apiBase="/api" mapSources={[
  { id: 'peninsula', name: 'Peninsula', url: '/maps/wms', layers: 'briefing:basemap' },
]} />
```

데모 앱에서는 `VITE_PPT_MAP_WMS_URL`과 `VITE_PPT_MAP_WMS_LAYERS`를 함께 설정한 뒤 개발 서버를 시작합니다. `VITE_PPT_MAP_WMS_ATTRIBUTION`은 선택 사항입니다. `VITE_` 환경 변수는 브라우저에 공개되므로 자격 증명을 넣지 마세요. 레이어 ID를 바꾸면 해당 ID로 저장한 슬라이드를 다시 열 수 없으므로 등록 ID를 유지하세요.

슬라이드 목록의 **Add slide → Add map slide**에서 지도 슬라이드를 추가합니다. **Add feature**로 경로, 다각형·원형 공역, 위치 표식 또는 항공기를 선택하고 한 행에 한 점을 `위도,경도` 순서로 붙여넣습니다. 예를 들어 `37.5,127`과 `373000N 1270000E`는 같은 좌표입니다. 지도는 표시용이며 입력한 좌표와 출처를 별도로 확인하세요.

### 채팅에서 지명으로 지도 만들기

도구 호출을 켜면 `서울과 인천공항을 지도에 표시해줘`처럼 공개 지명 여러 개를 요청하거나 위도와 경도를 직접 입력할 수 있습니다. 기존 호환 모드에서는 새 덱에서 `지도에 서울을 표시하고 서울을 설명하는 PPT를 만들어줘`를 입력하면 지도와 설명 슬라이드가 함께 만들어집니다. 기존 덱에는 `추가해줘`라고 요청하세요. 총 장수를 지정할 때는 지도 1장도 포함합니다. 생성된 표식은 편집기와 내보낸 PowerPoint에서 따로 편집할 수 있습니다.

등록한 첫 `mapSources` 배경을 사용합니다. 배경을 등록하지 않으면 지도 생성 대신 설정 안내를 표시합니다. 남한 도시, 북한 주요 도시, 검증한 민간 여객공항에서 이름·별칭·공항 코드를 찾으며 좌표 출처는 [GeoNames](https://www.geonames.org/export/)와 [OurAirports](https://ourairports.com/data/)입니다. 지원하지 않는 이름이나 후보가 여러 개인 이름은 추정하지 않습니다. 표식은 발표 자료의 참고용이며 항법용이 아닙니다.
