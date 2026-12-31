import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { MAX_ATTACHMENTS, validatePhoto } from "./photo-store.js"
import { createChatSnapshot, prepareChatDraft } from "./chat-actions.js"
import { requestEvents } from "./workflow.js"

const toolLabels = {
  lookup_place: ["Looking up the place", "장소 조회"],
  add_map: ["Staging the map", "지도 준비"],
  add_chart: ["Staging the chart", "차트 준비"],
  add_table: ["Staging the table", "표 준비"],
  place_photo: ["Staging the photo", "사진 배치"],
  edit_slides: ["Staging slide edits", "슬라이드 편집 준비"],
  check_deck: ["Preparing a deck check", "덱 검토 준비"],
  prepare_pptx: ["Preparing export", "내보내기 준비"],
}

/** @param {{deck:import('./types').Deck,active:number,needsReview?:boolean,scope:string,apiBase?:string,fetcher: NonNullable<import('./types').RuntimeOptions['fetcher']>,mapSources?: readonly import('./types').MapSource[], photoStore:import('./types').PhotoStore, commitToolDeck:(base:import('./types').Deck,next:import('./types').Deck,index:number,needsReview?:boolean)=>boolean}} options */
export function useChatTools(options) {
  const { deck, scope } = options
  const current = useRef(options)
  const mounted = useRef(false)
  const saving = useRef(false)
  const selecting = useRef(false)
  const [attaching, setAttaching] = useState(false)
  const [applying, setApplying] = useState(false)
  const [attachments, setAttachments] = useState(/** @type {{id:string,name:string,blob:Blob}[]} */ ([]))
  const [error, setError] = useState("")
  useLayoutEffect(() => {
    current.current = options
  })
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const { photoStore } = options
  const readPhoto = useCallback(
    async (id) => attachments.find((item) => item.id === id)?.blob ?? (await photoStore.get(id)),
    [attachments, photoStore],
  )
  const [pending, setPending] = useState(
    /** @type {(ReturnType<typeof prepareChatDraft> & {base:import('./types').Deck,scope:string,oldIndex:number}) | null} */ (
      null
    ),
  )
  const [question, setQuestion] = useState(
    /** @type {{base:import('./types').Deck,scope:string,prompt:string,text:string} | null} */ (null),
  )
  const [previous, setPrevious] = useState(
    /** @type {{deck:import('./types').Deck,applied:import('./types').Deck,index:number,scope:string,needsReview?:boolean} | null} */ (
      null
    ),
  )
  const [report, setReport] = useState(
    /** @type {{deck:import('./types').Deck,scope:string,intent:'edit'|'check'|'download'} | null} */ (null),
  )
  const livePending = pending?.base === deck && pending.scope === scope ? pending : null
  const canUndo = previous?.applied === deck && previous.scope === scope

  /** @param {File[]} files */
  async function attach(files) {
    if (!files.length || selecting.current || saving.current || livePending) return
    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      setError(`Attach up to ${MAX_ATTACHMENTS} photos per request.`)
      return
    }
    setError("")
    selecting.current = true
    setAttaching(true)
    try {
      const validated = await Promise.all(
        files.map(async (file) => {
          const { blob } = await validatePhoto(file)
          return { id: crypto.randomUUID(), name: file.name.slice(0, 240), blob }
        }),
      )
      if (mounted.current) setAttachments((previous) => [...previous, ...validated])
    } catch (error) {
      if (mounted.current) setError(error.message)
    } finally {
      selecting.current = false
      if (mounted.current) setAttaching(false)
    }
  }

  async function request({ prompt, signal, korean, update, onQuestion }) {
    const { deck: base, active, scope: version, apiBase, fetcher, mapSources } = current.current
    const { idsByIndex, ...requestSnapshot } = createChatSnapshot(base, active, crypto.randomUUID())
    const followUp = question?.base === base && question.scope === version ? question : null
    const photos = attachments.map(({ id, name }) => ({ id, name }))
    const photoIds = new Set(photos.map((photo) => photo.id))
    const referenced = base.slides.flatMap((slide, i) =>
      "photo" in slide && slide.photo ? [{ id: slide.photo.assetId, name: `Photo on slide ${i + 1}` }] : [],
    )
    for (const photo of referenced)
      if (!photoIds.has(photo.id)) {
        photoIds.add(photo.id)
        photos.push(photo)
      }
    const body = {
      prompt,
      ...requestSnapshot,
      photos,
      mapAvailable: Boolean(mapSources?.length),
      ...(followUp && { clarification: { previousPrompt: followUp.prompt, question: followUp.text } }),
    }
    let terminal
    for await (const event of requestEvents("/chat", body, { apiBase, fetcher, signal })) {
      signal.throwIfAborted()
      if (terminal) throw new Error("Unexpected chat tool response.")
      if (event.type === "tool-status" && Object.hasOwn(toolLabels, event.name)) {
        update(toolLabels[event.name][korean ? 1 : 0])
      } else if (["tool-plan", "clarify", "text-design"].includes(event.type)) terminal = event
      else throw new Error("Unexpected chat tool response.")
    }
    signal.throwIfAborted()
    if (current.current.deck !== base || current.current.scope !== version)
      throw new Error("The deck changed. Send the request again.")
    if (!terminal) throw new Error("Incomplete tool response.")
    setQuestion(null)
    setReport(null)
    if (terminal.type === "text-design") return followUp ? [followUp.prompt, followUp.text, prompt].join("\n") : prompt
    if (terminal.type === "clarify") {
      if (typeof terminal.question !== "string" || !terminal.question.trim()) throw new Error("Invalid clarification.")
      setQuestion({
        base,
        scope: version,
        prompt: followUp ? `${followUp.prompt}\n${prompt}`.slice(-4000) : prompt,
        text: terminal.question,
      })
      onQuestion(terminal.question)
      return false
    }
    if (terminal.revision !== requestSnapshot.revision) throw new Error("The tool plan does not match this deck.")
    const candidate = prepareChatDraft({
      deck: base,
      snapshot: { ...requestSnapshot, idsByIndex },
      actions: terminal.actions,
      mapSources,
      photoIds,
    })
    const photoBlobs = await Promise.all(candidate.assetIds.map(readPhoto))
    signal.throwIfAborted()
    if (current.current.deck !== base || current.current.scope !== version)
      throw new Error("The deck changed. Send the request again.")
    if (photoBlobs.some((blob) => !blob)) throw new Error("One of the selected photos is no longer available.")
    if (candidate.deck === base) setReport({ deck: base, scope: version, intent: candidate.intent })
    else setPending({ ...candidate, base, scope: version, oldIndex: active })
    return false
  }

  async function apply(confirmedReplacements = false) {
    if (!livePending || saving.current) return false
    if (livePending.replacements.length && !confirmedReplacements) return false
    const { base, deck: next, selectedIndex, intent, oldIndex, assetIds } = livePending
    const fresh = () => mounted.current && current.current.deck === base && current.current.scope === scope
    if (!fresh()) return false
    const additions = attachments.filter((photo) => assetIds.includes(photo.id))
    const { photoStore: store, needsReview } = current.current
    saving.current = true
    setApplying(true)
    setError("")
    let written = false
    try {
      if (additions.length) {
        await store.putMany(additions.map(({ id, blob }) => ({ id, blob })))
        written = true
      }
      if (!fresh() || !current.current.commitToolDeck(base, next, selectedIndex))
        throw new Error("Could not apply these changes. Your deck was not changed.")
      setPrevious({ deck: base, applied: next, index: oldIndex, scope, needsReview })
      setPending(null)
      if (additions.length) setAttachments(attachments.filter((photo) => !assetIds.includes(photo.id)))
      if (intent !== "edit") setReport({ deck: next, scope, intent })
      return true
    } catch (error) {
      if (written) await store.removeMany(additions.map((photo) => photo.id)).catch(() => {})
      if (mounted.current) setError(error.message || "Could not save the photo.")
      return false
    } finally {
      saving.current = false
      if (mounted.current) setApplying(false)
    }
  }

  function undo() {
    if (!canUndo || !previous || current.current.deck !== previous.applied || current.current.scope !== scope)
      return false
    if (!current.current.commitToolDeck(previous.applied, previous.deck, previous.index, previous.needsReview)) {
      setError("Could not undo these changes. Your deck was not changed.")
      return false
    }
    setError("")
    setPrevious(null)
    setReport(null)
    return true
  }

  return {
    pending: livePending,
    request,
    apply,
    discard: () => {
      if (!saving.current) {
        setPending(null)
        setError("")
      }
    },
    undo,
    canUndo,
    attachments,
    applying,
    attaching,
    attach,
    readPhoto,
    error,
    reset: () => {
      setAttachments([])
      setError("")
      setPending(null)
      setPrevious(null)
      setReport(null)
      setQuestion(null)
    },
    removeAttachment: (id) => {
      if (!livePending && !saving.current) setAttachments((items) => items.filter((item) => item.id !== id))
    },
    report: report?.deck === deck && report.scope === scope ? report : null,
  }
}
