import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { initialMessages, normalizeSlide, sample } from "./deck.js"
import { exportDeck } from "./export.js"
import { checkDeck, type DeckCheck } from "./check-deck.js"
import { QueryBoundary } from "./QueryBoundary.jsx"
import { MapSources, noMapSources } from "./MapSources.jsx"
import type { Deck, RuntimeOptions, Slide, PptAgentProviderProps } from "./types"
import { useDesigner } from "./useDesigner.js"
import { MAX_SLIDES, useProject } from "./useProject.js"
import { PhotoAssets } from "./PhotoAssets.jsx"
import { createIndexedPhotoStore, createSessionPhotoStore } from "./photo-store.js"

const PptAgentContext = createContext<ReturnType<typeof useRuntime> | null>(null)

export function PptAgentProvider({ children, ...options }: PptAgentProviderProps) {
  return (
    <QueryBoundary>
      <MapSources.Provider value={options.mapSources ?? noMapSources}>
        <RuntimeProvider key={JSON.stringify([options.storageKey, options.queryScope])} options={options}>
          {children}
        </RuntimeProvider>
      </MapSources.Provider>
    </QueryBoundary>
  )
}

function RuntimeProvider({
  children,
  options,
}: {
  children: PptAgentProviderProps["children"]
  options: RuntimeOptions
}) {
  const runtime = useRuntime(options)
  return (
    <PptAgentContext.Provider value={runtime}>
      <PhotoAssets.Provider value={runtime.designer.tools.readPhoto}>{children}</PhotoAssets.Provider>
    </PptAgentContext.Provider>
  )
}

export function usePptAgent() {
  const runtime = useContext(PptAgentContext)
  if (!runtime) throw new Error("usePptAgent must be used inside a PptAgentProvider.")
  return runtime
}

function useRuntime(options: RuntimeOptions) {
  const { project, setProject, saved, commitToolProject } = useProject(options)
  const { deck } = project
  const photoStore = useMemo(
    () =>
      options.photoStore ??
      (options.storageKey
        ? createIndexedPhotoStore(JSON.stringify([options.queryScope, options.storageKey]))
        : createSessionPhotoStore()),
    [options.photoStore, options.storageKey, options.queryScope],
  )
  const [activeIndex, setActiveIndex] = useState(0)
  const [panel, setPanel] = useState<"chat" | "canvas" | "slides">("canvas")
  const active = Math.min(activeIndex, Math.max(0, deck.slides.length - 1))

  const designer = useDesigner({
    apiBase: options.apiBase?.replace(/\/+$/, ""),
    fetcher: options.fetcher,
    queryScope: options.queryScope,
    mapSources: options.mapSources,
    photoStore,
    deck,
    active,
    setProject,
    needsReview: project.needsReview,
    onReady: changeDeck,
    storageKey: options.storageKey,
    commitToolDeck(base, next, index, needsReview = false) {
      if (!commitToolProject(base, next, needsReview)) return false
      setActiveIndex(index)
      setPanel("canvas")
      return true
    },
    openCanvas: () => setPanel("canvas"),
  })
  const isWorking = designer.live !== null
  const report = designer.tools.report
  const sourceKey = JSON.stringify(options.mapSources ?? [])
  const [review, setReview] = useState<{
    report: NonNullable<typeof report>
    sourceKey: string
    photoStore: typeof photoStore
    result?: DeckCheck
    error?: string
  }>()
  const currentDeck = useRef<Deck | null>(deck)
  const currentSources = useRef(sourceKey)
  const currentPhotos = useRef(photoStore)
  useLayoutEffect(() => {
    currentDeck.current = deck
    currentSources.current = sourceKey
    currentPhotos.current = photoStore
    return () => {
      currentDeck.current = null
    }
  }, [deck, sourceKey, photoStore])
  useEffect(() => {
    if (!report) {
      setReview(undefined)
      return
    }
    const controller = new AbortController()
    void checkDeck(report.deck, {
      mapSources: JSON.parse(sourceKey),
      photoStore,
      signal: controller.signal,
      measure: true,
    }).then(
      (result) => {
        if (!controller.signal.aborted) setReview({ report, sourceKey, photoStore, result })
      },
      (error: Error) => {
        if (!controller.signal.aborted) setReview({ report, sourceKey, photoStore, error: error.message })
      },
    )
    return () => controller.abort()
  }, [report, sourceKey, photoStore])
  const liveReview =
    review?.report === report && review?.sourceKey === sourceKey && review?.photoStore === photoStore
      ? review
      : undefined
  const toolReview = report
    ? { intent: report.intent, running: !liveReview, issues: liveReview?.result?.issues, error: liveReview?.error }
    : null
  const displayDeck = designer.preview?.deck ?? designer.tools.pending?.deck ?? deck
  const displayIndex = designer.preview?.index ?? designer.tools.pending?.selectedIndex ?? active
  const total = designer.preview?.total ?? displayDeck.slides.length

  function changeDeck(next: Deck, index: number, needsReview = false) {
    setProject((previous) => ({ ...previous, deck: next, needsReview }))
    setActiveIndex(Math.max(0, Math.min(index, next.slides.length - 1)))
  }

  function changeSlides(slides: Slide[], index: number) {
    if (isWorking || slides.length > MAX_SLIDES) return
    const normalized = slides.map(normalizeSlide)
    if (normalized.some((slide) => slide === null)) return
    changeDeck({ ...deck, slides: normalized.filter((slide) => slide !== null) }, index)
  }

  function renameDeck(title: string) {
    if (!isWorking && title.trim()) {
      changeDeck({ ...deck, title: title.trim().slice(0, 100) }, active, project.needsReview)
    }
  }

  function startDeck(useSample = false) {
    if (isWorking || designer.tools.applying || designer.tools.attaching) return
    designer.tools.reset()
    setProject(
      useSample
        ? { deck: sample, messages: initialMessages }
        : {
            deck: { title: "Untitled deck", slides: [] },
            messages: [
              {
                id: crypto.randomUUID(),
                role: "assistant",
                text: "What would you like to present? Share a topic, an audience, or the slides you have in mind.",
              },
            ],
          },
    )
    setActiveIndex(0)
    designer.setInput("")
    if (!useSample) setPanel("chat")
  }

  function selectSlide(index: number) {
    if (isWorking || !deck.slides[index]) return
    setActiveIndex(index)
    setPanel("canvas")
  }

  function stepSlide(delta: number) {
    if (isWorking) return
    setActiveIndex((index) => Math.max(0, Math.min(deck.slides.length - 1, index + delta)))
  }

  async function download(checked?: DeckCheck) {
    if (isWorking || designer.tools.pending || !deck.slides.length)
      throw new Error("PowerPoint export is not available right now.")
    const assertCurrent = () => {
      if (currentDeck.current !== deck || currentSources.current !== sourceKey || currentPhotos.current !== photoStore)
        throw new Error("The deck changed. Export the current version instead.")
    }
    await exportDeck(deck, JSON.parse(sourceKey), photoStore, assertCurrent, checked)
  }

  return {
    project,
    saved: options.storageKey ? saved : undefined,
    active,
    displayDeck,
    displayIndex,
    total,
    panel,
    setPanel,
    mapSources: options.mapSources ?? noMapSources,
    isWorking,
    designer,
    toolReview,
    changeSlides,
    renameDeck,
    startDeck,
    selectSlide,
    stepSlide,
    downloadPptx: () => download(),
    downloadPreparedPptx: () =>
      report?.intent === "download" && liveReview?.result
        ? download(liveReview.result)
        : Promise.reject(new Error("The prepared export is no longer current.")),
  }
}
