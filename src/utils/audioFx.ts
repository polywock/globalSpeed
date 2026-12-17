import { getDefaultEq } from "@/defaults"
import { AudioEffect, AudioEffectType, AudioFx } from "@/types"
import { randomId } from "./helper"

export const AUDIO_EFFECT_TYPES: AudioEffectType[] = ["eq", "voice", "leveler", "reverb", "lofi", "pan", "delay"]
export const STEREO_EFFECT_TYPES = new Set<AudioEffectType>(["pan"])

export const AUDIO_EFFECT_PARAMS: Record<AudioEffectType, (keyof AudioEffect)[]> = {
	eq: ["eq"],
	voice: ["retune", "voiceSize", "voicePitch", "vibrato", "choir"],
	leveler: ["strength"],
	reverb: ["size", "mix"],
	lofi: ["style", "mix"],
	pan: ["pan", "width"],
	delay: ["delay", "delayMerge"],
}

export function createAudioEffect(type: AudioEffectType): AudioEffect {
	const effect: AudioEffect = { id: randomId(), type, enabled: true }
	if (type === "eq") effect.eq = getDefaultEq()
	if (type === "leveler") effect.strength = 65
	if (type === "pan") {
		effect.pan = 0
		effect.width = 1
	}
	if (type === "delay") effect.delay = 0.5
	if (type === "lofi") effect.mix = 0.85
	return Object.assign(effect, AUDIO_EFFECT_PRESETS[type]?.[0].values)
}

export type AudioPresetId =
	| "tuned"
	| "robot"
	| "monster"
	| "alien"
	| "choir"
	| "tiny"
	| "room"
	| "hall"
	| "cathedral"
	| "dreamy"
	| "lofi"
	| "eightBit"
	| "radio"
export type AudioPreset = { id: AudioPresetId; values: Partial<AudioEffect> }
export const AUDIO_EFFECT_PRESETS: Partial<Record<AudioEffectType, AudioPreset[]>> = {
	voice: [
		{ id: "robot", values: { retune: 100, voiceSize: 0, voicePitch: 0, vibrato: 0, choir: 0 } },
		{ id: "tuned", values: { retune: 75, voiceSize: 0, voicePitch: 0, vibrato: 0, choir: 0 } },
		{ id: "monster", values: { retune: 12, voiceSize: 80, voicePitch: -6, vibrato: 9, choir: 35 } },
		{ id: "tiny", values: { retune: 0, voiceSize: -85, voicePitch: 5, vibrato: 0, choir: 0 } },
		{ id: "alien", values: { retune: 85, voiceSize: -65, voicePitch: -3, vibrato: 90, choir: 15 } },
		{ id: "choir", values: { retune: 40, voiceSize: 0, voicePitch: 0, vibrato: 12, choir: 100 } },
	],
	reverb: [
		{ id: "hall", values: { size: 2.5, mix: 0.35 } },
		{ id: "cathedral", values: { size: 6, mix: 0.45 } },
		// Reverb only, no dry sound, so everything feels washed out and far away.
		{ id: "dreamy", values: { size: 3, mix: 1 } },
		{ id: "room", values: { size: 0.8, mix: 0.25 } },
	],
	lofi: [
		{ id: "lofi", values: { style: "lofi" } },
		{ id: "radio", values: { style: "radio" } },
		{ id: "eightBit", values: { style: "eightBit" } },
	],
}

/** The preset the effect's values currently match, if any. */
export function findAudioPreset(effect: AudioEffect): AudioPresetId | undefined {
	const defaults = createAudioEffect(effect.type)
	const same = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : a === b)
	return AUDIO_EFFECT_PRESETS[effect.type]?.find((p) =>
		Object.entries(p.values).every(([k, v]) => same(effect[k as keyof AudioEffect] ?? defaults[k as keyof AudioEffect], v)),
	)?.id
}

/** Whether the effect would change the audio at all. */
export function isEffectActive(effect: AudioEffect) {
	if (!effect?.enabled) return false
	if (effect.type === "voice") return AUDIO_EFFECT_PARAMS.voice.some((key) => !!effect[key])
	if (effect.type === "eq") return (effect.eq?.factor ?? 1) !== 0 && (!!effect.eq?.filter || !!effect.eq?.values.some((v) => v !== 0))
	if (effect.type === "leveler") return effect.strength > 0
	if (effect.type === "pan") return !!effect.pan || (effect.width ?? 1) !== 1
	if (effect.type === "delay") return effect.delay > 0
	return (effect.type === "reverb" || effect.type === "lofi") && (effect.mix ?? 1) > 0
}

export function hasActiveAudioFx(fx: AudioFx) {
	if (!fx) return false
	return (fx.pitch ?? 0) !== 0 || (fx.volume ?? 1) !== 1 || !!fx.effects?.some(isEffectActive)
}

/** Shortcuts that set one value of an effect in the list, and the effect type that holds it. */
export const SHORTCUT_EFFECTS = {
	delay: "delay",
	pan: "pan",
} satisfies { [key in keyof AudioEffect]?: AudioEffectType }

export type ShortcutEffectKey = keyof typeof SHORTCUT_EFFECTS

/** Shortcuts act on the first effect of their type. */
export function getShortcutEffectValue(fx: AudioFx, key: ShortcutEffectKey): number | undefined {
	return fx?.effects?.find((e) => e.type === SHORTCUT_EFFECTS[key])?.[key]
}

/**
 * Sets the value on the first effect of its type, adding one if needed. Reset removes the card unless its stereo width is still in use.
 *
 * Builds the effect itself rather than through createAudioEffect, which keeps the presets that come with
 * card defaults out of the background bundle.
 */
export function setShortcutEffectValue(fx: AudioFx, key: ShortcutEffectKey, value: number, isDefault: boolean): AudioFx {
	const type = SHORTCUT_EFFECTS[key]
	const effects = fx.effects ?? []
	const idx = effects.findIndex((e) => e.type === type)
	if (isDefault && key === "pan" && (effects[idx]?.width ?? 1) !== 1) {
		return { ...fx, effects: effects.map((e, i) => (i === idx ? { ...e, pan: 0 } : e)) }
	}
	if (isDefault) return idx < 0 ? fx : { ...fx, effects: effects.filter((_, i) => i !== idx) }
	const updated: AudioEffect = { ...(effects[idx] ?? { id: randomId(), type }), enabled: true, [key]: value }
	return { ...fx, effects: idx < 0 ? [...effects, updated] : effects.map((e, i) => (i === idx ? updated : e)) }
}
