import { EqFilter, EqPreset, EqPresetOverlay } from "../types"

const EQ_10_PRESETS: readonly EqPreset[] = [
	{ name: "1965", values: [-6, -17.2, -6, 0, -3.6, 9.2, 1.2, 9.2, 3.6, -5.2] },
	{ name: "1965 - Part 2", values: [-18, -14.4, 0, 0, -3.6, 9.2, 1.2, 9.2, 3.6, -5.2] },
	{ name: "Lo-Fidelity", values: [-15.1, -9.4, 0, 2.3, -2, 4.3, 4.3, -2.3, -4.6, -8.9] },
	{ name: "Musical Presence", values: [0, 0, 0, 0, 0, 2.5, 5, 2.5, 0, 0] },
	{ name: "Notch Every Two Octaves", values: [-18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99] },
	{ name: "Rattle The Trunk", values: [17.99, 17.99, 9, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Simple Bass Cut", values: [-4, -3, -2, -2, -2, 0, 0, 0, 0, 0] },
	{ name: "Simple Bass Lift", values: [6, 6, 3, 3, 3, 0, 0, 0, 0, 0] },
	{ name: "Simple High Cut", values: [0, 0, 0, 0, 0, -2, -2, -3, -3, -3] },
	{ name: "Simple High Lift", values: [0, 0, 0, 0, 0, 1, 2, 2, 3, 4] },
	{ name: "Vocal Presence - Boost", values: [0, 0, 0, 0, 0, 0, 6.5, 0, 0, 0] },
	{ name: "Vocal Presence - Cut", values: [0, 0, 0, 0, 0, 0, -6.5, 0, 0, 0] },
]

const EQ_20_PRESETS: readonly EqPreset[] = [
	{ name: "20 Band Classic V", values: [5, 6, 3.54, 0.59, -0.48, -2.5, -5, -7, -8, -8, -7, -5, -3, -2.5, -1, 2, 3, 4, 5, 4.02] },
	{ name: "Bowed String", values: [0, 0, -1.2, -1.6, -2.4, -2.8, -1.6, -1.6, -1.6, 0, 0, 0, 0, 0, 2.4, 3.6, 5.6, 0, 0, 0] },
	{ name: "Bright and Punchy", values: [-3, 3, 6, 4.5, 3, 1.5, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 4] },
	{ name: "Cymbal Shimmer", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.1, -0.3, -0.5, -0.4, 0.2, 1.3, 2.6, 3.6, 4] },
	{ name: "Dark and Dull", values: [-6, -4, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -3, -6, -9, -12, -15, -18, -18] },
	{ name: "Destination - Car Stereo", values: [-4, -2, 0, 3, 4, 3, 1.5, 0, -1, -2, -2, -1, 0, 1, 2, 3, 4, 2, 0, -3] },
	{ name: "Heavy Guitar", values: [0, -0.2, -0.1, 1, 1.9, 1.6, 0.4, -0.5, -1.1, -2.2, -3.6, -3.9, -2.9, -1.6, -0.5, 0.1, 0.1, 0, 0, 0] },
	{ name: "Liven up dead samples", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.1, -0.2, -0.6, 0.5, 3, 3.9, 1.5, -0.4] },
	{
		name: "Notch Every Octave",
		values: [-18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99],
	},
	{ name: "Possible Bass", values: [0, 0, 5.2, 6, 3.2, 0, -11.6, -5.2, -4, -4, 0, 3.2, 4.8, 0, 0, 0, -3.2, -7.2, -10.8, -14] },
	{ name: "Sloping High End Boost", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 6, 7, 8, 8] },
	{ name: "Sloping Low End Boost", values: [8, 8, 8, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Tinny and Brittle", values: [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 0, 0, 0, 1, 3.52, 6, 6, 3, 1] },
	{ name: "Vocal Magic (breath)", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, -0.1, -0.5, 2, 2.5, 1] },
]

