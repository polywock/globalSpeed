import { gvar } from "@/globalVar"
import "./utils/session"
import "./utils/mediaPicker"
import "./utils/state"
import "./badge"
import "./rules"
import "notFirefox/background/capture"
import { migrateContextAudio, migrateSchema } from "@/background/utils/migrateSchema"
import { MediaEvent } from "@/contentScript/isolated/utils/applyMediaEvent"
import { getDefaultContext, getDefaultState } from "@/defaults"
import { AnyDict, Context, CONTEXT_KEYS, InitialContext, Keybind, KeybindMatch, KeybindMatchId, State, StateView, URLRule } from "@/types"
import { getLatestActiveTabInfo, TabInfo, tabToTabInfo } from "@/utils/browserUtils"
import { IS_FIREFOX_BUILD } from "@/utils/buildFlags"
import { findMatchingBrowserKeybinds, findMatchingMenuKeybinds, hasActiveParts, testURL } from "@/utils/configUtils"
import { syncContextMenu, syncContextMenuDeb } from "@/utils/contextMenus"
import { loadGsm } from "@/utils/gsm"
import { isMobile } from "@/utils/helper"
import { dumpConfig, fetchView, getKeysByPrefix, PREFIX_SETS, pushView, restoreConfig } from "@/utils/state"
import { rememberDipOpener, stateTabId, withContextTab } from "./utils/dip"
import { clearClosed } from "./utils/getAutoMedia"
import { buildItcInit, ProcessKeybinds, releaseTemporarySpeed, setValue, type SetValueInit } from "./utils/processKeybinds"
import { handlePromo } from "./utils/promo"

declare global {
	interface GlobalVar {
		installPromise: Promise<any>
	}
}

;(globalThis as any).gvar = gvar

async function onInstallAsync() {
	let stateView: State
	try {
		let config = await dumpConfig()
		if (!config.version) {
			config = (await chrome.storage.local.get<RecordAny>("config")).config
		}
		stateView = migrateSchema(config)
	} catch (err) {
		console.log("ERROR", err)
	}

	stateView = stateView || getDefaultState()

	await restoreConfig(stateView)
	await migratePinnedTabAudio()
	delete gvar.installPromise
}

/** Pinned tabs keep their context across an update, so convert their audio settings too. */
async function migratePinnedTabAudio() {
	try {
		const items = await chrome.storage.local.get()
		const contexts = new Map<string, any>()
		for (const key in items) {
			const m = key.match(/^t:(\d+):(audioFx|audioFxAlt|audioPan)$/)
			if (!m || items[key] == null) continue
			const ctx = contexts.get(m[1]) ?? {}
			ctx[m[2]] = items[key]
			contexts.set(m[1], ctx)
		}
		const set: RecordAny = {}
		const remove: string[] = []
		contexts.forEach((ctx, tabId) => {
			const before = JSON.stringify(ctx)
			migrateContextAudio(ctx)
			if (JSON.stringify(ctx) === before) return
			if (ctx.audioFx) set[`t:${tabId}:audioFx`] = ctx.audioFx
			if (ctx.audioFxAlt) set[`t:${tabId}:audioFxAlt`] = ctx.audioFxAlt
			remove.push(`t:${tabId}:audioPan`)
		})
		if (Object.keys(set).length) await chrome.storage.local.set(set)
		if (remove.length) await chrome.storage.local.remove(remove)
	} catch (err) {
		console.log("ERROR", err)
	}
}

let installedThisSession = false
gvar.sess.installCbs.add(() => {
	installedThisSession = true
	gvar.installPromise = onInstallAsync()
})

gvar.sess.safeCbs.add(async () => {
	// Session state must reset every time; null entries only need occasional cleanup.
	const items = Math.random() < 1 / 50 ? await chrome.storage.local.get() : undefined
	const keys = new Set(await getKeysByPrefix(PREFIX_SETS.SESSION, items))
	if (items) {
		for (const key in items) {
			if (items[key] == null) keys.add(key)
		}
	}
	if (keys.size) await chrome.storage.local.remove([...keys])

	chrome.storage.session?.setAccessLevel?.({ accessLevel: chrome.storage.AccessLevel.TRUSTED_AND_UNTRUSTED_CONTEXTS })
	// Tabs opened before an install or update lack the content script. At browser startup Chrome injects it itself.
	if (installedThisSession && !IS_FIREFOX_BUILD) ensureContentScripts()
})

