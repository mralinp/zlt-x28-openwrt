// SPDX-License-Identifier: Apache-2.0
// Sidebar (a drawer on narrow screens), tabs and the theme button. Tabs and mode menu follow menu-bootstrap.
'use strict';
'require baseclass';
'require ui';
'require poll';

return baseclass.extend({
	__init__: function() {
		this.bindThemeButton();
		this.bindDrawer();
		this.pauseWhenHidden();
		ui.menu.load().then(L.bind(this.render, this));
	},

	// The router has no fan: a tab nobody looks at should not keep polling it.
	pauseWhenHidden: function() {
		var paused = false;
		document.addEventListener('visibilitychange', function() {
			if (document.hidden && poll.active()) { paused = true; poll.stop(); }
			else if (!document.hidden && paused) { paused = false; poll.start(); }
		});
	},

	bindThemeButton: function() {
		var button = document.querySelector('#x28-theme');
		var show = function() {
			var mode = window.x28Theme.get(), name = button.getAttribute('data-' + mode);
			button.textContent = { auto: '\u25D0', light: '\u2600', dark: '\u263E' }[mode] + ' ' + name;
			button.setAttribute('aria-label', button.getAttribute('data-label') + ': ' + name);
		};
		button.addEventListener('click', function() { window.x28Theme.next(); show(); });
		show();
	},

	bindDrawer: function() {
		var burger = document.querySelector('#x28-burger'), body = document.body;
		var set = function(open) {
			body.classList.toggle('x28-open', open);
			burger.setAttribute('aria-expanded', String(open));
		};
		burger.addEventListener('click', function() { set(!body.classList.contains('x28-open')); });
		document.querySelector('#x28-shade').addEventListener('click', function() { set(false); });
		document.addEventListener('keydown', function(ev) {
			if (ev.key == 'Escape' && body.classList.contains('x28-open')) { set(false); burger.focus(); }
		});
	},

	render: function(tree) {
		var node = tree, url = '';
		this.renderModeMenu(tree);
		if (L.env.dispatchpath.length >= 3) {
			for (var i = 0; i < 3 && node; i++) {
				node = node.children[L.env.dispatchpath[i]];
				url = url + (url ? '/' : '') + L.env.dispatchpath[i];
			}
			if (node)
				this.renderTabMenu(node, url);
		}
	},

	renderTabMenu: function(tree, url, level) {
		var container = document.querySelector('#tabmenu'), ul = E('ul', { 'class': 'tabs' }), activeNode = null;
		ui.menu.getChildren(tree).forEach(function(child) {
			var isActive = (L.env.dispatchpath[3 + (level || 0)] == child.name);
			ul.appendChild(E('li', { 'class': 'tabmenu-item-%s %s'.format(child.name, isActive ? ' active' : '') }, [
				E('a', { 'href': L.url(url, child.name), 'aria-current': isActive ? 'page' : null }, [ _(child.title) ]) ]));
			if (isActive)
				activeNode = child;
		});
		if (ul.children.length == 0)
			return;
		container.appendChild(ul);
		container.style.display = '';
		if (activeNode)
			this.renderTabMenu(activeNode, url + '/' + activeNode.name, (level || 0) + 1);
	},

	renderMainMenu: function(tree, url) {
		var menu = document.querySelector('#x28-menu');
		ui.menu.getChildren(tree).forEach(function(child, n) {
			var here = L.env.dispatchpath[1] == child.name;
			var subs = ui.menu.getChildren(child);
			if (!subs.length) {
				menu.appendChild(E('li', {}, [ E('a', { 'href': L.url(url, child.name), 'aria-current': here ? 'page' : null }, [ _(child.title) ]) ]));
				return;
			}
			var id = 'x28-group-' + n;
			var list = E('ul', { 'id': id }, subs.map(function(sub) {
				var current = here && L.env.dispatchpath[2] == sub.name;
				return E('li', {}, [ E('a', { 'href': L.url(url, child.name, sub.name), 'aria-current': current ? 'page' : null }, [ _(sub.title) ]) ]);
			}));
			var head = E('button', { 'type': 'button', 'aria-controls': id, 'aria-expanded': String(here), 'click': function() {
				var open = head.getAttribute('aria-expanded') != 'true';
				head.setAttribute('aria-expanded', String(open));
				list.hidden = !open;
			} }, [ _(child.title) ]);
			list.hidden = !here;
			menu.appendChild(E('li', { 'class': here ? 'x28-here' : '' }, [ head, list ]));
		});
	},

	renderModeMenu: function(tree) {
		var ul = document.querySelector('#modemenu'), self = this;
		ui.menu.getChildren(tree).forEach(function(child, index) {
			var isActive = L.env.requestpath.length ? child.name === L.env.requestpath[0] : index === 0;
			ul.appendChild(E('li', { 'class': isActive ? 'active' : '' }, [ E('a', { 'href': L.url(child.name) }, [ _(child.title) ]) ]));
			if (isActive)
				self.renderMainMenu(child, child.name);
		});
		if (ul.children.length > 1)
			ul.style.display = '';
	}
});
