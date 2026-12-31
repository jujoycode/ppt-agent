const assert = require("node:assert/strict")
const { test, before, after } = require("node:test")
const { createServer } = require("node:http")
const { once } = require("node:events")
const { createApp } = require("../dist/main")

const modelCalls = []
let upstream, app, url, script
const chart = (value, evidence = "A -2.5") => [
  "add_chart",
  {
    draftId: "chart",
    title: "Chart",
    chartType: "bar",
    categories: ["A"],
    series: [{ name: "Values", values: [value], evidence: [evidence] }],
  },
]
const chat = (prompt, overrides = {}) => ({
  prompt,
  revision: "r1",
  slides: [],
  photos: [],
  mapAvailable: true,
  ...overrides,
})
const post = (input, signal) =>
  fetch(url + "/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  })
async function read(input) {
  const response = await post(input)
  assert.equal(response.status, 200)
  return (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
}
before(async () => {
  upstream = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json")
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "local" }] }))
    let raw = ""
    for await (const chunk of req) raw += chunk
    const payload = JSON.parse(raw)
    modelCalls.push(payload)
    if (script === "unsupported") {
      res.statusCode = 400
      return res.end(JSON.stringify({ error: { message: "This model does not support tools" } }))
    }
    const ordered = script(payload)
    const tool_calls = ordered.map(([name, args, id], index) => ({
      id: id ?? `call_${modelCalls.length}_${index}`,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    }))
    res.end(
      JSON.stringify({
        choices: [{ finish_reason: script.finishReason ?? "tool_calls", message: { content: null, tool_calls } }],
      }),
    )
  })
  upstream.listen(0, "127.0.0.1")
  await once(upstream, "listening")
  app = await createApp({
    baseUrl: `http://127.0.0.1:${upstream.address().port}/v1`,
    model: "local",
    mode: "llm",
    toolCalling: true,
  })
  await app.listen(0, "127.0.0.1")
  url = (await app.getUrl()) + "/api"
})
after(async () => {
  await app?.close()
  upstream?.closeAllConnections()
  upstream?.close()
})

test("chat uses native tool calls with lookup then grounded actions", async () => {
  assert.equal((await (await fetch(url + "/status")).json()).toolCalls, true)
  const before = modelCalls.length
  script = (payload) => {
    const lookup = payload.messages.find((message) => message.role === "tool")
    if (!lookup) return [["lookup_place", { query: "서울" }]]
    assert.equal(lookup.tool_call_id, `call_${before + 1}_0`)
    assert.doesNotMatch(lookup.content, /37\.566|126\.9784/)
    return [["add_map", { draftId: "map", title: "서울 위치", points: [{ placeId: "geonames-1835848" }] }], chart(-2.5)]
  }
  const events = await read(chat("서울이 어디인지 한반도 위에 보여주고 A -2.5 수치도 별도 막대로 담아줘"))
  const plan = events.find((frame) => frame.type === "tool-plan")
  assert.equal(plan.revision, "r1")
  assert.deepEqual(
    plan.actions.map((action) => action.tool),
    ["add_map", "add_chart"],
  )
  assert.equal(plan.actions[1].series[0].values[0], -2.5)
  assert.equal(events.at(-1).type, "done")
  assert.ok(modelCalls[before].tools.some((tool) => tool.function.name === "add_chart"))
  assert.equal(modelCalls[before].response_format, undefined)
})

test("tool arguments must match user evidence", async () => {
  script = () => [chart(2.5)]
  assert.ok(!(await read(chat("그래프에 A -2.5를 넣어줘"))).some((frame) => frame.type === "tool-plan"))
  script = () => [chart(19, "A 19")]
  assert.ok(
    !(
      await read(
        chat("그래프로 해줘", { clarification: { previousPrompt: "A를 막대로 표시", question: "A 19인가요?" } }),
      )
    ).some((frame) => frame.type === "tool-plan"),
  )
  script = () => [chart(12, "A 12")]
  assert.ok(!(await read(chat("A 120"))).some((frame) => frame.type === "tool-plan"))
  assert.ok((await read(chat("A 12"))).some((frame) => frame.type === "tool-plan"))
})

test("chat rejects unsupported tools and invalid identifiers without fallback", async () => {
  for (const calls of [
    [["not_a_tool", {}]],
    [
      ["check_deck", {}, "same"],
      ["prepare_pptx", {}, "same"],
    ],
    [["place_photo", { slideId: "one", photoId: "foreign" }]],
    [["add_map", { draftId: "x", title: "map", points: [{ lat: 128, lon: 36, label: "", evidence: "128,36" }] }]],
  ]) {
    script = () => calls
    const frames = await read(chat("128,36", { slides: [{ id: "one", title: "Title", kind: "text" }] }))
    assert.equal(frames.at(-1).type, "error")
    assert.ok(!frames.some((frame) => frame.type === "tool-plan"))
  }
  script = "unsupported"
  const frames = await read(chat("막대 차트를 만들어줘"))
  assert.equal(frames.at(-1).code, "unsupported_tools")
  script = () => [["write_text_deck", {}]]
  assert.deepEqual(
    (await read(chat("느린 여행 프레젠테이션"))).map((frame) => frame.type),
    ["text-design", "done"],
  )
})

test("truncated tool completion is rejected", async () => {
  script = () => [chart(12, "A 12")]
  script.finishReason = "length"
  const frames = await read(chat("A 12"))
  assert.ok(!frames.some((frame) => frame.type === "tool-plan"))
  assert.equal(frames.at(-1).type, "error")
})
