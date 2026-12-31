import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { crc32, deflateSync } from "node:zlib"
import JSZip from "jszip"
import { test, before, after } from "node:test"
import { chromium } from "playwright-core"
import { startEmbeddedHost } from "./embedded-host.mjs"

const group = process.argv.find((arg) => arg.startsWith("--group="))?.slice(8)
let host, browser
before(async () => {
  host = await startEmbeddedHost({ hostEntry: "tests/chat-tools-host.jsx" })
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/chromium"),
    args: ["--no-sandbox"],
  })
})
after(async () => {
  await browser?.close()
  await host?.close()
})
const ndjson = (events) => [...events, { type: "done" }].map(JSON.stringify).join("\n") + "\n"
const titles = (page, key = "alpha") =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).deck.slides.map((slide) => slide.title), key)
const send = async (page, text) => {
  await page.getByLabel("Design prompt").fill(text)
  await page.getByRole("button", { name: "Send prompt" }).click()
}
function scenario(suite, name, run) {
  if (group && suite !== group) return
  test(name, async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" })
    page.setDefaultTimeout(2900)
    try {
      await run(page)
    } finally {
      await page.close()
    }
  })
}
async function open(page, plan, mode = "llm") {
  const requests = []
  await page.route("**/tool-api/*", async (route) => {
    if (route.request().url().endsWith("/status"))
      return route.fulfill({ json: { mode: "llm", model: "local", toolCalls: true } })
    const request = route.request().postDataJSON()
    requests.push(request)
    const actions = await plan(request, route)
    if (actions)
      await route.fulfill({
        contentType: "application/x-ndjson",
        body: ndjson([{ type: "tool-plan", revision: request.revision, actions }]),
      })
  })
  await page.goto(new URL("?mode=" + mode, host.url).href, { waitUntil: "domcontentloaded" })
  await page.waitForFunction(() => localStorage.getItem("alpha") !== null)
  return requests
}
const rename = (request) => [{ tool: "edit_slides", op: "set_text", slideId: request.slides[1].id, title: "Revised 2" }]
function png() {
  const size = Buffer.alloc(13)
  size.writeUInt32BE(2)
  size.writeUInt32BE(2, 4)
  size[8] = 8
  size[9] = 0
  function chunk(name, data) {
    const type = Buffer.from(name)
    const bytes = Buffer.alloc(data.length + 12)
    bytes.writeUInt32BE(data.length)
    type.copy(bytes, 4)
    data.copy(bytes, 8)
    bytes.writeUInt32BE(crc32(Buffer.concat([type, data])), data.length + 8)
    return bytes
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", size),
    chunk("IDAT", deflateSync(Buffer.from([0, 100, 110, 0, 120, 140]))),
    chunk("IEND", Buffer.alloc(0)),
  ])
}
const image = png()
const photo = (page, name = "reference.png", buffer = image) =>
  page.getByLabel("Photo files").setInputFiles({ name, mimeType: "image/png", buffer })
const addTable = {
  tool: "add_table",
  draftId: "data",
  title: "Data table",
  headers: ["Category", "Value"],
  rows: [["A", "-2.5"]],
}
const addChart = {
  tool: "add_chart",
  draftId: "bars",
  title: "Bar chart",
  chartType: "bar",
  categories: ["A", "B"],
  series: [{ name: "Value", values: [-2.5, 0] }],
}
const addMap = { tool: "add_map", draftId: "map", title: "서울 지도", points: [{ placeId: "geonames-1835848" }] }
const line = { ...addChart, draftId: "line", title: "Line chart", chartType: "line" }

scenario("transaction", "one apply and undo preserves the entire committed deck", async (page) => {
  await open(page, rename)
  await send(page, "Rename slide 2 to Revised 2")
  await page.getByRole("button", { name: "Apply changes" }).waitFor()
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
  await page.getByRole("button", { name: "Discard preview" }).click()
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
  await send(page, "Rename slide 2 to Revised 2")
  await page.getByRole("button", { name: "Apply changes" }).click()
  assert.deepEqual(await titles(page), ["Original 1", "Revised 2"])
  await page.getByRole("button", { name: "Undo changes" }).click()
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
})

scenario("transaction", "stale previews cannot commit after switching projects", async (page) => {
  await open(page, rename)
  await send(page, "Rename slide 2 to Revised 2")
  await page.getByRole("button", { name: "Apply changes" }).waitFor()
  await page.getByRole("button", { name: "Switch project" }).click()
  await page.waitForFunction(() => localStorage.getItem("beta") !== null)
  assert.equal(await page.getByRole("button", { name: "Apply changes" }).count(), 0)
  assert.deepEqual(await titles(page, "beta"), ["Original 1", "Original 2"])
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
})

