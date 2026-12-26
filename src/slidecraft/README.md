# Slidecraft를 React 앱에 넣기

이 폴더는 채팅, Live Draw, 슬라이드 편집, 검토와 수정, 발표 모드, PPTX 내보내기를 포함합니다. 기본 화면은 샘플 덱으로 시작합니다. 서버 없이 **Replay**를 누르면 디자인, 제목, 본문, 라벨 커서가 작업하는 모습을 볼 수 있습니다.

## 빠른 설치

React 19와 React DOM, Tailwind CSS 4, Radix 기반 shadcn/ui가 설정된 앱을 기준으로 합니다. 빌드 도구에서 JSX, CSS, JPG, WOFF2를 처리할 수 있어야 합니다.

1. 이 폴더를 통째로 앱의 `src/slidecraft` 등에 복사합니다. 기존 앱의 Tailwind 설정과 전역 스타일을 그대로 사용합니다.
2. 아직 없는 의존성과 UI 컴포넌트를 설치합니다. 이미 수정해 쓰는 shadcn/ui 파일은 덮어쓸 필요가 없습니다.

```sh
npm install @tanstack/react-query@5 lucide-react html-to-image@^2 pptxgenjs@^4
npx shadcn@latest add badge button dialog dropdown-menu input label select separator textarea
```

3. **`ui.js` 한 파일**에서 `../components/ui/`를 앱의 실제 경로로 일괄 치환합니다. 예를 들어 `@/components/ui/`를 씁니다. 기존 상대 경로가 맞으면 변경할 부분이 없습니다.
4. 편집기를 렌더링합니다.

```tsx
import { Slidecraft } from '@/slidecraft'

export default function DeckPage() {
  return <Slidecraft />
}
```

기본 높이는 화면 높이입니다. 패널 안에서는 `style={{ height: 680 }}`처럼 높이를 지정하거나, 부모 높이가 정해져 있다면 `className="h-full"`을 사용하세요. 편집기 자체 너비가 950px 이하이면 채팅, 캔버스, 목록이 탭으로 표시됩니다. 사진과 서체는 `assets`에 포함되며 별도 정적 경로 설정이 필요 없습니다.

이 UI는 Radix의 `asChild`, `onSelect`, `onValueChange`와 shadcn/ui의 일반적인 named export를 사용합니다. Base UI 기반이나 자체 API로 바꾼 컴포넌트는 `ui.js`에서 호환 처리가 필요할 수 있습니다.

## 프로젝트 저장 및 시스템 연동

```tsx
'use client'

import { Slidecraft, type Project } from '@/slidecraft'

type EditorProps = {
  projectId: string
  project: Project
  save: (id: string, next: Project) => void
}

export function ProjectEditor({ projectId, project, save }: EditorProps) {
  return (
    <Slidecraft
      key={projectId}
      initialProject={project}
      onProjectChange={next => save(projectId, next)}
      apiBase="/api/slides"
      fetcher={(url, init) => fetch(url, { ...init, credentials: 'include' })}
      style={{ height: 'calc(100dvh - 64px)' }}
    />
  )
}
```

| 선택 속성 | 동작 |
| --- | --- |
| `initialProject` | 마운트할 때 읽습니다. 빈 덱은 `{ deck: { title: '새 발표', slides: [] } }`로 시작합니다. 프로젝트를 교체할 때는 React `key`도 변경하세요. |
| `onProjectChange` | 덱 편집이나 대화 변경 시 완전한 프로젝트를 전달합니다. 초기 로드와 커서 프레임은 제외됩니다. 호스트에서 저장 순서와 실패 처리를 담당합니다. |
| `storageKey` | 지정한 경우에만 localStorage를 읽고 씁니다. 저장된 값이 초기값보다 우선합니다. 다른 사용자와 문서에는 서로 다른 키를 사용하세요. |
| `apiBase` | 생략하면 로컬 데모입니다. 지정하면 해당 경로의 `/status`로 모드를 확인합니다. 연결 실패 시 채팅의 **Retry**로 다시 시도할 수 있습니다. |
| `queryScope` | 상태 캐시를 구분하는 사용자 또는 테넌트 식별자입니다. 인증 토큰을 넣지 마세요. 사용자 전환 시 React `key`도 교체하세요. |
| `fetcher` | 인증 헤더나 세션이 필요한 경우 주입합니다. 기존 HTTP 메서드, 헤더, 본문, 취소용 `signal`을 유지하고 스트림이 있는 원본 `Response`를 반환합니다. |
| `className`, `style` | 편집기 최상위 요소에 전달합니다. |

공개 타입은 `index.d.ts`에 있습니다. 한 덱은 최대 12장입니다. 검토 이미지는 요청에만 사용하며 저장 프로젝트에 넣지 않습니다. 브라우저에 저장하려면 `<Slidecraft storageKey="slides:me:report-1" />`처럼 지정합니다.

## TanStack Query v5와 NestJS

기존 앱에 `QueryClientProvider`가 있으면 해당 캐시를 사용합니다. 없으면 편집기마다 독립적인 QueryClient를 생성합니다. `useQuery`로 API 상태를 조회하며 키는 `['slidecraft', apiBase, queryScope, 'status']`입니다. `queryScope`를 생략하면 기본 요청은 같은 API 주소에서 상태 캐시를 공유하고, 사용자 정의 `fetcher`를 쓰는 경우 편집기마다 상태를 분리합니다.

생성과 검토는 `useMutation`으로 처리합니다. 같은 이벤트가 중복 적용되지 않도록 자동 재시도를 끕니다. 중단 버튼을 누르거나 컴포넌트를 제거하면 스트림을 취소합니다. Live Draw 프레임과 중간 검토 이미지는 프로젝트 저장 대상에 들어가지 않습니다.

별도 NestJS 서버를 사용할 때는 `apiBase="/api"`처럼 지정합니다. 백엔드는 이 React 폴더와 별도로 배포됩니다. 이 폴더에 서버용 비밀 키나 LLM 설정을 추가할 필요가 없습니다.

| 요청 | 동작 |
| --- | --- |
| `GET /status` | 로컬 모델의 `mode`, `model`, `vision`을 확인합니다. |
| `POST /design` | `prompt`, `deck`, `active`를 보내고 `plan`, 역할별 `part`, `done`을 받습니다. |
| `POST /review` | 덱과 측정값을 보내고 `review`, 필요한 경우 `stage`와 `revision`, 마지막에 `done`을 받습니다. |

POST 응답 형식은 줄 단위 JSON인 `application/x-ndjson`입니다. 기본 텍스트 모드에서는 로컬 모델에 이미지가 전송되지 않습니다. `vision: true`인 서버는 브라우저에서 렌더링한 슬라이드 JPEG도 받습니다.
