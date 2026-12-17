import { availableCommandNames } from "@/defaults/commands"
import { getDefaultState } from "../../defaults"
import { AdjustMode, Context, Duration, Keybind, State, Trigger, URLCondition, URLConditionPart, URLRule } from "../../types"
import { IS_FIREFOX_BUILD } from "../../utils/buildFlags"
import { randomId } from "../../utils/helper"

/** Settings older than this can't be migrated and fall back to the defaults. */
export const MIN_MIGRATABLE_VERSION = 7

export function migrateSchema(state?: State) {
	const initialVersion = state?.version
	const defaultState = getDefaultState()

	if (!state || state.version < MIN_MIGRATABLE_VERSION) {
		return defaultState
	}

	if (state.version === 7) {
		state = sevenToEight(state)
	}

	if (state.version === 8) {
		state = eightToNine(state)
	}

	if (state.version === 9) {
		state = nineToTen(state)
	}

	if (state.version === 10) {
		state = tenToEleven(state)
	}

	if (state.version === 11) {
		state = elevenToTwelve(state, initialVersion)
	}

	if (state.version === 12) {
		state = twelveToThirteen(state)
	}

	if (state.version === 13) {
		state = thirteenToFourteen(state)
	}

	if (state.version === 14) {
		state = fourteenToFifteen(state)
	}

	if (state.version === 15) {
		state = fifteenToSixteen(state)
	}

	if (!(state?.version === defaultState.version)) {
		return defaultState
	}

	if (IS_FIREFOX_BUILD) {
		state = migrateForFirefox(state)
	} else {
		state = migrateForChrome(state)
	}

	return state
}

// These migration functions should be self contained.
function sevenToEight(state: any) {
	state.version = 8
	state.rules?.forEach((rule: any) => {
		rule.condition = {
			parts: [{ type: rule.matchType || "CONTAINS", id: randomId(), value: rule.match || "" }],
		}
		delete rule.matchType
		delete rule.match
	})
	return state
}

function eightToNine(state: any) {
	state.version = 9
	state.keybinds?.forEach((kb: any) => {
		if (kb.command === "seek") {
			kb.valueBool2 = true
		}
	})
	return state
}

function nineToTen(state: any) {
	state.version = 10
	state.keybinds?.forEach((kb: any) => {
		if (kb.command === "preservePitch") {
			kb.command = "speedChangesPitch"
			kb.valueState = kb.valueState === "on" ? "off" : kb.valueState === "off" ? "on" : "toggle"
		}
	})
	return state
}