let pendingStartupTabs: Map<number, chrome.tabs.Tab>
gvar.sess.safeStartupCbs.add(async () => {
	pendingStartupTabs ??= new Map((await chrome.tabs.query({})).map((tab) => [tab.id, tab]))
	const view = await fetchView({ pinByDefault: true, initialContext: true, customContext: true })
	if (!view.pinByDefault) return
	const results = await Promise.allSettled(
		[...pendingStartupTabs.values()].map(async (tab) => {
			await processNewTab(tab, view, true)
			pendingStartupTabs.delete(tab.id)
		}),
	)
	// Wait for every write before permitting a retry, and retain only failed tabs.
	const failure = results.find((result) => result.status === "rejected")
	if (failure?.status === "rejected") throw failure.reason
})

async function ensureContentScripts() {
	const tabs = (await chrome.tabs.query({ url: ["https://*/*", "http://*/*"] })) || []
	for (let tab of tabs) {
		if (tab.frozen || !tab.url) continue
		try {
			await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["isolated.js"] })
		} catch (err) {}
	}
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
	const rules = ((await fetchView(["rules"])).rules || []) as URLRule[]

	chrome.storage.local.remove([
		...[...CONTEXT_KEYS, "isPinned"].map((k) => `t:${tabId}:${k}`),
		...CONTEXT_KEYS.map((k) => `r:${tabId}:${k}`),
		...rules.map((r) => `s:ro:${tabId}:${r.id}`),
	])

	chrome.storage.session.remove([`m:scope:${tabId}:0`, `dip:${tabId}`])
	if (Math.random() > 0.95) clearClosed()
})

// When Chrome discards a tab to save memory, the tab gets a new id: onReplaced fires, but neither onRemoved nor
// onCreated does. Move what's stored under the old id (a pinned tab's settings, URL rule state) to the new one,
// so the tab keeps it when it's opened again, as if it had only reloaded.
chrome.tabs.onReplaced.addListener(async (addedTabId, removedTabId) => {
	// Startup may still be pinning tabs under their old ids.
	await gvar.sess.ensureReady()
	const items = await chrome.storage.local.get()
	const moved: AnyDict = {}
	const stale: string[] = []
	for (const prefix of ["t:", "r:", "s:ro:"]) {
		const from = `${prefix}${removedTabId}:`
		for (const key in items) {
			if (!key.startsWith(from)) continue
			moved[`${prefix}${addedTabId}:${key.slice(from.length)}`] = items[key]
			stale.push(key)
		}
	}
	if (stale.length) {
		await chrome.storage.local.set(moved)
		await chrome.storage.local.remove(stale)
	}
	// The discarded page took its media and any Document PiP window with it.
	chrome.storage.session.remove([`m:scope:${removedTabId}:0`, `dip:${removedTabId}`])
})

chrome.tabs.onCreated.addListener(async (tab) => {
	await gvar.sess.ensureReady()
	await processNewTab(tab)
})

async function processNewTab(tab: chrome.tabs.Tab, view?: StateView, ignorePreviousTab?: boolean) {
	view = view || (await fetchView({ pinByDefault: true, initialContext: true, customContext: true }))
	if (!view.pinByDefault) return
	let openerId = ignorePreviousTab ? null : tab.openerTabId
	let mode = view.initialContext ?? InitialContext.PREVIOUS

	let newContext = getDefaultContext(true)
	if (mode === InitialContext.NEW) {
		// nothing
	} else if (mode === InitialContext.CUSTOM) {
		newContext = view.customContext ?? newContext
	} else {
		newContext = (await fetchView(CONTEXT_KEYS, mode === InitialContext.PREVIOUS ? (openerId ?? 0) : 0)) as Context
	}

	await pushView({
		override: { ...newContext, isPinned: true },
		tabId: tab.id,
		// Startup has cleared every pin, even if its storage event has not arrived yet.
		knownPinStatus: ignorePreviousTab ? false : undefined,
	})
}

async function handleCommand(command: string, tab?: chrome.tabs.Tab) {
	let tabInfo = tab ? await withContextTab(tabToTabInfo(tab)) : undefined
	const view = await fetchView(
		{ enabled: true, superDisable: true, browserKeybinds: true, keybindsUrlCondition: true, latestViaShortcut: true },
		stateTabId(tabInfo),
	)
	if (view.superDisable) return

	let keybinds: Keybind[] = view.browserKeybinds || []
	if (!view.enabled) {
		keybinds = keybinds.filter((kb) => kb.command === "state" && kb.enabled && (view.latestViaShortcut || kb.alwaysOn))
		if (!keybinds.length) return
	}

	let matches = findMatchingBrowserKeybinds(keybinds, command)

	if (!matches.length) return
	tabInfo = tabInfo ?? (await withContextTab(await getLatestActiveTabInfo()))

	const url = tabInfo?.url || ""

	if (view.keybindsUrlCondition && !testURL(url, view.keybindsUrlCondition, true)) {
		return
	}

	matches = matches.filter((match) => {
		if (match.kb.condition && hasActiveParts(match.kb.condition)) {
			return testURL(url, match.kb.condition, true)
		}
		return true
	})

	new ProcessKeybinds(matches, tabInfo, "browserKeybinds")
}

