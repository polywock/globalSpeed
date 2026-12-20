// End-to-end scenarios in real Chromium. Needs a dev build first: `npm run dev`, then `npm run test:e2e`.
// Set HEADED=1 to watch the browser.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, test } from "node:test"
import { launch, mediaProp, playingFrame, serveAs, sleep, startServer, waitFor } from "./harness.mjs"

let ext
let server

before(async () => {
	server = await startServer()
	ext = await launch()
	// New installs only allow shortcuts on listed sites; allow them everywhere for the fixtures.
	await ext.setStorage({ "g:keybindsUrlCondition": null })
})

after(async () => {
	await ext?.close()
	await server?.close()
})

beforeEach(async () => {
	await ext.setStorage({ "g:speed": 1, "g:rules": [] })
})

afterEach(async () => {
	for (const page of ext.context.pages()) await page.close()
})

/** Opens a fixture and waits for its media to play, giving the content script a moment to settle. */
async function open(path) {
	const page = await ext.context.newPage()
	await page.goto(server.origin + path)
	const frame = await playingFrame(page)
	await sleep(300)
	return { page, frame }
}

/** Presses a key and waits for the media's `prop` to reach `value`. */
async function pressUntil(page, frame, key, prop, value) {
	await page.keyboard.press(key)
	await waitFor(async () => Math.abs((await mediaProp(frame, prop)) - value) < 1e-6, { message: `${prop} = ${value} after ${key}` })
}

/** Fails with the offending writes, including where they came from. */
function assertNoNoopWrites(writes) {
	const noops = writes.filter((w) => w.noop.length)
	assert.equal(noops.length, 0, `no-op storage writes:\n${noops.map((w) => `${w.noop.join(", ")}\n${w.stack}`).join("\n\n")}`)
}

test("a page shortcut changes the speed of a video", async () => {
	const { page, frame } = await open("/video.html")
	await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)
	await pressUntil(page, frame, "KeyS", "playbackRate", 1)
})

test("a shortcut pressed in the page reaches a video inside an iframe", async () => {
	const { page, frame } = await open("/iframe.html")
	assert.notEqual(frame, page.mainFrame())
	await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)
})

test("a shortcut pressed inside an iframe follows the allowlist of the top page's URL", async () => {
	// Only the top page's path matches, so the iframe has to know the top frame's URL to allow it.
	const allowTop = {
		block: false,
		blockParts: [],
		allowParts: [{ id: "p", type: "CONTAINS", valueContains: "/iframe.html", valueStartsWith: "", valueRegex: "" }],
	}
	await ext.setStorage({ "g:keybindsUrlCondition": allowTop })
	try {
		const { page, frame } = await open("/iframe.html")
		await frame.locator("body").click()
		await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)
	} finally {
		await ext.setStorage({ "g:keybindsUrlCondition": null })
	}
})

test("a shortcut reaches a video inside a closed shadow root", async () => {
	const { page, frame } = await open("/shadow.html")
	await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)
})

test("shortcuts keep working, and the speed carries over, after the service worker is stopped", async () => {
	const { page, frame } = await open("/video.html")
	await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)
	await ext.stopWorker()
	// The key press wakes a fresh worker, which has to restore state from storage.
	await pressUntil(page, frame, "KeyD", "playbackRate", 1.2)
})

test("a volume shortcut changes the volume without no-op storage writes", async () => {
	const { "g:pageKeybinds": keybinds } = await ext.storage(["g:pageKeybinds"])
	const volumeDown = { id: "e2e-volume", command: "volume", enabled: true, greedy: true, adjustMode: 2, valueNumber: -0.1, key: "KeyV" }
	await ext.setStorage({ "g:pageKeybinds": [...keybinds, volumeDown] })
	try {
		const { page, frame } = await open("/video.html")
		await ext.recordWrites()
		await pressUntil(page, frame, "KeyV", "volume", 0.9)
		await sleep(300)
		assertNoNoopWrites(await ext.writes())
	} finally {
		await ext.setStorage({ "g:pageKeybinds": keybinds })
	}
})

