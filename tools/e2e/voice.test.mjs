import assert from "node:assert/strict"
import test from "node:test"
import { launch } from "./harness.mjs"

// Exercise the packaged module under the real extension CSP, including structured
// cloning into an AudioWorklet and the actual processor's channel interleaving.
test("Chromium renders the bundled voice changer on mono and stereo tracks", async () => {
	const ext = await launch()
	try {
		const page = await ext.openPage("offscreen.html")
		const results = await page.evaluate(async () => {
			const module = await WebAssembly.compileStreaming(fetch(chrome.runtime.getURL("intone.wasm")))
			const results = []
			for (const [channels, voicePitch, expected] of [
				[1, -12, 110],
				[2, 5, 293.66],
			]) {
				const rate = 44100
				const ctx = new OfflineAudioContext(channels, rate, rate)
				await ctx.audioWorklet.addModule("voice-processor.js")
				const node = new AudioWorkletNode(ctx, "voice-processor", {
					channelCount: 2,
					channelCountMode: "clamped-max",
					processorOptions: { module },
					parameterData: { voicePitch, voiceSize: 50 },
				})
				const input = ctx.createBuffer(channels, rate, rate)
				for (let i = 0; i < rate; i++) {
					const x = Math.sin((2 * Math.PI * 220 * i) / rate) * 0.2
					input.getChannelData(0)[i] = x
					if (channels === 2) input.getChannelData(1)[i] = -x
				}
				const source = ctx.createBufferSource()
				source.buffer = input
				source.connect(node).connect(ctx.destination)
				source.start()
				const audio = await ctx.startRendering()
				const left = audio.getChannelData(0)
				const right = channels === 2 ? audio.getChannelData(1) : null
				let crossings = 0
				let error = 0
				for (let i = rate / 2; i < rate; i++) {
					if (left[i - 1] < 0 && left[i] >= 0) crossings++
					if (right) error = Math.max(error, Math.abs(left[i] + right[i]))
				}
				results.push({ hz: crossings * 2, expected, error })
			}
			return results
		})
		for (const { hz, expected, error } of results) {
			assert.ok(Math.abs(hz - expected) < 4, "Expected " + expected + " Hz, measured " + hz)
			assert.ok(error < 1e-5, "preserves opposite stereo phase")
		}
	} finally {
		await ext.close()
	}
})

test("Voice changer card switches presets and edits controls independently", async () => {
	const ext = await launch()
	try {
		await ext.setStorage({ "g:language": "en" })
		const popup = await ext.openPage("popup.html")
		popup.setDefaultTimeout(4500)
		await popup.getByRole("button", { name: "Audio effects", exact: true }).click()
		await popup.getByRole("combobox", { name: "Other effects" }).selectOption("voice")
		await popup.getByRole("button", { name: "Create", exact: true }).click()
		const robot = popup.getByRole("button", { name: "Robot", exact: true })
		await robot.waitFor()
		assert.equal(await robot.getAttribute("aria-pressed"), "true")
		const size = popup.getByRole("slider", { name: "Voice size", exact: true })
		await popup.getByRole("button", { name: "Monster", exact: true }).click()
		await popup.locator("button[aria-pressed=true]", { hasText: "Monster" }).waitFor()
		assert.equal(await size.inputValue(), "80")
		await size.press("Home")
		await popup.locator("button[aria-pressed=false]", { hasText: "Monster" }).waitFor()
		assert.equal(await size.inputValue(), "-100")
		await robot.click()
		await popup.locator("button[aria-pressed=true]", { hasText: "Robot" }).waitFor()
		assert.equal(await size.inputValue(), "0")
	} finally {
		await ext.close()
	}
})
