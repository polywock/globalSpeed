import { ReactNode, useId } from "react"
import { clamp, cn } from "@/utils/helper"
import { NumericInput } from "../comps/NumericInput"
import { FieldLabelContext } from "./FieldLabel"
import { Reset } from "./Reset"
import { Slider } from "./Slider"

type SliderPlusProps = {
	label: ReactNode
	labelAction?: ReactNode
	value: number
	sliderMin: number
	sliderMax: number
	sliderStep?: number
	min?: number
	max?: number
	default: number
	onChange?: (newValue: number) => void
	noReset?: boolean
	className?: string
}

export function SliderPlus(props: SliderPlusProps) {
	const handleValueChange = (value: number) => {
		props.onChange(clamp(props.min, props.max, value))
	}

	const activated = props.default !== props.value
	const labelId = useId()

	return (
		<FieldLabelContext.Provider value={labelId}>
			<div className={cn("bg-background", props.className)}>
				<div
					className={cn(
						"mb-0.5 grid items-center gap-x-1.25",
						props.labelAction ? "grid-cols-[minmax(0,1fr)_max-content_60px_max-content]" : "grid-cols-[1fr_60px_max-content]",
					)}
				>
					<span id={labelId} className={cn("self-center", activated ? "font-semibold text-primary" : "font-normal text-foreground")}>
						{props.label}
					</span>
					{props.labelAction}
					<NumericInput noNull={true} min={props.min} max={props.max} value={props.value} onChange={handleValueChange} />
					{props.noReset ? <div /> : <Reset active={activated} onClick={() => handleValueChange(props.default)} />}
				</div>
				<Slider
					variant="seekFill"
					step={props.sliderStep ?? 0.01}
					min={props.sliderMin}
					max={props.sliderMax}
					value={props.value}
					default={props.default}
					onChange={handleValueChange}
				/>
			</div>
		</FieldLabelContext.Provider>
	)
}
