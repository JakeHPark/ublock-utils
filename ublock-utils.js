// Note that uBlock Origin for whatever reason cannot parse empty lines within function definitions.
// It also doesn't allow me to declare shared top-level functions, so there's a lot of duplication.
// Finally, there's a lot of blunt hammers in order to deal with the most degenerate sites.
// Since they're only being applied sparingly and on niche sites, performance is not a concern.

/// replace-in-title.js
/// alias rit.js
/// world ISOLATED
// example.com##+js(replace-in-title, / - Example$/, )
function replaceInTitle(find = "", replacement = "") {
	function escapeRegex(text) {
		return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	function parseRegex(input) {
		if (!input.startsWith("/")) {
			return new RegExp(escapeRegex(input), "g");
		}
		const end = input.lastIndexOf("/");
		if (end === 0) {
			return null;
		}
		try {
			return new RegExp(input.slice(1, end), input.slice(end + 1));
		} catch {
			return null;
		}
	}
	function runAt(state, fn) {
		const states = {
			loading: 0,
			interactive: 1,
			complete: 2,
		};
		const wanted = states[state] ?? 1;
		function currentState() {
			return states[document.readyState] ?? 0;
		}
		if (currentState() >= wanted) {
			fn();
			return;
		}
		function onReady() {
			if (currentState() < wanted) {
				return;
			}
			document.removeEventListener("readystatechange", onReady, true);
			window.removeEventListener("DOMContentLoaded", onReady, true);
			fn();
		}
		document.addEventListener("readystatechange", onReady, true);
		window.addEventListener("DOMContentLoaded", onReady, true);
	}
	if (find === "") {
		return;
	}
	const re = parseRegex(find);
	if (re === null) {
		return;
	}
	const written = new WeakMap();
	function findTitle() {
		return document.querySelector("head > title") || document.querySelector("title");
	}
	function apply() {
		const titleNode = findTitle();
		const owner = titleNode || document;
		const current = titleNode ? titleNode.textContent || "" : document.title;
		if (written.get(owner) === current) {
			return;
		}
		const next = current.replace(re, replacement);
		re.lastIndex = 0;
		if (next === current) {
			return;
		}
		written.set(owner, next);
		if (titleNode) {
			titleNode.textContent = next;
		} else {
			document.title = next;
			const createdTitle = findTitle();
			if (createdTitle) {
				written.set(createdTitle, next);
			}
		}
	}
	function start() {
		apply();
		const root = document.head || document.documentElement;
		if (!root) {
			return;
		}
		const observer = new MutationObserver(() => {
			apply();
		});
		observer.observe(root, {
			subtree: true,
			childList: true,
			characterData: true,
		});
	}
	runAt("interactive", start);
}

/// replace-in-attr.js
/// alias ria.js
/// world ISOLATED
// example.com##+js(replace-in-attr, a, /^(href|src|poster|data-src)$/i, /([?&])utm_[^&]+&?/g, $1)
function replaceInAttr(
	selector = "*",
	attrNamePattern = "",
	find = "",
	replacement = "",
) {
	function escapeRegex(text) {
		return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	function parseRegex(input) {
		if (!input.startsWith("/")) {
			return new RegExp(escapeRegex(input), "g");
		}
		const end = input.lastIndexOf("/");
		if (end === 0) {
			return null;
		}
		try {
			return new RegExp(input.slice(1, end), input.slice(end + 1));
		} catch {
			return null;
		}
	}
	function runAt(state, fn) {
		const states = {
			loading: 0,
			interactive: 1,
			complete: 2,
		};
		const wanted = states[state] ?? 1;
		function currentState() {
			return states[document.readyState] ?? 0;
		}
		if (currentState() >= wanted) {
			fn();
			return;
		}
		function onReady() {
			if (currentState() < wanted) {
				return;
			}
			document.removeEventListener("readystatechange", onReady, true);
			window.removeEventListener("DOMContentLoaded", onReady, true);
			fn();
		}
		document.addEventListener("readystatechange", onReady, true);
		window.addEventListener("DOMContentLoaded", onReady, true);
	}
	function eachMatch(root, css, fn) {
		if (!(root instanceof Element || root instanceof Document)) {
			return;
		}
		if (root instanceof Element && root.matches(css)) {
			fn(root);
		}
		if (typeof root.querySelectorAll !== "function") {
			return;
		}
		const nodes = root.querySelectorAll(css);
		for (const node of nodes) {
			fn(node);
		}
	}
	if (attrNamePattern === "" || find === "") {
		return;
	}
	const attrRe = parseRegex(attrNamePattern);
	const valueRe = parseRegex(find);
	if (attrRe === null || valueRe === null) {
		return;
	}
	const written = new WeakMap();
	let rafId = 0;
	function patchNode(root) {
		eachMatch(root, selector, (node) => {
			if (!(node instanceof Element)) {
				return;
			}
			const attrs = Array.from(node.attributes);
			let values = written.get(node);
			for (const attr of attrs) {
				attrRe.lastIndex = 0;
				if (!attrRe.test(attr.name)) {
					continue;
				}
				if (values?.get(attr.name) === attr.value) {
					continue;
				}
				const next = attr.value.replace(valueRe, replacement);
				valueRe.lastIndex = 0;
				if (next !== attr.value) {
					if (!values) {
						values = new Map();
						written.set(node, values);
					}
					values.set(attr.name, next);
					node.setAttribute(attr.name, next);
				}
			}
		});
	}
	function patchAll() {
		patchNode(document.documentElement);
	}
	function schedulePatch() {
		if (rafId !== 0) {
			return;
		}
		rafId = self.requestAnimationFrame(() => {
			rafId = 0;
			patchAll();
		});
	}
	function start() {
		patchAll();
		const observer = new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				if (mutation.type === "attributes") {
					schedulePatch();
					return;
				}
				if (mutation.addedNodes.length !== 0) {
					schedulePatch();
					return;
				}
			}
		});
		observer.observe(document.documentElement, {
			subtree: true,
			childList: true,
			attributes: true,
		});
	}
	runAt("interactive", start);
}