test("an enabled URL rule applies, and client-side navigation causes no no-op storage writes", async () => {
	const rule = {
		id: "e2e-rule",
		enabled: true,
		type: "SPEED",
		overrideSpeed: 1.5,
		condition: {
			block: false,
			blockParts: [],
			allowParts: [{ id: "p", type: "CONTAINS", valueContains: "127.0.0.1", valueStartsWith: "", valueRegex: "" }],
		},
	}
	await ext.setStorage({ "g:rules": [rule] })
	const { page, frame } = await open("/spa/one")
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.5, { message: "rule speed 1.5" })

	await ext.recordWrites()
	for (const path of ["/spa/two", "/spa/three", "/spa/four"]) {
		await page.evaluate((path) => window.navigateTo(path), path)
		await sleep(200)
	}
	await sleep(500)
	assert.equal(await mediaProp(frame, "playbackRate"), 1.5)
	assertNoNoopWrites(await ext.writes())
})

test("on YouTube, caption sync doesn't re-run while nothing changes", async () => {
	await ext.setStorage({ "g:speed": 1.5 })
	const page = await ext.context.newPage()
	await serveAs(page, "https://www.youtube.com", server)
	await page.goto("https://www.youtube.com/youtube.html")
	const frame = await playingFrame(page)
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.5, { message: "speed 1.5" })
	await sleep(500)

	const before = await page.evaluate(() => window.ytPlayerReads)
	await sleep(3000)
	const syncs = (await page.evaluate(() => window.ytPlayerReads)) - before
	assert.equal(syncs, 0, `caption sync ran ${syncs} times in 3 idle seconds`)
})

test("with Website or extension, a speed picked from the site's own menu, slider or shortcut is kept", async () => {
	await ext.setStorage({ "g:allowSiteSpeed": true })
	try {
		const { page, frame } = await open("/site-speed.html")
		// Rate changes right after the media loads are taken as the site's reset, so wait that out.
		await sleep(2000)
		await page.click("#speed")
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 1.5, { message: "speed saved as 1.5" })
		await sleep(1500)
		assert.equal(await mediaProp(frame, "playbackRate"), 1.5)
		// A click near the slider's right end picks 2x.
		const box = await page.locator("#slider").boundingBox()
		await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2)
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 2, { message: "speed saved as 2" })
		// Each gesture below must count on its own, so let the previous one age out of the window first.
		await sleep(300)
		// A control that acts on press changes the rate before the click arrives.
		const press = await page.locator("#speed-press").boundingBox()
		await page.mouse.move(press.x + press.width / 2, press.y + press.height / 2)
		await page.mouse.down()
		await sleep(300)
		await page.mouse.up()
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 0.75, { message: "speed saved as 0.75" })
		// The site's own keyboard shortcut.
		await sleep(300)
		await page.keyboard.press("Shift+Period")
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 1.75, { message: "speed saved as 1.75" })
		await sleep(1500)
		assert.equal(await mediaProp(frame, "playbackRate"), 1.75)
	} finally {
		await ext.setStorage({ "g:allowSiteSpeed": null })
	}
})

test("with Website or extension, a rate change without a user gesture is reverted", async () => {
	await ext.setStorage({ "g:allowSiteSpeed": true })
	try {
		const { page, frame } = await open("/site-speed.html")
		await page.evaluate(() => window.siteSetsRate(2))
		await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1, { message: "reverted to 1 after a site reset" })
		assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1)
	} finally {
		await ext.setStorage({ "g:allowSiteSpeed": null })
	}
})

test("with Website or extension, the site's saved speed applied as a new video loads is reverted", async () => {
	await ext.setStorage({ "g:allowSiteSpeed": true })
	try {
		const { page, frame } = await open("/site-speed.html")
		await page.click("#next")
		await waitFor(async () => (await mediaProp(frame, "currentSrc")).endsWith("?next"), { message: "next video loaded" })
		await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1, { message: "reverted to 1" })
		assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1)
	} finally {
		await ext.setStorage({ "g:allowSiteSpeed": null })
	}
})

test("with Extension only, the site's own speed menu is overridden", async () => {
	const { page, frame } = await open("/site-speed.html")
	await page.click("#speed")
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1, { message: "reverted to 1" })
	assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1)
})

test("in Ghost mode, the page sees 1x while the media plays at the extension's speed", async () => {
	await ext.setStorage({ "g:ghostMode": true, "g:speed": 1.5 })
	try {
		const { frame } = await open("/video.html")
		await sleep(500)
		assert.equal(await mediaProp(frame, "playbackRate"), 1)
		// The page's reading is faked, so measure how fast the media actually advances.
		const advance = await frame.evaluate(async () => {
			const media = window.getMedia()
			const start = media.currentTime
			await new Promise((ok) => setTimeout(ok, 1000))
			return media.currentTime - start
		})
		assert.ok(advance > 1.3, `media advanced ${advance}s in 1s`)
	} finally {
		await ext.setStorage({ "g:ghostMode": null })
	}
})

