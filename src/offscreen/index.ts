import { gvar } from "@/globalVar"
import { AudioFx, StateView } from "../types"
import { isEffectActive, STEREO_EFFECT_TYPES } from "../utils/audioFx"
import { MessageCallback } from "../utils/browserUtils"
import { clamp, round } from "../utils/helper"
import { ReverseNode } from "./ReverseNode"
import { SoundTouchNode } from "./SoundTouchNode"
import { loadVoice, VoiceNode } from "./VoiceNode"

declare global {
	interface GlobalVar {
		captureMgr: CaptureManager
	}

	interface Message {
		CAPTURE: { type: "CAPTURE"; tabId: number; streamId?: string; view?: StateView }
		REQUEST_CAPTURE_STATUS: { type: "REQUEST_CAPTURE_STATUS"; tabId: number; ping?: boolean }
		OFFSCREEN_PUSH: { type: "OFFSCREEN_PUSH"; superDisable: boolean; updates: { view: StateView; tabId: number }[] }
		PLAY: { type: "PLAY" }
	}
}

class CaptureManager {
	audioCtx: AudioContext
	infos: CaptureInfo[] = []
	constructor() {
		chrome.runtime.onMessage.addListener(this.handleMessage)
		chrome.runtime.onConnect.addListener((port) => {
			if (!port.name.startsWith("REVERSE ")) return
			const { tabId } = JSON.parse(port.name.slice(8))
			const info = this.infos.find((info) => info.tabId === tabId)
			if (!info || info.stopReverse) return port.disconnect()
			this.initReverse(info, port)
		})
	}

	initReverse = async (info: CaptureInfo, port: chrome.runtime.Port) => {
		let node: ReverseNode
		// Scope callbacks to this press. A previous worklet can finish after a new press.
		const stop = () => {
			if (info.stopReverse !== stop) return
			delete info.stopReverse
			port.disconnect()
			if (!node) return
			info.outputNode.disconnect(node)
			node.disconnect()
			node.forceEnd()
			info.outputNode.connect(this.audioCtx.destination)
		}
		info.stopReverse = stop
		port.onDisconnect.addListener(stop)
		port.onMessage.addListener((msg: Messages) => {
			if (msg.type !== "PLAY" || info.stopReverse !== stop) return
			if (!node) return stop()
			node.play()
		})

		try {
			await ReverseNode.addModule(this.audioCtx)
			if (info.stopReverse !== stop) return
			node = new ReverseNode(this.audioCtx)
			node.endedCb = stop
			node.playingCb = () => {
				if (info.stopReverse === stop) port.postMessage({ type: "PLAYING" })
			}
			info.outputNode.connect(node)
			node.connect(this.audioCtx.destination)
			info.outputNode.disconnect(this.audioCtx.destination)
		} catch (err) {
			stop()
			console.error(err)
		}
	}

