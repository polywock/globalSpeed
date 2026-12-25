import debounce from "lodash.debounce"
import { gvar } from "@/globalVar"
import { IterableWeakSet } from "@/utils/IterableWeakSet"
import { MEDIA_PROGRESS_PORT, MediaProgressMessage, MediaSeekMessage } from "@/utils/mediaProgress"
import { getShadow } from "@/utils/nativeUtils"
import { conformSpeed } from "../../utils/configUtils"
import { assertType, between, randomId } from "../../utils/helper"
import { applyMediaEvent, getMediaTimeline, MediaEvent, resetRateLimit } from "./utils/applyMediaEvent"
import { generateScopeState } from "./utils/genMediaInfo"
import { IS_DISNEY } from "./utils/isWebsite"
import { getLiveSafeSpeed, updateLiveLock } from "./utils/liveEdge"

const EVENTS_LAST_PLAYED = new Set(["pause", "playing", "timeupdate"])

export class MediaTower {
	scopeStorageKey: string
	media = new IterableWeakSet<HTMLMediaElement>()
	docs = new IterableWeakSet<Window | ShadowRoot>()
	newDocCallbacks: Set<(doc: Window | ShadowRoot) => void> = new Set()
	forceSpeedCallbacks: Set<() => void> = new Set()
	observer: IntersectionObserver
	trackFps = true
	// Playback starts, not timeupdates or pauses: concurrent players must not
	// steal the circle from each other on every tick or when one is paused.
	private circlePlayOrder = new WeakMap<HTMLMediaElement, number>()
	private circlePlayCounter = 0
	previousTimeUpdate: TimeUpdateInfo
	private progressPorts = new Set<chrome.runtime.Port>()