scenario("transaction", "an unsupported chart request is not written as a text draft", async (page) => {
  await open(page, () => [], "demo")
  await page.getByRole("complementary", { name: "Design chat" }).getByRole("button", { name: "New deck" }).click()
  await send(page, "Create a 2-slide presentation with a bar chart")
  await page
    .getByRole("log")
    .getByText(/requires a model with tool calling/i)
    .waitFor()
  assert.deepEqual(await titles(page), [])
  await page.getByRole("button", { name: "Create text only" }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("alpha")).deck.slides.length === 2)
})

scenario("content", "chat draws real table chart and catalogue point previews", async (page) => {
  await page.route("**/wms?*", (route) => route.fulfill({ contentType: "image/png", body: image }))
  await open(page, () => [addTable, addChart, line, addMap])
  await send(page, "Show A -2.5 and B 0 as chart, a table and 서울 on the map")
  await page.getByRole("button", { name: "Apply changes" }).waitFor()
  await page.locator(".stage [data-map-feature]").getByText("서울").waitFor()
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
  await page.getByRole("button", { name: "Apply changes" }).click()
  await page.getByRole("button", { name: "Slide 3: Data table" }).click()
  assert.equal(await page.locator(".stage td").last().textContent(), "-2.5")
  await page.getByRole("button", { name: "Slide 4: Bar chart" }).click()
  assert.equal(await page.locator('.stage [data-chart] [data-value="-2.5"]').count(), 1)
  assert.equal(await page.locator('.stage [data-chart] [data-value="0"]').count(), 1)
  await page.getByRole("button", { name: "Slide 5: Line chart" }).click()
  assert.equal(await page.locator(".stage [data-chart] polyline").count(), 1)
  assert.equal(await page.locator('.stage [data-chart] circle[data-value="-2.5"]').count(), 1)
})

scenario("photo", "attached photo survives reload and stays local", async (page) => {
  const requests = await open(page, (request) => [
    { tool: "place_photo", slideId: request.slides[0].id, photoId: request.photos[0].id },
  ])
  await photo(page, "bad.png", Buffer.from("text"))
  await page.getByText("Attach a valid PNG or JPEG photo.").waitFor()
  await photo(page)
  await page.getByRole("button", { name: "Remove reference.png" }).waitFor()
  await send(page, "Place the attached photo in slide 1")
  await page.getByRole("button", { name: "Apply changes" }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.alpha).deck.slides[0].photo?.assetId)
  const assetId = await page.evaluate(() => JSON.parse(localStorage.alpha).deck.slides[0].photo.assetId)
  assert.deepEqual(requests[0].photos, [{ id: assetId, name: "reference.png" }])
  assert.doesNotMatch(JSON.stringify(requests[0]), /data:image|iVBOR/)
  await page.reload()
  await page.locator('.stage img[alt="Attached photo"]').waitFor()
  await page.waitForFunction(() => document.querySelector('.stage img[alt="Attached photo"]')?.naturalWidth === 2)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.alpha).deck.slides[0].photo.assetId), assetId)
})

scenario("photo", "failed photo writes cannot commit other actions", async (page) => {
  await open(
    page,
    (request) => [
      ...rename(request),
      { tool: "place_photo", slideId: request.slides[0].id, photoId: request.photos[0].id },
    ],
    "broken-store",
  )
  await photo(page)
  await page.getByRole("button", { name: "Remove reference.png" }).waitFor()
  await send(page, "Rename slide 2 and place this photo in slide 1")
  const unchanged = await page.evaluate(() => JSON.parse(localStorage.alpha).deck)
  await page.getByRole("button", { name: "Apply changes" }).click()
  await page.getByRole("alert").getByText("Photo storage is full.").waitFor()
  await page.getByRole("button", { name: "Discard preview" }).click()
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.alpha).deck), unchanged)
  await page.getByRole("button", { name: "Switch project" }).click()
  assert.equal(await page.getByRole("button", { name: "Remove reference.png" }).count(), 0)
})

