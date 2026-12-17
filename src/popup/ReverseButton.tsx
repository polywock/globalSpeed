import { useEffect, useRef, useState } from "react"
import { FaMicrophone, FaVolumeUp } from "react-icons/fa"
import { getMediaDataWithScopes } from "@/background/utils/getAutoMedia"
import { connectReversePort } from "@/background/utils/tabCapture"
import { ToggleButton } from "@/comps/ToggleButton"
import { Tooltip } from "@/comps/Tooltip"
import { gvar } from "@/globalVar"
import { sendMediaEvent } from "@/utils/configUtils"

declare global {
	interface Message {
		PLAYING: { type: "PLAYING" }
	}
}

type Session = {
	port?: chrome.runtime.Port
	replay?: () => void
	playing?: boolean
}

export function ReverseButton({ onActivate }: { onActivate: () => Promise<boolean> }) {
	const current = useRef<Session>(null)
	const [status, setStatus] = useState<"recording" | "playing" | null>(null)

	const stop = () => {
		const session = current.current
		current.current = null
		session?.port?.disconnect()
		session?.replay?.()
		setStatus(null)
	}

	useEffect(() => stop, [])

	const start = async () => {
		if (current.current) return stop()

		// A release or removal can arrive before Chrome grants capture.
		const session: Session = {}
		current.current = session
		try {
			const captured = await onActivate()
			if (current.current !== session) return
			if (!captured) return stop()

			const tabId = gvar.tabInfo.tabId
			const port = connectReversePort(tabId)
			session.port = port
			port.onDisconnect.addListener(() => {
				if (current.current === session) stop()
			})
			port.onMessage.addListener(async (msg: Messages) => {
				if (current.current !== session || msg.type !== "PLAYING") return
				session.playing = true
				setStatus("playing")
				const replay = await pauseAll(tabId)
				if (current.current === session) session.replay = replay
				else replay()
			})
			setStatus("recording")
		} catch (err) {
			if (current.current === session) stop()
			console.error(err)
		}
	}

	const release = () => {
		const session = current.current
		if (!session || session.playing) return
		if (!session.port) return stop()
		session.port.postMessage({ type: "PLAY" })
	}

	return (
		<Tooltip hmr={false} title={status ? "" : gvar.gsm.audio.reverseTooltip}>
			<ToggleButton
				active={!!status}
				activeAppearance={false}
				tone={status === "playing" ? "success" : status === "recording" ? "destructive" : undefined}
				className="w-full touch-none whitespace-normal text-foreground opacity-100"
				onPointerDown={(e) => {
					if (e.button !== 0 || !e.isPrimary) return
					e.currentTarget.setPointerCapture(e.pointerId)
					start()
				}}
				onPointerUp={(e) => {
					if (e.button === 0 && e.isPrimary) release()
				}}
				onPointerCancel={stop}
				onKeyDown={(e) => {
					if (e.key !== " " && e.key !== "Enter") return
					e.preventDefault()
					if (!e.repeat) start()
				}}
				onKeyUp={(e) => {
					if (e.key === " " || e.key === "Enter") release()
				}}
				onBlur={() => {
					if (current.current && !current.current.playing) stop()
				}}
			>
				{status === "playing" ? <FaVolumeUp size="1em" /> : <FaMicrophone size="1em" />}
				{gvar.gsm.audio[status ?? "holdToReverse"]}
			</ToggleButton>
		</Tooltip>
	)
}

async function pauseAll(tabId: number): Promise<() => void> {
	const { scopes } = await getMediaDataWithScopes()
	let playFns: (() => void)[] = []

	for (let scope of scopes) {
		if (scope.tabInfo.tabId !== tabId) continue

		for (let media of scope.media) {
			if (!(!media.paused && media.volume)) continue

			sendMediaEvent({ type: "PAUSE", state: "on" }, media.key, tabId, scope.tabInfo.frameId)

			playFns.push(() => {
				sendMediaEvent({ type: "PAUSE", state: "off" }, media.key, tabId, scope.tabInfo.frameId)
			})
		}
	}

	return () => {
		playFns.forEach((v) => v())
	}
}