/// redirect-url.js
/// alias ru.js
/// world ISOLATED
// foo.com##+js(redirect-url, /^https:\/\/foo\.com\/([?#].*)?$/, https://foo.com/bar$1)
function redirectUrl(find = "", replacement = "") {
	function escapeRegex(text) {
		return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	function parseRegex(input) {
		if (!input.startsWith("/")) {
			return new RegExp(escapeRegex(input), "g");
		}
		const end = input.lastIndexOf("/");
		if (end === 0) {
			return null;
		}
		try {
			return new RegExp(input.slice(1, end), input.slice(end + 1));
		} catch {
			return null;
		}
	}
	if (find === "") {
		return;
	}
	const re = parseRegex(find);
	if (re === null) {
		return;
	}
	function apply() {
		const current = location.href;
		const next = current.replace(re, replacement);
		re.lastIndex = 0;
		if (next === "" || next === current) {
			return;
		}
		try {
			location.replace(next);
		} catch {}
	}
	function start() {
		let lastHref = "";
		let interval = null;
		function check() {
			if (interval === null || location.href === lastHref) {
				return;
			}
			lastHref = location.href;
			apply();
		}
		const observer = new MutationObserver(check);
		function resume() {
			if (interval !== null) {
				return;
			}
			interval = setInterval(check, 250);
			const root = document.documentElement || document;
			observer.observe(root, { subtree: true, childList: true });
			check();
		}
		function pause() {
			clearInterval(interval);
			interval = null;
			observer.disconnect();
		}
		window.addEventListener("popstate", check, true);
		window.addEventListener("hashchange", check, true);
		window.addEventListener("pageshow", resume, true);
		window.addEventListener("pagehide", pause, true);
		try {
			const pushState = history.pushState;
			const replaceState = history.replaceState;
			history.pushState = function (...args) {
				const out = pushState.apply(this, args);
				check();
				return out;
			};
			history.replaceState = function (...args) {
				const out = replaceState.apply(this, args);
				check();
				return out;
			};
		} catch {}
		resume();
	}
	start();
}

/// click-once-per-url.js
/// alias copu.js
/// world ISOLATED
// example.com##+js(click-once-per-url, button[aria-label="Accept"])
// example.com##+js(copu, .consent-accept, interactive)
// example.com##+js(copu, button[data-test="continue"], complete, 30)
function clickOncePerUrl(
	selector = "",
	when = "interactive",
	expirySeconds = "10",
) {
	function runAt(state, fn) {
		const states = {
			loading: 0,
			interactive: 1,
			complete: 2,
		};
		const wanted = states[state] ?? 1;
		function currentState() {
			return states[document.readyState] ?? 0;
		}
		if (currentState() >= wanted) {
			fn();
			return;
		}
		function onReady() {
			if (currentState() < wanted) {
				return;
			}
			document.removeEventListener("readystatechange", onReady, true);
			window.removeEventListener("DOMContentLoaded", onReady, true);
			fn();
		}
		document.addEventListener("readystatechange", onReady, true);
		window.addEventListener("DOMContentLoaded", onReady, true);
	}
	function isClickable(el) {
		if (!(el instanceof Element)) {
			return false;
		}
		if (!el.isConnected) {
			return false;
		}
		if (el.matches('[disabled], [aria-disabled="true"]')) {
			return false;
		}
		return true;
	}
	function findTarget() {
		try {
			return document.querySelector(selector);
		} catch {
			return null;
		}
	}
	function currentScope() {
		return `${location.origin}${location.pathname}`;
	}
	function storageKey(scope) {
		return `ubo-tcoe::${selector}::${scope}`;
	}
	function now() {
		return Date.now();
	}
	function getExpiryMs(value) {
		const n = Number.parseFloat(value);
		if (Number.isFinite(n) && n >= 0) {
			return n * 1000;
		}
		return 10000;
	}
	function wasRecentlyClicked(scope, expiryMs) {
		try {
			const raw = sessionStorage.getItem(storageKey(scope));
			if (raw === null) {
				return false;
			}
			const ts = Number.parseInt(raw, 10);
			if (Number.isNaN(ts)) {
				return false;
			}
			return now() - ts < expiryMs;
		} catch {
			return false;
		}
	}
	function markClicked(scope) {
		try {
			sessionStorage.setItem(storageKey(scope), String(now()));
		} catch {}
	}
	if (selector === "") {
		return;
	}
	runAt(when, () => {
		const expiryMs = getExpiryMs(expirySeconds);
		let rafId = 0;
		function tryClick() {
			const scope = currentScope();
			if (wasRecentlyClicked(scope, expiryMs)) {
				return;
			}
			const target = findTarget();
			if (!isClickable(target)) {
				return;
			}
			try {
				target.click();
			} catch {
				return;
			}
			markClicked(scope);
		}
		function scheduleTry() {
			if (rafId !== 0) {
				return;
			}
			rafId = self.requestAnimationFrame(() => {
				rafId = 0;
				tryClick();
			});
		}
		const observer = new MutationObserver(() => {
			scheduleTry();
		});
		observer.observe(document.documentElement, {
			subtree: true,
			childList: true,
			attributes: true,
		});
		const originalPushState = history.pushState;
		const originalReplaceState = history.replaceState;
		history.pushState = function (...args) {
			const out = originalPushState.apply(this, args);
			scheduleTry();
			return out;
		};
		history.replaceState = function (...args) {
			const out = originalReplaceState.apply(this, args);
			scheduleTry();
			return out;
		};
		window.addEventListener("popstate", scheduleTry, true);
		window.addEventListener("hashchange", scheduleTry, true);
		tryClick();
	});
}

/// replace-in-node-text.js
/// alias rint.js
/// world ISOLATED
// example.com##+js(replace-in-node-text, .price, /USD\s+(\d+(?:\.\d+)?)/g, $1 USD)
// example.com##+js(replace-in-node-text, .post-title, /^\(\d+\)\s*/, )
// example.com##+js(replace-in-node-text, .foo, /foo(\d+)/g, bar$1)
// example.com##+js(replace-in-node-text, .container, /Sponsored by /, , direct)
function replaceInNodeText(
	selector = "",
	find = "",
	replacement = "",
	mode = "",
) {
	function escapeRegex(text) {
		return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	function parseRegex(input) {
		if (!input.startsWith("/")) {
			return new RegExp(escapeRegex(input), "g");
		}
		const end = input.lastIndexOf("/");
		if (end === 0) {
			return null;
		}
		try {
			return new RegExp(input.slice(1, end), input.slice(end + 1));
		} catch {
			return null;
		}
	}
	function runAt(state, fn) {
		const states = { loading: 0, interactive: 1, complete: 2 };
		const wanted = states[state] ?? 1;
		function currentState() {
			return states[document.readyState] ?? 0;
		}
		if (currentState() >= wanted) {
			fn();
			return;
		}
		function onReady() {
			if (currentState() < wanted) {
				return;
			}
			document.removeEventListener("readystatechange", onReady, true);
			window.removeEventListener("DOMContentLoaded", onReady, true);
			fn();
		}
		document.addEventListener("readystatechange", onReady, true);
		window.addEventListener("DOMContentLoaded", onReady, true);
	}
	function eachMatch(root, css, fn) {
		if (!(root instanceof Element || root instanceof Document)) {
			return;
		}
		if (root instanceof Element && root.matches(css)) {
			fn(root);
		}
		if (typeof root.querySelectorAll !== "function") {
			return;
		}
		const nodes = root.querySelectorAll(css);
		for (const node of nodes) {
			fn(node);
		}
	}
	if (selector === "" || find === "") {
		return;
	}
	const re = parseRegex(find);
	if (re === null) {
		return;
	}
	const written = new WeakMap();
	const directOnly = mode === "direct";
	const excludedParents = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);
	function patchTextNode(textNode) {
		if (!(textNode instanceof Text)) {
			return;
		}
		const current = textNode.nodeValue || "";
		if (current === "" || written.get(textNode) === current) {
			return;
		}
		const next = current.replace(re, replacement);
		re.lastIndex = 0;
		if (next !== current) {
			written.set(textNode, next);
			textNode.nodeValue = next;
		}
	}
	function patchRoot(root) {
		if (!(root instanceof Element)) {
			return;
		}
		if (directOnly) {
			for (const node of root.childNodes) {
				if (node.nodeType === Node.TEXT_NODE) {
					patchTextNode(node);
				}
			}
			return;
		}
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
			acceptNode(node) {
				const parent = node.parentNode;
				if (!(parent instanceof Element)) {
					return NodeFilter.FILTER_REJECT;
				}
				if (excludedParents.has(parent.tagName)) {
					return NodeFilter.FILTER_REJECT;
				}
				if ((node.nodeValue || "") === "") {
					return NodeFilter.FILTER_SKIP;
				}
				return NodeFilter.FILTER_ACCEPT;
			},
		});
		const textNodes = [];
		while (walker.nextNode()) {
			textNodes.push(walker.currentNode);
		}
		for (const textNode of textNodes) {
			patchTextNode(textNode);
		}
	}
	function patchAll() {
		eachMatch(document.documentElement, selector, (node) => {
			patchRoot(node);
		});
	}
	let rafId = 0;
	function schedulePatch() {
		if (rafId !== 0) {
			return;
		}
		rafId = self.requestAnimationFrame(() => {
			rafId = 0;
			patchAll();
		});
	}
	function start() {
		patchAll();
		const observer = new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				if (mutation.type === "characterData") {
					schedulePatch();
					return;
				}
				if (mutation.addedNodes.length !== 0) {
					schedulePatch();
					return;
				}
			}
		});
		observer.observe(document.documentElement, {
			subtree: true,
			childList: true,
			characterData: true,
		});
	}
	runAt("interactive", start);
}

