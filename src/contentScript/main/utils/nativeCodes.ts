// Store native functions because some websites override them.
// Annoying to use this way, but may be worth it to save debugging time.
export const native = {
	dispatchEvent: EventTarget.prototype.dispatchEvent,
	stopImmediatePropagation: Event.prototype.stopImmediatePropagation,
	appendChild: Node.prototype.appendChild,
	elementRemove: Element.prototype.remove,
	set: {
		add: Set.prototype.add,
		delete: Set.prototype.delete,
		forEach: Set.prototype.forEach,
	},
	weakMap: {
		set: WeakMap.prototype.set,
		has: WeakMap.prototype.has,
		get: WeakMap.prototype.get,
	},
	weakSet: {
		has: WeakSet.prototype.has,
		add: WeakSet.prototype.add,
	},
	weakRef: {
		deref: WeakRef.prototype.deref,
	},
	finalizationRegistry: {
		register: FinalizationRegistry.prototype.register,
	},
	FinalizationRegistry,
	Set,
	WeakMap,
	WeakSet,
	WeakRef,
	ShadowRoot,
	HTMLMediaElement,
	readyState: Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "readyState").get,
	CustomEvent,
	JSON: {
		parse: JSON.parse,
		stringify: JSON.stringify,
	},
}
