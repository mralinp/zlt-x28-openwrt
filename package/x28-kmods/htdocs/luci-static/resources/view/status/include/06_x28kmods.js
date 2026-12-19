'use strict';
'require baseclass';
'require fs';

// Status > Overview: a warning while x28-kmods has stopped loading our modules after unfinished loads (#674); without them
// WireGuard and Passwall2's TPROXY rules are missing although the packages are installed.
return baseclass.extend({
	title: _('Kernel modules'),

	load: function() {
		return L.resolveDefault(fs.read('/var/run/x28-kmods.blocked'), null);
	},

	render: function(fails) {
		if (!fails)
			return null;
		return E('div', { 'class': 'alert-message warning' }, [
			E('p', {}, _('The extra kernel modules (WireGuard, Passwall2 TPROXY and other kmod packages) are not loaded: %d loads in a row did not finish, which can mean a module crashed the unit.').format(+fails)),
			E('p', {}, [ _('If the unit did not crash or hang, try again from a shell:'), ' ', E('code', {}, 'rm /etc/x28-kmods.loading; /etc/init.d/x28-kmods start') ])
		]);
	}
});