/**
 * Plays, pauses and sets the rate of `count` players in shadow roots, then removes them, like a feed being
 * scrolled. Returns how many media elements are still alive after garbage collection.
 */
async function liveMediaAfterDiscarding(page, count) {
	await page.evaluate(async (count) => {
		for (let i = 0; i < count; i++) {
			const host = document.createElement("div")
			const media = document.createElement("video")
			media.muted = true
			media.src = "/tone.wav"
			host.attachShadow({ mode: "open" }).appendChild(media)
			document.body.appendChild(host)
			await media.play().catch(() => {})
			media.playbackRate = 1.25
			media.pause()
			host.remove()
		}
	}, count)
	const cdp = await page.context().newCDPSession(page)
	try {
		for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage")
		const { result: proto } = await cdp.send("Runtime.evaluate", { expression: "HTMLMediaElement.prototype" })
		const { objects } = await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto.objectId })
		const { result } = await cdp.send("Runtime.callFunctionOn", {
			objectId: objects.objectId,
			functionDeclaration: "function () { return this.length }",
			returnByValue: true,
		})
		return result.value
	} finally {
		await cdp.detach()
	}
}

test("media the page discards is garbage collected, in and out of Ghost mode", async () => {
	for (const ghost of [false, true]) {
		await ext.setStorage({ "g:ghostMode": ghost || null })
		try {
			const { page } = await open("/video.html")
			// The fixture's own video stays, and with it maybe a straggler; never the discarded players.
			const live = await liveMediaAfterDiscarding(page, 40)
			assert.ok(live <= 3, `${live} media elements alive after discarding 40 (ghost: ${ghost})`)
			await page.close()
		} finally {
			await ext.setStorage({ "g:ghostMode": null })
		}
	}
})

test("in Ghost mode with Website or extension, a speed picked from the site's menu applies while staying hidden", async () => {
	await ext.setStorage({ "g:ghostMode": true, "g:allowSiteSpeed": true })
	try {
		const { page, frame } = await open("/site-speed.html")
		// Rate changes right after the media loads are taken as the site's reset, so wait that out.
		await sleep(2000)
		await page.click("#speed")
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 1.5, { message: "speed saved as 1.5" })
		// The page reads back its own choice, while the media really plays at it.
		assert.equal(await mediaProp(frame, "playbackRate"), 1.5)
		const advance = await frame.evaluate(async () => {
			const media = window.getMedia()
			const start = media.currentTime
			await new Promise((ok) => setTimeout(ok, 1000))
			return media.currentTime - start
		})
		assert.ok(advance > 1.3, `media advanced ${advance}s in 1s`)
	} finally {
		await ext.setStorage({ "g:ghostMode": null, "g:allowSiteSpeed": null })
	}
})

test("a shortcut pressed in a Document PiP window applies to the pinned page that opened it", async () => {
	const { page, frame } = await open("/dip.html")
	const tabId = await ext.tabId(page)
	// Shortcuts only allowed on the fixture's site, so the PiP window (about:blank) must use its opener's URL.
	const allowFixture = { id: "e2e", type: "STARTS_WITH", valueStartsWith: server.origin, valueContains: "", valueRegex: "" }
	const pinOn = { id: "e2e-pin", command: "pin", enabled: true, greedy: true, valueState: "on" }
	await ext.setStorage({ "g:keybindsUrlCondition": { allowParts: [allowFixture], blockParts: [] }, "g:menuKeybinds": [pinOn] })
	try {
		await ext.menuClick("e2e-pin", page)
		await waitFor(async () => (await ext.storage([`t:${tabId}:isPinned`]))[`t:${tabId}:isPinned`], { message: "tab pinned" })

		const opened = ext.context.waitForEvent("page")
		await page.click("#pip")
		const pip = await opened
		await waitFor(() => pip.evaluate(() => !!document.querySelector("video")), { message: "video moved into PiP" })
		await sleep(300)
		// The PiP window is its own tab to the browser; the speed must still go to the pinned page's tab.
		await pip.keyboard.press("KeyD")
		await waitFor(async () => (await ext.storage([`t:${tabId}:speed`]))[`t:${tabId}:speed`] === 1.1, { message: "pinned speed 1.1" })
		await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.1, { message: "playbackRate = 1.1" })
		assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1)

		// A browser-level shortcut while the PiP window is focused, which Chrome reports as the active tab.
		const speedUp = { id: "e2e-browser", command: "speed", enabled: true, greedy: true, adjustMode: 2, valueNumber: 0.25, globalKey: "commandB" }
		await ext.setStorage({ "g:browserKeybinds": [speedUp] })
		await ext.evaluate(async (opener) => {
			const pipTab = (await chrome.tabs.query({})).find((t) => t.openerTabId === opener && !t.url)
			await globalThis.gsTest.handleCommand("commandB", pipTab)
		}, tabId)
		await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.35, { message: "playbackRate = 1.35" })
		assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1)
	} finally {
		await ext.setStorage({ "g:keybindsUrlCondition": null, "g:menuKeybinds": null, "g:browserKeybinds": null })
	}
})

