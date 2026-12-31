import { getPlaceById } from "@ppt-agent/places"
import { buildMapScene, defaultMapExtent } from "./map-scene.js"
import { normalizeSlide, styles } from "./deck.js"
import { MAX_SLIDES } from "./useProject.js"

const layouts = new Set(["cover", "statement", "cards", "closing"])
const validId = (value) => typeof value === "string" && /^[a-zA-Z0-9:_-]{1,80}$/.test(value)
const validTitle = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 120

/** @param {import('./types').Deck} deck @param {number} activeIndex @param {string} revision */
export function createChatSnapshot(deck, activeIndex, revision) {
  const slides = deck.slides.map((slide, i) => ({
    id: `slide:${i + 1}`,
    kind: slide.kind ?? "text",
    title: slide.title,
  }))
  return { revision, slides, activeId: slides[activeIndex]?.id, idsByIndex: slides.map((slide) => slide.id) }
}

/** @param {{deck: import('./types').Deck, snapshot: ReturnType<typeof createChatSnapshot>, actions: any[], mapSources?: readonly import('./types').MapSource[], photoIds?: ReadonlySet<string>}} input */
export function prepareChatDraft({ deck, snapshot, actions, mapSources, photoIds }) {
  if (!Array.isArray(actions) || !actions.length || actions.length > 12) throw new Error("Invalid slide tool plan.")
  const list = deck.slides.map((slide, i) => ({ id: snapshot.idsByIndex[i], slide }))
  const usedIds = new Set(snapshot.idsByIndex)
  const effects = []
  const replacements = []
  const assetIds = new Set()
  /** @type {'edit'|'check'|'download'} */
  let intent = "edit"
  let selected = snapshot.activeId
  const indexOf = (id) => {
    if (!validId(id)) throw new Error("Invalid slide reference.")
    const index = list.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error("The requested slide does not exist.")
    return index
  }
  const position = (id) => (id === null ? 0 : id === undefined ? list.length : indexOf(id) + 1)
  function insert(id, afterId, slide) {
    if (list.length >= MAX_SLIDES) throw new Error("A deck can have up to 12 slides.")
    if (!validId(id) || usedIds.has(id)) throw new Error("Invalid new slide reference.")
    list.splice(position(afterId), 0, { id, slide })
    usedIds.add(id)
    selected = id
    effects.push(`Add slide: ${slide.title}`)
  }
  function update(index, slide) {
    list[index].slide = slide
    selected = list[index].id
    effects.push(`Edit slide ${snapshot.idsByIndex.indexOf(selected) + 1 || index + 1}: ${slide.title}`)
  }

  for (const action of actions) {
    switch (action?.tool) {
      case "check_deck":
        if (intent !== "download") intent = "check"
        break
      case "prepare_pptx":
        intent = "download"
        break
      case "add_table":
      case "add_chart": {
        if (!validTitle(action.title)) throw new Error("Invalid data slide title.")
        const kind = action.tool === "add_table" ? "table" : "chart"
        const content =
          kind === "table"
            ? { table: { headers: action.headers, rows: action.rows } }
            : {
                chart: {
                  type: action.chartType,
                  unit: action.unit,
                  categories: action.categories,
                  series: action.series,
                },
              }
        const slide = normalizeSlide({ title: action.title, kind, ...content })
        if (!slide) throw new Error(`Invalid ${kind} data.`)
        if (action.targetId === undefined) insert(action.draftId, action.afterId, slide)
        else {
          if (action.draftId !== undefined || action.afterId !== undefined)
            throw new Error("Choose either a new or an existing slide.")
          const at = indexOf(action.targetId)
          const target = list[at].slide
          if (target.kind === "map" || ("photo" in target && target.photo))
            throw new Error("This slide has no available table or chart slot.")
          if (
            action.replaceContent !== true &&
            (target.kind === "chart" ||
              target.kind === "table" ||
              target.title ||
              target.subtitle ||
              target.details?.length)
          ) {
            throw new Error("Explicit permission is required to replace existing slide content.")
          }
          if (
            target.kind === "chart" ||
            target.kind === "table" ||
            target.title ||
            target.subtitle ||
            target.details?.length
          ) {
            const summary = `Replace content on slide ${at + 1}: ${JSON.stringify(target)} → ${JSON.stringify(slide)}`
            replacements.push(summary)
            effects.push(summary)
          }
          update(at, { ...slide, theme: target.theme ?? slide.theme })
        }
        break
      }
      case "add_map": {
        if (!mapSources?.length) throw new Error("No map background is configured.")
        if (
          !validTitle(action.title) ||
          !Array.isArray(action.points) ||
          !action.points.length ||
          action.points.length > 8
        )
          throw new Error("Invalid map points.")
        const features = action.points.map((point, i) => {
          if (!point || typeof point !== "object") throw new Error("Invalid map point.")
          if (Object.hasOwn(point, "placeId")) {
            const place = getPlaceById(point.placeId)
            if (!place) throw new Error("The place is not in the catalogue.")
            return {
              id: `place-${i + 1}`,
              kind: "point",
              color: "#21748d",
              label: /[가-힣]/.test(action.title) ? place.name : place.englishName,
              position: place.position,
            }
          }
          return {
            id: `point-${i + 1}`,
            kind: "point",
            color: "#21748d",
            label: point.label,
            position: { lat: point.lat, lon: point.lon },
          }
        })
        const slide = normalizeSlide({
          kind: "map",
          title: action.title,
          map: { sourceId: mapSources[0].id, extent: defaultMapExtent(), showReferenceLabels: false, features },
        })
        if (!slide || slide.kind !== "map" || slide.map.features.length !== features.length)
          throw new Error("Invalid map coordinates.")
        if (buildMapScene(slide).items.length !== features.length)
          throw new Error("A map point is outside the default frame. Use the map editor.")
        insert(action.draftId, action.afterId, slide)
        break
      }
      case "place_photo": {
        if (!validId(action.photoId) || !photoIds?.has(action.photoId))
          throw new Error("This photo is not available in the current project.")
        const at = indexOf(action.slideId)
        const slide = list[at].slide
        if (slide.kind && slide.kind !== "text") throw new Error("This slide has no photo slot.")
        if (slide.photo && slide.photo.assetId !== action.photoId && action.replacePhoto !== true) {
          throw new Error("Explicit permission is required to replace the existing photo.")
        }
        assetIds.add(action.photoId)
        update(at, { ...slide, photo: { assetId: action.photoId, fit: "contain" } })
        break
      }
      case "edit_slides": {
        if (action.op === "add") {
          if (!validTitle(action.title) || (action.details !== undefined && !validDetails(action.details)))
            throw new Error("Invalid slide content.")
          insert(action.draftId, action.afterId, normalizeSlide({ title: action.title, details: action.details }))
          break
        }
        const at = indexOf(action.slideId)
        const current = list[at].slide
        if (action.op === "move") {
          if (action.afterId === undefined || action.afterId === action.slideId)
            throw new Error("Select another slide position.")
          const destination = position(action.afterId)
          const [entry] = list.splice(at, 1)
          list.splice(destination > at ? destination - 1 : destination, 0, entry)
          selected = entry.id
          effects.push(`Move slide ${snapshot.idsByIndex.indexOf(entry.id) + 1 || at + 1}: ${current.title}`)
        } else if (action.op === "set_text") {
          const { title, subtitle, details } = action
          if (
            (title !== undefined && !validTitle(title)) ||
            (subtitle !== undefined && (typeof subtitle !== "string" || subtitle.length > 190)) ||
            (details !== undefined && !validDetails(details))
          )
            throw new Error("Invalid slide text.")
          if (current.kind && current.kind !== "text" && (subtitle !== undefined || details !== undefined)) {
            throw new Error("The selected slide only supports changing its title.")
          }
          const slide = normalizeSlide({
            ...current,
            ...(title !== undefined && { title, name: title.slice(0, 55) }),
            ...(subtitle !== undefined && { subtitle }),
            ...(details !== undefined && { details }),
          })
          update(at, slide)
        } else if (action.op === "theme") {
          if (!Object.hasOwn(styles, action.theme) || (action.layout !== undefined && !layouts.has(action.layout)))
            throw new Error("Unknown slide theme or layout.")
          if (current.kind === "map") throw new Error("Edit the map in the map editor.")
          if (current.kind && current.kind !== "text" && action.layout !== undefined)
            throw new Error("This slide has a fixed content layout.")
          update(at, { ...current, theme: action.theme, ...(action.layout && { layout: action.layout }) })
        } else throw new Error("Unsupported slide edit.")
        break
      }
      default:
        throw new Error("Unsupported presentation tool.")
    }
  }
  const changed = effects.length > 0
  if (!changed && intent === "edit") throw new Error("There are no valid changes to apply.")
  return {
    revision: snapshot.revision,
    deck: changed ? { ...deck, slides: list.map((entry) => entry.slide) } : deck,
    effects,
    replacements,
    selectedIndex: Math.max(
      0,
      list.findIndex((entry) => entry.id === selected),
    ),
    intent,
    assetIds: [...assetIds],
  }
}

function validDetails(details) {
  return (
    Array.isArray(details) &&
    details.length <= 3 &&
    details.every((detail) => typeof detail === "string" && detail.length <= 170)
  )
}
