import type { ItcPanel } from "@/contentScript/itcPanel"
import type { MediaPicker } from "@/contentScript/mediaPicker"
import { gvar } from "@/globalVar"
import { requestTabInfo } from "@/utils/browserUtils"
import { isDipWindow, timeout, waitForDipWindow } from "@/utils/helper"
import { fetchView } from "@/utils/state"
import { ConfigSync } from "./ConfigSync"
import { MediaTower } from "./MediaTower"
import { MessageTower } from "./MessageTower"
import { SpeedSync } from "./SpeedSync"
import type { Circle } from "./utils/Circle"
import { DetectOpen } from "./utils/DetectOpen"
import { EventsListener } from "./utils/EventsListener"
import { Indicator } from "./utils/Indicator"
import { NativeFs } from "./utils/NativeFs"
import { SmartFs } from "./utils/SmartFs"
import { StratumServer } from "./utils/StratumServer"
import { VisibleSync } from "./utils/VisibleSync"

export class Overseer {
	eListen: EventsListener
	detectOpen: DetectOpen
	stratumServer: StratumServer
	mediaTower: MediaTower
	smartFs: SmartFs
	nativeFs: NativeFs
	messageTower: MessageTower
	speedSync: SpeedSync

	visibleSync: VisibleSync
	configSync: ConfigSync
	indicator: Indicator
	itcPanel?: ItcPanel
	mediaPicker?: MediaPicker
	circle?: Circle

	orphaned = false
	released = false

	init = async () => {
		this.eListen = new EventsListener()
		this.detectOpen = new DetectOpen()
		this.stratumServer = new StratumServer()
		this.mediaTower = new MediaTower()
		this.smartFs = new SmartFs()
		this.nativeFs = new NativeFs()
		this.messageTower = new MessageTower()
		this.speedSync = new SpeedSync()

		this.detectOpen.cbs.add(() => {
			this.eListen.update()
		})
		await this.initAsync()
		if (document.readyState === "loading") {
			document.addEventListener("DOMContentLoaded", this.handleDOMLoaded, { capture: true, passive: true, once: true })
		} else {
			this.handleDOMLoaded()
		}
	}
	initAsync = async () => {
		gvar.tabInfo = await requestTabInfo(await waitForDipWindow())

		// if failed to get, try again after a few seconds. (firefox sometimes)
		if (!gvar.tabInfo) {
			await timeout(3000)
			gvar.tabInfo = await requestTabInfo(isDipWindow())

			if (!gvar.tabInfo) return
		}

		// Only the top frame shows the indicator.
		if (gvar.isTopFrame) {
			const view = (await fetchView({ indicatorInit: true })) || {}
			this.indicator = new Indicator()
			this.indicator.setInit(view.indicatorInit || {})
		}

		// Top frame notifies subframes on changes to its url, but ensure we have the current one. The tab info
		// usually carries it; a TOP_FRAME_URL_UPDATE that already arrived is newer, so keep that.
		if (!gvar.isTopFrame) {
			if (gvar.tabInfo.topFrameUrl) gvar.topFrameUrl ??= gvar.tabInfo.topFrameUrl
			else chrome.runtime.sendMessage({ type: "REQUEST_TOP_FRAME_URL" } as Messages)
		}
	}
	handleDOMLoaded = () => {
		this.visibleSync = new VisibleSync(this.handleVisibleChange)
	}
	handleVisibleChange = () => {
		if (document.hidden) {
			this.configSync?.release()
			delete this.configSync
		} else {
			this.configSync = this.configSync ?? new ConfigSync()
		}
	}
	handleOrphan = () => {
		if (this.orphaned) return
		this.orphaned = true
		this.release()
	}
	release = () => {
		if (this.released) return
		this.released = true

		this.indicator?.release()
		delete this.indicator
		this.smartFs?.release()
		delete this.smartFs
		this.nativeFs?.release()
		delete this.nativeFs
		this.visibleSync?.release()
		delete this.visibleSync
		this.configSync?.release()
		delete this.configSync
		this.mediaPicker?.release()
		delete this.mediaPicker
		this.itcPanel?.release()
		delete this.itcPanel
		this.circle?.release()
		delete this.circle
		this.speedSync?.release()
		delete this.speedSync
	}
}
