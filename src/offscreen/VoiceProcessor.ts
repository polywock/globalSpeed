// One independent instance per effect, with the module compiled once in the offscreen page.
type VoiceExports = {
	memory: WebAssembly.Memory
	init(rate: number): number
	process(frames: number, retune: number, size: number, pitch: number, vibrato: number, choir: number): void
}

class VoiceProcessor extends AudioWorkletProcessor {
	private readonly engine: VoiceExports
	private readonly buffer: Float32Array
	private released = false

	static get parameterDescriptors() {
		return ["retune", "voiceSize", "voicePitch", "vibrato", "choir"].map((name) => ({
			name,
			defaultValue: 0,
			automationRate: "k-rate",
		}))
	}

	constructor(options: AudioWorkletNodeOptions) {
		super()
		this.engine = new WebAssembly.Instance(options.processorOptions.module).exports as unknown as VoiceExports
		const ptr = this.engine.init(sampleRate)
		if (!ptr) throw Error("Unsupported voice sample rate")
		this.buffer = new Float32Array(this.engine.memory.buffer, ptr, 256)
		this.port.onmessage = ({ data }) => {
			if (data === "release") this.released = true
		}
	}

	process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
		if (this.released) return false
		const input = inputs[0]
		const output = outputs[0]
		const left = input[0]
		const right = input[1] ?? left
		const buffer = this.buffer
		// Process silence through the same delay on gaps. Mono and split channels
		// use both lanes internally but return just the requested channel count.
		for (let start = 0; start < output[0].length; start += 128) {
			const count = Math.min(128, output[0].length - start)
			for (let i = 0; i < count; i++) {
				buffer[2 * i] = left?.[start + i] ?? 0
				buffer[2 * i + 1] = right?.[start + i] ?? 0
			}
			this.engine.process(count, params.retune[0], params.voiceSize[0], params.voicePitch[0], params.vibrato[0], params.choir[0])
			for (let i = 0; i < count; i++) {
				output[0][start + i] = buffer[2 * i]
				if (output[1]) output[1][start + i] = buffer[2 * i + 1]
			}
		}
		return true
	}
}

registerProcessor("voice-processor", VoiceProcessor)
