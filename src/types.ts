import { CommandName } from "./defaults/commands"
import { FilterName } from "./defaults/filters"
import { Hotkey } from "./utils/keys"

declare global {
	interface GlobalVar {}

	var gvar: GlobalVar

	interface Message {}

	type Messages = Message[keyof Message]

	interface AudioWorkletMessage {}

	type AudioWorkletMessages = AudioWorkletMessage[keyof AudioWorkletMessage]

	interface Event {
		processed?: boolean
	}
	interface HTMLVideoElement {
		intersectionRatio: number
	}
	interface HTMLMediaElement {
		gsKey?: string
		gsFrameSpan?: number
		gsMarks?: {
			[key: string]: number
		}
		gsNameless?: number[]
		gsLoopTimeUpdateHandler?: () => void
		gsLoopSeekingHandler?: () => void
		gsSkipTimeUpdateHandler?: () => void
		gsSkipSeekingHandler?: () => void
		gsShadowRoot?: ShadowRoot
		gsRateCounter?: { time: number; count: number }
		gsRateViolations?: number
		gsRateBanned?: boolean
		/** The rate the extension last applied, so a different one is known to come from the page. */
		gsAppliedRate?: number
		/** When the media last loaded a new source's metadata. Sites apply their own saved speed around then. */
		gsLoadedAt?: number
		gsLiveLocked?: boolean
		gsLive?: boolean
		gsFpsSum?: number
		gsFpsCount?: number
		gsLastPlayed?: number
		mozPreservesPitch?: boolean
		webkitPreservesPitch?: boolean
		videoTracks: any[]
		audioTracks: any[]
		seekToNextFrame?: () => Promise<any>
	}
}

export type AnyDict = { [key: string]: any }

export type State = {
	version: number
	freshState?: boolean
	qrCodeHide?: boolean
	qrCodeSeenCounter?: number
	speedChangeCounter?: number
	language?: string
	fontSize?: number
	pinByDefault?: boolean
	initialContext?: InitialContext
	customContext?: Context
	hideIndicator?: boolean
	hideBadge?: boolean
	hideMediaView?: boolean
	showSeekBar?: boolean
	darkTheme?: boolean
	pageKeybinds?: Keybind[]
	browserKeybinds?: Keybind[]
	menuKeybinds?: Keybind[]
	keybindsUrlCondition?: URLCondition
	websitesAddedToUrlConditionsExclusion?: string[]
	ghostMode?: boolean
	ghostModeUrlCondition?: URLCondition
	/** Let a speed the user picks with a website's own controls stick, instead of the extension reverting it. */
	allowSiteSpeed?: boolean
	rules?: URLRule[]
	indicatorInit?: IndicatorInit
	superDisable?: boolean
	firstUse?: number
	clickedRating?: number
	speedPresets?: number[]
	eqPresetOverlay?: EqPresetOverlay
	speedPresetRows?: number
	speedPresetPadding?: number
	speedSmallStep?: number
	speedBigStep?: number
	speedSlider?: { min: number; max: number }
	ignorePiP?: boolean // PiP videos are deprioritized for hotkeys.
	minimizeOrlBanner?: boolean
	hideOrlBanner?: boolean
	virtualInput?: boolean
	hideGrant?: boolean
	circleWidget?: boolean
	circleInit?: CircleInit
	pageDrawInit?: PageDrawInit
	holdToSpeed?: number
	longPressThreshold?: number
	doubleTapThreshold?: number
	sawEnableShortcutOverlayCount?: number
	// Will use this to self-promo other projects
	selfPromoCountR?: number
	selfPromoFirstR?: number
	selfPromoHideTsR?: number
	selfPromoData?: {
		fetched: number
		updated?: number
		config: SelfPromoConfig
	}
} & Context

export type StoredKey = `${"t" | "r"}:${number}:${keyof Context | "isPinned"}` | `${"g" | "x"}:${keyof State}`

export type StateView = Partial<State & { isPinned: boolean; hasOrl: boolean }>

export type StateViewSelector = {
	[key in keyof StateView]: boolean
}

export type IndicatorInit = {
	backgroundColor?: string
	textColor?: string
	outlineWidth?: number
	scaling?: number
	rounding?: number
	duration?: number
	offset?: number
	static?: boolean
	position?: "TL" | "TR" | "BL" | "BR" | "C"
	animation?: 1 | 2 | 3 | 4 | 5
	key?: string
}