/// hide-until-dom-settled.js
/// alias huds.js
/// world ISOLATED
// *##+js(huds, 150, 1000, .pencraft)
function hideUntilDomSettled(
	delay = "300",
	maxWait = "3000",
	requiredSelector = "",
) {
	function toMs(value, fallback) {
		const n = Number.parseInt(value, 10);
		return Number.isFinite(n) && n >= 0 ? n : fallback;
	}
	function hasRequiredElement() {
		if (requiredSelector === "") {
			return true;
		}
		try {
			return document.querySelector(requiredSelector) !== null;
		} catch {
			return false;
		}
	}
	const settleDelay = toMs(delay, 200);
	const timeout = toMs(maxWait, 3000);
	const style = document.createElement("style");
	style.textContent = "html{visibility:hidden!important;}";
	style.setAttribute("data-ubo-huds", "1");
	let hidden = false;
	let armed = false;
	let revealTimer = 0;
	let maxTimer = 0;
	let lastHref = location.href;
	let settledHref = "";
	let interval = null;
	function ensureStyle() {
		if (!style.isConnected) {
			(document.head || document.documentElement).appendChild(style);
		}
	}
	function hide() {
		if (hidden) {
			return;
		}
		ensureStyle();
		hidden = true;
	}
	function reveal(markSettled = true) {
		if (!hidden && !armed) {
			return;
		}
		if (markSettled) {
			settledHref = location.href;
		}
		hidden = false;
		armed = false;
		if (revealTimer !== 0) {
			clearTimeout(revealTimer);
			revealTimer = 0;
		}
		if (maxTimer !== 0) {
			clearTimeout(maxTimer);
			maxTimer = 0;
		}
		try {
			style.remove();
		} catch {}
	}
	function scheduleReveal() {
		if (!armed) {
			return;
		}
		if (revealTimer !== 0) {
			clearTimeout(revealTimer);
		}
		revealTimer = setTimeout(reveal, settleDelay);
	}
	function arm() {
		if (interval === null || location.href === settledHref) {
			return;
		}
		if (armed) {
			scheduleReveal();
			return;
		}
		if (!hasRequiredElement()) {
			return;
		}
		armed = true;
		hide();
		scheduleReveal();
		maxTimer = setTimeout(reveal, timeout);
	}
	function mutationIsOnlyOurs(mutations) {
		for (const mutation of mutations) {
			if (mutation.target === style) {
				continue;
			}
			for (const node of mutation.addedNodes) {
				if (node === style) {
					continue;
				}
				return false;
			}
			for (const node of mutation.removedNodes) {
				if (node === style) {
					continue;
				}
				return false;
			}
		}
		return true;
	}
	function onMutations(mutations) {
		if (mutationIsOnlyOurs(mutations)) {
			return;
		}
		if (!armed) {
			arm();
			return;
		}
		scheduleReveal();
	}
	function onRouteMaybe() {
		const href = location.href;
		if (interval === null || href === lastHref) {
			return;
		}
		lastHref = href;
		settledHref = "";
		reveal(false);
		setTimeout(arm, 0);
	}
	function start() {
		const observer = new MutationObserver(onMutations);
		function resume() {
			if (interval !== null) {
				return;
			}
			interval = setInterval(onRouteMaybe, 250);
			observer.observe(document.documentElement, { subtree: true, childList: true });
			onRouteMaybe();
			arm();
		}
		function pause() {
			clearInterval(interval);
			interval = null;
			observer.disconnect();
			reveal(false);
		}
		window.addEventListener("popstate", onRouteMaybe, true);
		window.addEventListener("hashchange", onRouteMaybe, true);
		window.addEventListener("pageshow", resume, true);
		window.addEventListener("pagehide", pause, true);
		try {
			const pushState = history.pushState;
			const replaceState = history.replaceState;
			history.pushState = function (...args) {
				const out = pushState.apply(this, args);
				setTimeout(onRouteMaybe, 0);
				return out;
			};
			history.replaceState = function (...args) {
				const out = replaceState.apply(this, args);
				setTimeout(onRouteMaybe, 0);
				return out;
			};
		} catch {}
		resume();
	}
	if (document.documentElement) {
		start();
	} else {
		document.addEventListener("DOMContentLoaded", start, {
			once: true,
			capture: true,
		});
	}
}

