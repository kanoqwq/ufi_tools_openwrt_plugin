{%
// UFI-TOOLS OpenWrt uhttpd-mod-ucode API entry point.
'use strict';

import * as router from 'ufi_tools.router';

global.handle_request = function(env) {
	router.dispatch(env, uhttpd.recv, uhttpd.send);
};