	constructor() {
		chrome.runtime.onConnect.addListener(this.handleProgressConnect)
		this.processDoc(window)
		gvar.os.stratumServer.wiggleCbs.add(this.handleWiggle)
		gvar.os.detectOpen.cbs.add(this.handleDetectOpen)
		window.addEventListener("beforeunload", this.handleUnload, { capture: true })
		window.addEventListener("blur", this.handleBlur, { capture: true, passive: true })
	}
	private handleProgressConnect = (port: chrome.runtime.Port) => {
		if (port.name !== MEDIA_PROGRESS_PORT) return
		this.progressPorts.add(port)
		const handleMessage = (message: MediaSeekMessage) => {
			if (message?.type !== "SEEK" || typeof message.key !== "string" || !Number.isFinite(message.time)) return
			const media = [...this.media].find((m) => m.gsKey === message.key)
			if (!media?.readyState) return
			const { duration } = getMediaTimeline(media)
			if (duration === null) return
			try {
				applyMediaEvent(media, { type: "SEEK", value: Math.max(0, Math.min(duration, message.time)), relative: false })
			} catch {
				// A source can become unavailable between the snapshot and the seek.
			} finally {
				this.sendProgressDeb()
			}
		}
		const disconnect = () => {
			this.progressPorts.delete(port)
			port.onMessage.removeListener(handleMessage)
			port.onDisconnect.removeListener(disconnect)
			if (!this.progressPorts.size) this.sendProgressDeb.cancel()
		}
		port.onMessage.addListener(handleMessage)
		port.onDisconnect.addListener(disconnect)
		this.sendProgress(port)
	}
	private sendProgress = (onlyPort?: chrome.runtime.Port) => {
		if (!this.progressPorts.size) return
		const message: MediaProgressMessage = {
			type: "PROGRESS",
			media: [...this.media].map((m) => ({ key: m.gsKey, ...getMediaTimeline(m) })),
		}
		for (const port of onlyPort ? [onlyPort] : this.progressPorts) {
			try {
				port.postMessage(message)
			} catch {
				this.progressPorts.delete(port)
			}
		}
	}
	private sendProgressDeb = debounce(() => this.sendProgress(), 100, { leading: true, trailing: true, maxWait: 250 })
	private handleProgressEvent = (e: Event) => {
		if (!e.isTrusted || e.processed || !(e.target instanceof HTMLMediaElement)) return
		e.processed = true
		this.processMedia(e.target)
		if (e.type === "seeked" || e.type === "durationchange") this.updateLiveLock(e.target, e.type === "seeked")
		if (this.progressPorts.size) this.sendProgressDeb()
		this.refreshCircleTarget()
	}
	updateLiveLock = (elem: HTMLMediaElement, canRelease?: boolean) => {
		// Disney+ movies seem to pass for live: skipping past the buffer left them stuck at 1x until the next skip.
		if (IS_DISNEY) return
		if (updateLiveLock(elem, canRelease)) this.forceSpeedCallbacks.forEach((cb) => cb())
	}
	private handleDetectOpen = () => {
		this.observer?.disconnect()
		this.ensureEventListeners()
		window.addEventListener("beforeunload", this.handleUnload, { capture: true })
		window.addEventListener("blur", this.handleBlur, { capture: true, passive: true })
		this.handleUnload()
	}
	private handleUnload = () => {
		if (!this.scopeStorageKey) return
		try {
			chrome.storage.session.remove(this.scopeStorageKey)
		} catch (err) {}
	}
	private handleBlur = (e: PointerEvent) => {
		let doc: DocumentOrShadowRoot = document
		while (true) {
			doc = getShadow(doc.activeElement as HTMLElement)
			if (doc) {
				this.processDoc(doc as ShadowRoot)
			} else {
				break
			}
		}
	}
	private observe = (video: HTMLVideoElement) => {
		if (!window.IntersectionObserver) return
		this.observer = this.observer || new IntersectionObserver(this.handleObservation, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] })
		this.observer.observe(video)
	}
	private reobserve = (video: HTMLVideoElement) => {
		this.observer.unobserve(video)
		this.observer.observe(video)
	}
	reobserveAllVideos = () => {
		this.media.forEach((m) => {
			if (m instanceof HTMLVideoElement && m.duration) this.reobserve(m)
		})
	}
	private handleObservation: IntersectionObserverCallback = (entries) => {
		entries.forEach((entry) => {
			;(entry.target as HTMLVideoElement).intersectionRatio = entry.intersectionRatio
		})
		this.sendUpdateDeb()

		this.refreshCircleTarget()
	}
	refreshCircleTarget = () => {
		const circle = gvar.os.circle
		if (!circle || circle.downAt) return
		let activeVideo: HTMLVideoElement
		let latestPlay = -1
		for (const media of this.media) {
			if (!(media instanceof HTMLVideoElement) || !media.isConnected || !(media.duration > 10) || !(media.intersectionRatio > 0.5)) continue
			const order = this.circlePlayOrder.get(media) ?? 0
			if (order > latestPlay || (order === latestPlay && media === circle.video)) {
				activeVideo = media
				latestPlay = order
			}
		}

		if (activeVideo) {
			circle.start(activeVideo)
		} else {
			circle.stop()
		}
	}
	private handleWiggle = (parent: Node & ParentNode) => {
		if (parent instanceof ShadowRoot) {
			this.processDoc(parent)
		} else if (parent instanceof HTMLMediaElement) {
			this.processMedia(parent)
		}
	}
	public processDoc = (doc: Window | ShadowRoot) => {
		if (this.docs.has(doc)) return
		this.docs.add(doc)
		this.ensureDocEventListeners(doc)
		this.newDocCallbacks.forEach((cb) => cb(doc))
	}
	private processMedia = (elem: HTMLMediaElement) => {
		if (this.media.has(elem)) return
		// Handle media first discovered after playback has already started.
		if (!elem.paused && !elem.ended && !this.circlePlayOrder.has(elem)) this.circlePlayOrder.set(elem, ++this.circlePlayCounter)
		elem.gsKey = elem.gsKey || randomId()
		const rootNode = elem?.getRootNode()
		rootNode instanceof ShadowRoot && this.processDoc(rootNode)

		this.ensureMediaEventListeners(elem)
		elem instanceof HTMLVideoElement && this.observe(elem)
		this.media.add(elem)
		this.queueUpdate()
		if (this.progressPorts.size) this.sendProgressDeb()

		this.forceSpeedCallbacks.forEach((cb) => cb())
		this.refreshCircleTarget()
	}
	private ensureDocEventListeners = (doc: Window | ShadowRoot) => {
		for (const event of ["seeking", "seeked", "durationchange", "ended"]) {
			doc.addEventListener(event, this.handleProgressEvent, { capture: true, passive: true })
		}
		doc.addEventListener("play", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("playing", this.handleInterrupt, { capture: true, passive: true })
		doc.addEventListener("timeupdate", this.handleMediaEventTimeUpdate, { capture: true, passive: true })
		doc.addEventListener("pause", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("volumechange", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("loadedmetadata", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("emptied", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("enterpictureinpicture", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("leavepictureinpicture", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("fullscreenchange", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("webkitfullscreenchange", this.handleMediaEvent, { capture: true, passive: true })
		doc.addEventListener("ratechange", this.handleMediaEvent, { capture: true, passive: true })
	}
	private ensureMediaEventListeners = (elem: HTMLMediaElement) => {
		for (const event of ["seeking", "seeked", "durationchange", "ended"]) {
			elem.addEventListener(event, this.handleProgressEvent, { capture: true, passive: true })
		}
		elem.addEventListener("timeupdate", this.handleMediaEventTimeUpdate, { capture: true, passive: true })
		elem.addEventListener("play", this.handleMediaEvent, { capture: true, passive: true })
		elem.addEventListener("playing", this.handleInterrupt, { capture: true, passive: true })
		elem.addEventListener("pause", this.handleMediaEvent, { capture: true, passive: true })
		elem.addEventListener("volumechange", this.handleMediaEvent, { capture: true, passive: true })
		elem.addEventListener("loadedmetadata", this.handleMediaEvent, { capture: true, passive: true })
		elem.addEventListener("emptied", this.handleMediaEvent, { capture: true, passive: true })
		elem.addEventListener("ratechange", this.handleMediaEvent, { capture: true, passive: true })
	}
	public ensureEventListeners = () => {
		this.docs.forEach((doc) => this.ensureDocEventListeners(doc))
		this.media.forEach((media) => this.ensureMediaEventListeners(media))
	}
	private handleInterrupt = (e: Event) => {
		if (e.processed) return
		e.processed = true
		delete this.previousTimeUpdate
		this.forceSpeedCallbacks.forEach((cb) => cb())
	}
	private handleMediaEventTimeUpdate = (e: Event) => {
		if (!e.isTrusted || e.processed) return
		if (!(e.target instanceof HTMLMediaElement)) return
		e.processed = true
		assertType<HTMLVideoElement>(e.target)
		e.target.gsLastPlayed = Date.now()
		this.processMedia(e.target)
		this.updateLiveLock(e.target)

		if (this.trackFps) {
			const tu = {
				key: e.target.gsKey,
				time: performance.now(),
				frames: (e.target as any).webkitDecodedFrameCount ?? e.target.getVideoPlaybackQuality?.()?.totalVideoFrames,
			}
			processFpsTracker(e.target, tu, this.previousTimeUpdate)
			this.previousTimeUpdate = tu
		} else {
			delete this.previousTimeUpdate
		}

		// A shadow-root event can lose its target after dispatch. Process it now and
		// debounce only publishing the media snapshot, never the Event itself.
		this.sendTimeUpdateDeb()
		if (this.progressPorts.size) this.sendProgressDeb()
	}
	hiddenSpeedUpdateTimeout: number
	private handleMediaEvent = (e: Event) => {
		if (!e?.isTrusted) return
		if (e.processed) return
		e.processed = true

		let elem = e.target as HTMLMediaElement
		if (!elem || !(elem instanceof HTMLMediaElement)) return

		if (EVENTS_LAST_PLAYED.has(e.type)) elem.gsLastPlayed = Date.now()
		if (e.type === "loadedmetadata") elem.gsLoadedAt = Date.now()
		if (e.type === "play") this.circlePlayOrder.set(elem, ++this.circlePlayCounter)
		this.processMedia(elem)
		this.queueUpdate()
		if (this.progressPorts.size) this.sendProgressDeb()

		if (e.type === "ratechange") {
			gvar.ghostMode && e.stopImmediatePropagation()
			this.handleRateChange(elem)
			delete (e.target as HTMLMediaElement).gsFpsCount
			delete (e.target as HTMLMediaElement).gsFpsSum
			// this.playbackChangeCallbacks.forEach(cb => cb())
		} else if (e.type === "emptied") {
			delete elem.gsMarks
			delete elem.gsNameless
			delete elem.gsLiveLocked
			delete elem.gsLive
			resetRateLimit(elem)
		} else if (e.type === "play") {
			// Resuming after a pause leaves the playhead behind the live point.
			this.updateLiveLock(elem, true)
		} else if (e.type === "pause" || e.type === "playing") {
			this.handleInterrupt(e)
		}

		if (gvar.os.circle && (e.type === "play" || e.type === "loadedmetadata") && elem instanceof HTMLVideoElement) {
			this.reobserve(elem)
		}
		this.refreshCircleTarget()
	}
	sendUpdate = () => {
		if (!chrome.runtime?.id) return gvar.os.handleOrphan()
		if (!gvar.tabInfo) return
		if (!this.scopeStorageKey) {
			this.scopeStorageKey = `m:scope:${gvar.tabInfo.tabId}:${gvar.tabInfo.frameId}`
		}
		const scope = generateScopeState(gvar.tabInfo, [...this.media])
		const override = { [this.scopeStorageKey]: scope }
		if (chrome.storage.session) {
			return chrome.storage.session.set(override)
		} else {
			return chrome.runtime.sendMessage({ type: "SET_SESSION", override } as Messages)
		}
	}
	private updateQueued = false
	/**
	 * Sends one update for everything changed in the current task, such as a page revealing many videos at
	 * once, since each update measures every media element. Unlike a debounce it isn't delayed, because
	 * shortcuts read values like volume from this snapshot.
	 */
	queueUpdate = () => {
		if (this.updateQueued) return
		this.updateQueued = true
		queueMicrotask(() => {
			this.updateQueued = false
			this.sendUpdate()
		})
	}
	private sendUpdateDeb = debounce(this.sendUpdate, 500, { leading: true, trailing: true, maxWait: 2000 })
	private sendTimeUpdateDeb = debounce(this.sendUpdate, 5000, { leading: true, trailing: true, maxWait: 5000 })
	applyMediaEventTo = (event: MediaEvent, key?: string, longest?: boolean) => {
		let targets = [...this.media].filter((v) => v.readyState)

		if (key) {
			targets = targets.filter((v) => v.gsKey === key)
		} else if (longest) {
			targets = targets.sort((a, b) => b.duration - a.duration).slice(0, 1)
		}

		if (targets.length === 0) return

		let media = [...this.media]
		targets.forEach((state) => {
			applyMediaEvent(
				media.find((v) => v.gsKey === state.gsKey),
				event,
			)
		})
	}
	/**
	 * Hands a rate the page set itself to "Follow website speed changes". Rates the extension applied are
	 * ignored, as is the browser's reset when a new source loads. Ghost Mode hides page changes entirely.
	 */
	private handleRateChange = (elem: HTMLMediaElement) => {
		if (gvar.ghostMode || elem.readyState === HTMLMediaElement.HAVE_NOTHING || elem.gsAppliedRate == null) return
		if (Math.abs(elem.playbackRate - elem.gsAppliedRate) < 0.001) return
		gvar.os.speedSync.adoptSiteSpeed(elem.playbackRate, elem)
	}
	applySpeedToAll = (speed: number, freePitch: boolean) => {
		if (!speed) return
		speed = conformSpeed(speed)
		this.media.forEach((media) => {
			applyMediaEvent(media, { type: "PLAYBACK_RATE", value: getLiveSafeSpeed(media, speed), freePitch })
		})
	}
}

type TimeUpdateInfo = {
	key: string
	time: number
	frames: number
}

function processFpsTracker(e: HTMLVideoElement, tu: TimeUpdateInfo, ptu: TimeUpdateInfo) {
	if (!ptu || ptu.key !== tu.key) return

	const elapsed = tu.time - ptu.time
	const frames = tu.frames - ptu.frames
	const fps = frames / (elapsed / 1000) / e.playbackRate

	if (isNaN(fps)) return

	if (e.gsFpsCount > 5) {
		const storedFps = e.gsFpsSum / e.gsFpsCount
		if (!between(storedFps * 0.5, storedFps * 1.5, fps)) return
	}

	e.gsFpsSum = (e.gsFpsSum || 0) + fps
	e.gsFpsCount = (e.gsFpsCount || 0) + 1

	if (e.gsFpsCount > 200) {
		e.gsFpsSum /= 10
		e.gsFpsCount /= 10
	}
}
