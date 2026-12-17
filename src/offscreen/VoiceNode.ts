import type { AudioEffect } from "@/types"

const modules = new WeakMap<AudioContext, Promise<WebAssembly.Module>>()

export function loadVoice(ctx: AudioContext) {
	let pending = modules.get(ctx)
	if (!pending) {
		pending = Promise.all([
			ctx.audioWorklet.addModule("voice-processor.js"),
			WebAssembly.compileStreaming(fetch(chrome.runtime.getURL("intone.wasm"))),
		])
			.then(([, module]) => module)
			.catch((error): undefined => {
				console.error("Voice changer unavailable", error)
				return undefined
			})
		modules.set(ctx, pending)
	}
	return pending
}

export class VoiceNode extends AudioWorkletNode {
	constructor(ctx: AudioContext, module: WebAssembly.Module) {
		super(ctx, "voice-processor", { channelCount: 2, channelCountMode: "clamped-max", processorOptions: { module } })
	}
	update(effect: AudioEffect) {
		for (const key of ["retune", "voiceSize", "voicePitch", "vibrato", "choir"] as const) {
			this.parameters.get(key).value = effect[key] ?? 0
		}
	}
	release() {
		this.onprocessorerror = null
		this.port.postMessage("release")
		this.port.close()
	}
}