	handleMessage: MessageCallback = (msg: Messages, sender, reply) => {
		if (msg.type === "CAPTURE") {
			if (msg.tabId == null) return reply(false)
			if (msg.streamId) {
				this.captureTab(msg.tabId, msg.streamId, msg.view).then(
					(status) => {
						reply(status)
					},
					(err) => reply(false),
				)
				return true
			} else {
				this.releaseTab(msg.tabId)
				reply(true)
			}
		} else if (msg.type === "REQUEST_CAPTURE_STATUS") {
			const value = this.infos.some((info) => info.tabId === msg.tabId)
			if (msg.ping) chrome.runtime.sendMessage({ type: "CAPTURE_STATUS", tabId: msg.tabId, value })
			this.syncInfoSizeChange()
			reply(value)
		} else if (msg.type === "OFFSCREEN_PUSH") {
			if (msg.superDisable) {
				this.infos.forEach((info) => {
					this.releaseTab(info.tabId)
				})
				return
			}
			const updates = (msg.updates || []) as { view: StateView; tabId: number }[]
			let sendUpdateFlag = false
			updates.forEach((update) => {
				const info = this.infos.find((info) => info.tabId === update.tabId)
				if (!info) {
					sendUpdateFlag = true
					return
				}
				info.latestData = update.view
				this.handleChange(info)
			})
			sendUpdateFlag && this.syncInfoSizeChange()
		}
	}
	captureTab = async (tabId: number, streamId: string, view: StateView) => {
		if (this.infos.find((info) => info.tabId === tabId)) return true
		let stream: MediaStream
		try {
			stream = await getMediaStream(streamId)
			this.syncInfoSizeChange()
		} catch (err) {
			console.error(err)
			this.syncInfoSizeChange()
			return
		}
		this.audioCtx = this.audioCtx || new AudioContext({ sampleRate: 44100, latencyHint: 0 })

		const outputNode = this.audioCtx.createGain()
		outputNode.connect(this.audioCtx.destination)

		let info: CaptureInfo = {
			tabId,
			stream,
			streamSrc: this.audioCtx.createMediaStreamSource(stream),
			outputNode,
			latestData: view,
		}

		this.infos.push(info)
		info.streamSrc.connect(outputNode)
		chrome.runtime.sendMessage({ type: "CAPTURE_STATUS", tabId, value: true })
		this.syncInfoSizeChange()

		stream.addEventListener("inactive", (e) => {
			this.releaseTab(tabId)
		})

		this.handleChange(info)
		return true
	}
	releaseTab = (tabId: number) => {
		const infoIdx = this.infos.findIndex((info) => info.tabId === tabId)
		if (infoIdx < 0) return
		const info = this.infos[infoIdx]

		info.stopReverse?.()

		info.stream.getAudioTracks().forEach((track) => track.stop())
		delete info.latestData
		delete info.stream
		this.infos.splice(infoIdx, 1)
		info.fx?.release()
		delete info.fx
		info.outputNode?.disconnect()
		delete info.outputNode
		info.streamSrc.disconnect()
		delete info.streamSrc

		this.syncInfoSizeChange()
		chrome.runtime.sendMessage({ type: "CAPTURE_STATUS", tabId, value: false })
	}
	handleChange = (info: CaptureInfo) => {
		const { streamSrc } = info
		const { enabled, audioFx, audioFxAlt, monoOutput } = info.latestData

		streamSrc.disconnect()
		info.fx = info.fx || new AudioEffectComplex(this.audioCtx)

		info.fx.updateFx(enabled, audioFx, audioFxAlt, monoOutput)

		streamSrc.connect(info.fx.input)
		info.fx.output.connect(info.outputNode)
	}
	syncInfoSizeChange = async () => {
		await chrome.runtime.sendMessage({ type: "SET_LOCAL", override: { "s:captured": this.infos.map((info) => info.tabId) } })
		if (this.infos.length === 0) {
			window.close()
		}
	}
}

type CaptureInfo = {
	tabId: number
	stream: MediaStream
	streamSrc: MediaStreamAudioSourceNode
	outputNode: GainNode
	latestData?: StateView
	fx?: AudioEffectComplex
	stopReverse?: () => void
}

class AudioEffectComplex {
	input: GainNode
	output: GainNode
	main?: AudioEffect
	alt?: AudioEffect
	splitter?: ChannelSplitterNode
	merger?: ChannelMergerNode
	/** In split mode, the left side's stereo effects on the combined output. */
	post?: AudioEffect

