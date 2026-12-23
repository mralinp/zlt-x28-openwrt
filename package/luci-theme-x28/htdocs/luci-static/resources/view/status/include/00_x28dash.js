// SPDX-License-Identifier: GPL-2.0-only
// X28 dashboard at the top of Status > Overview. It only shows what the device reports; a value it cannot read is left out.
'use strict';
'require baseclass';
'require fs';
'require rpc';
'require ui';

var MODEM_EVERY = 60000;   // each run is several AT commands, per open tab: far less often than the 5 s page poll
var SAMPLES = 60;          // 5 minutes of traffic at 5 s

var callInfo = rpc.declare({ object: 'system', method: 'info' });
var callInterfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { 'interface': [] } });
var callDevices = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices' });
var callLeases = rpc.declare({ object: 'luci-rpc', method: 'getDHCPLeases' });

var state = { modem: undefined, modemAt: 0, busy: false, last: null, history: [], data: null, links: null };

var CSS = [
	'.x28-dash{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}',
	'.x28-tile{border:1px solid var(--x28-border,#ccc);border-radius:12px;padding:12px;background:var(--x28-solid,transparent);min-width:0}',
	'.x28-tile h4{margin:0 0 4px;font-size:12px;font-weight:600;color:var(--x28-text-soft,inherit);border:0;padding:0}',
	'.x28-tile b{display:block;font-size:20px;line-height:26px;overflow-wrap:anywhere}',
	'.x28-tile small{display:block;color:var(--x28-text-soft,inherit)}',
	'.x28-wide{grid-column:1/-1}',
	'.x28-graph{width:100%;height:110px;display:block}',
	'.x28-graph polyline{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}',
	'.x28-down{stroke:var(--x28-teal,#14b8a6)}.x28-up{stroke:var(--x28-text-soft,#888);stroke-dasharray:5 3}',
	'.x28-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}'
].join('\n');

// "key<TAB>value" lines of /sbin/x28-modem-status
function parseStatus(text) {
	var out = { nrcells: [] };
	(text || '').split('\n').forEach(function(line) {
		var f = line.split('\t');
		if (f[0] == 'serving' || f[0] == 'nrcell') {
			var cell = { band: f[2], rsrp: num(f[3]), rsrq: num(f[4]) };
			if (f[0] == 'serving') out.serving = cell; else out.nrcells.push(cell);
		}
		else if (f[0] == 'nrsig') out.nrsig = { rsrp: num(f[1]), rsrq: num(f[2]) };
		else if (f.length > 1 && f[1] !== '' && f[1] != 'unknown') out[f[0]] = f[1];
	});
	return out;
}

function num(s) { var n = parseFloat(s); return isFinite(n) ? n : null; }

// 0 poor .. 3 excellent; the worse of the two decides
function quality(rsrp, rsrq) {
	var scores = [];
	if (rsrp != null) scores.push(rsrp >= -80 ? 3 : rsrp >= -90 ? 2 : rsrp >= -100 ? 1 : 0);
	if (rsrq != null) scores.push(rsrq >= -10 ? 3 : rsrq >= -15 ? 2 : rsrq >= -20 ? 1 : 0);
	return scores.length ? Math.min.apply(Math, scores) : null;
}

function ratName(rat) {
	return { lte: '4G LTE', lte_ca: '4G LTE (carrier aggregation)', endc: '5G NSA (4G + 5G)', nr: '5G SA' }[rat] || null;
}

// The uplink: interfaces holding a default route. IPv4 first for the address and the counters.
function uplink(interfaces) {
	var res = { v4: null, v6: null, device: null };
	(interfaces || []).forEach(function(i) {
		if (!i.up || !(i.route || []).some(function(r) { return r.mask === 0; })) return;
		var a4 = (i['ipv4-address'] || [])[0], a6 = (i['ipv6-address'] || [])[0];
		if (a4 && !res.v4) { res.v4 = a4.address; res.device = i.l3_device; }
		if (a6 && !res.v6) { res.v6 = a6.address; res.device = res.device || i.l3_device; }
	});
	return res;
}

