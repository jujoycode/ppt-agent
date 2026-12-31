# @ppt-agent/nest

기존 NestJS 11 앱에 에이전트 API를 추가하는 모듈입니다. 같은 npm 워크스페이스의 호스트 앱에 `"@ppt-agent/nest": "0.1.0"`을 추가합니다. 다른 저장소에서는 빌드 후 `npm pack --workspace @ppt-agent/places --workspace @ppt-agent/nest`로 만든 두 tarball을 `npm install ./ppt-agent-places-0.1.0.tgz ./ppt-agent-nest-0.1.0.tgz`로 함께 설치하세요.

```ts
import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { PptAgentModule } from '@ppt-agent/nest';

@Module({
  imports: [
    PptAgentModule.register({
      baseUrl: process.env.LLM_BASE_URL,
      apiKey: process.env.LLM_API_KEY,
      model: process.env.LLM_MODEL,
      visionModel: process.env.LLM_VISION_MODEL || undefined,
      toolCalling: process.env.LLM_TOOL_CALLS === '1',
    }),
    RouterModule.register([{ path: 'slides', module: PptAgentModule }]),
  ],
})
export class AppModule {}
```

호스트 앱의 전역 접두사가 `api`라면 위 예제는 `/api/slides/status`, `/api/slides/chat`, `/api/slides/design`, `/api/slides/review`를 등록합니다. React Provider의 `apiBase`도 `/api/slides`로 지정합니다. 이 모듈은 Nest의 Express 어댑터를 사용합니다. JPEG 검토 모드에서는 호스트 JSON 파서 크기를 약 12MB로 설정합니다.

Nest의 인증 가드, 프록시, CORS, 환경변수는 호스트에서 설정합니다. 별도 실행 예시는 `apps/demo-api`에 있습니다.

## 로컬 모델

데모 앱에서는 `apps/demo-api/.env.example`을 같은 폴더의 `.env`로 복사해 필요한 항목만 변경합니다. 설정값은 서버 프로세스를 재시작하면 반영됩니다. 기본 서버는 Ollama의 OpenAI 호환 경로입니다. 모델은 `GET /v1/models`에 나타나야 하고 `POST /v1/chat/completions`에서 JSON Schema 구조화 출력을 지원해야 합니다.

| 변수 | 기본값과 동작 |
| --- | --- |
| `HOST`, `PORT` | `127.0.0.1`, `3001`에 바인딩합니다. |
| `LLM_BASE_URL` | `http://127.0.0.1:11434/v1`을 사용합니다. 브라우저 요청에서 변경할 수 없습니다. |
| `LLM_MODEL` | `auto`이면 모델 목록 중 `gpt-oss:120b`, `gpt-oss-120b`, `openai/gpt-oss-120b` 등을 우선합니다. 없으면 임베딩·음성용 등을 제외하고 첫 후보를 선택합니다. 명시한 ID가 없으면 오프라인으로 표시합니다. |
| `LLM_API_KEY` | 로컬 모델 서버가 인증을 요구할 경우에만 지정합니다. |
| `LLM_VISION_MODEL` | 비어 있으면 텍스트와 측정 결과로 검토합니다. 지정하면 같은 서버의 해당 비전 모델에만 JPEG를 전송합니다. GPT-OSS는 텍스트 전용입니다. |
| `LLM_TIMEOUT_MS` | 이벤트가 없는 상태에서 대기하는 최대 시간입니다. 기본값은 240000ms입니다. 느린 CPU에서는 늘릴 수 있습니다. |
| `LLM_TOOL_CALLS` | 기본값은 꺼짐입니다. `1`이면 연결된 모델에 채팅 도구 호출을 요청합니다. 모델과 제공 서버가 `tools`, `tool_choice` 및 `tool_calls`를 지원해야 합니다. |
| `LLM_MODE` | `demo`일 때만 브라우저 내장 데모를 사용합니다. |
| `WEB_ORIGIN` | 프런트엔드를 다른 출처에서 직접 호출할 때 허용할 정확한 Origin을 지정합니다. |