/** Draw on Page tool settings, restored the next time it opens. */
export type PageDrawInit = {
	color?: string
	brushSize?: number
	eraserSize?: number
	mode?: "DRAW" | "ERASE"
	/** Toolbar position, 0–1 across the room left for it in the window. */
	position?: { x: number; y: number }
}

export type CircleInit = {
	circleSize?: number
	circleInitial?: Point
	autoHideDisabled?: boolean
	opacity?: number
	fullscreenOnly?: boolean
	mainAction?: "PAUSE" | "SPEED" | "SKIP_FORWARDS" | "SKIP_BACKWARDS"
	mainActionSpeed?: number
	fixedSpeedStep?: number
	fixedSeekStep?: number
	key?: string
	hideIndicator?: boolean
	indicatorInit?: IndicatorInit
}

export enum InitialContext {
	PREVIOUS = 1,
	GLOBAL,
	NEW,
	CUSTOM,
}

export type Pin = { tabId: number; ctx: Context }

export type Context = {
	speed: number
	lastSpeed?: number
	enabled: boolean
	latestViaShortcut?: boolean
	elementFx?: Fx
	backdropFx?: Fx
	monoOutput?: boolean
	audioFx?: AudioFx
	audioFxAlt?: AudioFx
	freePitch?: boolean
}

export const CONTEXT_KEYS: (keyof Context)[] = [
	"speed",
	"lastSpeed",
	"enabled",
	"latestViaShortcut",
	"elementFx",
	"backdropFx",
	"monoOutput",
	"audioFx",
	"audioFxAlt",
	"freePitch",
]

export const CONTEXT_KEYS_SET = new Set(CONTEXT_KEYS)

// Groups of context keys that are tightly coupled and should be cleared together (URL Overrides).
export const ORL_GROUPS: (keyof Context)[][] = [["speed"], ["elementFx", "backdropFx"], ["enabled", "latestViaShortcut"]]

export const ORL_CONTEXT_KEYS: (keyof Context)[] = ORL_GROUPS.flat(1)

export const ORL_CONTEXT_KEYS_SET = new Set(ORL_CONTEXT_KEYS)

export const REVERSE_ORL_GROUP = Object.fromEntries(ORL_CONTEXT_KEYS.map((k) => [k, ORL_GROUPS.find((o) => o.includes(k))])) as {
	[key in keyof Context]: (keyof Context)[]
}

export const AUDIO_CONTEXT_KEYS = ["enabled", "monoOutput", "audioFx", "audioFxAlt"] as (keyof Context)[]
export const AUDIO_CONTEXT_KEYS_SET = new Set(AUDIO_CONTEXT_KEYS)

export type EqPreset = {
	name: string
	values: number[]
}

/** Diff laid over the built-in equalizer presets, so both kinds can be added to and deleted. */
export type EqPresetOverlay = {
	/** Presets the user saved. Wins over a built-in of the same name. */
	added?: EqPreset[]
	/** Built-ins the user deleted, as `<bandCount>:<name>`. */
	removed?: string[]
}

export type EqSettings = {
	name?: string
	factor: number
	values: number[]
}

export type FrequencyFilterType = "lowpass" | "highpass" | "bandpass" | "notch" | "lowshelf" | "highshelf"

export type AudioEffectType = "eq" | "freqFilter" | "compressor" | "delay" | "reverb" | "modulation" | "distortion" | "pan" | "width"

/** One step of the audio chain. Effects run in list order, after pitch. Only the fields of its type are set. */
export type AudioEffect = {
	id: string
	type: AudioEffectType
	enabled: boolean
	/** eq */
	eq?: EqSettings
	/** freqFilter */
	filterType?: FrequencyFilterType
	/** freqFilter: cutoff or center, in Hz */
	frequency?: number
	/** freqFilter: resonance (low/high-pass) or width (band-pass, notch); shelves ignore it */
	q?: number
	/** freqFilter: shelf boost or cut in dB */
	gain?: number
	/** compressor: dB */
	threshold?: number
	/** compressor */
	ratio?: number
	/** reverb: decay in seconds */
	size?: number
	/** modulation: LFO speed in Hz */
	rate?: number
	/** modulation: pitch wobble (chorus, vibrato), 0 to 1 */
	pitchDepth?: number
	/** modulation: volume wobble (tremolo), 0 to 1 */
	volumeDepth?: number
	/** modulation: base length of the wobbling delay in ms; short (flanger) to longer (chorus) */
	delayTime?: number
	/** modulation: share of the wobbling delay fed back into itself, 0 to 0.9 */
	feedback?: number
	/** distortion: soft clipping, 0 to 100 */
	drive?: number
	/** distortion: bit depth, 1 to 16 (16 leaves it untouched) */
	bits?: number
	/** distortion: hold each sample for this many frames (1 leaves it untouched) */
	downsample?: number
	/** reverb, modulation (pitch wobble), distortion: wet share, 0 to 1 */
	mix?: number
	/** width: 0 (mono), 1 (unchanged), up to 4 (extra wide) */
	width?: number
	/** delay: seconds */
	delay?: number
	/** delay: also keep the undelayed audio */
	delayMerge?: boolean
	/** pan: -1 (left) to 1 (right) */
	pan?: number
}