// Bytes per second from two counter readings; nothing when the device changed or the counters restarted.
function rate(prev, cur) {
	if (!prev || !cur || prev.device != cur.device || cur.time <= prev.time || cur.rx < prev.rx || cur.tx < prev.tx) return null;
	var s = (cur.time - prev.time) / 1000;
	return { down: (cur.rx - prev.rx) / s, up: (cur.tx - prev.tx) / s };
}

function speed(bytes) {
	var bits = bytes * 8;
	return bits >= 1e6 ? (bits / 1e6).toFixed(1) + ' Mbit/s' : bits >= 1e3 ? (bits / 1e3).toFixed(0) + ' kbit/s' : bits.toFixed(0) + ' bit/s';
}

function polyline(history, key, max) {
	return history.map(function(h, i) {
		return ((i + SAMPLES - history.length) * 300 / (SAMPLES - 1)).toFixed(1) + ',' + (98 - 96 * h[key] / max).toFixed(1);
	}).join(' ');
}

function svg(tag, attrs, children) {
	var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (var k in attrs) el.setAttribute(k, attrs[k]);
	(children || []).forEach(function(c) { el.appendChild(c); });
	return el;
}

function tile(title, value, notes, wide) {
	return E('div', { 'class': 'x28-tile' + (wide ? ' x28-wide' : '') }, [ E('h4', title), E('b', value) ].concat(
		(notes || []).filter(Boolean).map(function(n) { return E('small', n); })));
}

function signalTile(title, sig, band) {
	var q = sig && quality(sig.rsrp, sig.rsrq);
	if (q == null) return null;
	return tile(title, [ _('Poor'), _('Fair'), _('Good'), _('Excellent') ][q], [
		sig.rsrp != null ? 'RSRP ' + sig.rsrp + ' dBm' : null,
		sig.rsrq != null ? 'RSRQ ' + sig.rsrq + ' dB' : null,
		band ? _('Band %s').format(band) : null
	]);
}

function refreshModem(now) {
	if (state.busy || (state.modem !== undefined && now - state.modemAt < MODEM_EVERY)) return;
	state.busy = true;
	fs.exec('/sbin/x28-modem-status').then(function(res) {
		state.modem = res.code === 0 ? parseStatus(res.stdout) : null;
	}).catch(function() {
		state.modem = null;
	}).then(function() {
		state.busy = false;
		state.modemAt = Date.now();
	});
}

function optional(promise) { return promise.then(function(v) { return v; }, function() { return null; }); }

