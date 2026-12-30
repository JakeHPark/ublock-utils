const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { createContext, runInContext } = require("node:vm");

const bundle = readFileSync(join(__dirname, "../ublock-utils.js"), "utf8");

function browser() {
	const events = new Map();
	const observers = new Map();
	const intervals = new Map();
	const cookieWrites = [];
	const redirects = [];
	const title = { textContent: "foo" };
	const Element = class {
		attributes = [{ name: "href", value: "foo" }];
		childNodes = [];
		matches = (selector) => selector === ".target";
		querySelectorAll = () => [];
		setAttribute(name, value) {
			this.attributes.find((attr) => attr.name === name).value = value;
		}
	};
	const Text = class {
		nodeType = 3;
		nodeValue = "foo";
	};
	const element = new Element();
	element.childNodes.push(new Text());
	const root = new Element();
	root.matches = () => false;
	root.querySelectorAll = () => [element];
	const styles = new Set();
	const document = {
		readyState: "interactive",
		documentElement: root,
		head: {
			appendChild(style) {
				styles.add(style);
				style.isConnected = true;
			},
		},
		querySelector: (selector) => selector.includes("title") ? title : element,
		createElement: () => ({
			isConnected: false,
			setAttribute() {},
			remove() {
				styles.delete(this);
				this.isConnected = false;
			},
		}),
		get cookie() { return ""; },
		set cookie(value) { cookieWrites.push(value); },
	};
	const location = {
		href: "https://example.com/foo",
		hostname: "example.com",
		replace(url) {
			redirects.push(url);
			this.href = url;
		},
	};
	const context = createContext({
		document, location, Element, Text, Node: { TEXT_NODE: 3 },
		history: { pushState() {}, replaceState() {} },
		MutationObserver: class {
			constructor(callback) { this.callback = callback; }
			observe() { observers.set(this, this.callback); }
			disconnect() { observers.delete(this); }
		},
		addEventListener(name, callback) {
			const listeners = events.get(name) || [];
			listeners.push(callback);
			events.set(name, listeners);
		},
		setInterval(callback) {
			const timer = Symbol();
			intervals.set(timer, callback);
			return timer;
		},
		clearInterval: (timer) => intervals.delete(timer),
		setTimeout(callback, delay) {
			if (delay === 0) callback();
			return Symbol();
		},
		clearTimeout() {},
		requestAnimationFrame: (callback) => queueMicrotask(callback),
	});
	context.self = context.window = context;
	runInContext(bundle, context);
	return {
		context, element, title, location, cookieWrites, redirects, styles, observers, intervals,
		emit(name) {
			for (const callback of events.get(name) || []) callback({ persisted: true });
		},
		async mutate(records) {
			for (const callback of observers.values()) callback(records);
			await Promise.resolve();
		},
		poll() {
			for (const callback of intervals.values()) callback();
		},
	};
}

test("invalid patterns leave the page and URL alone", () => {
	const page = browser();
	const { context, title, element, redirects, observers } = page;
	context.replaceInTitle("/[/", "changed");
	context.replaceInAttr(".target", "/[/", "foo", "changed");
	context.replaceInAttr(".target", "href", "/foo/z", "changed");
	context.replaceInNodeText(".target", "/[", "changed", "direct");
	context.redirectUrl("/foo/gg", "changed");
	assert.equal(title.textContent, "foo");
	assert.equal(element.attributes[0].value, "foo");
	assert.equal(element.childNodes[0].nodeValue, "foo");
	assert.equal(redirects.length, 0);
	assert.equal(observers.size, 0);
});

test("a title rewrite ignores its own output and handles later site updates", async () => {
	const page = browser();
	page.context.replaceInTitle("foo", "foobar");
	await page.mutate([]);
	assert.equal(page.title.textContent, "foobar");
	page.title.textContent = "new foo";
	await page.mutate([]);
	await page.mutate([]);
	assert.equal(page.title.textContent, "new foobar");
});

test("attribute rewrites do not compound when their own mutations are observed", async () => {
	const page = browser();
	page.context.replaceInAttr(".target", "/^href$/", "/foo/g", "foobar");
	await page.mutate([{ type: "attributes" }]);
	assert.equal(page.element.attributes[0].value, "foobar");
	page.element.attributes[0].value = "new foo";
	await page.mutate([{ type: "attributes" }]);
	await page.mutate([{ type: "attributes" }]);
	assert.equal(page.element.attributes[0].value, "new foobar");
});

test("text-node rewrites do not compound and handle later site updates", async () => {
	const page = browser();
	page.context.replaceInNodeText(".target", "foo", "foobar", "direct");
	await page.mutate([{ type: "characterData" }]);
	assert.equal(page.element.childNodes[0].nodeValue, "foobar");
	page.element.childNodes[0].nodeValue = "new foo";
	await page.mutate([{ type: "characterData" }]);
	await page.mutate([{ type: "characterData" }]);
	assert.equal(page.element.childNodes[0].nodeValue, "new foobar");
});

test("URL redirect checks resume after the page returns from BFCache", () => {
	const page = browser();
	page.location.href = "https://example.com/start";
	page.context.redirectUrl("/\\/foo$/", "/bar");
	page.emit("pagehide");
	assert.equal(page.intervals.size, 0);
	assert.equal(page.observers.size, 0);
	page.emit("pageshow");
	page.emit("pageshow");
	assert.equal(page.intervals.size, 1);
	assert.equal(page.observers.size, 1);
	page.location.href = "https://example.com/foo";
	page.poll();
	assert.deepEqual(page.redirects, ["https://example.com/bar"]);
	page.emit("pagehide");
	assert.equal(page.intervals.size, 0);
	page.emit("pageshow");
	assert.equal(page.intervals.size, 1);
});

test("DOM settling resumes polling and observation after BFCache", () => {
	const page = browser();
	page.context.hideUntilDomSettled();
	assert.equal(page.styles.size, 1);
	page.emit("pagehide");
	assert.equal(page.intervals.size, 0);
	assert.equal(page.observers.size, 0);
	assert.equal(page.styles.size, 0);
	page.emit("pageshow");
	page.emit("pageshow");
	assert.equal(page.intervals.size, 1);
	assert.equal(page.observers.size, 1);
	assert.equal(page.styles.size, 1);
});

test("cookie setter accepts absolute paths and rejects unsafe paths", () => {
	const page = browser();
	const set = (path) => page.context.forceSetCookie("theme", "dark", "", path);
	set("");
	set("/preferences/display");
	set("none");
	for (const path of ["relative", "/;domain=example.org", "/\r\nunsafe", "/trailing\n", "/\x7f"]) set(path);
	assert.deepEqual(page.cookieWrites, [
		"theme=dark; path=/; Secure",
		"theme=dark; path=/preferences/display; Secure",
		"theme=dark; Secure",
	]);
});
