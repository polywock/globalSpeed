// Link both channels so a loud sound on one side doesn't move the stereo image.
// Follow sustained loudness, limit the boost in pauses, and catch fast peaks.
class LevelerProcessor extends AudioWorkletProcessor {
	private released = false
	constructor() {
		super()
		this.port.onmessage = ({ data }) => {
			if (data === "release") this.released = true
		}
	}
	static get parameterDescriptors() {
		return [{ name: "strength", defaultValue: 65, minValue: 0, maxValue: 100, automationRate: "k-rate" }]
	}
	private energy = 0
	private gain = 1
	private attack = 1 - Math.exp(-1 / (sampleRate * 0.008))
	private release = 1 - Math.exp(-1 / (sampleRate * 0.28))
	private recover = 1 - Math.exp(-1 / (sampleRate * 0.12))

	process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
		if (this.released) return false
		const input = inputs[0],
			output = outputs[0]
		const amount = params.strength[0] / 100
		for (let i = 0; i < output[0].length; i++) {
			let peak = 0
			for (let ch = 0; ch < input.length; ch++) peak = Math.max(peak, Math.abs(input[ch][i]))
			const power = peak * peak
			this.energy += (power - this.energy) * (power > this.energy ? this.attack : this.release)
			const rms = Math.sqrt(this.energy)
			// Pull toward -18 dB RMS, with at most 12 dB of upward gain.
			const target = Math.min(4, (0.126 / Math.max(rms, 0.001)) ** (0.8 * amount))
			const desired = 1 + (target - 1) * Math.min(1, rms / 0.01)
			this.gain += (desired - this.gain) * (desired < this.gain ? this.attack : this.recover)
			if (peak * this.gain > 1) this.gain = 1 / peak
			for (let ch = 0; ch < output.length; ch++) output[ch][i] = (input[ch]?.[i] ?? 0) * (amount ? this.gain : 1)
		}
		return true
	}
}
registerProcessor("leveler-processor", LevelerProcessor)