export type AudioFx = {
	pitch: number
	jungleMode?: boolean
	volume: number
	effects?: AudioEffect[]
}

export enum AdjustMode {
	SET = 1,
	ADD,
	CYCLE,
	ITC,
}

export enum Duration {
	SECS = 1,
	FRAMES,
	PERCENT,
}

export enum Trigger {
	PAGE = 0,
	BROWSER = 1,
	MENU = 2,
}

export type Command = {
	group?: CommandGroup
	withDuration?: boolean
	withFilterTarget?: boolean
	withFilterOption?: boolean
	ffName?: string
	valueType?: "number" | "string" | "modalString" | "adjustMode" | "state"
	disableOnMobile?: boolean
	hasFeedback?: boolean
	requiresMedia?: boolean
	requiresVideo?: boolean
	prohibitAsMenu?: boolean
	prohibitAsPage?: boolean
	prohibitAsCommands?: boolean
	requiresTabCapture?: boolean
	requiresPiPApi?: boolean
	noReset?: boolean
	ref?: ReferenceValues
	getRef?: (command: Command, kb: Keybind) => ReferenceValues
	generate: () => Keybind
}

export type ReferenceValues = {
	min?: number
	max?: number
	step?: number
	default?: number
	reset?: number
	sliderMin?: number
	sliderMax?: number
	sliderStep?: number
	/** Interactive range. Narrower than the slider's where dragging the full span is useless. */
	itcMin?: number
	itcMax?: number
}

export enum CommandGroup {
	FX = 1,
	AUDIO_FX,
	MEDIA,
	MISC,
}

export type Keybind = {
	id: string
	label?: string
	command: CommandName
	enabled: boolean

	trigger?: Trigger
	allowAlt?: boolean
	cycleNoWrap?: boolean
	labelGsm?: string
	labelGsmPrefix?: string
	labelGsmLang?: string

	key?: Hotkey
	keyAlt?: Hotkey
	globalKey?: string
	globalKeyAlt?: string
	contextLabel?: string
	contextLabelAlt?: string

	greedy?: boolean
	ifMedia?: boolean
	valueNumber?: number
	valueItcMin?: number
	valueItcMax?: number
	valueCycle?: number[]
	valueString?: string
	valueState?: StateOption
	valueUrlMode?: "fgTab" | "bgTab" | "newWindow" | "newPopup" | "sameTab"
	valuePopupRect?: Rect
	invertIndicator?: boolean

	relativeToSpeed?: boolean
	showNetDuration?: number
	wraparound?: boolean
	autoPause?: boolean
	skipPauseSmall?: boolean
	skipToggleSpeed?: boolean
	direct?: boolean
	ignoreNavigate?: boolean
	filterOption?: FilterName
	filterTarget?: TargetFx
	adjustMode?: AdjustMode
	duration?: Duration
	cycleIncrement?: number
	spacing?: number
	condition?: URLCondition
	oncePerUp?: boolean
	alwaysOn?: boolean
	longPress?: boolean
	doubleTap?: boolean
	noRepeat?: boolean
	cinemaInit?: CinemaInit
}

export type CinemaInit = {
	mode?: CinemaMode
	color?: string
	colorAlpha?: number
	filter?: FilterEntry[]
	rounding?: number
}

export enum CinemaMode {
	STANDARD = 1,
	CUSTOM_COLOR = 2,
	CUSTOM_FILTER = 3,
}

export type KeybindMatch = {
	kb: Keybind
	alt?: boolean
}

export type KeybindMatchId = {
	id: string
	alt?: boolean
}

export type Rect = {
	left: number
	top: number
	width: number
	height: number
}

export type Point = {
	x: number
	y: number
}

export type Fx = {
	enabled?: boolean
	filters: FilterEntry[]
	transforms: FilterEntry[]
	query?: string
	originX?: string
	originY?: string
	svgFilters?: SvgFilter[]
}

export type FilterInfo = {
	isTransform?: boolean
	ref?: ReferenceValues
	format: (value: number) => string
}

