import { IS_FIREFOX_BUILD } from "../../utils/buildFlags"
import { IS_DOUYIN } from "../isolated/utils/siteAdapters/douyin"
import { IS_YOUTUBE } from "../isolated/utils/siteAdapters/youtube"
import { readDouyinTimeline, seekDouyin } from "./utils/DouyinSeek"
import { DouyinSpeed } from "./utils/DouyinSpeed"
import { native } from "./utils/nativeCodes"
import { seekNetflix } from "./utils/seekNetflix"
import { YoutubeCaptions } from "./utils/YoutubeCaptions"
import { YoutubeLive } from "./utils/YoutubeLive"

declare global {
	interface Window {
		loadedGsCtx: boolean
	}
}

// Ghost Mode iterates the media it has seen. Everything here is weak: feeds create and discard players all
// day, and holding them would keep each player's DOM and buffered media alive until the tab runs out of memory.
const mediaReferences: Set<WeakRef<HTMLMediaElement>> = new native.Set()
const mediaCollected = new native.FinalizationRegistry((ref: WeakRef<HTMLMediaElement>) => native.set.delete.call(mediaReferences, ref))
const seenMedia: WeakSet<HTMLMediaElement> = new native.WeakSet()
const seenShadowRoots: WeakSet<ShadowRoot> = new native.WeakSet()
let client: StratumClient
let ghostMode: GhostMode
let douyinSpeed: DouyinSpeed
let youtubeCaptions: YoutubeCaptions
let youtubeLive: YoutubeLive

function main() {
	if (IS_FIREFOX_BUILD) {
		if (window.loadedGsCtx) return
		window.loadedGsCtx = true

		ensureSoundcloud()
	}
	ensureBaidu()

	ghostMode = new GhostMode()
	client = new StratumClient()

	overridePrototypeMethod(HTMLMediaElement, "play", handleOverrideMedia)
	overridePrototypeMethod(HTMLMediaElement, "pause", handleOverrideMedia)
	overridePrototypeMethod(HTMLMediaElement, "load", handleOverrideMedia)
	overridePrototypeMethod(Element, "attachShadow", handleOverrideShadow)
}

function overridePrototypeMethod(type: any, methodName: string, eventCb: (args: any, _this: any, _return: any) => void) {
	const ogFunc = type?.prototype[methodName]
	if (!ogFunc) return
	const ogString = ogFunc.toString()
	type.prototype[methodName] = function (...args: any[]) {
		const _return = ogFunc.apply(this, args)
		eventCb(args, this, _return)
		return _return
	}

	// For amazon music's sake.
	type.prototype[methodName].toString = () => ogString
}

function handleOverrideMedia(args: any, _this: HTMLMediaElement, _return: any) {
	if (!(_this instanceof native.HTMLMediaElement)) return
	if (native.weakSet.has.call(seenMedia, _this)) return
	native.weakSet.add.call(seenMedia, _this)
	const ref = new native.WeakRef(_this)
	native.set.add.call(mediaReferences, ref)
	native.finalizationRegistry.register.call(mediaCollected, _this, ref)
	client.wiggleOn(_this)
}

/** Calls `cb` with each seen media element that's still alive, dropping the collected ones. */
function forEachMedia(cb: (media: HTMLMediaElement) => void) {
	native.set.forEach.call(mediaReferences, (ref: WeakRef<HTMLMediaElement>) => {
		const media = native.weakRef.deref.call(ref)
		media ? cb(media) : native.set.delete.call(mediaReferences, ref)
	})
}

function handleOverrideShadow(args: [ShadowRootInit], _this: Element, _return: ShadowRoot) {
	if (!(_return instanceof native.ShadowRoot)) return
	if (native.weakSet.has.call(seenShadowRoots, _return)) return
	native.weakSet.add.call(seenShadowRoots, _return)
	client.wiggleOn(_return)
}

// soundcloud support for Firefox (may remove later)
function ensureSoundcloud() {
	if (!location.hostname.includes("soundcloud.com")) return

	const og = AudioContext.prototype.createMediaElementSource
	AudioContext.prototype.createMediaElementSource = function (...args) {
		const out = og.apply(this, [document.createElement("audio")])
		return out
	}
}

function ensureBaidu() {
	return
	if (!location.hostname.includes("pan.baidu.com")) return
	let ua = navigator.userAgent

	ua = ua.replace("Windows NT", "Windоws NT")
	ua = ua.replace("Macintosh", "Macintоsh")
	ua = ua.replace("Chrome", "Chrоme")
	ua = ua.replace("Firefox", "Firefоx")
	ua = ua.replace("Edg", "Eԁg")
	ua = ua.replace("Safari", "Sаfari")

	const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent")
	Object.defineProperty(Navigator.prototype, "userAgent", {
		...desc,
		get: function () {
			return ua
		},
	})
}

