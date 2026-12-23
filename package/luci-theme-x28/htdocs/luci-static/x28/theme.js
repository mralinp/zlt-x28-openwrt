/* SPDX-License-Identifier: Apache-2.0 */
/* Auto / Light / Dark. Loaded synchronously in <head>, so the mode is set before the first paint. */
(function() {
	var KEY = 'x28-theme', MODES = ['auto', 'light', 'dark'];
	var media = window.matchMedia('(prefers-color-scheme: dark)');
	var root = document.documentElement;
	var choice = 'auto';
	try { choice = window.localStorage.getItem(KEY) || 'auto'; } catch (e) {}
	if (MODES.indexOf(choice) < 0) choice = 'auto';

	function apply() {
		root.setAttribute('data-darkmode', String(choice == 'dark' || (choice == 'auto' && media.matches)));
		root.setAttribute('data-theme-choice', choice);
	}

	window.x28Theme = {
		get: function() { return choice; },
		next: function() {
			choice = MODES[(MODES.indexOf(choice) + 1) % MODES.length];
			try { window.localStorage.setItem(KEY, choice); } catch (e) {}
			apply();
			return choice;
		}
	};
	if (media.addEventListener) media.addEventListener('change', apply);
	apply();
})();
