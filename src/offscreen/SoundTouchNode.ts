export class SoundTouchNode extends AudioWorkletNode {
	constructor(ctx: AudioContext) {
		// Keep the delay tail stereo when a source stops and the input falls back to mono.
		super(ctx, "sound-touch-processor", { channelCount: 2, channelCountMode: "clamped-max", outputChannelCount: [2] })
	}
	release() {
		this.onprocessorerror = null
		this.port.postMessage({ type: "RELEASE" })
		this.port.close()
	}
	update(semitone: number) {
		this.parameters.get("semitone").value = semitone
	}
}
