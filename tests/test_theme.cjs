// SPDX-License-Identifier: GPL-2.0-only
// luci-theme-x28: the theme choice, the dashboard's rules, text contrast of the colour tokens and the size budget.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../package/luci-theme-x28');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

// theme.js: auto follows the system, the choice is kept, blocked storage does not break it
function theme(stored, dark, blocked) {
	const attrs = {}, store = stored ? {'x28-theme': stored} : {};
	let listener;
	const media = {matches: dark, addEventListener: (_, fn) => { listener = fn; }};
	const window = {matchMedia: () => media, localStorage: {
		getItem: k => { if (blocked) throw new Error('blocked'); return store[k] ?? null; },
		setItem: (k, v) => { if (blocked) throw new Error('blocked'); store[k] = v; }}};
	vm.runInNewContext(read('htdocs/luci-static/x28/theme.js'), {window, document: {documentElement: {setAttribute: (k, v) => { attrs[k] = v; }}}});
	return {attrs, store, media, t: window.x28Theme, system: d => { media.matches = d; listener(); }};
}
let t = theme(null, true);
assert.equal(t.attrs['data-darkmode'], 'true');
t.system(false); assert.equal(t.attrs['data-darkmode'], 'false');
assert.equal(t.t.next(), 'light'); assert.equal(t.t.next(), 'dark'); assert.equal(t.store['x28-theme'], 'dark');
t.system(false); assert.equal(t.attrs['data-darkmode'], 'true');
assert.equal(theme('light', true).attrs['data-darkmode'], 'false');
assert.equal(theme('junk', false).t.get(), 'auto');
assert.equal(theme(null, true, true).t.next(), 'light');

// dashboard: what the modem and netifd report, and nothing else
const E = (tag, attrs, children) => {
	if (typeof attrs != 'object' || Array.isArray(attrs)) { children = attrs; attrs = {}; }
	return {tag, attrs, children: [].concat(children ?? []).flat().filter(x => x !== null && x !== '')};
};
const text = n => typeof n == 'string' ? n : (n.children || []).map(text).join(' ');
const dash = vm.runInNewContext('String.prototype.format = function() { var a = arguments, i = 0; return this.replace(/%s|%t|%1024\\.1mB/g, function() { return a[i++]; }); };(function(){' +
	read('htdocs/luci-static/resources/view/status/include/00_x28dash.js') + '\n})()', {
	_: s => s, E, L: {url: p => '/' + p}, baseclass: {extend: o => o}, rpc: {declare: () => () => Promise.resolve()},
	document: {createElementNS: () => ({setAttribute() {}, appendChild() {}, children: []})}, fs: {}, ui: {}, Date});
assert.equal(dash.quality(-75, -8), 3); assert.equal(dash.quality(-87, -10.5), 2); assert.equal(dash.quality(-75, -18), 1);
assert.equal(dash.quality(-110, null), 0); assert.equal(dash.quality(null, null), null);
const m = dash.parseStatus('operator\t00101\nrat\tendc\nlock\tunknown\nserving\t1500:1\t3\t-87.0\t-10.5\nnrcell\t650000:1\tn78\t?\t?\n');
assert.equal(m.serving.rsrp, -87); assert.equal(m.lock, undefined); assert.equal(m.nrcells[0].rsrp, null); assert.equal(m.nrsig, undefined);
const up = dash.uplink([
	{up: true, l3_device: 'br-lan', route: [], 'ipv4-address': [{address: '192.168.70.1'}]},
	{up: true, l3_device: 'ccmni0', route: [{mask: 0}], 'ipv4-address': [{address: '100.64.0.10'}]}]);
assert.equal(up.v4, '100.64.0.10'); assert.equal(up.device, 'ccmni0');
const a = {device: 'x', time: 0, rx: 0, tx: 0};
assert.equal(dash.rate(a, {device: 'x', time: 5000, rx: 5000, tx: 500}).down, 1000);
assert.equal(dash.rate(a, {device: 'y', time: 5000, rx: 1, tx: 1}), null);
assert.equal(dash.rate({...a, rx: 9}, {device: 'x', time: 5000, rx: 1, tx: 1}), null);
// nothing to show: no signal, operator, temperature, memory or clients are made up
const empty = text(dash.render({wan: {v4: null, v6: null, device: null}}));
assert.match(empty, /Reading the modem/); assert.match(empty, /Not connected/);
assert.doesNotMatch(empty, /RSRP|Operator|temperature|Memory|Clients|Traffic/);

// contrast (WCAG AA 4.5:1), with the background picture at its worst: black under the light overlay, white under the dark one
const css = read('htdocs/luci-static/x28/x28.css');
const tokens = selector => Object.fromEntries([...css.split(selector + ' {')[1].split('\n}')[0].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(x => [x[1], x[2].trim()]));
const rgba = c => c[0] == '#' ? [...(c.length == 4 ? [...c.slice(1)].map(h => h + h) : c.slice(1).match(/../g)).map(h => parseInt(h, 16)), 1] : c.match(/[\d.]+/g).map(Number);
const over = (top, under) => { const t = rgba(top); return t.slice(0, 3).map((v, i) => v * t[3] + under[i] * (1 - t[3])); };
const lum = c => c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
const ratio = (x, y) => { const [h, l] = [lum(x), lum(y)].sort((p, q) => q - p); return (h + .05) / (l + .05); };
const light = tokens('\n:root'), dark = {...light, ...tokens('\n:root[data-darkmode="true"]')};
for (const [name, c, worst] of [['light', light, [0, 0, 0]], ['dark', dark, [255, 255, 255]]]) {
	const page = over(c['x28-overlay'], worst), card = over(c['x28-glass'], page), solid = over(c['x28-solid'], card);
	const check = (fg, bg, what) => assert.ok(ratio(rgba(fg), bg) >= 4.5, `${name}: ${what} is ${ratio(rgba(fg), bg).toFixed(2)}:1`);
	for (const fg of ['x28-text', 'x28-text-soft']) { check(c[fg], page, fg + ' on the page'); check(c[fg], card, fg + ' on a card'); }
	for (const fg of ['x28-link', 'x28-danger']) { check(c[fg], card, fg + ' on a card'); check(c[fg], solid, fg + ' on a table'); }
	check(c['x28-ink'] || light['x28-ink'], rgba(c['x28-teal']), 'ink on teal (buttons, current page)');
}

// size: under 300 KB in all, the picture under 200 KB
const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const total = walk(root).reduce((s, f) => s + fs.statSync(f).size, 0);
assert.ok(total < 300 * 1024, `theme is ${total} bytes`);
assert.ok(fs.statSync(path.join(root, 'htdocs/luci-static/x28/bg.jpg')).size < 200 * 1024);

// packaging: every file of the package is in the ipk list
const spec = fs.readFileSync(path.join(__dirname, '../package/x28-packages.ini'), 'utf8');
for (const f of walk(root).map(f => path.relative(root, f).replace(/\\/g, '/')).filter(f => f != 'Makefile'))
	assert.ok(spec.includes('luci-theme-x28/' + f), f + ' is not in x28-packages.ini');
console.log(`luci-theme-x28: ok (${Math.round(total / 1024)} KiB)`);
