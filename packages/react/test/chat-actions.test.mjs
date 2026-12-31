import assert from "node:assert/strict"
import { test } from "node:test"
import { createChatSnapshot, prepareChatDraft } from "../src/chat-actions.js"

const original = {
  title: "Briefing",
  slides: [{ title: "1", details: ["Keep this copy"] }, { title: "2" }, { title: "3" }],
}
const snapshot = createChatSnapshot(original, 1, "rev-1")
const [first, second, third] = snapshot.slides.map((slide) => slide.id)
const plan = (actions, options = {}) => prepareChatDraft({ deck: original, snapshot, actions, ...options })

test("slide references survive draft moves", () => {
  const draft = plan([
    { tool: "edit_slides", op: "move", slideId: second, afterId: third },
    { tool: "edit_slides", op: "set_text", slideId: second, title: "편집됨" },
  ])
  assert.deepEqual(
    draft.deck.slides.map((slide) => slide.title),
    ["1", "3", "편집됨"],
  )
  assert.deepEqual(
    original.slides.map((slide) => slide.title),
    ["1", "2", "3"],
  )
  assert.equal(draft.revision, "rev-1")
})

test("an invalid late action cannot change the original deck", () => {
  assert.throws(
    () =>
      plan([
        { tool: "edit_slides", op: "set_text", slideId: first, title: "changed" },
        { tool: "edit_slides", op: "set_text", slideId: "other-project", title: "wrong target" },
      ]),
    /slide/i,
  )
  assert.equal(original.slides[0].title, "1")
})

test("the final append slot is available but a thirteenth is not", () => {
  const deck = { title: "Capacity", slides: Array.from({ length: 11 }, (_, i) => ({ title: String(i + 1) })) }
  const add = (i) => ({ tool: "edit_slides", op: "add", draftId: "new-" + i, title: "Extra" })
  const input = { deck, snapshot: createChatSnapshot(deck, 0, "capacity") }
  assert.equal(prepareChatDraft({ ...input, actions: [add(1)] }).deck.slides.at(-1).title, "Extra")
  assert.throws(() => prepareChatDraft({ ...input, actions: [add(1), add(2)] }), /12/)
  assert.equal(deck.slides.length, 11)
})

test("table and chart values survive draft and saved-project reads", () => {
  const { deck } = plan([
    { tool: "add_table", draftId: "data", title: "Table", headers: ["구분", "명"], rows: [["A", "-2.5"]] },
    {
      tool: "add_chart",
      chartType: "bar",
      draftId: "bars",
      title: "Bars",
      unit: "명",
      categories: ["A", "B"],
      series: [{ name: "Count", values: [-2.5, 0] }],
    },
  ])
  assert.deepEqual(JSON.parse(JSON.stringify(deck.slides[3])).table.rows, [["A", "-2.5"]])
  assert.deepEqual(deck.slides[4].chart.series[0].values, [-2.5, 0])
  assert.throws(
    () => plan([{ tool: "add_table", draftId: "bad", title: "Broken", headers: ["H"], rows: [["A", "B"]] }]),
    /table/i,
  )
  assert.throws(
    () => plan([{ tool: "add_table", targetId: first, title: "Overwrite", headers: ["H"], rows: [["A"]] }]),
    /replace/i,
  )
})

test("map tools use catalogue points and explicit coordinates", () => {
  const map = (points) =>
    plan([{ tool: "add_map", draftId: "map", title: "Places", points }], { mapSources: [{ id: "registered" }] })
  assert.deepEqual(
    map([{ placeId: "geonames-1835848" }, { label: "Manual", lat: 36, lon: 128 }])
      .deck.slides.at(-1)
      .map.features.map((feature) => feature.position),
    [
      { lat: 37.566, lon: 126.9784 },
      { lat: 36, lon: 128 },
    ],
  )
  assert.throws(() => map([{ placeId: "not-listed" }]), /place/i)
  assert.throws(() => map([{ label: "Outside", lat: 0, lon: 0 }]), /frame/i)
})

test("an unauthorized photo prevents the entire edit", () => {
  const requests = [
    { tool: "edit_slides", op: "set_text", slideId: first, title: "New title" },
    { tool: "place_photo", slideId: first, photoId: "alpha" },
  ]
  assert.throws(() => plan(requests, { photoIds: new Set(["beta"]) }), /photo/i)
  assert.equal(original.slides[0].title, "1")
  assert.deepEqual(plan(requests, { photoIds: new Set(["alpha"]) }).deck.slides[0].photo, {
    assetId: "alpha",
    fit: "contain",
  })
})
test("replacement previews expose old and new content and protect title-only slides", () => {
  const action = {
    tool: "add_table",
    targetId: first,
    title: "New table",
    headers: ["Name"],
    rows: [["A"]],
    replaceContent: true,
  }
  const draft = plan([action])
  assert.equal(draft.replacements.length, 1)
  assert.match(draft.replacements[0], /Keep this copy/)
  assert.match(draft.replacements[0], /New table/)
  assert.ok(draft.effects.includes(draft.replacements[0]))
  assert.deepEqual(original.slides[0].details, ["Keep this copy"])
  assert.throws(() => plan([{ ...action, targetId: second, replaceContent: false }]), /permission/i)
  assert.equal(plan([{ ...action, targetId: second }]).replacements.length, 1)
})
