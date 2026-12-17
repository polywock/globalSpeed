import { useState } from "react"
import { FaPowerOff } from "react-icons/fa"
import { GoArrowDown, GoArrowUp, GoX } from "react-icons/go"
import { Reset } from "@/comps/Reset"
import { Select } from "@/comps/Select"
import { Slider } from "@/comps/Slider"
import { SliderMicro } from "@/comps/SliderMicro"
import { Toggle } from "@/comps/Toggle"
import { Tooltip } from "@/comps/Tooltip"
import { Button } from "@/comps/ui/button"
import { gvar } from "@/globalVar"
import { AudioEffect, AudioEffectType } from "@/types"
import {
	AUDIO_EFFECT_PARAMS,
	AUDIO_EFFECT_PRESETS,
	AUDIO_EFFECT_TYPES,
	createAudioEffect,
	findAudioPreset,
	STEREO_EFFECT_TYPES,
} from "@/utils/audioFx"
import { cn, moveItem, produce } from "@/utils/helper"
import { EqualizerControl } from "./EqualizerControl"
import { InsertItcButton } from "./InsertItcButton"
import { ReverseButton } from "./ReverseButton"

export function getAudioEffectName(type: AudioEffectType) {
	const a = gvar.gsm.audio
	const names: { [key in AudioEffectType]: string } = {
		eq: a.equalizer,
		voice: a.voice,
		leveler: a.leveler,
		reverb: a.reverb,
		lofi: a.presets.lofi,
		pan: a.stereo,
		delay: gvar.gsm.command.afxDelay,
	}
	return names[type]
}

type SliderSpec = {
	key: "strength" | "size" | "mix" | "pan" | "width"
	label: () => string
	sliderMin: number
	sliderMax: number
	step: number
	max?: number
}
const MIX: SliderSpec = { key: "mix", label: () => gvar.gsm.audio.mix, sliderMin: 0, sliderMax: 1, step: 0.01 }
const SLIDERS: Partial<Record<AudioEffectType, SliderSpec[]>> = {
	leveler: [{ key: "strength", label: () => gvar.gsm.audio.strength, sliderMin: 0, sliderMax: 100, step: 1 }],
	reverb: [{ key: "size", label: () => gvar.gsm.token.size, sliderMin: 0.1, sliderMax: 10, step: 0.1 }, MIX],
	lofi: [MIX],
	pan: [
		{ key: "pan", label: () => gvar.gsm.command.afxPan, sliderMin: -1, sliderMax: 1, step: 0.01 },
		{ key: "width", label: () => gvar.gsm.audio.width, sliderMin: 0, sliderMax: 2, step: 0.01, max: 4 },
	],
}

// Reverse records the combined output once, after both sides of a split.
type CardType = AudioEffectType | "reverse"

type AudioEffectListProps = {
	showReverse: boolean
	onShowReverse: (show: boolean) => void
	onActivateReverse: () => Promise<boolean>
	effects: AudioEffect[]
	onChange: (effects: AudioEffect[]) => void
	/** The right side of a split can't hold stereo effects; the left side's apply to the combined output. */
	allowStereo: boolean
	showItc: boolean
}

