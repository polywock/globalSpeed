import assert from "node:assert/strict"
import test from "node:test"
import { launch } from "./harness.mjs"

test("the audio cards, filter presets and compact controls are available", async () => {
	const ext = await launch()
	try {
		await ext.setStorage({ "g:language": "en" })
		const p = await ext.openPage("popup.html")
		p.setDefaultTimeout(5000)
		await p.getByRole("button", { name: "Audio effects", exact: true }).click()
		const menu = p.getByRole("combobox", { name: "Other effects" })
		await menu.waitFor()
		assert.deepEqual(await menu.locator("option").allTextContents(), [
			"Equalizer",
			"Voice changer",
			"Volume leveler",
			"Reverb",
			"Lo-fi",
			"Stereo",
			"Delay",
			"Reverse audio",
		])
		assert.equal(await p.getByText("HD", { exact: true }).count(), 0)
		const add = async (type) => {
			await menu.selectOption(type)
			await p.getByRole("button", { name: "Create", exact: true }).click()
		}
		await add("leveler")
		await p.getByRole("slider", { name: "Strength" }).waitFor()
		await add("lofi")
		await p.getByRole("button", { name: "Radio", exact: true }).click()
		await p.locator("button[aria-pressed=true]", { hasText: "Radio" }).waitFor()
		await add("pan")
		await p.getByRole("slider", { name: "Width" }).waitFor()
		await add("eq")
		const presets = p.locator("select").filter({ has: p.locator('option[value="filter:hum50"]') })
		await presets.selectOption("filter:hum50")
		await presets.selectOption("filter:bassBoost")
		await add("reverb")
		await p.getByRole("button", { name: "Cathedral", exact: true }).click()
		await p.locator("button[aria-pressed=true]", { hasText: "Cathedral" }).waitFor()
	} finally {
		await ext.close()
	}
})

test("the audio header replaces the main controls with Mono and Split and keeps Reset beside Capture", async () => {
	const ext = await launch()
	try {
		await ext.setStorage({ "g:language": "en" })
		const p = await ext.openPage("popup.html")
		p.setDefaultTimeout(5000)
		await p.setViewportSize({ width: 300, height: 480 })
		const button = (name) => p.getByRole("button", { name, exact: true })
		const mono = button("Mono")
		const split = button("Split")
		const globalButtons = [button("Show more"), p.getByRole("button", { name: /Pinned tabs/ }), button("Turn off")]
		for (const control of globalButtons) await control.waitFor()
		await button("Audio effects").click()
		await mono.waitFor()
		for (const control of globalButtons) assert.equal(await control.count(), 0)
		const sameRow = async (a, b) => {
			const left = await a.boundingBox(),
				right = await b.boundingBox()
			assert.ok(left.x + left.width <= right.x && left.y < right.y + right.height && right.y < left.y + left.height)
		}
		await sameRow(mono, split)
		await sameRow(split, button("Back"))
		await sameRow(button("Capture audio"), button("Reset everything"))
		assert.equal(await p.getByRole("tab", { name: "Right" }).count(), 0)
		await mono.click()
		await p.getByRole("button", { name: "Mono", pressed: true }).waitFor()
		await split.press("Enter")
		await p.getByRole("tab", { name: "Right" }).click()
		assert.equal(await mono.getAttribute("aria-pressed"), "true")
		assert.equal(await split.getAttribute("aria-pressed"), "true")
		await split.click()
		await p.getByRole("tab", { name: "Right" }).waitFor({ state: "detached" })
		await split.click()
		await p.getByRole("tab", { name: "Left", selected: true }).waitFor()
		await button("Reset everything").click()
		for (const name of ["Mono", "Split"]) await p.getByRole("button", { name, pressed: false }).waitFor()
		await button("Back").click()
		for (const control of globalButtons) await control.waitFor()
		assert.equal(await mono.count(), 0)
		assert.equal(await split.count(), 0)
	} finally {
		await ext.close()
	}
})

test("Reverse is a single removable card shared across split channels and stays last", async () => {
	const ext = await launch()
	try {
		await ext.setStorage({ "g:language": "en" })
		const p = await ext.openPage("popup.html")
		p.setDefaultTimeout(5000)
		const button = (name) => p.getByRole("button", { name, exact: true })
		await button("Audio effects").click()
		const menu = p.getByRole("combobox", { name: "Other effects" })
		const card = p.getByRole("group", { name: "Reverse audio" })
		const create = async (type) => {
			await menu.selectOption(type)
			await button("Create").click()
		}
		await menu.waitFor()
		assert.equal(await button("Hold to reverse").count(), 0)
		await create("reverse")
		await card.waitFor()
		assert.equal(await card.getByRole("button").count(), 2)
		assert.equal(await card.getByRole("slider").count(), 0)
		assert.equal(await menu.locator('option[value="reverse"]').count(), 0)
		assert.ok(await button("Capture audio").isVisible())
		await p.reload()
		await button("Audio effects").click()
		await card.waitFor()
		await button("Split").click()
		await p.getByRole("tab", { name: "Right" }).click()
		await button("Hold to reverse").waitFor()
		assert.equal(await menu.locator('option[value="reverse"]').count(), 0)
		await create("leveler")
		const slider = p.getByRole("slider", { name: "Strength" })
		await slider.waitFor()
		assert.ok((await slider.boundingBox()).y < (await card.boundingBox()).y)
		await card.getByRole("button", { name: "Delete" }).click()
		await card.waitFor({ state: "detached" })
		await p.getByRole("tab", { name: "Left" }).click()
		await create("reverse")
		await card.waitFor()
		await button("Reset everything").click()
		await card.waitFor({ state: "detached" })
	} finally {
		await ext.close()
	}
})