function tenToEleven(state: State) {
	const renameMap: { [key: string]: any } = {
		adjustSpeed: "speed",
		setPin: "pin",
		setState: "state",
		setPause: "pause",
		setMute: "mute",
		adjustVolume: "volume",
		toggleLoop: "loop",
		setFx: "fxState",
		resetFx: "fxReset",
		flipFx: "fxSwap",
		adjustFilter: "fxFilter",
		adjustGain: "afxGain",
		adjustPitch: "afxPitch",
		adjustDelay: "afxDelay",
		adjustPan: "afxPan",
		tabCapture: "afxCapture",
	}

	const migrateURLCondition = (c: URLCondition, rule?: URLRule, kb?: Keybind) => {
		if (rule && !IS_FIREFOX_BUILD)
			(c as any).parts = rule.type === "JS" ? (c as any).parts.filter((p: any) => p.type !== "REGEX") : (c as any).parts
		;(c as any).parts.forEach((p: URLConditionPart) => {
			p.valueContains = p.type === "CONTAINS" ? (p as any).value : String.raw`example.com`
			p.valueStartsWith = p.type === "STARTS_WITH" ? (p as any).value : String.raw`https://example.com`
			p.valueRegex = p.type === "REGEX" ? (p as any).value : String.raw`example\.com`
			delete (p as any).value
		})

		if ((c as any).matchAll && (c as any).parts.every((p: any) => p.inverse)) {
			;(c as URLCondition).block = true
		} else if (!(c as any).matchAll && (c as any).parts.every((p: any) => !p.inverse)) {
			// do nothing
		} else {
			// Frankenstein rules should be disabled until further user action.
			if (rule) {
				rule.enabled = false
			} else {
				;(c as any).parts = []
			}
		}

		// clear depreciated keys
		;(c as any).parts.forEach((p: any) => {
			delete p.inverse
		})
		delete (c as any).matchAll
	}

	state.version = 11
	state.rules?.forEach((rule) => {
		if ((rule as any).type === "STATE") {
			rule.type = (rule as any).overrideEnabled ? "ON" : "OFF"
		}

		if ((rule as any).condition) migrateURLCondition((rule as any).condition, rule)

		delete (rule as any).overrideEnabled
		delete (rule as any).strict
		delete (rule as any).initialLoadOnly
	})
	;((state as any).common as Context).latestViaShortcut = !(state as any).common.enabledLatestViaPopup
	delete (state as any).common.enabledLatestViaPopup
	;(state as any).keybinds = (state as any).keybinds ?? []

	// Rename
	;(state as any).keybinds.forEach((kb: any) => {
		if (Object.hasOwn(renameMap, kb.command)) {
			kb.command = renameMap[kb.command]
		}
	})

	if (state.keybindsUrlCondition)
		migrateURLCondition(state.keybindsUrlCondition)

		// Migrate keybinds
	;(state as any).keybinds.forEach((kb: any) => {
		if ((kb as any).global) {
			kb.trigger = Trigger.BROWSER
		}

		if (kb.condition) {
			if ((kb.condition as any).parts?.length) {
				migrateURLCondition(kb.condition)
			} else {
				delete kb.condition
			}
		}

		if (kb.adjustMode === AdjustMode.ADD) {
			kb.valueNumber = kb.valueNumberAlt
		}

		// Migrate seek
		if (kb.command === "seek") {
			if ((kb as any).valueBool) kb.relativeToSpeed = true
			if ((kb as any).valueBool2) (kb as any).fastSeek = true
			if ((kb as any).valueBool3) kb.autoPause = true

			kb.adjustMode = AdjustMode.ADD

			if ((kb as any).valueBool4) {
				kb.adjustMode = AdjustMode.SET
				kb.duration = Duration.PERCENT
				kb.valueNumber = (kb as any).valueNumberAlt
			} else if (Math.abs(kb.valueNumber) < 0.05) {
				kb.duration = Duration.FRAMES
				kb.valueNumber = kb.valueNumber < 0 ? -1 : 1
			}

			;(delete (kb as any).valueBool, delete (kb as any).valueBool2, delete (kb as any).valueBool3, delete (kb as any).valueBool4)
		}

		// Migrate volume
		if (kb.command === "volume") {
			kb.adjustMode = AdjustMode.ADD
		}

		// Migrate seekMark
		else if (kb.command === "seekMark") {
			if ((kb as any).valueBool2) (kb as any).fastSeek = true
			delete (kb as any).valueBool2
		}
		// Migrate fullscreen
		else if (kb.command === "fullscreen") {
			if ((kb as any).valueBool) kb.direct = true
			delete (kb as any).valueBool
		}

		delete (kb as any).valueNumberAlt
	})

	state.initialContext = (state as any).inheritPreviousContext ? 1 : 2
	delete (state as any).staticOverlay

	const common = (state as any).common as Context
	delete (state as any).common
	Object.assign(state, common)

	return state
}

function elevenToTwelve(state: State, initialVersion?: number) {
	state.version = 12
	if (initialVersion === 11) {
		// Restore incorrectly ported
		let hasDefaultIncrease = (state as any).keybinds.some(
			(kb: any) => kb.command === "speed" && kb.key === "KeyD" && kb.valueNumber === 0.1 && kb.adjustMode === AdjustMode.ADD,
		)
		if (hasDefaultIncrease) {
			let kb = (state as any).keybinds.find(
				(kb: any) => kb.command === "speed" && kb.adjustMode === AdjustMode.ADD && kb.key === "KeyA" && kb.valueNumber == null,
			)
			if (kb) {
				kb.valueNumber = -0.1
			}
		}

		// Restore nothing
		;(state as any).keybinds
			.filter((kb: any) => kb.command === "speed" && kb.valueNumber === 0 && kb.adjustMode === AdjustMode.ADD)
			.forEach((kb: any) => {
				kb.command = "nothing"
			})
	}
	return state
}

function twelveToThirteen(state: any) {
	state.version = 13

	const migrateCondition = (c: any) => {
		if (!c) return
		const parts = c.parts || []
		c.blockPorts = []
		c.allowParts = []

		if (c.block) {
			c.blockParts = parts
		} else {
			c.allowParts = parts
		}
		delete c.parts
	}

	migrateCondition(state.keybindsUrlCondition)
	migrateCondition(state.ghostModeUrlCondition)

	state.rules?.forEach((rule: any) => {
		migrateCondition(rule.condition)
	})

	state.keybinds?.forEach((kb: any) => {
		migrateCondition(kb.condition)
	})

	return state
}