export function AudioEffectList(props: AudioEffectListProps) {
	// Skip types this version doesn't know, from a newer or older build, so one stray effect can't break the popup.
	// They're dropped on the next edit.
	const effects = props.effects.filter((e) => AUDIO_EFFECT_TYPES.includes(e.type))
	const types: CardType[] = AUDIO_EFFECT_TYPES.filter((t) => props.allowStereo || !STEREO_EFFECT_TYPES.has(t))
	if (!props.showReverse) types.push("reverse")
	const [type, setType] = useState<CardType>("eq")
	const selected = types.includes(type) ? type : types[0]

	const create = () => {
		if (selected === "reverse") {
			props.onShowReverse(true)
			setType("eq")
		} else {
			props.onChange([...effects, createAudioEffect(selected)])
		}
	}

	const update = (id: string, fn: (d: AudioEffect) => void) => {
		props.onChange(
			produce(effects, (d) => {
				const effect = d.find((e) => e.id === id)
				if (effect) fn(effect)
			}),
		)
	}

	return (
		<div className="mt-3.75 border-t border-border">
			<div className="mt-1.5 text-center text-sm opacity-50">{gvar.gsm.audio.effects}</div>
			{effects.map((effect) => (
				<AudioEffectItem
					key={effect.id}
					effect={effect}
					// The page slider, like shortcuts, controls the first effect of its type.
					showItc={props.showItc && effects.find((e) => e.type === effect.type) === effect}
					// Editing an effect turns it on.
					onChange={(fn) =>
						update(effect.id, (d) => {
							fn(d)
							d.enabled = true
						})
					}
					onToggle={() => update(effect.id, (d) => void (d.enabled = !d.enabled))}
					onReset={() =>
						update(effect.id, (d) => {
							Object.assign(d, { ...createAudioEffect(d.type), id: d.id, enabled: d.enabled })
						})
					}
					onMove={(down) => props.onChange(produce(effects, (d) => void moveItem(d, (v) => v.id === effect.id, down ? "D" : "U")))}
					onRemove={() => props.onChange(effects.filter((e) => e.id !== effect.id))}
				/>
			))}
			{props.showReverse && (
				<div role="group" aria-label={gvar.gsm.audio.reverse} className="mt-3.75 rounded-lg border border-border p-2.5">
					<div className="mb-2.5 flex items-center justify-between text-xl">
						<span>{gvar.gsm.audio.reverse}</span>
						<Tooltip title={gvar.gsm.token.delete}>
							<Button variant="icon" size="icon-auto" aria-label={gvar.gsm.token.delete} onClick={() => props.onShowReverse(false)}>
								<GoX size="1.6rem" />
							</Button>
						</Tooltip>
					</div>
					<ReverseButton onActivate={props.onActivateReverse} />
				</div>
			)}
			<div className="mt-2.5 mb-3.75 flex gap-x-2.5">
				<Select
					aria-label={gvar.gsm.audio.effects}
					value={selected}
					onChanged={(v) => setType(v as CardType)}
					options={types.map((t) => ({ key: t, value: t === "reverse" ? gvar.gsm.audio.reverse : getAudioEffectName(t) }))}
				/>
				<Button onClick={create}>{gvar.gsm.token.create}</Button>
			</div>
		</div>
	)
}

type AudioEffectItemProps = {
	effect: AudioEffect
	showItc: boolean
	onChange: (fn: (d: AudioEffect) => void) => void
	onToggle: () => void
	onReset: () => void
	onMove: (down: boolean) => void
	onRemove: () => void
}

