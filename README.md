# PPT Agent

발표를 기획하고 슬라이드를 그리는 React 런타임과 NestJS 에이전트 모듈입니다. UI는 데모 앱의 React 소스로 제공하며, shadcn 레지스트리에서 필요한 컴포넌트를 가져와 수정할 수 있습니다.

| 워크스페이스 | 구성 |
| --- | --- |
| `packages/react` | `@ppt-agent/react` · 상태, TanStack Query, Live Draw, 슬라이드 렌더링, PPTX |
| `packages/agents` | `@ppt-agent/nest` · 생성, 검토, 수정 및 모델 서버 연결 |
| `apps/demo` | `@ppt-agent/demo` · 두 패키지를 사용하는 React 앱, shadcn 컴포넌트 소스와 레지스트리 |
| `apps/demo-api` | `@ppt-agent/demo-api` · 에이전트 모듈을 적용한 NestJS 서버 |

## 데모 실행

Node.js 22.12 이상이 필요합니다. 저장소 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

브라우저에서 [편집기](http://localhost:3000)를 엽니다. NestJS 데모 서버는 3001번 포트를 사용합니다. 로컬 모델 없이 생성 UI를 확인하려면 `LLM_MODE=demo npm run dev`로 실행합니다. 실모델을 쓰려면 [모델 설정과 NestJS 연동](./packages/agents/README.md)을 참고하세요.

`npm run build`는 패키지를 먼저 빌드한 뒤 두 데모 앱을 빌드합니다. `npm start`는 빌드한 데모를 실행합니다. `npm test`는 레지스트리 소스를 가져간 별도 React 호스트와 NestJS API를 검사하고, `npm run typecheck`는 전체 워크스페이스의 타입을 검사합니다. 테스트의 Chromium 경로는 `CHROMIUM_PATH`로 설정할 수 있습니다.

## React 앱에 적용

같은 npm 워크스페이스의 호스트 앱에 `@ppt-agent/react` 버전 `0.1.0`을 의존성으로 추가하면 로컬 패키지로 연결됩니다. shadcn 레지스트리에서 완성형 편집기나 필요한 컴포넌트를 가져옵니다.

```tsx
import '@ppt-agent/react/styles.css';
import { PptEditor } from '@/components/ppt-agent/PptEditor';

export function PresentationPage() {
  return <PptEditor apiBase="/api" />;
}
```

레지스트리 설정, 개별 컴포넌트 조합, 호스트 저장 방식은 [React 연동 가이드](./packages/react/README.md)를 참고하세요.

## 제품을 라이브러리로 전환한 과정

1. 기존 React 앱이 직접 관리하던 프로젝트, 선택한 슬라이드, 채팅, 생성 상태를 `PptAgentProvider`로 옮겼습니다. 호스트 컴포넌트는 `usePptAgent`로 같은 상태와 동작을 사용합니다.
2. 채팅, 캔버스, 슬라이드 목록을 각자 배치할 수 있게 바꿨습니다. 데모 편집기는 이 블록들을 조합하고 편집 대화상자와 발표 모드를 연결합니다. shadcn/ui import는 `apps/demo/src/components/ppt-agent/ui.ts`에서 맞춥니다.
3. API를 NestJS의 `PptAgentModule.register()`로 분리했습니다. 호스트 서버가 모델 설정을 전달하고 모델 키와 인증을 관리합니다. 데모 API는 이 모듈을 `/api`에 연결합니다.
4. 워크스페이스 의존성을 사용해 두 데모 앱을 실행합니다. 레지스트리 빌드는 데모에서 쓰는 UI 파일을 그대로 읽어 설치용 JSON을 생성합니다.