return baseclass.extend({
	title: _('X28'),

	load: function() {
		if (document.hidden && state.data) return Promise.resolve(state.data);
		refreshModem(Date.now());   // not awaited: the page must not wait for the modem
		return Promise.all([
			optional(callInfo()), optional(callInterfaces()), optional(callDevices()), optional(callLeases()),
			optional(fs.read('/sys/class/thermal/thermal_zone0/type')), optional(fs.read('/sys/class/thermal/thermal_zone0/temp')),
			state.links ? Promise.resolve(state.links) : optional(ui.menu.load())
		]).then(function(r) {
			var wan = uplink(r[1]), stats = wan.device && r[2] && r[2][wan.device] && r[2][wan.device].stats;
			var sample = stats ? { device: wan.device, time: Date.now(), rx: stats.rx_bytes, tx: stats.tx_bytes } : null;
			var now = rate(state.last, sample);
			if (now) state.history = state.history.concat([ now ]).slice(-SAMPLES);
			state.last = sample;
			state.links = r[6];
			// thermal_zone0 is "soc_max" on the X28; another sensor under that number is not shown as the SoC
			var temp = String(r[4] || '').trim() == 'soc_max' ? num(r[5]) : null;
			state.data = { info: r[0], wan: wan, leases: r[3], temp: temp > 0 && temp < 150000 ? temp / 1000 : null, now: now };
			return state.data;
		});
	},

	render: function(data) {
		var m = state.modem, tiles = [], info = data.info || {};

		if (m === undefined)
			tiles.push(E('div', { 'class': 'x28-tile spinning' }, _('Reading the modem…')));
		else if (m === null)
			tiles.push(tile(_('Modem'), _('Unavailable'), [ _('The modem status could not be read.') ]));
		else {
			var mode = ratName(m.rat), nrbands = m.nrcells.map(function(c) { return c.band; }).filter(function(b, i, a) { return b != 'n?' && a.indexOf(b) == i; });
			if (m.operator)
				tiles.push(tile(_('Operator'), m.operator, [ m.registration == 'roaming' ? _('Roaming') : m.registration == 'none' ? _('Not registered') : null ]));
			if (mode)
				tiles.push(tile(_('Mode'), mode, [ m.ca ? _('Aggregation: %s').format(m.ca) : null ]));
			tiles.push(signalTile(_('4G signal'), m.serving, m.serving && m.serving.band != '?' ? 'B' + m.serving.band : null));
			tiles.push(signalTile(_('5G signal'), m.nrsig, (m.rat == 'endc' || m.rat == 'nr') && nrbands.length == 1 ? nrbands[0] : null));
		}

		if (data.wan.v4 || data.wan.v6)
			tiles.push(tile(_('WAN address'), data.wan.v4 || data.wan.v6, [ data.wan.v4 ? data.wan.v6 : null ]));
		else
			tiles.push(tile(_('WAN address'), _('Not connected'), []));

		var leases = data.leases && data.leases.dhcp_leases;
		if (leases)
			tiles.push(tile(_('Clients'), String(leases.length), [ _('Devices with an IPv4 lease') ]));
		if (info.uptime)
			tiles.push(tile(_('Uptime'), '%t'.format(info.uptime), []));
		if (info.memory && info.memory.total) {
			var used = info.memory.total - (info.memory.available != null ? info.memory.available : info.memory.free);
			tiles.push(tile(_('Memory used'), Math.round(used * 100 / info.memory.total) + ' %',
				[ '%1024.1mB / %1024.1mB'.format(used, info.memory.total) ]));
		}
		if (data.temp != null)
			tiles.push(tile(_('SoC temperature'), Math.round(data.temp) + ' °C', []));

		var graph = null, h = state.history;
		if (data.wan.device) {
			var max = Math.max.apply(Math, [ 1250 ].concat(h.map(function(x) { return Math.max(x.down, x.up); })));
			var last = h[h.length - 1];
			graph = E('div', { 'class': 'x28-tile x28-wide' }, [
				E('h4', _('Traffic')),
				last ? E('b', '↓ ' + speed(last.down) + '   ↑ ' + speed(last.up)) : E('small', _('Measuring…')),
				svg('svg', { 'class': 'x28-graph', 'viewBox': '0 0 300 100', 'preserveAspectRatio': 'none', 'role': 'img',
					'aria-label': _('Download and upload over the last five minutes') }, [
					svg('polyline', { 'class': 'x28-down', 'points': polyline(h, 'down', max) }),
					svg('polyline', { 'class': 'x28-up', 'points': polyline(h, 'up', max) })
				]),
				E('small', _('Solid: download. Dashed: upload. Scale: %s').format(speed(max)))
			]);
		}

		var services = state.links && state.links.children && state.links.children.admin && state.links.children.admin.children.services;
		var links = [
			[ _('APN'), 'admin/network/network' ], [ _('Wi-Fi'), 'admin/network/wireless' ],
			services && services.children && services.children.telephony ? [ _('SMS'), 'admin/services/telephony/messages' ] : null,
			[ _('Firmware update'), 'admin/system/flash' ]
		].filter(Boolean);

		return E('div', [
			E('style', CSS),
			E('div', { 'class': 'x28-dash' }, tiles.concat(graph).filter(Boolean)),
			E('div', { 'class': 'x28-links' }, links.map(function(l) { return E('a', { 'class': 'btn cbi-button', 'href': L.url(l[1]) }, l[0]); }))
		]);
	},

	// for tests
	parseStatus: parseStatus, quality: quality, uplink: uplink, rate: rate
});
