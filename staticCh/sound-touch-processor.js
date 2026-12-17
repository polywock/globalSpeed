/*
 * SoundTouch JS v0.1.30 audio processing library
 * Copyright (c) Olli Parviainen
 * Copyright (c) Ryan Berdeen
 * Copyright (c) Jakub Fiala
 * Copyright (c) Steve 'Cutter' Blades
 *
 * This library is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * This library is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with this library; if not, write to the Free Software
 * Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA  02111-1307  USA
 */

// Modified by Global Speed, 2026-12-17. Adapted from SoundTouchJS 0.1.30
// (Stretch, RateTransposer and SoundTouch). Distributed under LGPL-2.1-or-later.
// This standalone source is the worklet shipped in Chromium, copied unchanged.
// See SoundTouch-LICENSE.txt. Replace this file and reload to use a modified build.
//
// For pitch-only processing, rate and tempo are reciprocals. Fuse transposition
// into the stretch reads, keeping the output clock tied to the input clock.
// This avoids the intermediate FIFO and switching the pipe order across unison.
class SoundTouch {
	constructor(hz) {
		this.sequence = Math.round(hz * 0.03)
		this.overlap = Math.round(hz * 0.01)
		this.seek = Math.round(hz * 0.01)
		this.delay = this.sequence + this.overlap + this.seek + 4
		const capacity = 2 ** Math.ceil(Math.log2(2 * this.delay))
		this.mask = capacity - 1
		this.input = new Float32Array(2 * capacity)
		this.midBuffer = new Float32Array(2 * this.overlap)
		this.output = new Float32Array(2 * this.sequence)
		this.reference = new Float32Array(2 * this.overlap)
		this.weights = new Float32Array(this.overlap)
		this.offsets = new Int32Array(this.overlap)
		this.filter = new Float64Array(8)
		this.time = this.index = this.hop = this.tail = 0
		this.pitchSemitones = 0
	}

	set pitchSemitones(value) {
		if (value === this.pitch) return
		this.pitch = value
		this.rate = 2 ** (value / 12)
		// Two low-pass sections before downsampling. Keep unity and downward
		// transposition transparent, including when the slider crosses zero.
		const w = (Math.PI * 0.92) / Math.max(1, this.rate)
		const alpha = Math.sin(w) / Math.SQRT2
		this.b = (1 - Math.cos(w)) / (2 * (1 + alpha))
		this.a1 = (-2 * Math.cos(w)) / (1 + alpha)
		this.a2 = (1 - alpha) / (1 + alpha)
		if (this.rate <= 1) this.filter.fill(0)
	}

	lowPass(x, offset) {
		for (let j = offset; j < offset + 4; j += 2) {
			const y = this.b * x + this.filter[j]
			this.filter[j] = 2 * this.b * x - this.a1 * y + this.filter[j + 1]
			this.filter[j + 1] = this.b * x - this.a2 * y
			x = y
		}
		return x
	}

	// Use the same stereo alignment for both channels. Normalizing the
	// correlation prevents a louder, unrelated transient from winning.
	preCalculateCorrelationReferenceStereo(length) {
		let power = 0
		for (let i = 0; i < length; i += 4) {
			const weight = (i + 1) * (length - i)
			const j = 2 * i
			this.reference[j] = this.midBuffer[j] * weight
			this.reference[j + 1] = this.midBuffer[j + 1] * weight
			this.weights[i] = weight
			this.offsets[i] = Math.round(i * this.rate)
			power += this.reference[j] * this.midBuffer[j] + this.reference[j + 1] * this.midBuffer[j + 1]
		}
		return power
	}

	calculateCrossCorrelationStereo(position, length, referencePower) {
		let correlation = 0
		let power = 0
		for (let i = 0; i < length; i += 4) {
			const k = 2 * ((position + this.offsets[i]) & this.mask)
			const l = this.input[k],
				r = this.input[k + 1]
			correlation += l * this.reference[2 * i] + r * this.reference[2 * i + 1]
			power += (l * l + r * r) * this.weights[i]
		}
		return correlation / Math.sqrt(1e-16 + power * referencePower)
	}