test("a pinned tab keeps its pin and speed after Chrome discards it and it's opened again", async () => {
	await ext.setStorage({ "g:pinByDefault": true })
	try {
		const { page, frame } = await open("/video.html")
		const tabId = await ext.tabId(page)
		await waitFor(async () => (await ext.storage([`t:${tabId}:isPinned`]))[`t:${tabId}:isPinned`], { message: "tab pinned" })
		await pressUntil(page, frame, "KeyD", "playbackRate", 1.1)

		// Chrome only discards background tabs, as it does to save memory. The tab comes back under a new id.
		const other = await ext.context.newPage()
		await other.bringToFront()
		const newId = await ext.evaluate(async (id) => (await chrome.tabs.discard(id)).id, tabId)
		const reloaded = ext.context.waitForEvent("page")
		await ext.evaluate((id) => chrome.tabs.update(id, { active: true }), newId)

		// The pin and the tab's own speed move to the new id, and nothing is left under the old one.
		const keys = [`t:${newId}:isPinned`, `t:${newId}:speed`, `t:${tabId}:isPinned`, `t:${tabId}:speed`]
		await waitFor(
			async () => {
				assert.deepEqual(await ext.storage(keys), { [`t:${newId}:isPinned`]: true, [`t:${newId}:speed`]: 1.1 })
				return true
			},
			{ message: "pin and speed under the new id" },
		)
		// The badge the reporter watched: blue for a pinned tab, red for an unpinned one.
		const badge = () =>
			ext.evaluate(async (tabId) => [await chrome.action.getBadgeText({ tabId }), await chrome.action.getBadgeBackgroundColor({ tabId })], newId)
		await waitFor(
			async () => {
				assert.deepEqual(await badge(), ["1.10", [68, 68, 170, 255]])
				return true
			},
			{ message: "blue pinned badge" },
		)
		const reloadedFrame = await playingFrame(await reloaded)
		await waitFor(async () => (await mediaProp(reloadedFrame, "playbackRate")) === 1.1, { message: "reloaded page at 1.1" })
	} finally {
		await ext.setStorage({ "g:pinByDefault": null })
	}
})

/** Turns on the circle widget and opens the two-video fixture, with the lower video playing. */
async function openCircle(circleInit = {}) {
	await ext.setStorage({ "g:circleWidget": true, "g:circleInit": circleInit })
	const { page, frame } = await open("/circle.html")
	// The widget sits at its default spot: 20% from the left, halfway down.
	const { width, height } = page.viewportSize()
	const circle = { x: width * 0.2, y: height * 0.5 }
	const video = (name, prop) => page.evaluate(([name, prop]) => window.videos[name][prop], [name, prop])
	const play = (name) => page.evaluate((name) => window.videos[name].play(), name)
	await sleep(300)
	return { page, frame, circle, video, play }
}

async function withCircle(circleInit, fn) {
	try {
		await fn(await openCircle(circleInit))
	} finally {
		await ext.setStorage({ "g:circleWidget": null, "g:circleInit": null })
	}
}

test("circle widget: a video paused with the widget stays its target, so the widget resumes it", async () => {
	await withCircle({ mainAction: "PAUSE" }, async ({ page, circle, video, play }) => {
		// Both play; the upper one started last, so the widget controls it.
		await play("upper")
		await waitFor(async () => (await video("upper", "currentTime")) > 0, { message: "upper playing" })
		await sleep(200)
		await page.mouse.click(circle.x, circle.y)
		await waitFor(() => video("upper", "paused"), { message: "upper paused by the widget" })
		await sleep(200)
		await page.mouse.click(circle.x, circle.y)
		await waitFor(async () => !(await video("upper", "paused")), { message: "upper resumed by the widget" })
		assert.equal(await video("lower", "paused"), false, "the other video was never touched")
	})
})

