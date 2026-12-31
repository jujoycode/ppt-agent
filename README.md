# PPT Agent

PPT Agent는 다른 React 앱에 넣을 수 있는 프레젠테이션 편집기입니다. 채팅으로 초안을 만들면 에이전트가 슬라이드를 그리는 과정을 화면에서 볼 수 있습니다. 완성한 덱은 직접 편집하거나 PowerPoint 파일(`.pptx`)로 내보낼 수 있습니다.

편집기 UI는 shadcn 레지스트리에서 가져와 수정할 수 있습니다. 모델 연결은 별도의 NestJS 모듈이 맡습니다.

## 데모 실행

Node.js 22.12 이상과 npm이 필요합니다. 모델 없이 시작하려면 [`apps/demo-api/.env.example`](./apps/demo-api/.env.example)을 같은 폴더의 `.env`로 복사하고 `LLM_MODE=demo` 줄의 주석을 해제하세요.

저장소 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

[편집기](http://localhost:3000)를 엽니다. 데모 API는 기본적으로 `127.0.0.1:3001`에서 실행되며, Vite가 `/api` 요청을 전달합니다.

실제 모델을 연결하려면 `LLM_MODE=demo`를 제거하고 `LLM_BASE_URL`과 `LLM_MODEL`을 설정한 뒤 API를 다시 시작하세요. 모델 서버는 OpenAI 호환 API와 JSON Schema 출력을 지원해야 합니다. 자세한 설정은 [NestJS 연동 가이드](./packages/agents/README.md)를 참고하세요.

## 슬라이드 만들기와 편집

- 채팅으로 새 덱을 만들거나 슬라이드를 추가·수정할 수 있습니다. 덱은 최대 12장입니다. 텍스트, 레이아웃, 순서는 편집기에서도 바꿀 수 있습니다.
- 도구 호출을 지원하는 모델에서 `LLM_TOOL_CALLS=1`을 설정하면 채팅으로 표, 막대·꺾은선 차트, 지도, 사진도 추가할 수 있습니다. 예를 들어 `1월 12건, 2월 19건을 막대 차트로 만들고 2번 슬라이드 제목을 ‘월간 실적’으로 바꿔줘`라고 요청해 보세요.
- 채팅 도구가 만든 시안은 **Apply changes**를 눌러야 덱에 반영됩니다. 적용 직후에는 **Undo changes**로 되돌릴 수 있습니다. 사진은 **Attach photos**에서 PNG 또는 JPEG를 선택하세요. 지도는 등록된 WMS 소스가 필요합니다.
- 편집기에서 PPTX를 내려받거나, 도구 호출이 켜져 있다면 채팅으로 덱 검토와 내보내기 준비를 요청할 수 있습니다. 내보낸 표와 차트는 PowerPoint에서 직접 편집할 수 있습니다.

## 기존 앱에 넣기

**React 호스트:** `@ppt-agent/react`를 설치하고 shadcn 레지스트리에서 `@ppt-agent/ppt-editor`를 가져오세요. 전체 편집기 대신 채팅, 캔버스, 슬라이드 목록을 따로 가져와 배치할 수도 있습니다.

```tsx
import '@ppt-agent/react/styles.css';
import { PptEditor } from '@/components/ppt-agent/PptEditor';

export function PresentationPage() {
  return <PptEditor apiBase="/api" />;
}
```

레지스트리 등록, 문서 저장, 사진 저장소, 지도 설정은 [React 연동 가이드](./packages/react/README.md)에 있습니다.

**NestJS 호스트:** `@ppt-agent/nest`의 `PptAgentModule.register()`에 모델 설정을 전달하고, 모듈을 마운트한 경로를 `PptEditor`의 `apiBase`와 맞추세요. 인증과 모델 키는 호스트 서버에서 관리합니다. [모듈 등록 예제](./packages/agents/README.md)를 참고하세요.

## 워크스페이스

| 경로 | 역할 |
| --- | --- |
| [`packages/react`](./packages/react) | `@ppt-agent/react` · 편집 상태, Live Draw, 슬라이드 렌더링과 PPTX 내보내기 |
| [`packages/agents`](./packages/agents) | `@ppt-agent/nest` · 생성, 검토, 채팅 도구 API와 모델 서버 연결 |
| [`packages/places`](./packages/places) | `@ppt-agent/places` · 지도 슬라이드에서 사용하는 지명 목록과 검색 |
| [`apps/demo`](./apps/demo) | React 데모와 shadcn 레지스트리 원본 |
| [`apps/demo-api`](./apps/demo-api) | 편집기의 `/api`를 제공하는 NestJS 데모 |

## 빌드와 검사

| 명령 | 동작 |
| --- | --- |
| `npm run build` | 라이브러리와 데모를 빌드합니다. |
| `npm start` | 빌드한 데모를 실행합니다. |
| `npm run typecheck` | 워크스페이스 타입을 검사합니다. |
| `npm test` | 빌드 후 별도 React 호스트에 설치한 편집기와 데모 API를 검사합니다. |

브라우저 테스트에는 설치된 Chromium이 필요합니다. 실행 파일 경로는 `CHROMIUM_PATH`로 지정하세요. 지도·채팅 도구·패키지 검사는 별도이며, 실행 방법은 [저장소 가이드](./AGENTS.md#testing--qa)에 있습니다.