	seekBestOverlapPositionStereoQuick(position, length) {
		if (length < 16 || this.rate === 1) return 0
		const power = this.preCalculateCorrelationReferenceStereo(length)
		if (power < 1e-9) return 0
		let bestOffset = 0
		let bestCorrelation = this.calculateCrossCorrelationStereo(position, length, power)
		// Coarse scan then refine the winning lag to the nearest sample.
		const stride = Math.max(2, Math.round(this.seek / 75))
		for (let pass = 0; pass < 2; pass++) {
			const step = pass === 0 ? stride : 1
			const center = bestOffset
			const radius = step === 1 ? stride : this.seek
			for (let lag = center - radius; lag <= center + radius; lag += step) {
				if (Math.abs(lag) > this.seek) continue
				const correlation = this.calculateCrossCorrelationStereo(position + lag, length, power) - 0.025 * (lag / this.seek) ** 2
				if (correlation > bestCorrelation) {
					bestOffset = lag
					bestCorrelation = correlation
				}
			}
		}
		return bestOffset
	}

	// Cubic interpolation of one channel at a fractional source frame.
	transpose(position, channel) {
		const i = Math.floor(position),
			t = position - i
		const a = this.input[2 * ((i - 1) & this.mask) + channel]
		const b = this.input[2 * (i & this.mask) + channel]
		const c = this.input[2 * ((i + 1) & this.mask) + channel]
		const d = this.input[2 * ((i + 2) & this.mask) + channel]
		return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
	}

	render(position) {
		// Bound the source span, even for rates above unity. Carry the overlap
		// across pitch changes instead of dropping or replaying queued audio.
		const scale = Math.max(1, this.rate)
		this.hop = Math.max(1, Math.floor(this.sequence / scale))
		const tail = Math.max(1, Math.floor(this.overlap / scale))
		const overlap = Math.min(this.tail, tail)
		const start = position + this.seekBestOverlapPositionStereoQuick(position, overlap)
		for (let i = 0; i < this.hop; i++) {
			const x = start + i * this.rate
			const weight = i < overlap ? 0.5 - 0.5 * Math.cos((Math.PI * i) / overlap) : 1
			for (let ch = 0; ch < 2; ch++) {
				const k = 2 * i + ch
				const sample = this.transpose(x, ch)
				this.output[k] = i < overlap ? sample * weight + this.midBuffer[k] * (1 - weight) : sample
			}
		}
		for (let i = 0; i < tail; i++) {
			const x = start + (this.hop + i) * this.rate
			this.midBuffer[2 * i] = this.transpose(x, 0)
			this.midBuffer[2 * i + 1] = this.transpose(x, 1)
		}
		this.tail = tail
		this.index = 0
	}

	process(left, right, outL, outR) {
		for (let i = 0; i < outL.length; i++) {
			const write = 2 * (this.time & this.mask)
			const l = left?.[i] ?? 0,
				r = right?.[i] ?? l
			this.input[write] = this.rate > 1 ? this.lowPass(l, 0) : l
			this.input[write + 1] = this.rate > 1 ? this.lowPass(r, 4) : r
			const position = this.time++ - this.delay
			if (position < 0) {
				outL[i] = 0
				if (outR) outR[i] = 0
				continue
			}
			if (this.index === this.hop) this.render(position)
			outL[i] = this.output[2 * this.index]
			if (outR) outR[i] = this.output[2 * this.index + 1]
			this.index++
		}
	}
}

class SoundTouchProcessor extends AudioWorkletProcessor {
	static get parameterDescriptors() {
		return [{ name: "semitone", defaultValue: 0, minValue: -100, maxValue: 100, automationRate: "k-rate" }]
	}
	constructor() {
		super()
		this.soundTouch = new SoundTouch(sampleRate)
		this.port.onmessage = ({ data }) => {
			if (data.type === "RELEASE") this.soundTouch = null
		}
	}
	process(inputs, outputs, parameters) {
		if (!this.soundTouch) return false
		this.soundTouch.pitchSemitones = parameters.semitone[0]
		this.soundTouch.process(inputs[0][0], inputs[0][1], outputs[0][0], outputs[0][1])
		return true
	}
}
registerProcessor("sound-touch-processor", SoundTouchProcessor)
