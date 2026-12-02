include $(TOPDIR)/rules.mk

PKG_NAME:=ufi-tools
PKG_VERSION:=1.3.3
PKG_RELEASE:=15
PKG_LICENSE:=GPL-3.0-or-later
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=UFI-TOOLS OpenWrt Port

include $(INCLUDE_DIR)/package.mk

RUST_TARGET:=$(if $(filter aarch64,$(ARCH)),aarch64-unknown-linux-musl,$(ARCH)-unknown-linux-musl)

define Package/ufi-tools
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=UFI-TOOLS web console and virtualized plugin runtime for Unisoc OpenWrt
  DEPENDS:=+uhttpd +ucode +ucode-mod-fs +ucode-mod-ubus +ucode-mod-uci +ucode-mod-uloop +ucode-mod-socket +liblucihttp-ucode +luci-base +ca-bundle
endef

define Package/ufi-tools/description
 UFI-TOOLS ported to OpenWrt (e5-linux, mu300-linux, u30pro_openwrt).
 Reuses OpenWrt uhttpd-mod-ucode, ubus, UCI, unisoc-modem AT/lock/APN/traffic/SMS
 services, and isolates published UFI-TOOLS plugins (/data, /sdcard, /system/bin)
 inside a Linux mount-namespace virtual environment (ufi-vroot) without polluting
 the real OpenWrt root filesystem.
endef

define Package/ufi-tools/conffiles
/etc/config/ufi_tools
/etc/ufi-tools/
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./vroot $(PKG_BUILD_DIR)/vroot
endef

define Build/Compile
	if [ -n "$(UFI_VROOT_BIN)" ] && [ -x "$(UFI_VROOT_BIN)" ]; then \
		$(CP) "$(UFI_VROOT_BIN)" $(PKG_BUILD_DIR)/ufi-vroot; \
	else \
		(cd $(PKG_BUILD_DIR)/vroot && cargo build --release --offline --target $(RUST_TARGET)) && \
		$(CP) $(PKG_BUILD_DIR)/vroot/target/$(RUST_TARGET)/release/ufi-vroot $(PKG_BUILD_DIR)/ufi-vroot; \
	fi
endef

define Package/ufi-tools/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/ufi-vroot $(1)/usr/bin/ufi-vroot

	$(CP) ./files/. $(1)/

	chmod 0755 $(1)/etc/init.d/ufi-tools
	chmod 0755 $(1)/etc/uci-defaults/95-ufi-tools
	chmod 0755 $(1)/usr/libexec/ufi-tools/daemon.uc
	chmod 0755 $(1)/usr/libexec/ufi-tools/vroot-mgr
	chmod 0755 $(1)/usr/libexec/ufi-tools/shims/*
	[ -d $(1)/usr/libexec/ufi-tools/bin ] && chmod 0755 $(1)/usr/libexec/ufi-tools/bin/* || true
	[ -d $(1)/usr/libexec/ufi-tools/bionic/bin ] && chmod 0755 $(1)/usr/libexec/ufi-tools/bionic/bin/* || true
	[ -d $(1)/usr/libexec/ufi-tools/bionic/lib64 ] && chmod 0644 $(1)/usr/libexec/ufi-tools/bionic/lib64/* || true
	chmod 0755 $(1)/usr/share/ufi-tools/www/cgi-bin/ufi-api
	chmod 0644 $(1)/usr/share/ufi-tools/api.uc
	chmod 0644 $(1)/usr/share/ucode/ufi_tools/*.uc
	chmod 0644 $(1)/usr/share/luci/menu.d/luci-app-ufi-tools.json
	chmod 0644 $(1)/usr/share/rpcd/acl.d/luci-app-ufi-tools.json
	chmod 0644 $(1)/www/luci-static/resources/view/ufi-tools/index.js
	chmod 0600 $(1)/etc/config/ufi_tools
endef

define Package/ufi-tools/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
chmod 0700 /etc/ufi-tools
/etc/init.d/rpcd reload >/dev/null 2>&1 || true
/etc/init.d/ufi-tools enable >/dev/null 2>&1 || true
/etc/init.d/ufi-tools restart >/dev/null 2>&1 || true
rm -rf /tmp/luci-indexcache /tmp/luci-modulecache 2>/dev/null || true
exit 0
endef

define Package/ufi-tools/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
/etc/init.d/ufi-tools stop >/dev/null 2>&1 || true
/etc/init.d/ufi-tools disable >/dev/null 2>&1 || true
exit 0
endef

$(eval $(call BuildPackage,ufi-tools))
