// Store native functions because some websites override them.
// Annoying to use this way, but may be worth it to save debugging time.
export const native = {
	dispatchEvent: EventTarget.prototype.dispatchEvent,
	stopImmediatePropagation: Event.prototype.stopImmediatePropagation,
	appendChild: Node.prototype.appendChild,
	elementRemove: Element.prototype.remove,
	map: {
		clear: Map.prototype.clear,
		set: Map.prototype.set,
		has: Map.prototype.has,
		get: Map.prototype.get,
	},
	array: {
		push: Array.prototype.push,
	},
	weakSet: {
		has: WeakSet.prototype.has,
		add: WeakSet.prototype.add,
	},
	Map,
	WeakSet,
	ShadowRoot,
	HTMLMediaElement,
	readyState: Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "readyState").get,
	CustomEvent,
	JSON: {
		parse: JSON.parse,
		stringify: JSON.stringify,
	},
}