test("circle widget: dragging up raises the speed and dragging right seeks forward", async () => {
	await withCircle({}, async ({ page, circle, video }) => {
		// A short drag (past 50px) steps the speed by 0.1.
		await page.mouse.move(circle.x, circle.y)
		await page.mouse.down()
		await page.mouse.move(circle.x, circle.y - 80)
		await sleep(100)
		await page.mouse.up()
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 1.1, { message: "speed 1.1" })

		// A long drag (past 115px) seeks 30 seconds.
		const before = await video("lower", "currentTime")
		await page.mouse.move(circle.x, circle.y)
		await page.mouse.down()
		await page.mouse.move(circle.x + 150, circle.y)
		await sleep(100)
		await page.mouse.up()
		await waitFor(async () => (await video("lower", "currentTime")) - before > 25, { message: "seeked about 30s forward" })
		assert.equal(await video("upper", "currentTime"), 0, "only the target video moves")
	})
})

test("circle widget: a click toggles between the widget's speed and the previous one", async () => {
	await withCircle({ mainActionSpeed: 2.5 }, async ({ page, circle }) => {
		await page.mouse.click(circle.x, circle.y)
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 2.5, { message: "speed 2.5" })
		await sleep(200)
		await page.mouse.click(circle.x, circle.y)
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 1, { message: "back to 1" })
	})
})

test("circle widget: dragging with the right button moves it, and the spot is saved", async () => {
	await withCircle({}, async ({ page, circle, video }) => {
		const { width, height } = page.viewportSize()
		await page.mouse.move(circle.x, circle.y)
		await page.mouse.down({ button: "right" })
		await page.mouse.move(width * 0.5, height * 0.3, { steps: 5 })
		await page.mouse.up({ button: "right" })
		// The new spot is saved two seconds after the move.
		const saved = await waitFor(async () => (await ext.storage(["g:circleInit"]))["g:circleInit"]?.circleInitial, {
			timeout: 5000,
			message: "position saved",
		})
		assert.ok(Math.abs(saved.x - 50) < 2 && Math.abs(saved.y - 30) < 2, `saved at ${JSON.stringify(saved)}`)
		assert.equal(await video("lower", "paused"), false, "positioning must not trigger the main action")
	})
})

test("media info shows the real time remaining at the current speed", async () => {
	// The circle fixture's playing video is a minute long, long enough to compare the times.
	const { page, frame } = await open("/circle.html")
	const tabId = await ext.tabId(page)
	// What the popup's media view and the media info shortcut show for the page's video.
	const info = () =>
		ext.evaluate(async (tabId) => {
			const scopes = Object.values(await chrome.storage.session.get()).filter((s) => s?.tabInfo?.tabId === tabId && s.media?.length)
			const media = scopes.flatMap((s) => s.media).find((m) => !m.paused)
			const probe = await chrome.tabs.sendMessage(tabId, { type: "MEDIA_PROBE", key: media.key, formatted: true }, { frameId: 0 })
			return probe.formatted
		}, tabId)
	const seconds = (time) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0)

	const atNormal = await info()
	assert.match(atNormal, /^Remaining: [\d:]+$/m, `at 1x, just the time left:\n${atNormal}`)

	await ext.setStorage({ "g:speed": 2 })
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 2, { message: "playbackRate = 2" })
	const atDouble = await info()
	const [, normal, adjusted] = /^Remaining: ([\d:]+) → ([\d:]+)$/m.exec(atDouble) ?? []
	assert.ok(normal, `at 2x, the time left and the real time left:\n${atDouble}`)
	assert.ok(Math.abs(seconds(adjusted) - seconds(normal) / 2) <= 1, `${adjusted} is half of ${normal}`)
})

test("a browser-level shortcut (chrome.commands) changes the speed", async () => {
	const { page, frame } = await open("/video.html")
	const speedUp = { id: "e2e-browser", command: "speed", enabled: true, greedy: true, adjustMode: 2, valueNumber: 0.25, globalKey: "commandB" }
	await ext.setStorage({ "g:browserKeybinds": [speedUp] })
	await ext.command("commandB", page)
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.25, { message: "speed 1.25" })
})