	constructor(public ctx: AudioContext) {
		this.input = ctx.createGain()
		this.output = ctx.createGain()
	}
	release = () => {
		this.estrange()
		this.main?.release()
		this.alt?.release()
		this.post?.release()
	}
	updateFx = async (enabled: boolean, audioFx: AudioFx, audioFxAlt: AudioFx, monoOutput: boolean) => {
		let head = this.input as AudioNode
		this.estrange()

		// Each split side carries one channel, so stereo effects can't run inside a side.
		const split = enabled && !!audioFxAlt

		this.main = this.main || new AudioEffect(this.ctx)
		this.main.updateFx(enabled, audioFx, split)

		if (split) {
			head.channelCount = 2
			head.channelCountMode = "explicit"

			this.splitter = this.splitter || this.ctx.createChannelSplitter(2)
			head.connect(this.splitter)

			this.alt = this.alt || new AudioEffect(this.ctx)
			this.alt.updateFx(enabled, audioFxAlt, true)

			this.splitter.connect(this.main.input, 0)
			this.splitter.connect(this.alt.input, 1)

			this.merger = this.merger || this.ctx.createChannelMerger(2)
			this.main.output.connect(this.merger, undefined, 0)
			this.alt.output.connect(this.merger, undefined, 1)
			head = this.merger
		} else {
			head.channelCountMode = "max"
			this.alt?.release()
			delete this.alt
			delete this.splitter
			delete this.merger

			head.connect(this.main.input)
			head = this.main.output
		}

		// The left side's stereo effects run on the combined output instead, in their list order.
		const stereo = split ? (audioFx?.effects ?? []).filter((e) => STEREO_EFFECT_TYPES.has(e.type)) : []
		if (stereo.length) {
			this.post = this.post || new AudioEffect(this.ctx)
			this.post.updateFx(enabled, { pitch: 0, volume: 1, effects: stereo })
			head.connect(this.post.input)
			head = this.post.output
		} else {
			this.post?.release()
			delete this.post
		}

		head.connect(this.output)
		head = this.output

		if (enabled && monoOutput) {
			head.channelCount = 1
			head.channelCountMode = "clamped-max"
		} else {
			head.channelCountMode = "max"
		}
	}
	estrange = () => {
		this.input.disconnect()
		this.main?.output.disconnect()
		this.alt?.output.disconnect()
		this.splitter?.disconnect()
		this.merger?.disconnect()
		this.post?.output.disconnect()
	}
}

type EffectNodes = {
	filters?: BiquadFilterNode[]
	filter?: BiquadFilterNode
	delay?: DelayNode
	mix?: GainNode
	dry?: GainNode
	wet?: GainNode
	panner?: StereoPannerNode
	leveler?: AudioWorkletNode
	convolver?: ConvolverNode
	convolverSize?: number
	shaper?: WaveShaperNode
	shaperDrive?: number
	radio?: BiquadFilterNode
	crusher?: AudioWorkletNode
	voice?: VoiceNode
	voiceFailed?: boolean
	splitter?: ChannelSplitterNode
	merger?: ChannelMergerNode
	gains?: GainNode[]
}

function disconnectEffectNodes(nodes: EffectNodes) {
	for (const value of Object.values(nodes)) {
		if (Array.isArray(value)) value.forEach((n) => n.disconnect())
		else if (value instanceof AudioNode) value.disconnect()
	}
}

function releaseEffectNodes(nodes: EffectNodes) {
	disconnectEffectNodes(nodes)
	nodes.voice?.release()
	for (const node of [nodes.leveler, nodes.crusher]) {
		node?.port.postMessage("release")
		node?.port.close()
	}
}

// Distinct early reflections followed by a diffuse tail. Later energy loses
// treble faster. Reuse the same room when the user adjusts the wet share.
function createImpulse(ctx: BaseAudioContext, seconds: number) {
	const length = Math.round(ctx.sampleRate * seconds)
	const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
	let seed = 1421
	for (let ch = 0; ch < 2; ch++) {
		const data = buffer.getChannelData(ch)
		const start = Math.round(ctx.sampleRate * 0.012)
		let low = 0
		for (let i = start; i < length; i++) {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
			const noise = seed / 2147483648 - 1
			const t = (i - start) / (length - start)
			low += (noise - low) * 0.32
			const rise = Math.min(1, (i - start) / (0.012 * ctx.sampleRate))
			data[i] = rise * Math.exp(-6.91 * t) * (low + 0.55 * Math.exp(-8 * t) * (noise - low))
		}
		for (const [i, ms] of [7, 13, 21, 32, 43, 57].entries()) {
			const frame = Math.round((ctx.sampleRate * (ms + ch * (i % 2 ? 1.9 : -1.3))) / 1000)
			data[frame] += (i % 2 ? -1 : 1) * 2.5 * Math.exp(-i * 0.36)
		}
	}
	return buffer
}