function AudioEffectItem(props: AudioEffectItemProps) {
	const { effect } = props
	const name = getAudioEffectName(effect.type)
	const defaults = createAudioEffect(effect.type)
	const isDefault =
		effect.type === "eq"
			? !effect.eq.filter && !effect.eq.values.some((v) => v !== 0) && (effect.eq.factor ?? 1) === 1
			: AUDIO_EFFECT_PARAMS[effect.type].every((k) => (effect[k] ?? defaults[k]) === defaults[k])
	const itcCommand = effect.type === "delay" ? "afxDelay" : effect.type === "pan" ? "afxPan" : null
	const presets = AUDIO_EFFECT_PRESETS[effect.type]
	const active = presets && findAudioPreset(effect)
	const sliders = SLIDERS[effect.type] ?? []
	const headerReset = effect.type === "voice" || effect.type === "eq" || effect.type === "lofi" || sliders.length > 1

	return (
		<div className="mt-3.75 rounded-lg border border-border p-2.5">
			<div
				className={cn(
					"mb-2.5 grid items-center gap-x-1.25 text-xl",
					headerReset ? "grid-cols-[max-content_1fr_repeat(4,max-content)]" : "grid-cols-[max-content_1fr_repeat(3,max-content)]",
				)}
			>
				<div className="hover:opacity-90">
					<Tooltip title={effect.enabled ? gvar.gsm.token.off : gvar.gsm.token.on}>
						{/* The icon variant sets its own text color, so the on/off color has to go on the button. */}
						<Button
							variant="icon"
							size="icon-auto"
							className={effect.enabled ? "text-primary" : "text-muted-foreground"}
							aria-pressed={effect.enabled}
							onClick={props.onToggle}
						>
							<FaPowerOff size="1.21rem" />
						</Button>
					</Tooltip>
				</div>
				<div className="flex min-w-0 items-center wrap-anywhere">
					<span>{name}</span>
					{props.showItc && itcCommand && <InsertItcButton command={itcCommand} className="ml-2.5" />}
				</div>
				{headerReset && <Reset active={!isDefault} onClick={props.onReset} />}
				<Tooltip title={gvar.gsm.token.moveUp}>
					<Button variant="icon" size="icon-auto" onClick={() => props.onMove(false)}>
						<GoArrowUp size="1.42rem" />
					</Button>
				</Tooltip>
				<Tooltip title={gvar.gsm.token.moveDown}>
					<Button variant="icon" size="icon-auto" onClick={() => props.onMove(true)}>
						<GoArrowDown size="1.42rem" />
					</Button>
				</Tooltip>
				<Tooltip title={gvar.gsm.token.delete}>
					<Button variant="icon" size="icon-auto" onClick={props.onRemove}>
						<GoX size="1.6rem" />
					</Button>
				</Tooltip>
			</div>

			{presets && (
				<div className={cn("mb-2.5 grid gap-1", effect.type === "reverb" ? "grid-cols-2" : "grid-cols-3")}>
					{presets.map(({ id, values }) => (
						<Button
							key={id}
							aria-pressed={active === id}
							variant={active === id ? "primary" : "outline"}
							className="min-w-0 px-1 text-sm wrap-anywhere whitespace-normal aria-pressed:font-semibold"
							onClick={() => props.onChange((d) => void Object.assign(d, values))}
						>
							{gvar.gsm.audio.presets[id]}
						</Button>
					))}
				</div>
			)}
			{effect.type === "voice" && <VoiceControls {...props} />}
			{effect.type === "eq" && <EqualizerControl value={effect.eq} onChange={(eq) => props.onChange((d) => void (d.eq = eq))} />}

			{sliders.map((spec) => (
				<SliderMicro
					key={spec.key}
					label={spec.label()}
					value={effect[spec.key] ?? defaults[spec.key]}
					sliderMin={spec.sliderMin}
					sliderMax={spec.sliderMax}
					sliderStep={spec.step}
					min={spec.sliderMin}
					max={spec.max ?? spec.sliderMax}
					default={defaults[spec.key]}
					withInput={true}
					onChange={(v) => props.onChange((d) => void (d[spec.key] = v))}
				/>
			))}

			{effect.type === "delay" && (
				<>
					<SliderMicro
						value={effect.delay ?? 0}
						sliderMin={0}
						sliderMax={5}
						min={0}
						max={179}
						default={defaults.delay}
						withInput={true}
						onChange={(v) => props.onChange((d) => void (d.delay = v))}
					/>
					<div className="mt-1.5 grid grid-cols-[1fr_max-content] items-center gap-x-1.25">
						<Tooltip title={gvar.gsm.token.mergeBoth}>
							{/* Grid items stretch, so shrink it to its text to keep the tooltip on the words. */}
							<span className="justify-self-start">{gvar.gsm.audio.hearBoth}</span>
						</Tooltip>
						<Toggle
							aria-label={gvar.gsm.token.mergeBoth}
							value={!!effect.delayMerge}
							onChange={(on) => props.onChange((d) => (on ? (d.delayMerge = true) : delete d.delayMerge))}
						/>
					</div>
				</>
			)}
		</div>
	)
}

function VoiceControls({ effect, onChange }: AudioEffectItemProps) {
	const a = gvar.gsm.audio

	const sliders = [
		["retune", a.retune, 0, 100],
		["voiceSize", a.voiceSize, -100, 100],
		["voicePitch", gvar.gsm.command.afxPitch, -12, 12],
		["vibrato", a.presets.vibrato, 0, 100],
		["choir", a.presets.choir, 0, 100],
	] as const
	return (
		<>
			{sliders.map(([key, label, min, max]) => (
				<div key={key} className="mb-1 grid grid-cols-[32%_1fr_46px] items-center gap-x-1.25">
					<span className="text-sm wrap-anywhere">{label}</span>
					<Slider
						aria-label={label}
						min={min}
						max={max}
						step={1}
						default={0}
						value={effect[key] ?? 0}
						onChange={(value) => onChange((d) => void (d[key] = value))}
					/>
					<span className="text-right text-sm tabular-nums">
						{effect[key] > 0 && min < 0 ? "+" : ""}
						{effect[key] ?? 0}
						{key !== "voicePitch" && "%"}
					</span>
				</div>
			))}
		</>
	)
}
