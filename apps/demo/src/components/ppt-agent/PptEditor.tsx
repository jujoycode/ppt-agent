"use client"

import { useEffect, useState, type CSSProperties, type KeyboardEvent } from "react"
import { Check, CircleAlert, Maximize, MessageSquare, PanelRight, X } from "lucide-react"
import {
  defaultMapExtent,
  isMapSlide,
  MAX_SLIDES,
  PptAgentProvider,
  usePptAgent,
  type RuntimeOptions,
  type Slide,
} from "@ppt-agent/react"
import { Button } from "./ui"
import { IconButton } from "./Controls"
import { Toolbar } from "./Toolbar"
import { DeckChat } from "./DeckChat"
import { DeckCanvas } from "./DeckCanvas"
import { DeckSlides } from "./DeckSlides"
import { Presentation, RenameDialog, SlideEditor } from "./Dialogs"
import { MapSlideEditor } from "./MapSlideEditor"

const blankSlide: Slide = {
  name: "New slide",
  layout: "statement",
  theme: "lavender",
  title: "New slide",
  kicker: "",
  subtitle: "",
  footer: "",
  details: [],
}

export interface PptEditorProps extends RuntimeOptions {
  className?: string
  style?: CSSProperties
}

export function PptEditor({ className, style, ...options }: PptEditorProps) {
  return (
    <div data-ppt-agent="editor" className={className} style={style}>
      <PptAgentProvider {...options}>
        <Workspace />
      </PptAgentProvider>
    </div>
  )
}

function Workspace() {
  const {
    project: { deck },
    active,
    panel,
    setPanel,
    displayDeck,
    total,
    saved,
    isWorking,
    designer,
    mapSources,
    startDeck,
    changeSlides,
    renameDeck,
    stepSlide,
    downloadPptx,
  } = usePptAgent()
  const [presenting, setPresenting] = useState(false)
  const [editor, setEditor] = useState<{ slide: Slide; index: number } | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3400)
    return () => clearTimeout(timer)
  }, [toast])

  async function download() {
    setExporting(true)
    try {
      await downloadPptx()
      setToast({ message: "PowerPoint downloaded" })
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not export the presentation.", error: true })
    } finally {
      setExporting(false)
    }
  }

  function navigate(event: KeyboardEvent) {
    if (event.defaultPrevented || isWorking || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    event.stopPropagation()
    stepSlide(event.key === "ArrowLeft" ? -1 : 1)
  }

  function addSlide() {
    if (deck.slides.length < MAX_SLIDES) setEditor({ slide: blankSlide, index: deck.slides.length })
  }
  function addMapSlide() {
    if (deck.slides.length >= MAX_SLIDES || !mapSources.length) return
    setEditor({
      index: deck.slides.length,
      slide: {
        kind: "map",
        title: "Airspace map",
        map: { sourceId: mapSources[0].id, extent: defaultMapExtent(), features: [], showReferenceLabels: true },
      },
    })
  }
  function editSlide(index: number) {
    if (deck.slides[index]) setEditor({ slide: deck.slides[index], index })
  }
  function saveSlide(slide: Slide) {
    if (!editor) return
    const slides = [...deck.slides]
    slides[editor.index] = slide
    changeSlides(slides, editor.index)
    setEditor(null)
    setPanel("canvas")
  }
  const onAddMap = mapSources.length ? addMapSlide : undefined

  return (
    <div className="sc-workspace">
      <Toolbar
        title={displayDeck.title}
        saved={saved}
        isWorking={isWorking}
        empty={!deck.slides.length}
        exporting={exporting}
        exportBlocked={Boolean(designer.tools.pending)}
        onDownload={download}
        onPresent={() => setPresenting(true)}
        onRename={() => setRenaming(true)}
        onStart={startDeck}
      />
      <nav className="mobile-tabs" aria-label="Workspace panels">
        {(
          [
            ["chat", "Chat", MessageSquare],
            ["canvas", "Canvas", Maximize],
            ["slides", "Slides (" + total + ")", PanelRight],
          ] as const
        ).map(([name, label, Icon]) => (
          <Button
            variant="ghost"
            type="button"
            key={name}
            aria-pressed={panel === name}
            className={panel === name ? "shown" : ""}
            onClick={() => setPanel(name)}
          >
            <Icon size={15} /> {label}
          </Button>
        ))}
      </nav>

      <div
        className={"studio show-" + panel}
        onKeyDown={(event) => {
          if (event.target instanceof Element && event.target.closest(".canvas-panel, .thumb-target")) navigate(event)
        }}
      >
        <DeckChat />
        <DeckCanvas onAdd={addSlide} onAddMap={onAddMap} onEdit={editSlide} />
        <DeckSlides onAdd={addSlide} onAddMap={onAddMap} onEdit={editSlide} />
      </div>

      {presenting && (
        <Presentation
          deck={deck}
          active={active}
          onStep={stepSlide}
          onKeyDown={navigate}
          onClose={() => setPresenting(false)}
        />
      )}
      {editor &&
        (isMapSlide(editor.slide) ? (
          <MapSlideEditor
            slide={editor.slide}
            sources={mapSources}
            onClose={() => setEditor(null)}
            onSave={saveSlide}
          />
        ) : (
          <SlideEditor slide={editor.slide} onClose={() => setEditor(null)} onSave={saveSlide} />
        ))}
      {renaming && (
        <RenameDialog
          title={deck.title}
          onClose={() => setRenaming(false)}
          onSave={(title: string) => {
            renameDeck(title)
            setRenaming(false)
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast.error ? <CircleAlert size={16} /> : <Check size={16} />}
          {toast.message}
          <IconButton label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={14} />
          </IconButton>
        </div>
      )}
    </div>
  )
}