test("holding Reverse records, releasing plays, and deleting mid-playback allows another take", async () => {
	const ext = await launch()
	try {
		await ext.setStorage({ "g:language": "en" })
		const p = await ext.openPage("popup.html")
		p.setDefaultTimeout(5000)
		const button = (name) => p.getByRole("button", { name, exact: true })
		await button("Audio effects").click()
		const add = async () => {
			await p.getByRole("combobox", { name: "Other effects" }).selectOption("reverse")
			await button("Create").click()
			await button("Hold to reverse").waitFor()
		}
		await add()
		// Supply a silent stream in a test page instead of requesting access to a real tab.
		const audio = await ext.openPage("offscreen.html")
		await audio.evaluate(() => {
			const ctx = new AudioContext()
			const dest = ctx.createMediaStreamDestination()
			const source = ctx.createConstantSource()
			source.offset.value = 0
			source.connect(dest)
			source.start()
			navigator.mediaDevices.getUserMedia = async () => dest.stream
		})
		await p.bringToFront()
		await p.evaluate(() => {
			chrome.runtime.getContexts = async () => [{}]
			chrome.tabCapture.getMediaStreamId = () =>
				new Promise((resolve) => {
					window.grantCapture = () => resolve("synthetic")
				})
		})
		// Releasing before capture starts must not start recording after the grant.
		await button("Hold to reverse").click()
		await p.waitForFunction(() => !!window.grantCapture)
		await p.evaluate(() => window.grantCapture())
		await button("Release audio").waitFor()
		await button("Hold to reverse").waitFor()
		const take = async () => {
			await button("Hold to reverse").hover()
			await p.mouse.down()
			await button("Recording").waitFor()
			await p.mouse.move(0, 0)
			await p.waitForTimeout(500)
			await p.mouse.up()
			await button("Playing").waitFor()
		}
		await take()
		await p.getByRole("group", { name: "Reverse audio" }).getByRole("button", { name: "Delete" }).click()
		await add()
		await take()
		await button("Hold to reverse").waitFor()
	} finally {
		await ext.close()
	}
})

test("pitch worklet starts promptly, follows both directions, preserves stereo and flushes silence", async () => {
	const ext = await launch()
	try {
		const p = await ext.openPage("offscreen.html")
		const results = await p.evaluate(async () => {
			const results = []
			for (const rate of [44100, 48000]) {
				const ctx = new OfflineAudioContext(2, rate * 3, rate)
				await ctx.audioWorklet.addModule("sound-touch-processor.js")
				const node = new AudioWorkletNode(ctx, "sound-touch-processor", { outputChannelCount: [2], parameterData: { semitone: 6 } })
				node.parameters.get("semitone").setValueAtTime(-6, 1)
				const buffer = ctx.createBuffer(2, 2 * rate, rate)
				for (let i = 0; i < 2 * rate; i++) {
					const x = 0.3 * Math.cos((2 * Math.PI * 220 * i) / rate)
					buffer.getChannelData(0)[i] = x
					buffer.getChannelData(1)[i] = -x
				}
				const src = ctx.createBufferSource()
				src.buffer = buffer
				src.connect(node).connect(ctx.destination)
				src.start()
				const out = await ctx.startRendering()
				const l = out.getChannelData(0),
					r = out.getChannelData(1)
				function pitch(start) {
					let count = 0
					for (let i = start; i < start + rate / 2; i++) if (l[i - 1] < 0 && l[i] >= 0) count++
					return count * 2
				}
				results.push({
					delay: (1000 * l.findIndex((x) => Math.abs(x) > 1e-4)) / rate,
					up: pitch(rate / 4),
					down: pitch((5 * rate) / 4),
					stereo: l.every((v, i) => Math.abs(v + r[i]) < 1e-5),
					silent: l.slice(-rate / 2).every((x) => Math.abs(x) < 1e-6),
				})
			}
			return results
		})
		console.log("Pitch measurements", results)
		for (const r of results) {
			assert.ok(r.delay > 0 && r.delay < 55)
			assert.ok(Math.abs(r.up - 311.1) < 3 && Math.abs(r.down - 155.6) < 3)
			assert.ok(r.stereo && r.silent)
		}
	} finally {
		await ext.close()
	}
})

test("leveler lifts quiet passages and lowers loud ones without shifting the stereo image", async () => {
	const ext = await launch()
	try {
		const p = await ext.openPage("offscreen.html")
		const result = await p.evaluate(async () => {
			const rate = 44100,
				ctx = new OfflineAudioContext(2, rate * 2, rate)
			await ctx.audioWorklet.addModule("leveler-processor.js")
			const node = new AudioWorkletNode(ctx, "leveler-processor", { parameterData: { strength: 85 } })
			const buffer = ctx.createBuffer(2, rate * 2, rate)
			for (let i = 0; i < rate * 2; i++) {
				const x = (i < rate ? 0.025 : 0.8) * Math.cos((2 * Math.PI * 300 * i) / rate)
				buffer.getChannelData(0)[i] = x
				buffer.getChannelData(1)[i] = -0.5 * x
			}
			const src = ctx.createBufferSource()
			src.buffer = buffer
			src.connect(node).connect(ctx.destination)
			src.start()
			const out = await ctx.startRendering()
			const left = out.getChannelData(0),
				right = out.getChannelData(1)
			return {
				quiet: Math.max(...left.slice(rate / 2, rate)),
				loud: Math.max(...left.slice(1.5 * rate)),
				stable: left.every((x, i) => Math.abs(x) <= 1 && Math.abs(x * 0.5 + right[i]) < 1e-6),
			}
		})
		console.log("Leveler peaks", result)
		assert.ok(result.quiet > 0.045 && result.loud < 0.55 && result.loud > result.quiet && result.stable)
	} finally {
		await ext.close()
	}
})
