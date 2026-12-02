# UFI-TOOLS OpenWrt APK 插件 (`ufi-tools`)

将 [UFI-TOOLS](https://github.com/kanoqwq/UFI-TOOLS) 完整移植为 OpenWrt 25.12 APK 插件，原生适配以下三个 Unisoc OpenWrt 固件仓库：

- `D:\Git\e5-linux`（E5 / T551M / 畅行 60 系列）
- `D:\Git\mu300-linux-clean-tf-7.2`（MU300 / F50 / V50 / U30 Air）
- `D:\Git\u30pro_openwrt`（U30 Pro / MU300 系列）

## 核心设计原则

1. **零 Python 运行时依赖 & 三固件全离线免补包安装**：
   - Web API 后端与后台守护进程全部使用 OpenWrt 原生推荐的 **`ucode`** 编写，仅依赖三个固件均已预装的基础包（`ucode` / `ucode-mod-fs/ubus/uci/uloop/socket` / `liblucihttp-ucode` / `luci-base` / `uhttpd` / `ca-bundle`）。
   - 若系统预装 `ucode-mod-digest` / `ucode-mod-rtnl` 则自动调用原生 C 模块，缺失时（如精简版 `u30pro`）自动回退到纯 `ucode` RFC 1321 MD5 / FIPS 180-4 SHA-256 与 `/proc/net/if_inet6`，支持 `apk add --allow-untrusted --no-network` 零外网离线安装。
   - 插件沙箱与轻量 HTTP 桥接工具 **`ufi-vroot`** 使用无第三方 crate 依赖的纯 **Rust** 编写，静态链接 musl（`aarch64-unknown-linux-musl`，约 518 KB）。
2. **最大化复用 OpenWrt 原生服务**：
   - **Web 服务**：安装 `uhttpd-mod-ucode` 时自动使用 OpenWrt `uhttpd -o /api -O /usr/share/ufi-tools/api.uc`；未安装 `uhttpd-mod-ucode` 时自动启用 `ufi-vroot httpd`（因 OpenWrt 默认 `uhttpd` CGI 会剥离 `kano-t`/`kano-sign` 自定义请求头，内置桥接完整保留全部 HTTP 头并流式转发至 `/usr/share/ufi-tools/www/cgi-bin/ufi-api`）。
   - **AT 与锁频/锁小区**：严格复用 `/usr/libexec/unisoc-modem/at`（自动走 E5 的 `t551m-at`/ModemManager 或 MU300/U30Pro 的 `mu300-atd`）与 `/usr/libexec/unisoc-modem/lock`，**不直接抢占 `/dev/stty_nr*`**，遵守 NR0 唯一 URC 原则并硬屏蔽 `AT+SPENGMD=0,1,0`。
   - **流量统计与限额**：复用 `ubus call unisoc.traffic get` 及账本。
   - **热点与 APN**：复用 UCI `wireless` / `network.wireless` / `unisoc_apn` 与 `/usr/libexec/unisoc-modem/hotspot`、`/usr/libexec/unisoc-modem/apn`。
   - **短信读写与转发**：自动适配 E5 的 `ubus call e5-sms` 与 MU300/U30Pro 的 `mu300-sms` + `/etc/mu300/sms` 短信池，支持 SMTP（`msmtp`）、CURL Webhook、钉钉加签转发与黑名单。
   - **定时任务与监控**：复用 `uloop` 精确截止时间定时器（无忙轮询），并发布 `ubus` 对象 `ufi.tools`。
3. **虚拟化插件运行环境（不污染 OpenWrt 根目录）**：
   - 已上架的 UFI-TOOLS 插件普遍硬编码写入 `/data/local/tmp`、`/data/adb`、`/data/data/com.minikano.f50_sms/files`、`/sdcard`、`/storage/emulated/0` 并使用 `#!/system/bin/sh`、`getprop`、`su` 等 Android 路径和命令。
   - `ufi-vroot` 基于 Linux 内核 **Mount Namespace（`CLONE_NEWNS` + `tmpfs` + 递归 bind mount + `pivot_root`）**，将 `/data`、`/sdcard`、`/storage/emulated/0`、`/cache`、`/system/bin` 虚拟映射到一个集中宿主机目录（默认 `/opt/ufi-tools/vroot`，可通过 UCI 修改），**绝不在真实的 OpenWrt `/` 根目录创建 `/data`、`/sdcard`、`/storage`、`/system` 目录**。
   - 插件通过 `nohup ... &` 拉起的后台服务（如 EasyTier、AdGuardHome、Tailscale 等）自动继承该 Mount Namespace，同时与宿主机共享 PID/网络命名空间，端口、TUN 网卡与防火墙规则直接生效。
   - `/sdcard/ufi_tools_boot.sh` 会在 `ufi-tools` 服务启动时自动在虚拟环境内执行。

## 目录结构

```text
ufi_tools_openwrt_plugin/
├── Makefile                                  # OpenWrt 25.12 APK 包构建文件
├── vroot/                                    # Rust 编写的 Mount Namespace 虚拟环境 & 全头 HTTP/CGI 桥接 (ufi-vroot)
│   ├── Cargo.toml
│   ├── .cargo/config.toml
│   └── src/
│       ├── main.rs
│       └── httpd.rs
├── files/
│   ├── etc/config/ufi_tools                  # UCI 配置
│   ├── etc/init.d/ufi-tools                  # procd 启动脚本 (vroot + uhttpd:2333 + daemon)
│   ├── etc/uci-defaults/95-ufi-tools
│   ├── usr/libexec/ufi-tools/daemon.uc       # ucode uloop/ubus 守护进程
│   ├── usr/libexec/ufi-tools/shims/*         # 虚拟 /system/bin Android 兼容层 (getprop/setprop/su/svc/...)
│   ├── usr/share/ufi-tools/api.uc            # uhttpd-mod-ucode /api/* 总入口
│   ├── usr/share/ufi-tools/www/              # UFI-TOOLS Web 前端静态资源
│   ├── usr/share/ucode/ufi_tools/*.uc        # 模块化 ucode API 实现
│   ├── usr/share/luci/menu.d/                # LuCI 菜单入口 (服务 -> UFI-TOOLS)
│   ├── usr/share/rpcd/acl.d/                 # LuCI ACL 权限
│   └── www/luci-static/resources/view/       # LuCI 配置与快速跳转页
├── scripts/
│   └── build-apk.sh                          # 独立打包脚本 (支持 apk mkpkg)
└── tests/                                    # 自动化测试套件 (vroot 隔离 + ucode API 单元测试)
```

## 构建与安装

### 方式一：使用 OpenWrt 25.12 SDK 构建 `.apk`

```sh
# 将本目录放入 OpenWrt SDK 的 package/ufi-tools
make package/ufi-tools/compile V=s
# 生成 bin/packages/aarch64_generic/base/ufi-tools-1.3.3-r1.apk
```

### 方式二：使用独立打包脚本

```sh
# 在装有 rustc (aarch64-unknown-linux-musl) 与 apk-tools v3 的环境执行
sh scripts/build-apk.sh
```

### 在目标设备上安装（e5 / mu300 / u30pro 通用）

```sh
apk add --allow-untrusted /tmp/ufi-tools-1.3.3-r1.apk
/etc/init.d/ufi-tools status
```

安装后：
- 浏览器访问 `http://<设备IP>:2333`（默认口令 `admin`，请登录后及时修改）。
- 或在 LuCI 后台 `服务 -> UFI-TOOLS` 查看状态、修改端口/虚拟目录路径并一键跳转。
- 诊断虚拟环境状态：`ufi-vroot status` 或 `ubus call ufi.tools status`。