export type TargetFx = "element" | "backdrop" | "both"

export type TargetFxFlags = {
	backdrop?: boolean
	element?: boolean
}

export type FilterEntry = { name: FilterName; value: number }
export type StateOption = "on" | "off" | "toggle"

export type URLRule = {
	id: string
	enabled: boolean
	label?: string
	spacing?: number
	condition?: URLCondition
	type: "SPEED" | "ON" | "OFF" | "FX" | "JS"
	overrideSpeed: number
	overrideFx?: {
		elementFx: Fx
		backdropFx: Fx
	}
	overrideJs?: string
	strictness?: URLStrictness
	titleRestrict?: string
}

export enum URLStrictness {
	FIRST_TIME = 1,
	DIFFERENT_HOST,
	EVERY_COMMIT,
	EVERY_NAVIGATION,
}

export type URLConditionPart = {
	type: "STARTS_WITH" | "CONTAINS" | "REGEX"
	valueStartsWith: string
	valueContains: string
	valueRegex: string
	disabled?: boolean
	id: string
}

export type URLCondition = {
	blockParts: URLConditionPart[]
	allowParts: URLConditionPart[]
	block?: boolean
}

export type MediaProbe = {
	formatted?: string
	fullyLooped?: boolean
}

/** Spawns a persistent slider row on the page for an AdjustMode.ITC keybind. */
export type ItcInit = {
	kb: Keybind
	label?: string
	/** Commands (or filters, for fxFilter) the row can be switched to. */
	related?: ItcRelated[]

	resetTo?: number
	step?: number
	min?: number
	max?: number

	sliderMin?: number
	sliderMax?: number
}

export type ItcRelated = {
	/** A CommandName, or a FilterName when the keybind's command is fxFilter. */
	key: string
	label: string
}

export type SvgFilter = {
	type:
		| "mosaic"
		| "custom"
		| "colorMatrix"
		| "blur"
		| "posterize"
		| "sharpen"
		| "special"
		| "rgb"
		| "noise"
		| "motion"
		| "distortion"
		| "levels"
		| "glow"
		| "chromatic"
		| "scanlines"
	enabled?: boolean
	id?: string
	text?: string
	mosaic?: MosaicSvgInit
	blur?: BlurSvgInit
	posterize?: number
	motion?: MotionSvgInit
	noise?: NoiseSvgInit
	distortion?: DistortionSvgInit
	levels?: LevelsSvgInit
	glow?: GlowSvgInit
	chromatic?: ChromaticSvgInit
	scanlines?: ScanlinesSvgInit
	sharpen?: number
	colorMatrix?: number[]
	rgb?: number[]
}

export type MotionSvgInit = {
	x: number
	y: number
	aspectLock?: boolean
	speed: number
}

export type NoiseSvgInit = {
	size: number
	speed: number
	mode: string
}

export type DistortionSvgInit = {
	size: number
	amount: number
	speed: number
}

export type LevelsSvgInit = {
	black: number
	white: number
	gamma: number
}

export type GlowSvgInit = {
	threshold: number
	radius: number
	amount: number
}

export type ChromaticSvgInit = {
	amount: number
	angle: number
}

export type ScanlinesSvgInit = {
	spacing: number
	amount: number
}

export type MosaicSvgInit = {
	blockX: number
	blockY: number
	blockAspect: boolean

	sampleNormalX: number
	sampleNormalY: number
	sampleAspect: boolean

	scalingNormalX: number
	scalingNormalY: number
	scalingAspect: boolean
}

export type BlurSvgInit = {
	x: number
	y: number
	aspectLock?: boolean
}

export type MatrixTemplate = {
	id: string
	values: number[] // [R1, R2, R3, RB, G1, G2, G3, GB, B1, B2, B3, BB]
}

export type KeybindType = "pageKeybinds" | "browserKeybinds" | "menuKeybinds"

export type SelfPromoStyle = "NEWLINE" | "INLINE"

export type SelfPromoConfig = {
	groups: SelfPromoGroup[]
}

/** A group is picked first (weighted by fr), then one of its entries. */
export type SelfPromoGroup = {
	entries: SelfPromoEntry[]
	/** Shown behind a question mark icon. */
	tooltip: string
	style?: SelfPromoStyle
	fr?: number
}

export type SelfPromoEntry = {
	primary: string
	secondary: string
	link: string
	fr?: number
}

/** A picked entry, flattened with its group's shared fields. */
export type SelfPromoPick = Omit<SelfPromoGroup, "entries"> & SelfPromoEntry
