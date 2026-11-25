import { clsx, type ClassValue } from "clsx"
import { produce as produceImmer } from "immer"
import { twMerge } from "tailwind-merge"
import { gvar } from "@/globalVar"
import { IS_FIREFOX_BUILD } from "./buildFlags"

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs))
}

export function clamp(min: number, max: number, value: number) {
	let clamped = value
	if (min != null) {
		clamped = Math.max(min, clamped)
	}
	if (max != null) {
		clamped = Math.min(max, clamped)
	}
	return clamped
}

export function between(min: number, max: number, value: number) {
	return value >= min && value <= max
}

export function wraparound(min: number, max: number, value: number) {
	const delta = max - min + 0.00000000001
	if (max < min) {
		;[min, max] = [max, min]
	}
	if (value < min) {
		return round(max - ((min - value) % delta), 6)
	}
	if (value > max) {
		return round(min + ((value - max) % delta), 6)
	}
	return value
}

export function round(value: number, precision: number): number {
	const scalar = 10 ** precision
	return Math.round(value * scalar) / scalar
}

export function roundTo(value: number, nearest: number): number {
	return round(Math.round(value / nearest) * nearest, 6)
}

export function randomNumber(min: number, max: number) {
	return Math.floor(Math.random() * (max - min)) + min
}

export function randomId() {
	return Math.ceil(Math.random() * 1e10).toString()
}

export const getFirefoxVersion = (() => {
	let cached: number | null | undefined
	return () => {
		if (cached !== undefined) return cached
		const firefoxInfo = navigator.userAgent.split(" ").find((v) => v.includes("Firefox/"))
		if (firefoxInfo) {
			const version = parseInt(firefoxInfo.slice(8))
			if (version > 1) return (cached = version)
		}
		return (cached = null)
	}
})()

export const isEdge = (() => {
	let cached: boolean | undefined
	return () => {
		return (cached ??= navigator.userAgent.includes("Edg"))
	}
})()

export const isMac = (() => {
	let cached: boolean | undefined
	return () => {
		return (cached ??= navigator.userAgent.includes("Mac OS"))
	}
})()

export const isMobile = (() => {
	let cached: boolean | undefined
	return () => {
		if (cached !== undefined) return cached
		let data = (navigator as any).userAgentData
		if (data) {
			return (cached ??= data.mobile)
		}
		return (cached ??= /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent))
	}
})()

export function isFirefoxMobile() {
	return IS_FIREFOX_BUILD && isMobile()
}

export function chunkByPredicate<T>(arr: T[], predicate: (v: T) => boolean) {
	let passed: T[] = []
	let failed: T[] = []
	arr.forEach((v) => {
		if (predicate(v)) {
			passed.push(v)
		} else {
			failed.push(v)
		}
	})
	return [passed, failed]
}

export function formatDomain(domain: string) {
	let separated = domain.split(/\./g)
	if (separated.length < 3) return domain
	let [sd, d, tld] = separated

	let parts: string[] = [d, tld]
	if (sd !== "www") {
		parts.unshift(sd)
	}
	return parts.join(".")
}

export function formatDuration(secs: number, includePositive?: boolean) {
	let prefix = secs < 0 ? "-" : includePositive ? "+" : ""
	secs = Math.abs(secs)
	const mins = secs / 60
	const hours = mins / 60

	if (hours >= 100) {
		return ""
	} else if (hours > 1) {
		return `${prefix}${Math.floor(hours)}:${Math.floor(mins % 60)
			.toString()
			.padStart(2, "0")}:${Math.floor(secs % 60)
			.toString()
			.padStart(2, "0")}`
	} else {
		return `${prefix}${Math.floor(mins).toString().padStart(1, "0")}:${Math.floor(secs % 60)
			.toString()
			.padStart(2, "0")}`
	}
}

export function moveItem<T>(list: T[], test: ((v: T) => boolean) | number, to: "D" | "U" | number) {
	let idx = typeof test === "number" ? test : list.findIndex(test)
	let item = list[idx]
	let newIdx: number
	if (typeof to === "number") {
		newIdx = clamp(0, list.length - 1, to)
	} else {
		const down = to === "D"
		newIdx = clamp(0, list.length - 1, idx + (down ? 1 : -1))
	}
	list.splice(idx, 1)
	list.splice(newIdx, 0, item)
	return idx
}

