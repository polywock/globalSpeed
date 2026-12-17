import { assertType } from "@/utils/helper"

declare global {
	interface AudioWorkletMessage {
		PLAY: { type: "PLAY" }
		RELEASED: { type: "RELEASED" }
		RELEASE: { type: "RELEASE" }
		PLAYING: { type: "PLAYING" }
	}
}

export class ReverseNode extends AudioWorkletNode {
	static modules = new WeakMap<AudioContext, Promise<void>>()
	static addModule(ctx: AudioContext) {
		if (!this.modules.has(ctx)) {
			this.modules.set(
				ctx,
				ctx.audioWorklet.addModule("reverse-sound-processor.js").catch((err) => {
					this.modules.delete(ctx)
					throw err
				}),
			)
		}
		return this.modules.get(ctx)
	}
	endedCb: () => void
	playingCb: () => void
	ended = false
	constructor(ctx: AudioContext, maxDuration = 300) {
		super(ctx, "reverse-sound-processor", {
			channelCount: 1,
			channelCountMode: "explicit",
			processorOptions: { maxSize: maxDuration * ctx.sampleRate },
		})
		this.port.onmessage = ({ data }) => {
			assertType<AudioWorkletMessages>(data)
			if (data.type === "RELEASED") {
				this.ended = true
				this.endedCb?.()
			} else if (data.type === "PLAYING") {
				this.playingCb?.()
			}
		}
	}
	play = () => {
		this.port.postMessage({ type: "PLAY" } as AudioWorkletMessages)
	}
	forceEnd = () => {
		if (this.ended) return
		this.port.postMessage({ type: "RELEASE" } as AudioWorkletMessages)
	}
}
