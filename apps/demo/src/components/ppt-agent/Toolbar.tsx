import React from "react"
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  CloudCheck,
  MonitorPlay,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react"
import { Brand } from "./Controls"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Separator } from "./ui"

export function Toolbar({
  title,
  saved,
  isWorking,
  empty,
  exporting,
  exportBlocked,
  onDownload,
  onPresent,
  onRename,
  onStart,
}: {
  title: string
  saved?: boolean
  isWorking: boolean
  empty: boolean
  exporting: boolean
  exportBlocked: boolean
  onDownload: () => void
  onPresent: () => void
  onRename: () => void
  onStart: (useSample: boolean) => void
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <Brand />
        <span>PPT Agent</span>
      </div>
      <Separator orientation="vertical" className="vertical-divider" />
      <div className="breadcrumb">
        <span className="workspace-label">Workspace</span>
        <ChevronRight className="workspace-label" size={14} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" type="button" className="deck-menu-trigger" disabled={isWorking}>
              <span>{title}</span>
              <ChevronDown size={14} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" data-ppt-agent="menu" sideOffset={6}>
            <DropdownMenuItem onSelect={onRename}>
              <Pencil size={15} /> Rename deck
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onStart(false)}>
              <Plus size={16} /> New deck
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onStart(true)}>
              <RotateCcw size={15} /> Load sample deck
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="top-actions">
        {saved !== undefined && (
          <span className="save-label">
            <CloudCheck size={16} /> {saved ? "Saved" : "Session only"}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          className="sc-button present-button"
          aria-label="Present"
          disabled={isWorking || empty}
          onClick={onPresent}
        >
          <MonitorPlay size={16} /> <span>Present</span>
        </Button>
        <Button
          type="button"
          className="sc-button sc-primary export-button"
          disabled={isWorking || exporting || empty || exportBlocked}
          onClick={onDownload}
        >
          <ArrowDownToLine size={16} />
          <span>{exporting ? "Exporting…" : "Export PPTX"}</span>
        </Button>
      </div>
    </header>
  )
}