export function lerp(lb: number, rb: number, normal: number) {
	return lb + normal * (rb - lb)
}

export function inverseLerp(lb: number, rb: number, value: number) {
	return (value - lb) / (rb - lb)
}

export function areYouSure() {
	return confirm(gvar.gsm.options.help.areYouSure)
}

/** Appended straight to document.body, so it carries its own styling rather than inheriting any. */
const FEEDBACK_CLASS = "FeedbackText fixed z-[99999999999] rounded-lg bg-tooltip p-[10px] whitespace-break-spaces text-tooltip-foreground"

export function feedbackText(text: string, pos?: { x?: number; y?: number }, decay?: number) {
	const div = document.createElement("div")
	if ((window as any).feedbackDiv) {
		;(window as any).feedbackDiv.remove()
	}
	;(window as any).feedbackDiv = div
	div.textContent = text
	div.className = FEEDBACK_CLASS
	div.style.left = `${pos?.x || 0}px`
	div.style.top = `${pos?.y || 0}px`

	document.body.appendChild(div)
	if (pos?.x == null || pos?.y == null) {
		let b = div.getBoundingClientRect()
		if (pos?.x == null) div.style.left = `calc((100vw - ${b.width}px) / 2)`
		if (pos?.y == null) div.style.top = `calc((100vh - ${b.height}px) / 2)`
	}

	window.addEventListener(
		"pointerdown",
		(e) => {
			div.remove()
		},
		{ once: true },
	)

	window.addEventListener(
		"wheel",
		(e) => {
			div.remove()
		},
		{ once: true },
	)

	setTimeout(() => {
		div.remove()
	}, decay || 1000)
}

export function domRectGetOffset(rect: DOMRect, xOffset = 10, yOffset = 10, topLeft?: boolean) {
	if (topLeft) return { x: rect.x + xOffset, y: rect.y - yOffset }
	return { x: rect.x + rect.width + xOffset, y: rect.y - rect.height - yOffset }
}

export function assertType<T>(value: any): asserts value is T {}

/** Very limited comparison */
export function deepEqual(a: any, b: any) {
	if (a === b) return true

	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
		return false
	}

	const keysA = Object.keys(a)

	if (keysA.length !== Object.keys(b).length) return false

	for (const key of keysA) {
		if (!b.hasOwnProperty(key)) return false
		if (!deepEqual(a[key], b[key])) return false
	}

	return true
}

export function timeout(ms: number) {
	return new Promise((res, rej) => {
		setTimeout(() => res(true), ms)
	})
}

export function listToDict<V>(arr: string[], val: V): { [key: string]: V } {
	return Object.fromEntries(arr.map((k) => [k, val]))
}

export function findRemoveFromArray<V>(arr: V[], test: (v: V) => boolean) {
	const idx = arr.findIndex(test)
	if (idx >= 0) {
		arr.splice(idx, 1)
	}
}

/** Note: the markup is sanitized, so style/href/src attributes on it are dropped. Set those on the returned element instead. */
export function createElement(v: string) {
	const parsed = new DOMParser().parseFromString(v, "text/html")
	// Markup starting with a head-only tag (<title>, <meta>, ...) is hoisted out of the body.
	const element = parsed.body.firstElementChild ?? parsed.head.firstElementChild
	if (!element) throw new Error("Expected markup to contain an element")
	return sanitizeParsedElement(element)
}