function thirteenToFourteen(state: State) {
	state.version = 14

	state.pageKeybinds = []
	state.browserKeybinds = []
	state.menuKeybinds = []
	;(state as any).keybinds?.forEach((kb: Keybind) => {
		const trigger = kb.trigger || Trigger.PAGE
		if (trigger === Trigger.PAGE) {
			state.pageKeybinds.push(kb)
		} else if (trigger === Trigger.BROWSER) {
			state.browserKeybinds.push(kb)
		} else if (trigger === Trigger.MENU) {
			state.menuKeybinds.push(kb)
		}
	})
	return state
}

/**
 * ITC_REL is gone, and seek/volume no longer have an interactive mode. Shortcuts on a
 * mode that no longer exists are dropped rather than reinterpreted, since any stand-in
 * would do something other than what the user set up. The language picker also lost its
 * Auto option, whose key was "detect" — language is unset now.
 */
function fourteenToFifteen(state: State) {
	state.version = 15
	if ((state.language as string) === "detect") delete state.language

	// Old AdjustMode values, kept as literals so this stays self contained.
	const ITC = 4
	const ITC_REL = 5

	const listKeys = ["pageKeybinds", "browserKeybinds", "menuKeybinds"] as const
	listKeys.forEach((listKey) => {
		state[listKey] = (state[listKey] || []).filter((kb: any) => {
			if (kb.adjustMode === ITC_REL) return false
			if (kb.adjustMode === ITC && (kb.command === "seek" || kb.command === "volume")) return false
			return true
		})

		state[listKey].forEach((kb: any) => {
			;(delete kb.itcWraparound, delete kb.seekOnce, delete kb.noHold, delete kb.pauseWhileScrubbing, delete kb.fastSeek)
		})
	})

	return state
}

/** EQ, delay and pan became items in an ordered audio effect list. */
function fifteenToSixteen(state: State) {
	state.version = 16
	migrateContextAudio(state)
	if (state.customContext) migrateContextAudio(state.customContext)
	return state
}

/** Converts a context's audio settings to the effect list. Also used for pinned tabs on update. */
export function migrateContextAudio(ctx: any) {
	const convert = (fx: any) => {
		if (!fx) return fx
		delete fx.jungleMode
		if (fx.effects) {
			// Also accept lists from development builds before the seven-card UI.
			fx.effects = fx.effects
				.filter((e: any) => e.type !== "modulation")
				.map((e: any) => {
					const base = { id: e.id, enabled: e.enabled }
					switch (e.type) {
						case "width":
							return { ...base, type: "pan", pan: 0, width: e.width ?? 1 }
						case "compressor":
							return { ...base, type: "leveler", strength: Math.min(100, Math.max(0, Math.round(-(e.threshold ?? -30) * 2))) }
						case "distortion":
							return { ...base, type: "lofi", style: e.bits <= 8 ? "eightBit" : e.bits === 12 ? "radio" : "lofi", mix: e.mix ?? 1 }
						case "freqFilter":
							return {
								...base,
								type: "eq",
								eq: {
									factor: 1,
									values: Array(10).fill(0),
									filter: { type: e.filterType ?? "lowpass", frequency: e.frequency ?? 1000, q: e.q ?? 0.707, gain: e.gain ?? 0 },
								},
							}
						default:
							return e
					}
				})
			return fx
		}
		const effects: any[] = []
		// The old chain ran EQ before delay.
		if (fx.eq && (fx.eq.enabled || fx.eq.values?.some((v: number) => v !== 0))) {
			const { enabled, ...eq } = fx.eq
			effects.push({ id: randomId(), type: "eq", enabled: !!enabled, eq })
		}
		if (fx.delay > 0) {
			effects.push({ id: randomId(), type: "delay", enabled: true, delay: fx.delay, ...(fx.delayMerge ? { delayMerge: true } : {}) })
		}
		;(delete fx.eq, delete fx.delay, delete fx.delayMerge)
		fx.effects = effects
		return fx
	}
	ctx.audioFx = convert(ctx.audioFx)
	ctx.audioFxAlt = convert(ctx.audioFxAlt)
	// Pan was applied to the whole output, after everything else.
	if (ctx.audioPan) {
		ctx.audioFx = ctx.audioFx || { pitch: 0, volume: 1, effects: [] }
		ctx.audioFx.effects.push({ id: randomId(), type: "pan", enabled: true, pan: ctx.audioPan })
	}
	delete ctx.audioPan
	return ctx
}

function migrateForChrome(state: State) {
	if (state.audioFx || state.audioFxAlt) migrateContextAudio(state)
	if (state.customContext) migrateContextAudio(state.customContext)
	return state
}

function migrateForFirefox(state: State) {
	state.pageKeybinds = state.pageKeybinds.filter((kb) => availableCommandNames.includes(kb.command))
	state.browserKeybinds = []
	state.menuKeybinds = state.menuKeybinds.filter((kb) => availableCommandNames.includes(kb.command))

	return state
}