/// force-set-cookie.js
/// alias fsc.js
/// world ISOLATED
// example.com##+js(fsc, consent, accepted, 1year, /, domain, example.com, reload, 1, dontOverwrite, 1)
function forceSetCookie(
	name = "",
	value = "",
	offsetExpiresSec = "",
	path = "",
	...extraArgs
) {
	function optionEnabled(value) {
		return value === "1" || value === "true";
	}
	function getCookie(cookieName) {
		const entries = document.cookie.split(/\s*;\s*/);
		for (const entry of entries) {
			const separator = entry.indexOf("=");
			if (separator === -1) {
				continue;
			}
			if (entry.slice(0, separator) !== cookieName) {
				continue;
			}
			return entry.slice(separator + 1).trim();
		}
		return undefined;
	}
	function parseOptions(args) {
		const options = Object.create(null);
		for (let i = 0; i + 1 < args.length; i += 2) {
			const key = args[i];
			if (key === "") {
				continue;
			}
			options[key] = args[i + 1];
		}
		return options;
	}
	function expandValue(input, now) {
		return input
			.replaceAll("$now$", String(now.getTime()))
			.replaceAll("$currentDate$", now.toUTCString())
			.replaceAll("$currentISODate$", now.toISOString());
	}
	function sanitiseValue(input) {
		if (!/[^ -:<-[\]-~]/.test(input)) {
			return input;
		}
		try {
			return encodeURIComponent(input);
		} catch {
			return null;
		}
	}
	function getExpiry(input, now) {
		if (input === "") {
			return "";
		}
		if (input === "1day") {
			now.setDate(now.getDate() + 1);
			return now.toUTCString();
		}
		if (input === "1year") {
			now.setFullYear(now.getFullYear() + 1);
			return now.toUTCString();
		}
		if (!/^-?\d+$/.test(input)) {
			return null;
		}
		const seconds = Number.parseInt(input, 10);
		if (!Number.isSafeInteger(seconds)) {
			return null;
		}
		now.setSeconds(now.getSeconds() + seconds);
		return now.toUTCString();
	}
	function resolveDomain(input) {
		if (!input.startsWith("/")) {
			return input;
		}
		const lastSlash = input.lastIndexOf("/");
		if (lastSlash <= 0) {
			return null;
		}
		try {
			const pattern = input.slice(1, lastSlash);
			const flags = input.slice(lastSlash + 1);
			const expression = new RegExp(pattern, flags);
			const match = expression.exec(location.hostname);
			return match === null ? null : match[0];
		} catch {
			return null;
		}
	}
	if (name === "") {
		return;
	}
	const options = parseOptions(extraArgs);
	const now = new Date();
	value = expandValue(value, now);
	value = sanitiseValue(value);
	if (value === null) {
		return;
	}
	const existingValue = getCookie(name);
	if (existingValue !== undefined && optionEnabled(options.dontOverwrite)) {
		return;
	}
	if (existingValue === value && optionEnabled(options.reload)) {
		return;
	}
	const expires = getExpiry(offsetExpiresSec, now);
	if (expires === null) {
		return;
	}
	if (path === "") {
		path = "/";
	} else if (path === "none") {
		path = "";
	} else if (!path.startsWith("/") || /[^\x20-\x3A\x3C-\x7E]/.test(path)) {
		return;
	}
	const parts = [`${name}=${value}`];
	if (expires !== "") {
		parts.push(`expires=${expires}`);
	}
	if (path !== "") {
		parts.push(`path=${path}`);
	}
	if (options.domain !== undefined && options.domain !== "") {
		const domain = resolveDomain(options.domain);
		if (domain === null || domain === "") {
			return;
		}
		parts.push(`domain=${domain}`);
	}
	parts.push("Secure");
	try {
		document.cookie = parts.join("; ");
	} catch {
		return;
	}
	if (getCookie(name) === value && optionEnabled(options.reload)) {
		location.reload();
	}
}