test("a context menu item changes the speed", async () => {
	const { page, frame } = await open("/video.html")
	const setTwo = { id: "e2e-menu", command: "speed", enabled: true, greedy: true, adjustMode: 1, valueNumber: 2 }
	await ext.setStorage({ "g:menuKeybinds": [setTwo] })
	await ext.menuClick("e2e-menu", page)
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 2, { message: "speed 2" })
})

test("settings survive a browser restart, and per-session keys are cleared", async () => {
	await ext.setStorage({ "g:speed": 1.7, "s:e2e": 1, "t:999:speed": 2, "r:999:speed": 3 })
	await ext.restart()
	const stored = await waitFor(
		async () => {
			const st = await ext.storage(["g:speed", "s:e2e", "t:999:speed", "r:999:speed"])
			return st["s:e2e"] == null && st
		},
		{ message: "session keys cleared" },
	)
	assert.equal(stored["t:999:speed"] ?? null, null)
	assert.equal(stored["r:999:speed"] ?? null, null)
	const { frame } = await open("/video.html")
	await waitFor(async () => (await mediaProp(frame, "playbackRate")) === 1.7, { message: "restored speed 1.7" })
})

test("settings saved by an older version are migrated when the extension loads", async () => {
	// Version 15 kept EQ and delay inside audioFx, and pan in its own key.
	await ext.setStorage({
		"g:version": 15,
		"g:audioPan": -0.5,
		"g:audioFx": { pitch: 0, volume: 1, delay: 0.5, delayMerge: true, eq: { enabled: true, factor: 1, values: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
	})
	await ext.restart()
	const stored = await waitFor(
		async () => {
			const st = await ext.storage(["g:version", "g:audioFx", "g:audioPan"])
			return st["g:version"] === 16 && st
		},
		{ message: "migration to version 16" },
	)
	const effects = stored["g:audioFx"].effects
	assert.deepEqual(
		effects.map((e) => e.type),
		["eq", "delay", "pan"],
	)
	assert.deepEqual(effects[0].eq.values.slice(0, 2), [3, 0])
	assert.equal(effects[1].delay, 0.5)
	assert.equal(effects[1].delayMerge, true)
	assert.equal(effects[2].pan, -0.5)
	assert.equal(stored["g:audioPan"] ?? null, null)
	assert.equal(stored["g:audioFx"].delay, undefined)
})

test("importing settings refuses files it can't use and keeps the current settings", async () => {
	const page = await ext.openPage("options.html")
	const dialogs = []
	page.on("dialog", (dialog) => {
		dialogs.push(dialog.message())
		dialog.accept()
	})
	const importFile = async (text) => {
		const chooser = page.waitForEvent("filechooser")
		await page.getByRole("button", { name: "Import", exact: true }).click()
		await (await chooser).setFiles({ name: "export.json", mimeType: "application/json", buffer: Buffer.from(text) })
	}
	try {
		await ext.setStorage({ "g:speed": 1.7 })
		// What Export writes: every global setting, without the "g:" prefix.
		const stored = Object.entries(await ext.storage()).filter(([k]) => k.startsWith("g:"))
		const exported = Object.fromEntries(stored.map(([k, v]) => [k.slice(2), v]))

		// Migrating a newer export would give the defaults, so it must be refused before anything is saved.
		await importFile(JSON.stringify({ ...exported, version: exported.version + 1, speed: 3 }))
		await waitFor(() => dialogs.length === 1, { message: "newer version alert" })
		assert.match(dialogs[0], /newer version/)
		await importFile("not json")
		await waitFor(() => dialogs.length === 2, { message: "invalid file alert" })
		assert.match(dialogs[1], /isn't a Global Speed export/)
		await sleep(300)
		assert.equal((await ext.storage(["g:speed"]))["g:speed"], 1.7)

		// A file from this version imports after the confirmation.
		await importFile(JSON.stringify({ ...exported, speed: 2.2 }))
		await waitFor(async () => (await ext.storage(["g:speed"]))["g:speed"] === 2.2, { message: "imported speed 2.2" })
		assert.equal(dialogs.length, 3)
	} finally {
		// The import replaced every global setting; allow shortcuts everywhere again for the other tests.
		await ext.setStorage({ "g:keybindsUrlCondition": null })
	}
})