/** Soft clipping; the curve keeps full scale at any drive so distortion doesn't just get louder. */
function createDistortionCurve(drive: number) {
	const gain = 1 + drive / 5
	const curve = new Float32Array(4096)
	const norm = Math.tanh(gain)
	for (let i = 0; i < curve.length; i++) {
		const x = (i * 2) / (curve.length - 1) - 1
		curve[i] = Math.tanh(gain * x) / norm
	}
	return curve
}

const loaded = new WeakMap<AudioContext, Map<string, Promise<boolean>>>()
function loadEffect(ctx: AudioContext, name: string) {
	let modules = loaded.get(ctx)
	if (!modules) loaded.set(ctx, (modules = new Map()))
	if (!modules.has(name))
		modules.set(
			name,
			ctx.audioWorklet.addModule(name + ".js").then(
				() => true,
				(error) => {
					console.error(name, error)
					modules.delete(name)
					return false
				},
			),
		)
	return modules.get(name)
}

class AudioEffect {
	input: GainNode
	output: GainNode

	soundTouchNode?: SoundTouchNode
	/** Nodes per effect id, reused so a delay keeps its buffer while values change. */
	effectNodes = new Map<string, EffectNodes>()
	/** Bumped per update so one that finishes loading after a newer one started leaves the graph alone. */
	updateGen = 0