/** Note: the markup is sanitized, so style/href attributes and <use>/<image> nodes on it are dropped. */
export function createSVGElement(v: string) {
	// Parsed as HTML rather than XML on purpose. The HTML parser switches to foreign content
	// inside <svg>, so it still applies the SVG attribute case fix-ups (stdDeviation, tableValues,
	// xlink:href, ...) while staying lenient about hand-written filter markup: unclosed primitives,
	// bare "&", and undeclared prefixes would all be fatal under image/svg+xml.
	const parsed = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${v.trim()}</svg>`, "text/html")
	const element = parsed.body.firstElementChild?.firstElementChild
	if (!element) throw new Error("Invalid SVG markup")
	return sanitizeParsedElement(element) as unknown as SVGElement
}

const BLOCKED_MARKUP_ELEMENTS = new Set(["script", "style", "iframe", "object", "embed", "link", "meta", "foreignobject", "image", "use"])
const BLOCKED_MARKUP_ATTRIBUTES = new Set(["href", "src", "srcdoc", "style", "formaction"])

/**
 * Markup parsed by the helpers is inert initially, but its handlers and external
 * references would become active after it is adopted into the live document.
 */
function sanitizeParsedElement<T extends Element>(root: T): T {
	if (BLOCKED_MARKUP_ELEMENTS.has(root.localName.toLowerCase())) throw new Error(`Unsafe markup element: ${root.localName}`)

	const elements = [root, ...root.querySelectorAll("*")]
	for (const element of elements) {
		if (BLOCKED_MARKUP_ELEMENTS.has(element.localName.toLowerCase())) {
			element.remove()
			continue
		}

		for (const attribute of [...element.attributes]) {
			const name = attribute.localName.toLowerCase()
			if (name.startsWith("on")) {
				element.removeAttributeNode(attribute)
				continue
			}
			if (!BLOCKED_MARKUP_ATTRIBUTES.has(name)) continue
			// Same-document references (<feImage href="#id">, gradient inheritance, ...) can't reach
			// the network or run script, so they stay; every other URL-bearing value is dropped.
			if (name === "href" && attribute.value.trim().startsWith("#")) continue
			element.removeAttributeNode(attribute)
		}
	}
	return root
}

export function getPopupSize() {
	if (typeof screen === "undefined" || !screen) return { width: 1000, height: 800, left: 200, top: 200 }

	const width = Math.min(screen.width - 100, 1000)
	const height = Math.min(screen.height - 100, 800)
	const safeScreenLeft = typeof screenLeft === "number" && Number.isFinite(screenLeft) ? screenLeft : 0
	const safeScreenTop = typeof screenTop === "number" && Number.isFinite(screenTop) ? screenTop : 0
	return {
		width,
		height,
		left: safeScreenLeft + (screen.width - width) / 2,
		top: safeScreenTop + (screen.height - height) / 2,
	}
}

type PopupRect = {
	left?: number
	top?: number
	width?: number
	height?: number
}

// Ensure popup bounds stay valid after display setup changes (detached monitor, resolution changes, etc.).
export function sanitizePopupRect(rect?: PopupRect): PopupRect {
	const fallback = getPopupSize()
	let width = Number.isFinite(rect?.width) ? Math.round(rect.width) : Math.round(fallback.width)
	let height = Number.isFinite(rect?.height) ? Math.round(rect.height) : Math.round(fallback.height)
	width = Math.max(120, width)
	height = Math.max(120, height)

	const hasScreen =
		typeof screen !== "undefined" &&
		!!screen &&
		Number.isFinite(screen.width) &&
		Number.isFinite(screen.height) &&
		typeof screenLeft === "number" &&
		Number.isFinite(screenLeft) &&
		typeof screenTop === "number" &&
		Number.isFinite(screenTop)

	if (!hasScreen) {
		return {
			width,
			height,
			...(Number.isFinite(rect?.left) ? { left: Math.round(rect.left) } : {}),
			...(Number.isFinite(rect?.top) ? { top: Math.round(rect.top) } : {}),
		}
	}

	const screenWidth = Math.max(320, Math.round(screen.width))
	const screenHeight = Math.max(240, Math.round(screen.height))
	width = Math.min(width, Math.max(120, screenWidth - 40))
	height = Math.min(height, Math.max(120, screenHeight - 40))

	let left = Number.isFinite(rect?.left) ? Math.round(rect.left) : Math.round(fallback.left)
	let top = Number.isFinite(rect?.top) ? Math.round(rect.top) : Math.round(fallback.top)

	// Chrome requires the window to be at least 50% visible on screen.
	const minLeft = Math.round(screenLeft - width / 2)
	const maxLeft = Math.round(screenLeft + screenWidth - width / 2)
	const minTop = Math.round(screenTop - height / 2)
	const maxTop = Math.round(screenTop + screenHeight - height / 2)
	left = clamp(minLeft, maxLeft, left)
	top = clamp(minTop, maxTop, top)

	return { left, top, width, height }
}

export async function createWindowWithSafeBounds(createData: chrome.windows.CreateData) {
	const hasBounds =
		Number.isFinite(createData.left) || Number.isFinite(createData.top) || Number.isFinite(createData.width) || Number.isFinite(createData.height)

	const withSafeBounds: chrome.windows.CreateData = hasBounds
		? {
				...createData,
				...sanitizePopupRect({
					left: createData.left,
					top: createData.top,
					width: createData.width,
					height: createData.height,
				}),
			}
		: createData

	try {
		return await chrome.windows.create(withSafeBounds)
	} catch (err) {
		const { left, top, ...withoutPosition } = withSafeBounds
		try {
			return await chrome.windows.create(withoutPosition)
		} catch (err2) {
			const { width, height, ...withoutBounds } = withoutPosition
			return chrome.windows.create(withoutBounds)
		}
	}
}

export function extractClient(e: PointerEvent | TouchEvent | MouseEvent) {
	let clientX: number
	let clientY: number
	if (globalThis.TouchEvent && e instanceof globalThis.TouchEvent) {
		if (e.touches[0]) {
			clientX = e.touches[0].clientX
			clientY = e.touches[0].clientY
		} else {
			clientX = e.changedTouches[0]?.clientX
			clientY = e.changedTouches[0]?.clientY
		}
	} else {
		clientX = (e as PointerEvent).clientX
		clientY = (e as PointerEvent).clientY
	}
	return { clientX, clientY }
}

export function replaceArgs(raw: string, args: string[]) {
	let idx = 0
	for (let arg of args) {
		raw = raw.replaceAll(`$${++idx}`, arg)
	}
	return raw
}

let cachedIsDip: { result: boolean }
export function isDipWindow() {
	if (cachedIsDip) return cachedIsDip.result
	try {
		// Not known until the page receives its PiP window, so a blank window with an opener isn't cached yet.
		if (isPendingDipCandidate()) return false
		cachedIsDip = { result: window.opener.documentPictureInPicture.window === window }
	} catch {
		cachedIsDip = { result: false }
	}
	return cachedIsDip.result
}

function isPendingDipCandidate() {
	return window.top === window && location.href === "about:blank" && !!window.opener && !window.opener.documentPictureInPicture?.window
}

/**
 * The content script runs while the browser creates a Document PiP window, before the page receives it, so
 * isDipWindow() is false at first. A blank window with an opener waits briefly to find out; others don't.
 */
export async function waitForDipWindow() {
	for (let i = 0; i < 20; i++) {
		try {
			if (!isPendingDipCandidate()) break
		} catch {
			break
		}
		await timeout(50)
	}
	return isDipWindow()
}

let cachedDomainResult: { result: ReturnType<typeof parseDomain> }
export function parseDomain(hostname: string): { baseName: string; registeredDomain: string } {
	if (cachedDomainResult) return cachedDomainResult.result
	cachedDomainResult = { result: _parseDomain(hostname) }
	return cachedDomainResult.result
}

function _parseDomain(hostname: string): { baseName: string; registeredDomain: string } {
	const parts = hostname.toLowerCase().split(".")
	if (parts.length < 2) {
		return { baseName: parts[0], registeredDomain: parts[0] }
	}

	let domainParts: string[]

	if (parts[0] === "www" && parts.length > 1) {
		domainParts = parts.slice(1)
	} else {
		const ccSLDs: Record<string, string[]> = {
			uk: ["co", "org", "ac", "gov", "mod", "nhs", "ltd", "plc", "me"],
			au: ["com", "net", "org", "edu", "gov", "asn", "id"],
			nz: ["ac", "co", "net", "org", "govt", "school", "geek", "gen", "maori"],
			in: ["co", "com", "net", "org", "firm", "gen", "ind", "ac", "ernet", "nic"],
			ng: ["com", "net", "org", "sch"],
			jp: ["co", "or", "ne", "ac", "ad", "ed", "go", "gr", "lg"],
			br: ["com", "net", "org", "gov", "edu", "mil"],
			cn: ["com", "net", "org", "gov", "edu", "mil"],
			ua: ["com", "net", "org", "gov", "edu"],
			za: ["co", "org", "net", "gov", "edu", "ac"],
			mx: ["com", "org", "net", "edu", "gob"],
			kr: ["co", "or", "ne", "re", "pe", "go", "ac", "hs", "ms"],
			pl: ["com", "net", "org", "edu", "gov"],
		}

		const tld = parts[parts.length - 1]
		const sld = parts[parts.length - 2]

		if (ccSLDs[tld]?.includes(sld) && parts.length >= 3) {
			domainParts = parts.slice(-3)
		} else {
			domainParts = parts.slice(-2)
		}
	}

	return {
		baseName: domainParts[0],
		registeredDomain: domainParts.join("."),
	}
}

function escapeRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

let cachedRemoveDomainResult: { result: string; title: string; baseName: string; registeredDomain: string }
export function removeDomainFromTitle(rawTitle: string, parsed: ReturnType<typeof parseDomain>) {
	if (
		cachedRemoveDomainResult &&
		cachedRemoveDomainResult.title === rawTitle &&
		cachedRemoveDomainResult.baseName === parsed?.baseName &&
		cachedRemoveDomainResult.registeredDomain === parsed?.registeredDomain
	)
		return cachedRemoveDomainResult.result
	cachedRemoveDomainResult = {
		title: rawTitle,
		baseName: parsed?.baseName,
		registeredDomain: parsed?.registeredDomain,
		result: _removeDomainFromTitle(rawTitle, parsed),
	}
	return cachedRemoveDomainResult.result
}

function _removeDomainFromTitle(rawTitle: string, parsed: ReturnType<typeof parseDomain>) {
	const title = rawTitle?.trim() || ""
	if (!title || !parsed || !parsed.baseName || !parsed.registeredDomain) return title

	const { baseName, registeredDomain } = parsed
	const siteNames = [`www.${registeredDomain}`, registeredDomain, baseName]
	if (registeredDomain.toLowerCase() === "bilibili.com") siteNames.push("哔哩哔哩", "嗶哩嗶哩")
	const sitePattern = siteNames.map(escapeRegex).join("|")
	const separator = "\\s*[-:：_|｜–—•·]+\\s*"
	const prefix = new RegExp(`^(?:${sitePattern})${separator}`, "i")
	const suffix = new RegExp(`${separator}(?:${sitePattern})$`, "i")

	// Only strip branding at the edges, including repeated suffixes such as _哔哩哔哩_bilibili.
	let result = title
	while (true) {
		const cleaned = result.replace(prefix, "").replace(suffix, "").trim()
		if (cleaned === result) break
		result = cleaned
	}

	// Compare site names without case, spacing, or punctuation; keep short and non-Latin titles.
	const normalize = (value: string) =>
		value
			.normalize("NFKC")
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]/gu, "")
	const normalized = normalize(result)
	if (!normalized || siteNames.some((name) => normalize(name) === normalized)) return null

	return result
}

export function capitalize(str: string): string {
	if (!str) return ""
	return str[0].toUpperCase() + str.slice(1).toLowerCase()
}

function getTopFrameOrigin() {
	if (location.ancestorOrigins) return location.ancestorOrigins[location.ancestorOrigins.length - 1]
}

export function getPracticalRuntimeUrl() {
	if (gvar.isTopFrame) return (isDipWindow() && getOpenerUrl()) || location.href
	return gvar.topFrameUrl || getTopFrameOrigin() || location.href || ""
}

/** A Document PiP window is about:blank, but same-origin with the page that opened it. */
function getOpenerUrl(): string {
	try {
		return window.opener.location.href
	} catch {}
}

export function walkGetKey(obj: any, keys: string[]): any {
	let current = obj
	for (let key of keys) {
		if (current == null || typeof current !== "object") return null
		current = current[key]
	}
	return current ?? null
}

export function produce<T>(base: T, recipe: (draft: T) => void): T {
	return produceImmer(base, recipe)
	const clone = structuredClone(base)
	recipe(clone)
	return clone
}