scenario("pptx", "mixed chat deck downloads with separate native objects", async (page) => {
  await page.route("**/wms?*", (route) => route.fulfill({ contentType: "image/png", body: image }))
  await open(page, (request) => [
    { tool: "place_photo", slideId: request.slides[0].id, photoId: request.photos[0].id },
    addTable,
    addChart,
    addMap,
    line,
    { tool: "prepare_pptx" },
  ])
  await photo(page)
  await page.getByRole("button", { name: "Remove reference.png" }).waitFor()
  await send(page, "Add my photo and the A -2.5 chart table and Seoul map, then export PPTX")
  await page.getByRole("button", { name: "Apply changes" }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download PPTX" }).click()
  const file = await download
  const zip = await JSZip.loadAsync(await readFile(await file.path()))
  const xml = (name) => zip.file(name).async("string")
  assert.match(await xml("ppt/slides/slide1.xml"), /<p:pic>/)
  assert.match(await xml("ppt/slides/slide3.xml"), /<a:tbl>/)
  assert.match(await xml("ppt/slides/slide3.xml"), /-2\.5/)
  assert.match(await xml("ppt/charts/chart1.xml"), /<c:v>-2\.5<\/c:v>/)
  assert.match(await xml("ppt/charts/chart1.xml"), /<c:v>0<\/c:v>/)
  const workbookPath = Object.keys(zip.files).find((name) => /^ppt\/embeddings\/.+\.xlsx$/.test(name))
  assert.ok(workbookPath)
  const workbook = await JSZip.loadAsync(await zip.file(workbookPath).async("uint8array"))
  const sheet = await workbook.file("xl/worksheets/sheet1.xml").async("string")
  assert.match(sheet, /<v>-2\.5<\/v>/)
  assert.match(await xml("ppt/charts/chart2.xml"), /<c:lineChart>/)
  assert.match(await xml("ppt/slides/slide5.xml"), /name="place-1"/)
  assert.match(await xml("ppt/slides/slide5.xml"), /name="place-1:label"/)
  assert.doesNotMatch(await xml("ppt/slides/_rels/slide5.xml.rels"), /TargetMode="External"/)
})

scenario("pptx", "missing assets never download a partial deck", async (page) => {
  await page.route("**/wms?*", (route) =>
    route.fulfill({ contentType: "text/xml", body: "<ServiceException>Unavailable</ServiceException>" }),
  )
  await open(page, () => [addMap, { tool: "prepare_pptx" }])
  await send(page, "Show Seoul on a map and export PPTX")
  await page.getByRole("button", { name: "Apply changes" }).click()
  const downloads = []
  page.on("download", (file) => downloads.push(file))
  await page.getByText(/Slide 3.*Map background could not be loaded/).waitFor()
  assert.equal(await page.getByRole("button", { name: "Download PPTX" }).count(), 0)
  assert.equal(downloads.length, 0)
})
scenario("transaction", "replacement requires confirmation and blocks export while pending", async (page) => {
  await open(page, (request) => [
    {
      tool: "add_table",
      targetId: request.slides[0].id,
      title: "New table",
      headers: ["Name"],
      rows: [["A"]],
      replaceContent: true,
    },
  ])
  await send(page, "Add a table on slide 1")
  await page.getByRole("button", { name: "Apply changes" }).waitFor()
  assert.equal(await page.getByRole("button", { name: "Export PPTX" }).isDisabled(), true)
  assert.match(await page.getByLabel("Edit preview").textContent(), /Replace content on slide 1/)
  page.once("dialog", (dialog) => dialog.dismiss())
  await page.getByRole("button", { name: "Apply changes" }).click()
  assert.deepEqual(await titles(page), ["Original 1", "Original 2"])
  page.once("dialog", (dialog) => dialog.accept())
  await page.getByRole("button", { name: "Apply changes" }).click()
  assert.deepEqual(await titles(page), ["New table", "Original 2"])
})

scenario("transaction", "clarification context reaches text design", async (page) => {
  let count = 0
  await open(page, (request, route) => {
    if (route.request().url().endsWith("/design"))
      return route.fulfill({ contentType: "application/x-ndjson", body: ndjson([]) })
    count += 1
    const event = count === 1 ? { type: "clarify", question: "Who is the audience?" } : { type: "text-design" }
    return route.fulfill({ contentType: "application/x-ndjson", body: ndjson([event]) })
  })
  await send(page, "Create an overview of solar energy")
  await page.getByText("Who is the audience?").first().waitFor()
  const [design] = await Promise.all([
    page.waitForRequest((request) => request.url().endsWith("/design")),
    send(page, "High school students"),
  ])
  assert.equal(
    design.postDataJSON().prompt,
    "Create an overview of solar energy\nWho is the audience?\nHigh school students",
  )
})