const EQ_30_PRESETS: readonly EqPreset[] = [
	{
		name: "Bass - Increased Clarity",
		values: [
			-4, -3.4, -1.9, -0.3, 0.6, 0.6, 0.2, -0.3, -1.2, -1.5, 1.4, 2.9, 0.7, 0.2, 0.8, 0.5, 0, -2, -0.5, -0.5, -0.4, -0.2, 0, 0, -0.2, -0.4, -0.4,
			-0.3, -0.1, 0,
		],
	},
	{ name: "Background Vocal", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.2, -0.3, -0.4, -0.4, -3, -6, -3, 0, 0, -0.1, 0, 0, 0] },
	{
		name: "Classic V",
		values: [
			3, 2.5, 1.3, 0.2, -0.4, -0.5, -0.2, 0.2, 0.4, 0.3, -0.3, -1.6, -3.4, -5.7, -8.2, -10.2, -10.9, -9.8, -7.4, -4.5, -2.3, -0.9, -0.1, 0, -0.2,
			-0.3, 0.2, 1.3, 2.5, 3,
		],
	},
	{
		name: "Destination - Home Theater",
		values: [4.5, 6, 7.5, 7.5, 5, 3, 1.5, 0.5, 0, -0.5, -1.5, -3, -5, -3, -1.5, 0, 1.5, 3, 3, 3, 1.5, 0, 0, 3, 6, 7.5, 7.5, 6, 3, 0],
	},
	{
		name: "Drums",
		values: [
			0, 0, 0, 0, 0, 0, 0, -0.1, 0.3, 0.4, -2, -2.8, 0, 0.6, -0.2, -0.1, 0, -0.2, -0.3, -0.5, -0.4, -0.1, 0, 0, 0.2, -0.3, -0.1, 2.5, 2.1, 0,
		],
	},
	{
		name: "Generic Attack Booster",
		values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.1, -0.1, -0.1, 0.2, 0.6, 1.3, 2, 2.8, 3.1, 2.7, 1.8, 0.6, -0.2, -0.3, -0.1, 0],
	},
	{
		name: "Generic Mud Removal",
		values: [0, 0, 0, 0, -0.1, -0.3, -0.7, -1.5, -2.4, -3, -2.8, -2, -0.8, 0, 0.4, 0.3, 0, -0.1, -0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	},
	{ name: "Gentle Hi Boost", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1.5, 3, 5, 5, 3, 1.5, 0.5] },
	{ name: "Gentle Hi Cut", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.5, -1.5, -3, -5, -5, -3, -1.5, -0.5] },
	{ name: "Gentle Low Boost", values: [0, 0.5, 1.5, 3, 5, 3, 1.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Gentle Low Cut", values: [0, -0.5, -1.5, -3, -5, -3, -1.5, -0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Gentle Mid Boost", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1.5, 3, 5, 5, 3, 1.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Gentle Mid Cut", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.5, -1.5, -3, -5, -5, -3, -1.5, -0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{
		name: "Guitar - Increases Attack",
		values: [0, 0, 0, 0, -1.5, -4, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.2, -0.3, -0.4, 2, 0, -0.1, 0, 0, 0, -0.1, 0, 0, 0],
	},
	{
		name: "Keyboards - Bright and Clear",
		values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.2, -0.3, -0.4, -0.4, 2, 5, 2.5, 0, 0, -0.1, 0, 0, 0],
	},
	{
		name: "Kick - Less Boxy, more Attack",
		values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -2.5, -6, -2.5, 0, 0, 0, 0, 0, 0, 0, 0, 2, 5, 2, 0, 0, 0, 0, 0, 0],
	},
	{
		name: "Lead Vocal - Clarity",
		values: [0, 0, 0, 0, 0, 0, 0, 0, -3, 0, 0, 0, 0, 0, 0, 0, 0, -0.2, -0.3, -0.4, -0.4, 0, 2, 0, 0, 4, -0.1, 0, 0, 0],
	},
	{
		name: "Notch Every 2/3 Octave",
		values: [
			-18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18, 17.99, -18,
			17.99, -18, 17.99, -18, 17.99, -18, 17.99,
		],
	},
	{
		name: "RIAA De-Emphasis",
		values: [
			18.3, 17.6, 16.7, 15.6, 14.2, 12.8, 11.3, 9.6, 8, 6.5, 5, 3.7, 2.6, 1.6, 0.7, 0, -0.7, -1.6, -2.6, -3.7, -5.1, -6.6, -8.2, -10, -11.9, -13.8,
			-15.7, -17.7, -19.7, -20,
		],
	},
	{
		name: "Snare - Increase Snap",
		values: [
			0, -0.1, -0.2, -0.1, 0.5, 1.3, 1.9, 1.9, 1.3, 0.4, -0.1, -0.3, -0.2, 0, 0.1, 0, 0, -0.1, -0.2, -0.4, -0.6, -0.7, -0.5, 1.5, 2, 0, 0, 0, 0.9,
			0,
		],
	},
	{
		name: "cymbals sans gong",
		values: [
			-8, -6.5, -3.3, -0.4, 0.4, -0.5, -2.3, -3.7, -4.5, -4.4, -3.7, -2.3, -0.9, 0.1, 0.5, 0.3, 0, -0.3, -0.5, -0.5, -0.4, -0.2, 0, 0.1, 0, 0,
			-0.1, 0, 0, 0,
		],
	},
]