async function handleMenuClick(item: Pick<chrome.contextMenus.OnClickData, "menuItemId">, tab: chrome.tabs.Tab) {
	const keybinds = (await fetchView({ menuKeybinds: true })).menuKeybinds
	const matches = findMatchingMenuKeybinds(keybinds, item.menuItemId as string)
	if (matches.length !== 1) return
	new ProcessKeybinds([matches[0]], await withContextTab(tabToTabInfo(tab)), "menuKeybinds")
}

!IS_FIREFOX_BUILD && !isMobile() && chrome.commands?.onCommand.addListener(handleCommand)
chrome.contextMenus?.onClicked.addListener(handleMenuClick)

// Dev builds only: automation can't press browser shortcuts or click context menus, so the end-to-end
// tests call the same handlers through this.
if (IS_DEV_BUILD) Object.assign(globalThis, { gsTest: { handleCommand, handleMenuClick } })

declare global {
	interface Message {
		requestTabInfo: { type: "REQUEST_TAB_INFO"; dip?: boolean }
		requestNotifyTopFrameUrlChange: { type: "REQUEST_NOTIFY_TOP_FRAME_URL_CHANGE"; value: string }
		requestTopFrameUrl: { type: "REQUEST_TOP_FRAME_URL" }
		getTopOrigin: { type: "GET_TOP_ORIGIN" }
		requestGsm: { type: "REQUEST_GSM" }
		requestCreateTab: { type: "REQUEST_CREATE_TAB"; url: string }
		triggerKeybinds: { type: "TRIGGER_KEYBINDS"; ids: KeybindMatchId[] }
		releasedTemporarySpeed: { type: "RELEASED_TEMPORARY_SPEED" }
		requestPane: { type: "REQUEST_PANE" }
		requestItcPanel: { type: "REQUEST_ITC_PANEL" }
		setSession: { type: "SET_SESSION"; override: AnyDict }
		getSession: { type: "GET_SESSION"; keys: any }
		setLocal: { type: "SET_LOCAL"; override: AnyDict }
		getLocal: { type: "GET_LOCAL"; keys: any }
		insertCss: { type: "INSERT_CSS"; value: string }
		syncContextMenus: { type: "SYNC_CONTEXT_MENUS"; direct?: boolean }
		sendMediaEventTo: { type: "SEND_MEDIA_EVENT_TO"; tabId: number; frameId?: number; event: MediaEvent; key: string }
		setValue: { type: "SET_STATEFUL"; init: SetValueInit }
		requestItcInit: { type: "REQUEST_ITC_INIT"; kb: Keybind }
		handlePromo: { type: "HANDLE_PROMO" }
	}
}