예를 들어 llama.cpp에서 별도로 준비한 Qwen3 GGUF를 다음처럼 실행할 수 있습니다. 모델 크기와 동시 처리 수를 기기 메모리에 맞추세요.

```sh
llama-server -m /path/to/qwen3.gguf -a qwen3-1.7b --host 127.0.0.1 --port 11434 -np 4 -c 20480 --reasoning off
```

`LLM_MODEL=auto`는 목록을 조회하며 모델을 다운로드하지 않습니다. 자원이 제한된 기기에서는 `LLM_MODEL`을 해당 기기에서 실행할 수 있는 모델 ID로 지정하세요. 모델 서버가 응답하지 않거나 지정한 모델이 없으면 상태가 `offline`으로 바뀝니다.

## API 및 에이전트

| 요청 | 요청 내용과 응답 |
| --- | --- |
| `GET /api/status` | `mode`는 `llm`, `offline`, `demo` 중 하나입니다. `llm`일 때 `model`, `vision`을 함께 제공하고, 도구 호출 옵션이 켜져 있으면 `toolCalls: true`를 추가합니다. |
| `POST /api/chat` | 활성화된 연결 모델에서 채팅 요청과 슬라이드·첨부 ID를 받아 검증된 작업 시안, 확인 질문 또는 텍스트 생성 안내를 반환합니다. 첨부 원본을 받거나 덱을 직접 수정하지 않습니다. |
| `POST /api/design` | `{ prompt, deck, active }`를 받아 `plan`, 역할별 `part`, `done` 이벤트를 보냅니다. |
| `POST /api/review` | `{ prompt, deck, editableSlides, round, measurements, images, previous?, operation?, preservePlaceCopy? }`를 받아 `review`, 필요 시 `stage`, `revision`과 마지막 `done`을 보냅니다. |

경로는 데모 서버 기준입니다. POST 스트림은 한 줄에 이벤트 하나를 담는 `application/x-ndjson`입니다. 전송 시작 전의 잘못된 입력은 HTTP 400, 모델 연결 실패는 HTTP 503입니다. 전송을 시작한 뒤의 오류는 `error` 이벤트로 종료합니다. 브라우저가 연결을 닫으면 진행 중인 모델 요청을 취소합니다.

1. **기획** 단계에서 새 덱, 현재 장 수정, 뒤에 추가 중 하나를 고릅니다. 한 덱은 최대 12장입니다.
2. **작성** 단계에서 디자인, 제목, 본문, 라벨 담당이 병렬로 호출됩니다. 모델 문맥을 줄이기 위해 최대 세 장씩 작성합니다. 역할별 응답은 스키마 검증을 거친 직후 슬라이드별 이벤트로 보냅니다.
3. **검토** 단계에서 피드백과 실제 글자 영역 측정값을 병합합니다. 텍스트 모드는 `images: []`를 사용하고 비전 모드에서는 슬라이드당 JPEG 한 개가 필요합니다. 90점 이상이고 남은 지적이 없으면 통과합니다.
4. **수정** 단계에서는 지적된 편집 대상만 다시 작성합니다. 브라우저가 다시 그려 측정하고 최대 세 번까지 검토합니다. 변경이 없거나 같은 버전이 반복되면 중지하고 가장 나은 검토본을 유지합니다.

지명으로 지도와 설명을 함께 요청하면 `plan` 다음에 `{ type: "map-place", offset: 0, placeId }` 이벤트가 옵니다. `plan.count`에 지도 1장이 포함되고, 설명 `part`의 오프셋은 1부터 시작합니다. 모델이 좌표를 작성하지 않으며 클라이언트가 같은 장소 목록과 등록된 WMS로 지도를 만듭니다. 설명 슬라이드만 검토하고, `preservePlaceCopy: true`이면 검토 후에도 확인된 문구를 그대로 둡니다.

모델 입력과 출력은 `src/contracts.ts` 및 서비스별 Zod 스키마로 검사합니다. 실제 사용자에게 공개할 때는 인증, 사용자별 사용량 제한, 접근 제어를 게이트웨이에 추가하세요. 이미지 검토 시 덱 전체의 화면과 내용이 지정한 모델 서버에 전달되므로 신뢰할 수 있는 서버만 사용하세요.
