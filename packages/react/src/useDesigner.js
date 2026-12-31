import { useEffect, useRef, useState } from "react"
import { useDesignerApi } from "./queries.js"
import { playSlide } from "./workflow.js"
import { isPlainTextSlide } from "./map-agent-deck.js"
import { useChatTools } from "./useChatTools.js"

const request = (...args) => fetch(...args)
const richRequest =
  /(?:차트|그래프|막대\s*그래프|사진\s*(?:첨부|배치|넣|삽입)|첨부한\s*사진|표(?:를|로)|pptx로\s*내보내)|\b(?:chart|(?:insert|attach|place|add) (?:the |a )?photo|(?:add|create|build) (?:a |the )?table|export (?:to )?pptx)\b/i

/**
 * @param {Pick<import('./types').RuntimeOptions, 'apiBase' | 'fetcher' | 'queryScope' | 'mapSources' | 'storageKey'> & {
 *   deck: import('./types').Deck,
 *   photoStore: import('./types').PhotoStore,
 *   needsReview?: boolean,
 *   active: number,
 *   setProject: import('react').Dispatch<import('react').SetStateAction<import('./types').Project>>,
 *   onReady: (deck: import('./types').Deck, index: number, needsReview: boolean) => void,
 *   commitToolDeck: (base: import('./types').Deck, deck: import('./types').Deck, index: number, needsReview?: boolean) => boolean,
 *   openCanvas: () => void
 * }} options
 */
export function useDesigner({
  apiBase,
  fetcher,
  queryScope,
  storageKey,
  mapSources,
  photoStore,
  deck,
  active,
  needsReview,
  setProject,
  onReady,
  commitToolDeck,
  openCanvas,
}) {
  const [input, setInput] = useState("")
  const { mode, status, generation } = useDesignerApi({ apiBase, fetcher, queryScope })
  const scope = JSON.stringify([apiBase, queryScope, storageKey])
  const modelScope = scope + ":" + (status.data?.model ?? "")
  const [unsupported, setUnsupported] = useState("")
  const [textOnly, setTextOnly] = useState(
    /** @type {{prompt:string,deck:import('./types').Deck,scope:string} | null} */ (null),
  )
  const toolCapable = mode === "llm" && status.data?.toolCalls === true && unsupported !== modelScope
  const tools = useChatTools({
    deck,
    active,
    needsReview,
    scope: modelScope,
    apiBase,
    fetcher: fetcher ?? request,
    mapSources,
    photoStore,
    commitToolDeck,
  })
  const [live, setLive] = useState(/** @type {import('./types').LiveState | null} */ (null))
  const [preview, setPreview] = useState(/** @type {import('./types').DrawingPreview | null} */ (null))
  const stream = useRef(/** @type {AbortController | null} */ (null))
  useEffect(() => () => stream.current?.abort(), [apiBase, queryScope])

  function appendMessage(message) {
    const entry = { ...message, id: crypto.randomUUID() }
    setProject((previous) => ({ ...previous, messages: [...previous.messages, entry] }))
  }

  function finish() {
    setPreview(null)
    setLive(null)
    stream.current = null
  }

  async function replay() {
    if (!isPlainTextSlide(deck.slides[active]) || stream.current) return
    const controller = new AbortController()
    stream.current = controller
    setLive({ kind: "replay", label: "Drawing slide " + (active + 1) })
    try {
      await playSlide(deck, active, controller.signal, setPreview)
    } catch (error) {
      if (!controller.signal.aborted) appendMessage({ role: "assistant", error: true, text: error.message })
    } finally {
      finish()
    }
  }

  /** @param {string} [draft] @param {boolean} [approvedTextOnly] */
  async function submit(draft = input, approvedTextOnly = false) {
    let prompt = draft.trim()
    if (!prompt || stream.current || tools.pending || tools.applying || tools.attaching || !mode || mode === "offline")
      return
    let korean = /[가-힣]/.test(prompt)
    const controller = new AbortController()
    const { signal } = controller
    stream.current = controller
    setInput("")
    appendMessage({ role: "user", text: prompt })
    setLive({ kind: "chat", stage: "draft", label: korean ? "발표 구성 기획 중" : "Planning your deck", korean })
    try {
      setTextOnly(null)
      if (!approvedTextOnly && toolCapable) {
        const useText = await tools.request({
          prompt,
          signal,
          korean,
          update: (label) => setLive((previous) => previous && { ...previous, label }),
          onQuestion: (text) => appendMessage({ role: "assistant", text }),
        })
        if (!useText) return
        if (tools.attachments.length || richRequest.test(prompt))
          throw new Error(korean ? "요청한 도구를 준비하지 못했습니다." : "The requested tool could not be prepared.")
        prompt = useText
        korean = /[가-힣]/.test(prompt)
      } else if (!approvedTextOnly && (tools.attachments.length || richRequest.test(prompt))) {
        setTextOnly({ prompt, deck, scope })
        appendMessage({
          role: "assistant",
          text: korean
            ? "이 요청은 도구 호출을 지원하는 모델 연결이 필요합니다."
            : "This request requires a model with tool calling.",
        })
        return
      }
      const result = await generation.mutateAsync({
        input: {
          prompt,
          deck,
          active,
          korean,
          signal,
          apiBase,
          mapSources,
          fetcher: fetcher ?? request,
          remote: mode === "llm",
          vision: mode === "llm" && status.data?.vision === true,
        },
        controls: {
          update: (changes) => setLive((previous) => ({ ...previous, ...changes })),
          preview: setPreview,
          openCanvas,
        },
      })
      signal.throwIfAborted()
      const { plan, review, revisions } = result
      onReady(result.deck, result.first, !review.passed)
      appendMessage({
        role: "assistant",
        text: plan.message,
        count: plan.count,
        updated: plan.operation === "slide",
        korean,
        review,
        revisions,
      })
    } catch (error) {
      if (error?.code === "unsupported_tools" && !signal.aborted) {
        setUnsupported(modelScope)
        setTextOnly({ prompt, deck, scope })
      }
      const text = signal.aborted
        ? korean
          ? "작업을 중지했습니다. 기존 덱을 유지했습니다."
          : "Drawing stopped. Your previous deck is still here."
        : error.message
      appendMessage({ role: "assistant", text, error: !signal.aborted })
      setInput((current) => current || prompt)
    } finally {
      generation.reset()
      finish()
    }
  }

  return {
    input,
    setInput,
    mode,
    live,
    preview,
    replay,
    submit,
    toolCapable,
    tools,
    createTextOnly:
      textOnly?.scope === scope && textOnly.deck === deck ? () => submit(textOnly.prompt, true) : undefined,
    stop: () => stream.current?.abort(),
    retry: async () => {
      setUnsupported("")
      await status.refetch()
    },
    model: /** @type {string | undefined} */ (status.data?.model),
  }
}
