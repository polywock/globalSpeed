import { TabInfo } from "@/utils/browserUtils"

// A Document Picture-in-Picture window is its own tab to the browser, but it belongs to the page that opened
// it: it shares that tab's settings, like a pinned tab's speed, and the video in it is usually still tracked
// by that page. Its content script reports it when asking for its tab, and the opener is remembered here so
// shortcuts pressed in the window apply to the page.

const dipKey = (tabId: number) => `dip:${tabId}`

export function rememberDipOpener(tabId: number, openerTabId: number) {
	return chrome.storage.session.set({ [dipKey(tabId)]: openerTabId })
}

/** For a Document PiP window, adds the opener's tab as `contextTabId`, and its URL. */
export async function withContextTab(tabInfo: TabInfo): Promise<TabInfo> {
	if (!tabInfo?.tabId || !chrome.storage.session) return tabInfo
	const key = dipKey(tabInfo.tabId)
	const opener = (await chrome.storage.session.get(key))[key] as number
	if (opener == null) return tabInfo
	const url = (await chrome.tabs.get(opener).catch((): chrome.tabs.Tab => null))?.url
	return { ...tabInfo, contextTabId: opener, url: url ?? tabInfo.url }
}

/** The tab whose settings apply: the opener's for a Document PiP window. */
export function stateTabId(tabInfo: TabInfo) {
	return tabInfo?.contextTabId ?? tabInfo?.tabId
}
