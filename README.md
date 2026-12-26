# ppt-agent · Slidecraft

React 편집기가 슬라이드를 그리는 동안 독립 NestJS API가 로컬 LLM을 호출해 발표 자료를 작성하고 검토합니다. 기본 설정은 `http://127.0.0.1:11434/v1`의 OpenAI 호환 로컬 서버만 사용합니다. 모델 파일과 API 키는 소스 패키지에 포함하지 않습니다.

## 로컬 실행

Node.js 22.12 이상, npm, Ollama 또는 llama.cpp를 사용합니다. Ollama를 실행하고 기기에 맞는 모델 한 개를 준비합니다. 예를 들어 다음 명령으로 Qwen을 설치할 수 있습니다.

```sh
ollama pull qwen3:4b
```

프로젝트 루트에서 두 앱의 의존성을 설치합니다.

```sh
npm ci
npm --prefix backend ci
npm run dev
```

브라우저에서 [편집기](http://localhost:3000)를 엽니다. [모델 상태](http://localhost:3001/api/status)에서 실제 선택된 모델을 확인할 수 있습니다. 모델이 준비되지 않은 경우 채팅에서 **Model offline · Retry**를 누릅니다. API 없이 UI를 시연하려면 `backend/.env`에 `LLM_MODE=demo`를 지정하고 다시 시작합니다.

| 명령 | 용도 |
| --- | --- |
| `npm run dev:web` | Vite 개발 서버를 3000번 포트에 시작합니다. |
| `npm run dev:api` | NestJS 개발 서버를 3001번 포트에 시작합니다. |
| `npm run build` | 웹과 API를 각자의 `dist/`에 빌드합니다. |
| `npm start` | 로컬에서 웹 빌드 미리보기와 NestJS를 함께 실행합니다. |
| `npm run typecheck` | React 공개 타입과 NestJS 코드를 검사합니다. |
| `npm test` | 다른 React 앱에 복사한 편집기와 NestJS API를 검사합니다. Chromium 경로는 `CHROMIUM_PATH`로 지정합니다. |

운영에서는 정적 웹 빌드 `dist/`를 웹 서버에 배포하고 `backend`에서 `npm start`를 실행합니다. `/api`를 NestJS로 프록시할 때 응답 버퍼링을 끄고 모델 응답을 기다릴 수 있게 타임아웃을 조정합니다. Vite 개발 및 미리보기 프록시의 대상은 `SLIDECRAFT_API`로 변경할 수 있습니다.

## 구조

```mermaid
flowchart LR
  A[React + shadcn/ui] --> B[TanStack Query v5]
  B -->|GET status| C[NestJS SlidesController]
  B -->|POST design| C
  C --> D[DesignService]
  D --> E[ModelService]
  E --> F[로컬 LLM]
  C -->|NDJSON| G[Live Draw]
  G --> H[1280×720 레이아웃 측정]
  H -->|POST review| C
  C --> I[ReviewService]
  I --> E
  I -->|수정 사항| G
```

- `src/slidecraft`는 복사 가능한 React 컴포넌트입니다. shadcn/ui 경로는 `ui.js`에 모았습니다. [다른 웹 앱에 적용하기](./src/slidecraft/README.md)
- `useQuery`는 모델 상태를 30초 동안 캐시합니다. 호스트에 QueryClientProvider가 있으면 이를 이용하고 단독 사용 시 편집기 전용 클라이언트를 생성합니다.
- `useMutation`은 초안부터 최종 검토까지 한 작업을 관리합니다. 중복 생성을 방지하기 위해 mutation 재시도를 끄고 작업이 끝나면 결과를 캐시에서 해제합니다. 커서 위치와 미완성 프레임은 화면에서만 관리합니다.
- `backend/`는 별도 의존성, 환경변수, 진입점, 테스트가 있는 NestJS 앱입니다. 프런트엔드 파일을 참조하지 않습니다. [모델 선택 및 API 설계](./backend/README.md)
- 완성된 덱과 채팅은 호스트의 `onProjectChange` 또는 지정한 브라우저 저장 키로 관리합니다. 백엔드는 프로젝트를 저장하지 않습니다. 오류나 중지 시 이전 덱을 유지합니다.

## 주의할 점

텍스트 모델은 슬라이드 데이터와 브라우저가 측정한 글자 잘림·겹침 결과를 검토합니다. 이미지 검토가 필요하면 별도 비전 모델을 설정하세요. 소형 로컬 모델의 내용과 점수는 부정확할 수 있어 발표 전에 사실과 수치를 확인하는 것이 좋습니다.