chrome.runtime.onMessage.addListener((msg: Messages, sender, reply) => {
	if (msg.type === "REQUEST_TAB_INFO") {
		const dipOpener = msg.dip ? sender.tab.openerTabId : undefined
		if (dipOpener != null) rememberDipOpener(sender.tab.id, dipOpener)
		reply({
			tabId: sender.tab.id,
			contextTabId: dipOpener ?? sender.tab.id,
			frameId: sender.frameId,
			// Saves subframes a round trip through the top frame. Empty without access to the tab's URL.
			topFrameUrl: sender.frameId ? sender.tab.url || undefined : undefined,
		} satisfies TabInfo)
	} else if (msg.type === "GET_TOP_ORIGIN") {
		chrome.tabs.get(sender.tab.id).then(
			(tabInfo) => {
				let origin = ""
				if (tabInfo.url) {
					origin = `${new URL(tabInfo.url).origin || ""}/`
				}
				reply(origin.length > 1 ? origin : null)
			},
			(errr) => {
				reply(null)
			},
		)
		return true
	} else if (msg.type === "REQUEST_GSM") {
		loadGsm().then(
			(gsm) => reply(gsm),
			(err) => reply(null),
		)
		return true
	} else if (msg.type === "REQUEST_CREATE_TAB") {
		chrome.tabs.create({
			url: msg.url,
		})
		reply(true)
	} else if (msg.type === "REQUEST_PANE") {
		chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, files: ["pane.js"], injectImmediately: true }).finally(() => reply(true))
		return true
	} else if (msg.type === "REQUEST_ITC_PANEL") {
		chrome.scripting
			.executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId || 0] }, files: ["itcPanel.js"], injectImmediately: true })
			.finally(() => reply(true))
		return true
	} else if (msg.type === "TRIGGER_KEYBINDS") {
		fetchView({ pageKeybinds: true }).then(async ({ pageKeybinds }) => {
			let matches = msg.ids.map((v) => {
				let kb = pageKeybinds.find((kb) => kb.id === v.id)
				if (!kb) return null
				return {
					kb,
					alt: v.alt,
				} as KeybindMatch
			})
			const tabInfo = await withContextTab({ tabId: sender.tab.id, frameId: sender.frameId, windowId: sender.tab.windowId })
			new ProcessKeybinds(matches, tabInfo, "pageKeybinds")
		})
		reply(true)
	} else if (msg.type === "HANDLE_PROMO") {
		handlePromo().finally(() => reply(true))
		return true
	} else if (msg.type === "RELEASED_TEMPORARY_SPEED") {
		releaseTemporarySpeed()
	} else if (msg.type === "SET_SESSION") {
		chrome.storage.session.set(msg.override).then(
			() => reply(true),
			() => reply(false),
		)
		return true
	} else if (msg.type === "GET_SESSION") {
		;(chrome.storage.session.get(msg.keys) as any).then(
			(v: any) => reply(v),
			(err: any) => reply(null),
		)
		return true
	} else if (msg.type === "SET_LOCAL") {
		gvar.es.set(msg.override)
	} else if (msg.type === "GET_LOCAL") {
		;(gvar.es.get(msg.keys) as any).then(
			(v: any) => reply(v),
			(err: any) => reply(null),
		)
		return true
	} else if (msg.type === "INSERT_CSS") {
		chrome.scripting.insertCSS({
			css: msg.value,
			target: {
				tabId: sender.tab.id,
				frameIds: [sender.frameId],
			},
		})
	} else if (msg.type === "SYNC_CONTEXT_MENUS") {
		msg.direct ? syncContextMenu() : syncContextMenuDeb()
	} else if (msg.type === "SEND_MEDIA_EVENT_TO") {
		reply(true)
		chrome.tabs.sendMessage(msg.tabId, { type: "APPLY_MEDIA_EVENT", event: msg.event, key: msg.key }, { frameId: msg.frameId || 0 })
	} else if (msg.type === "SET_STATEFUL") {
		reply(true)
		setValue(msg.init)
	} else if (msg.type === "REQUEST_ITC_INIT") {
		// A panel row switching to a related command needs that command's reference values.
		buildItcInit(msg.kb).then(reply, () => reply(null))
		return true
	} else if (msg.type === "REQUEST_TOP_FRAME_URL") {
		chrome.tabs.sendMessage(sender.tab.id, { type: "REQUEST_TOP_FRAME_URL" }, { frameId: 0 }, (resp) => {
			chrome.tabs.sendMessage(
				sender.tab.id,
				{
					type: "TOP_FRAME_URL_UPDATE",
					value: resp.value,
				} as Messages,
				{ frameId: sender.frameId },
			)
		})
		reply(true)
		return
	} else if (msg.type === "REQUEST_NOTIFY_TOP_FRAME_URL_CHANGE") {
		reply(true)
		chrome.webNavigation?.getAllFrames({ tabId: sender.tab.id }, (frames) => {
			frames
				.map((f) => f.frameId)
				.filter((id) => id)
				.forEach((frameId) => {
					chrome.tabs.sendMessage(
						sender.tab.id,
						{
							type: "TOP_FRAME_URL_UPDATE",
							value: msg.value,
						} as Messages,
						{ frameId },
					)
				})
		})
	}
})

const speedRelevantKeys = ["g:speed", "g:freePitch", "g:enabled", "g:superDisable"]

gvar.es.addWatcher([], async (changes) => {
	if (!speedRelevantKeys.some((k) => changes[k])) return

	const raw = await gvar.es.getAllUnsafe()
	let value = { speed: raw["g:speed"] as number, freePitch: raw["g:freePitch"] as boolean }
	if (raw["g:superDisable"] || !raw["g:enabled"]) value = null
	let tabs = await chrome.tabs.query({ audible: true, active: false })

	tabs.forEach((tab) => {
		if (raw[`t:${tab.id}:isPinned`] || raw[`r:${tab.id}:speed`] || raw[`r:${tab.id}:enabled`] === false) return
		chrome.tabs.sendMessage(tab.id, { type: "BG_SPEED_OVERRIDE", value } as Messages)
	})
})

gvar.es.onStateReady(handlePromo)
