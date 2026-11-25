import { FlatMediaInfo, flattenMediaInfos, MediaData, MediaDataWithScopes, MediaPath, MediaScope } from "@/contentScript/isolated/utils/genMediaInfo"
import { checkContentScript, compareFrame, frameExists, TabInfo } from "@/utils/browserUtils"
import { fetchView } from "@/utils/state"
import { stateTabId } from "./dip"

const WEIGHTS = {
	SAME_FRAME: 0b10_000_000_000_000,
	IS_VISIBLE: 0b1_000_000_000_000,
	LARGE_VIDEO: 0b100_000_000_000,
	PEAK_INTERSECT: 0b100_000_000_000,
	INTERSECT_90: 0b10_000_000_000,
	INTERSECT_50: 0b1_000_000_000,
	INTERSECT_10: 0b100_000_000,
	ACTIVE: 0b100_000_000,
	DURATION_10M: 0b1000,
	DURATION_3M: 0b100,
	DURATION_1M: 0b10,
	DISQUALIFIED: -0b1,
}

export async function getMediaDataWithScopes() {
	const raw = await chrome.storage.session.get<RecordAny>()
	let pinned: MediaPath
	let scopes: MediaScope[] = []

	for (let key in raw) {
		if (!key.startsWith("m:")) continue
		if (key.startsWith("m:pin")) {
			pinned = raw[key]
		} else if (key.startsWith("m:scope:")) {
			scopes.push(raw[key])
		}
	}
	return { pinned, scopes } satisfies MediaDataWithScopes
}

export async function clearClosed() {
	const keys = chrome.storage.session.getKeys ? await chrome.storage.session.getKeys() : Object.keys(await chrome.storage.session.get())
	// Query tabs after the keys so newly created tabs aren't mistaken for closed ones.
	const tabs = await chrome.tabs.query({})
	const tabIds = new Set(tabs.map((t) => t.id))
	const clearKeys: string[] = []
	for (const key of keys) {
		if (!key.startsWith("m:scope:")) continue
		// MediaTower writes m:scope:<tabId>:<frameId>; no snapshot values are needed.
		if (tabIds.has(Number(key.split(":")[2]))) continue
		clearKeys.push(key)
	}
	if (clearKeys.length) await chrome.storage.session.remove(clearKeys)
}

export async function getMediaData() {
	const d = await getMediaDataWithScopes()
	return { pinned: d.pinned, infos: flattenMediaInfos(d.scopes) } satisfies MediaData
}

export async function getAutoMedia(tabInfo: TabInfo, videoOnly?: boolean) {
	const media = await resolveAutoMedia(tabInfo, videoOnly)
	if (media || !tabInfo?.tabId) return media

	// Recover a missing snapshot without waiting for the next periodic media update.
	await requestMediaResync(stateTabId(tabInfo))
	return resolveAutoMedia(tabInfo, videoOnly)
}

async function requestMediaResync(tabId: number) {
	let timer: ReturnType<typeof setTimeout>
	try {
		const refresh = async () => {
			const frames = await chrome.webNavigation.getAllFrames({ tabId })
			// A broadcast answers as soon as any frame replies, possibly before the video
			// frame has written its snapshot. Wait for each frame's write explicitly.
			await Promise.allSettled(
				(frames || []).map(({ frameId }) => chrome.tabs.sendMessage(tabId, { type: "RESYNC_MEDIA" } as Messages, { frameId })),
			)
		}
		await Promise.race([refresh(), new Promise<void>((resolve) => (timer = setTimeout(resolve, 300)))])
	} catch {
	} finally {
		clearTimeout(timer)
	}
}

async function resolveAutoMedia(tabInfo: TabInfo, videoOnly?: boolean) {
	let [{ ignorePiP }, { infos, pinned }] = await Promise.all([fetchView({ ignorePiP: true }), getMediaData()])

	infos = infos.filter((info) => info.readyState)
	infos = videoOnly ? infos.filter((info) => info.videoSize) : infos

	const pinnedInfo = infos.find((info) => info.key === pinned?.key)
	if (pinnedInfo && (await checkContentScript(pinnedInfo.tabInfo.tabId, pinnedInfo.tabInfo.frameId))) return pinnedInfo

	infos.sort((a, b) => b.creationTime - a.creationTime)
	let pippedInfo = infos.find((info) => info.pipMode) || infos.find((info) => info.isDip)
	if (pippedInfo && !(await checkContentScript(pippedInfo.tabInfo.tabId, pippedInfo.tabInfo.frameId))) {
		pippedInfo = null
	}

	if (!ignorePiP && pippedInfo) return pippedInfo
	if (tabInfo) {
		// A Document PiP window's video usually stays tracked by the page that opened it.
		const tabIds = new Set([tabInfo.tabId, stateTabId(tabInfo)])
		infos = infos.filter((info) => tabIds.has(info.tabInfo.tabId))
	}

	if (!infos.length) return pippedInfo || undefined

	const now = Date.now()
	let peakIntersect = infos
		.filter((v) => v.intersectionRatio != null)
		.sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]?.intersectionRatio

	let highest: { info: FlatMediaInfo; score: number }
	infos.forEach((info) => {
		let score = 0

		if (compareFrame(info.tabInfo, tabInfo) && tabInfo.frameId !== 0) score += WEIGHTS.SAME_FRAME
		if (info.isVisible) score += WEIGHTS.IS_VISIBLE
		if (!info.paused || (info.lastPlayed && now - info.lastPlayed < 60_000)) score += WEIGHTS.ACTIVE

		if (info.intersectionRatio > 0.1 && info.intersectionRatio === peakIntersect) {
			score += WEIGHTS.PEAK_INTERSECT
		} else if (info.intersectionRatio > 0.9) {
			score += WEIGHTS.INTERSECT_90
		} else if (info.intersectionRatio > 0.5) {
			score += WEIGHTS.INTERSECT_50
		} else if (info.intersectionRatio > 0.1) {
			score += WEIGHTS.INTERSECT_10
		}

		if (info.elementSize && info.elementSize.w > 200 && info.elementSize.h > 200) {
			score += WEIGHTS.LARGE_VIDEO
		}

		if (info.infinity || info.duration >= 10 * 60) {
			score += WEIGHTS.DURATION_10M
		} else if (info.duration >= 3 * 60) {
			score += WEIGHTS.DURATION_3M
		} else if (info.duration >= 1 * 60) {
			score += WEIGHTS.DURATION_1M
		}

		if (!info.isConnected && info.hasAudioTrack && info.domain === "open.spotify.com") score += WEIGHTS.SAME_FRAME

		if (!highest || score > highest.score || (score === highest.score && (info.infinity ? 60 : info.duration) > highest.info.duration)) {
			highest = { info, score }
		}
	})

	// Liveness check on in the background.
	// Stale while approach
	if (highest) void cleanupStaleScope(highest.info)

	return highest?.info
}

async function cleanupStaleScope(info: FlatMediaInfo) {
	const { tabId, frameId } = info.tabInfo
	const status = await checkContentScript(tabId, frameId)
	// true = alive, false = frozen, null/undefined = unreachable (needs verification).
	if (status != null) return

	let tab: chrome.tabs.Tab
	try {
		tab = await chrome.tabs.get(tabId)
	} catch {}
	if (tab?.frozen) return

	// Only evict a gone/discarded tab or a confirmed missing frame. A failed ping
	// must not erase a playing video until its next periodic snapshot.
	if (tab && !tab.discarded && (await frameExists(tabId, frameId)) !== false) return

	chrome.storage.session.remove(`m:scope:${tabId}:${frameId}`)
}