class GhostMode {
	active = false
	tempTimeout?: number
	dummyAudio = new Audio()
	ogDesc = {
		playbackRate: Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "playbackRate"),
		defaultPlaybackRate: Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "defaultPlaybackRate"),
	}
	// The rates the page sees. Weak, since every media element the page ever sets a rate on lands here.
	coherence = this.newCoherence()
	private newCoherence() {
		return {
			playbackRate: new native.WeakMap() as WeakMap<HTMLMediaElement, number>,
			defaultPlaybackRate: new native.WeakMap() as WeakMap<HTMLMediaElement, number>,
		}
	}
	constructor() {
		for (let key of ["playbackRate", "defaultPlaybackRate"] as ("playbackRate" | "defaultPlaybackRate")[]) {
			const ogDesc = this.ogDesc[key]
			const self = this

			try {
				Object.defineProperty(HTMLMediaElement.prototype, key, {
					configurable: true,
					enumerable: true,
					get: function () {
						self.ogDesc[key].get.call(this)
						const coherence = self.coherence[key]
						return self.active
							? native.weakMap.has.call(coherence, this)
								? native.weakMap.get.call(coherence, this)
								: 1
							: ogDesc.get.call(this)
					},
					set: function (newValue) {
						if (self.active && !(this instanceof native.HTMLMediaElement)) {
							self.ogDesc[key].set.call(this, newValue)
						}
						try {
							const coherence = self.coherence[key]
							const previous = native.weakMap.get.call(coherence, this)
							let output = ogDesc.set.call(self.active ? self.dummyAudio : this, newValue)
							let rate = ogDesc.get.call(self.active ? self.dummyAudio : this)
							native.weakMap.set.call(coherence, this, rate)
							// Ghost keeps the page's change off the real media, so tell the isolated world, which applies
							// it when the user allows website speed changes and just used the site's controls. Changes
							// before the media has loaded anything are the site's reset for a new video.
							if (
								self.active &&
								key === "playbackRate" &&
								rate !== previous &&
								this instanceof native.HTMLMediaElement &&
								native.readyState.call(this)
							)
								client?.send({ type: "SITE_RATE", value: rate })
							return output
						} catch (err) {
							throw err
						}
					},
				})
			} catch (err) {}
		}
	}
	activate = () => {
		if (this.tempTimeout) {
			clearTimeout(this.tempTimeout)
			delete this.tempTimeout
		}
		if (this.active) return
		this.active = true

		// A WeakMap can't be cleared, so start fresh ones.
		const coherence = (this.coherence = this.newCoherence())
		forEachMedia((m) => {
			native.weakMap.set.call(coherence.playbackRate, m, this.ogDesc.playbackRate.get.call(m))
			native.weakMap.set.call(coherence.defaultPlaybackRate, m, this.ogDesc.defaultPlaybackRate.get.call(m))
		})
	}
	deactivate = () => {
		if (this.tempTimeout) {
			clearTimeout(this.tempTimeout)
			delete this.tempTimeout
		}
		if (!this.active) return
		this.active = false
	}
	activateFor = (ms: number) => {
		if (this.active) return
		this.activate()
		this.tempTimeout = window.setTimeout(this.deactivate, ms)
	}
}

class StratumClient {
	#parasite = document.createElement("div")
	#parasiteRoot = this.#parasite.attachShadow({ mode: "open" })
	// The page shares this world's Math.random and can recover its outputs, so the key comes from crypto.
	#key = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join("")
	#serverName = `GS_SERVER_${this.#key}`
	#clientName = `GS_CLIENT_${this.#key}`

	constructor() {
		this.#parasite.id = "GS_PARASITE"
		this.#parasiteRoot.addEventListener(this.#clientName, this.handle, { capture: true })
		document.documentElement.appendChild(this.#parasite)
		this.#parasite.dispatchEvent(new CustomEvent("GS_INIT", { detail: this.#key }))
		this.#parasite.remove()
	}
	handle = (e: CustomEvent) => {
		native.stopImmediatePropagation.call(e)
		let data: any
		try {
			e.detail && (data = native.JSON.parse(e.detail))
		} catch (err) {}

		if (!data) return

		if (data.type === "SEEK_NETFLIX") {
			seekNetflix(data.value)
		} else if (data.type === "GHOST") {
			data.off ? ghostMode.deactivate() : ghostMode.activate()
		} else if (data.type === "DOUYIN_SPEED" && IS_DOUYIN) {
			douyinSpeed = douyinSpeed || new DouyinSpeed()
			douyinSpeed.update(data.speed)
		} else if (data.type === "DOUYIN_SEEK" && IS_DOUYIN) {
			seekDouyin(data.index, data.value, data.relative, data.autoPause, data.wraparound)
		} else if (data.type === "DOUYIN_TIME" && IS_DOUYIN) {
			this.send({ type: "DOUYIN_TIME", index: data.index, timeline: readDouyinTimeline(data.index) })
		} else if (data.type === "YOUTUBE_SYNC" && IS_YOUTUBE) {
			// Read the saved native getter even when Ghost Mode spoofs the page's rate.
			youtubeCaptions = youtubeCaptions || new YoutubeCaptions((video) => ghostMode.ogDesc.playbackRate.get.call(video))
			youtubeCaptions.update(data.enabled === true)
			youtubeLive = youtubeLive || new YoutubeLive((value) => this.send({ type: "YOUTUBE_LIVE", value }))
			youtubeLive.update(data.enabled === true)
		}
	}
	send = (data: any) => {
		native.dispatchEvent.call(
			this.#parasiteRoot,
			new native.CustomEvent(this.#serverName, { detail: native.JSON.stringify({ type: "MSG", data }) }),
		)
	}
	wiggleOn = (parent: HTMLElement | ShadowRoot) => {
		native.appendChild.call(parent, this.#parasite)
		native.dispatchEvent.call(this.#parasiteRoot, new native.CustomEvent(this.#serverName, { detail: native.JSON.stringify({ type: "WIGGLE" }) }))
		native.elementRemove.call(this.#parasite)
	}
}

main()