	constructor(public ctx: AudioContext) {
		this.input = ctx.createGain()
		this.output = ctx.createGain()
	}
	release = () => {
		this.updateGen++
		this.estrange()
		this.soundTouchNode?.release()
		delete this.soundTouchNode
		this.clearEffectNodes()
	}
	clearEffectNodes = () => {
		this.effectNodes.forEach(releaseEffectNodes)
		this.effectNodes.clear()
	}
	errorCount = 0
	handleProcessorError = (err: Event) => {
		console.error("SoundTouchProcessor error: ", err)
		this.soundTouchNode?.release()
		delete this.soundTouchNode
		this.errorCount++
		this.latestUpdateFx?.()
	}
	latestUpdateFx: () => void
	updateFx = async (enabled: boolean, audioFx?: AudioFx, skipStereo?: boolean) => {
		this.latestUpdateFx = () => this.updateFx(enabled, audioFx, skipStereo)
		const gen = ++this.updateGen

		let head = this.input as AudioNode

		if (!enabled || !audioFx) {
			this.estrange()
			this.soundTouchNode?.release()
			delete this.soundTouchNode
			this.clearEffectNodes()
			head.connect(this.output)
			this.output.gain.value = 1
			return
		}

		const effects = (audioFx.effects ?? []).filter((e) => isEffectActive(e) && !(skipStereo && STEREO_EFFECT_TYPES.has(e.type)))

		// Load modules before touching the graph. A newer update may run meanwhile, and two updates
		// reconnecting at once would leave the older chain wired in, still audible.
		const pitchReady = !!audioFx.pitch && this.errorCount < 10 && (await loadEffect(this.ctx, "sound-touch-processor"))
		const levelerReady = effects.some((e) => e.type === "leveler") && (await loadEffect(this.ctx, "leveler-processor"))
		const voiceModule = effects.some((e) => e.type === "voice") && (await loadVoice(this.ctx))
		const crusherReady = effects.some((e) => e.type === "lofi") && (await loadEffect(this.ctx, "bit-crusher-processor"))
		if (gen !== this.updateGen) return
		this.estrange()

		if (pitchReady) {
			if (!this.soundTouchNode) {
				this.soundTouchNode = new SoundTouchNode(this.ctx)
				this.soundTouchNode.onprocessorerror = this.handleProcessorError
			}

			this.soundTouchNode.update(audioFx.pitch)

			head.connect(this.soundTouchNode)
			head = this.soundTouchNode
		} else {
			this.soundTouchNode?.release()
			delete this.soundTouchNode
		}

		// effects, in list order
		const ctx = this.ctx

		/** Splits `from` into dry and wet (through `wetIn` to `wetOut`) and returns the mix. */
		const wetDry = (nodes: EffectNodes, from: AudioNode, wetIn: AudioNode, wetOut: AudioNode, mix: number) => {
			const out = (nodes.mix = nodes.mix ?? ctx.createGain())
			const dry = (nodes.dry = nodes.dry ?? ctx.createGain())
			const wet = (nodes.wet = nodes.wet ?? ctx.createGain())
			dry.gain.value = 1 - clamp(0, 1, mix)
			wet.gain.value = clamp(0, 1, mix)
			from.connect(dry)
			dry.connect(out)
			from.connect(wetIn)
			wetOut.connect(wet)
			wet.connect(out)
			return out
		}
		const used = new Set<string>()
		for (const effect of effects) {
			used.add(effect.id)
			const nodes = this.effectNodes.get(effect.id) ?? {}
			this.effectNodes.set(effect.id, nodes)

			if (effect.type === "voice") {
				if (!voiceModule || nodes.voiceFailed) continue
				try {
					if (!nodes.voice) {
						nodes.voice = new VoiceNode(ctx, voiceModule)
						nodes.voice.onprocessorerror = () => {
							nodes.voiceFailed = true
							nodes.voice?.release()
							delete nodes.voice
							this.latestUpdateFx?.()
						}
					}
					nodes.voice.update(effect)
					head.connect(nodes.voice)
					head = nodes.voice
				} catch (error) {
					console.error("Cannot start voice changer", error)
					nodes.voiceFailed = true
					nodes.voice?.release()
					delete nodes.voice
				}
			} else if (effect.type === "eq") {
				const { eq } = effect
				if (eq.filter) {
					const node = (nodes.filter ??= ctx.createBiquadFilter())
					node.type = eq.filter.type
					node.frequency.value = clamp(20, 20000, eq.filter.frequency)
					node.Q.value = clamp(0.0001, 30, eq.filter.q)
					node.gain.value = clamp(-24, 24, (eq.filter.gain ?? 0) * (eq.factor ?? 1))
					if ((eq.factor ?? 1) < 1 && !node.type.endsWith("shelf")) head = wetDry(nodes, head, node, node, eq.factor)
					else {
						head.connect(node)
						head = node
					}
				}
				const pool = nodes.filters ?? []
				const filters: BiquadFilterNode[] = []
				const Q = 1.41 * (eq.values.length / 10)
				eq.values.forEach((v, i) => {
					if (v === 0) return
					const node = pool.shift() ?? ctx.createBiquadFilter()
					filters.push(node)
					node.type = i === 0 ? "lowshelf" : i === eq.values.length - 1 ? "highshelf" : "peaking"
					node.frequency.value = round(31.25 * 2 ** (i / Math.round(eq.values.length / 10)), 2)
					node.gain.value = v * (eq.factor ?? 1)
					node.Q.value = Q
					head.connect(node)
					head = node
				})
				nodes.filters = filters
			} else if (effect.type === "leveler") {
				if (!levelerReady) continue
				const node = (nodes.leveler ??= new AudioWorkletNode(ctx, "leveler-processor"))
				node.parameters.get("strength").value = clamp(0, 100, effect.strength)
				head.connect(node)
				head = node
			} else if (effect.type === "delay") {
				if (!nodes.delay || effect.delay > nodes.delay.delayTime.maxValue) {
					nodes.delay = ctx.createDelay(effect.delay > 10 ? 179.99 : 10)
				}
				nodes.delay.delayTime.value = clamp(0, nodes.delay.delayTime.maxValue, effect.delay)
				const mix = (nodes.mix = nodes.mix ?? ctx.createGain())
				head.connect(nodes.delay)
				nodes.delay.connect(mix)
				// Merge keeps the undelayed audio alongside the delayed copy.
				if (effect.delayMerge) head.connect(mix)
				head = mix
			} else if (effect.type === "reverb") {
				const size = round(clamp(0.1, 10, effect.size ?? 2), 1)
				if (!nodes.convolver || nodes.convolverSize !== size) {
					nodes.convolver?.disconnect()
					nodes.convolver = ctx.createConvolver()
					nodes.convolver.buffer = createImpulse(ctx, size)
					nodes.convolverSize = size
				}
				head = wetDry(nodes, head, nodes.convolver, nodes.convolver, effect.mix ?? 0.3)
			} else if (effect.type === "lofi") {
				const radio = effect.style === "radio"
				const eight = effect.style === "eightBit"
				const drive = radio ? 12 : eight ? 0 : 5
				const bits = radio ? 12 : eight ? 8 : 10
				const downsample = radio ? 2 : eight ? 5 : 3
				const stages: AudioNode[] = []
				if (radio) {
					const band = (nodes.radio ??= ctx.createBiquadFilter())
					band.type = "bandpass"
					band.frequency.value = 1100
					band.Q.value = 0.48
					stages.push(band)
				}
				if (drive > 0) {
					if (!nodes.shaper || nodes.shaperDrive !== drive) {
						nodes.shaper = nodes.shaper ?? ctx.createWaveShaper()
						nodes.shaper.curve = createDistortionCurve(drive)
						nodes.shaper.oversample = "4x"
						nodes.shaperDrive = drive
					}
					stages.push(nodes.shaper)
				}
				if (crusherReady) {
					const node = (nodes.crusher = nodes.crusher ?? new AudioWorkletNode(ctx, "bit-crusher-processor"))
					node.parameters.get("bits").value = bits
					node.parameters.get("downsample").value = downsample
					stages.push(node)
				}
				if (!stages.length) continue
				for (let i = 1; i < stages.length; i++) stages[i - 1].connect(stages[i])
				head = wetDry(nodes, head, stages[0], stages[stages.length - 1], effect.mix ?? 1)
			} else if (effect.type === "pan") {
				if ((effect.width ?? 1) !== 1) {
					const w = clamp(0, 4, effect.width ?? 1)
					// Mid/side: each output is mid + width * side, written as left/right cross gains.
					const splitter = (nodes.splitter = nodes.splitter ?? ctx.createChannelSplitter(2))
					const merger = (nodes.merger = nodes.merger ?? ctx.createChannelMerger(2))
					const [ll, rl, lr, rr] = (nodes.gains = nodes.gains ?? [0, 1, 2, 3].map(() => ctx.createGain()))
					ll.gain.value = rr.gain.value = (1 + w) / 2
					rl.gain.value = lr.gain.value = (1 - w) / 2
					head.connect(splitter)
					splitter.connect(ll, 0)
					splitter.connect(rl, 1)
					splitter.connect(lr, 0)
					splitter.connect(rr, 1)
					ll.connect(merger, 0, 0)
					rl.connect(merger, 0, 0)
					lr.connect(merger, 0, 1)
					rr.connect(merger, 0, 1)
					head = merger
				}
				if (effect.pan) {
					const pan = (nodes.panner ??= ctx.createStereoPanner())
					pan.pan.value = clamp(-1, 1, effect.pan)
					head.connect(pan)
					head = pan
				}
			}
		}
		for (const [id, nodes] of [...this.effectNodes]) {
			if (!used.has(id)) {
				releaseEffectNodes(nodes)
				this.effectNodes.delete(id)
			}
		}

		head.connect(this.output)

		// gain
		if (audioFx.volume != null && audioFx.volume !== 1) {
			this.output.gain.value = audioFx.volume * audioFx.volume
		} else {
			this.output.gain.value = 1
		}
	}
	estrange = () => {
		this.input.disconnect()
		this.effectNodes.forEach(disconnectEffectNodes)
		this.soundTouchNode?.disconnect()
	}
}

async function getMediaStream(streamId: string) {
	return navigator.mediaDevices.getUserMedia({
		video: false,
		audio: {
			mandatory: {
				chromeMediaSource: "tab",
				chromeMediaSourceId: streamId,
			},
		} as any,
	})
}

gvar.captureMgr = new CaptureManager()