// The preset menu also holds precise filters that the graphic EQ's fixed
// bands cannot reproduce (particularly the two narrow hum notches).
export const FILTER_PRESETS = {
	muffled: { type: "lowpass", frequency: 1000, q: 0.707 },
	telephone: { type: "bandpass", frequency: 1000, q: 0.5 },
	rumbleCut: { type: "highpass", frequency: 80, q: 0.707 },
	hum50: { type: "notch", frequency: 50, q: 10 },
	hum60: { type: "notch", frequency: 60, q: 10 },
	bassBoost: { type: "lowshelf", frequency: 120, q: 0.707, gain: 6 },
} satisfies Record<string, EqFilter>

function withFilters(n: number, presets: readonly EqPreset[]): EqPreset[] {
	return [
		...Object.entries(FILTER_PRESETS).map(([key, filter]) => ({
			name: "filter:" + key,
			filter,
			values: Array(n).fill(0),
		})),
		...presets,
	]
}

export const EQ_PRESETS: Record<string, readonly EqPreset[]> = {
	"10": withFilters(10, EQ_10_PRESETS),
	"20": withFilters(20, EQ_20_PRESETS),
	"30": withFilters(30, EQ_30_PRESETS),
}

/** Presets are only interchangeable within a band count, so deletions are tracked per band count too. */
export function eqPresetKey(bandCount: number, name: string) {
	return `${bandCount}:${name}`
}

export function isBuiltInEqPreset(bandCount: number, name: string) {
	return (EQ_PRESETS[bandCount.toString()] ?? []).some((v) => v.name === name)
}

/** The built-in presets for a band count with the user's overlay applied. */
export function getEqPresets(bandCount: number, overlay?: EqPresetOverlay): EqPreset[] {
	const added = (overlay?.added ?? []).filter((v) => v.values.length === bandCount)
	const addedNames = new Set(added.map((v) => v.name))
	const removed = new Set(overlay?.removed ?? [])
	const builtIn = EQ_PRESETS[bandCount.toString()] ?? []
	return [...added, ...builtIn.filter((v) => !addedNames.has(v.name) && !removed.has(eqPresetKey(bandCount, v.name)))]
}

/** Drops the empty halves so an overlay the user has undone stops being stored at all. */
export function normalizeEqPresetOverlay(overlay: EqPresetOverlay): EqPresetOverlay {
	const added = overlay.added?.length ? overlay.added : undefined
	const removed = overlay.removed?.length ? overlay.removed : undefined
	if (!added && !removed) return null
	return { ...(added && { added }), ...(removed && { removed }) }
}
