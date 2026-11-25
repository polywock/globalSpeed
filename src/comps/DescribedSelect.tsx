import { Select } from "@base-ui/react/select"
import { FaCheck, FaChevronDown } from "react-icons/fa"
import { cn } from "@/utils/helper"

export type DescribedOption = {
	key: string
	label: string
	/** Shown under the label in the open list, so each choice explains itself while browsing. */
	description: string
}

type DescribedSelectProps = {
	options: DescribedOption[]
	value: string
	onChanged: (value: string) => void
	"aria-label"?: string
	className?: string
}

/** A dropdown whose options carry a description, for settings where the names alone don't say enough. */
export function DescribedSelect(props: DescribedSelectProps) {
	return (
		<Select.Root
			items={props.options.map((o) => ({ value: o.key, label: o.label }))}
			value={props.value}
			onValueChange={(v) => v != null && props.onChanged(v as string)}
		>
			<Select.Trigger
				aria-label={props["aria-label"]}
				className={cn(
					"flex cursor-pointer items-center justify-between gap-x-2.5 rounded-[4.2px] border border-input bg-background px-2 py-[3px] text-foreground",
					props.className,
				)}
			>
				<Select.Value />
				<Select.Icon className="flex opacity-60">
					<FaChevronDown size="0.7em" />
				</Select.Icon>
			</Select.Trigger>
			<Select.Portal>
				<Select.Positioner alignItemWithTrigger={false} align="end" sideOffset={4} className="z-50">
					<Select.Popup className="max-w-[22rem] min-w-(--anchor-width) rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg">
						<Select.List>
							{props.options.map((o) => (
								<Select.Item
									key={o.key}
									value={o.key}
									className="grid cursor-pointer grid-cols-[1rem_1fr] gap-x-1.5 rounded-sm px-2 py-1.5 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
								>
									<Select.ItemIndicator className="mt-1 flex">
										<FaCheck size="0.7em" />
									</Select.ItemIndicator>
									<div className="col-start-2">
										<Select.ItemText className="font-medium">{o.label}</Select.ItemText>
										<div className="text-[0.85em] leading-snug opacity-75">{o.description}</div>
									</div>
								</Select.Item>
							))}
						</Select.List>
					</Select.Popup>
				</Select.Positioner>
			</Select.Portal>
		</Select.Root>
	)
}
