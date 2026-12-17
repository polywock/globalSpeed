import { useRef, useState } from "react"
import { FaMusic, FaVolumeUp } from "react-icons/fa"
import { GiAnticlockwiseRotation } from "react-icons/gi"
import { initTabCapture, releaseTabCapture } from "@/background/utils/tabCapture"
import { TabButton } from "@/comps/TabButton"
import { ToggleButton } from "@/comps/ToggleButton"
import { Tooltip } from "@/comps/Tooltip"
import { gvar } from "@/globalVar"
import { usePageReachable } from "@/hooks/usePageReachable"
import { isEffectActive } from "@/utils/audioFx"
import { produce } from "@/utils/helper"
import { SliderPlus } from "../comps/SliderPlus"
import { getDefaultAudioFx } from "../defaults"
import { useCaptureStatus } from "../hooks/useCaptureStatus"
import { useStateView } from "../hooks/useStateView"
import { AudioEffectList } from "./AudioEffectList"
import { InsertItcButton } from "./InsertItcButton"

export function AudioPanel(props: {}) {
	const [view, setView] = useStateView({ audioFx: true, audioFxAlt: true, monoOutput: true, showReverse: true })
	const env = useRef({ viaButton: true }).current
	let [rightTab, setRightTab] = useState(false)
	const status = useCaptureStatus()
	const pageReachable = usePageReachable()

	if (!view) return <div className="popup-panel" />

	if (!view.audioFxAlt) {
		rightTab = false
	}

	let starAudioFx = (rightTab ? view.audioFxAlt : view.audioFx) || getDefaultAudioFx()
	let starKey: "audioFxAlt" | "audioFx" = rightTab ? "audioFxAlt" : "audioFx"
	const ensureStar = (d: typeof view) => (d[starKey] = d[starKey] || getDefaultAudioFx())
	const ensureCaptured = async () => {
		setTimeout(() => setView({ enabled: true }), 0.1)
		if (status) return status
		env.viaButton = false
		return initTabCapture(gvar.tabInfo.tabId)
	}

	return (
		<div className="popup-panel bg-background text-md">
			{/* Capture button, with the reset that undoes it */}
			<div className="mt-2.5 mb-2.5 grid grid-cols-[1fr_max-content] gap-x-1">
				<ToggleButton
					active={status}
					tone="accent"
					className="w-full rounded-xl border-2 p-1.25 text-2xl"
					onClick={(e) => {
						env.viaButton = true
						status ? releaseTabCapture(gvar.tabInfo.tabId) : initTabCapture(gvar.tabInfo.tabId)
					}}
				>
					{status ? gvar.gsm.audio.releaseTab : gvar.gsm.command.afxCapture}
				</ToggleButton>

				{/* Reset */}
				<Tooltip title={gvar.gsm.token.resetEverything}>
					<ToggleButton
						tone="accent"
						active={!!(view.audioFx || view.audioFxAlt || view.monoOutput || view.showReverse || status)}
						className="h-full rounded-xl border-2 px-2.5"
						aria-label={gvar.gsm.token.resetEverything}
						onClick={() => {
							releaseTabCapture(gvar.tabInfo.tabId)
							setView(
								produce(view, (d) => {
									d.audioFx = null
									d.audioFxAlt = null
									d.monoOutput = null
									d.showReverse = null
								}),
							)
						}}
					>
						<GiAnticlockwiseRotation size="1.1rem" />
					</ToggleButton>
				</Tooltip>
			</div>

			{/* Split tabs */}
			{!!view.audioFxAlt && (
				<div className="mb-2.5 grid grid-cols-2">
					<TabButton
						open={!rightTab}
						onClick={(e) => {
							setRightTab(false)
						}}
					>
						{gvar.gsm.token.left}
					</TabButton>
					<TabButton
						open={rightTab}
						onClick={(e) => {
							setRightTab(true)
						}}
					>
						{gvar.gsm.token.right}
					</TabButton>
				</div>
			)}

			{/* Pitch control */}
			<SliderPlus
				label={
					<div>
						<FaMusic size="1.21rem" />
						<span className="ml-2.5">{gvar.gsm.command.afxPitch}</span>
						{pageReachable && <InsertItcButton command="afxPitch" className="ml-2.5" />}
					</div>
				}
				className="mb-5"
				value={starAudioFx.pitch ?? 0}
				sliderMin={-6}
				sliderMax={6}
				min={-100}
				max={100}
				sliderStep={0.1}
				default={0}
				onChange={(newValue) => {
					setView(
						produce(view, (d) => {
							ensureStar(d).pitch = newValue
						}),
					)
					newValue !== 0 && ensureCaptured()
				}}
			/>

			{/* Gain control */}
			<SliderPlus
				label={
					<span className="flex flex-wrap items-center gap-x-1.5">
						<FaVolumeUp size="1.21rem" />
						<span className="wrap-anywhere">{gvar.gsm.command.volume}</span>
						{pageReachable && <InsertItcButton command="afxGain" />}
					</span>
				}
				labelAction={
					<Tooltip title={gvar.gsm.command.afxMonoTooltip}>
						<ToggleButton
							active={!!view.monoOutput}
							tone="accent"
							className="px-1.5 py-0.5 text-sm text-secondary-foreground opacity-100 aria-pressed:bg-primary/10"
							onClick={() => {
								setView({ monoOutput: !view.monoOutput })
								if (!view.monoOutput) ensureCaptured()
							}}
						>
							{gvar.gsm.command.afxMono}
						</ToggleButton>
					</Tooltip>
				}
				className="mb-5"
				value={starAudioFx.volume ?? 1}
				sliderMin={0}
				sliderMax={3}
				min={0}
				default={1}
				onChange={(newValue) => {
					setView(
						produce(view, (d) => {
							ensureStar(d).volume = newValue
						}),
					)
					newValue !== 1 && ensureCaptured()
				}}
			/>

			{/* Effects in chain order */}
			<AudioEffectList
				effects={starAudioFx.effects ?? []}
				allowStereo={!rightTab}
				showItc={pageReachable}
				showReverse={!!view.showReverse}
				onShowReverse={(show) => setView({ showReverse: show || null })}
				onActivateReverse={ensureCaptured}
				onChange={(effects) => {
					setView(
						produce(view, (d) => {
							ensureStar(d).effects = effects
						}),
					)
					effects.some(isEffectActive) && ensureCaptured()
				}}
			/>
		</div>
	)
}
