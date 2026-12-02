# UFI-TOOLS for OpenWrt (`ufi-tools`)

[![CI & Release](https://github.com/kanoqwq/ufi_tools_openwrt_plugin/actions/workflows/ci-release.yml/badge.svg)](https://github.com/kanoqwq/ufi_tools_openwrt_plugin/actions/workflows/ci-release.yml)
[![OpenWrt](https://img.shields.io/badge/OpenWrt-25.12%20APKv3-00B5E2?logo=openwrt&logoColor=white)](https://openwrt.org/)
[![Arch](https://img.shields.io/badge/arch-aarch64__generic-blue)](#构建与打包)
[![Runtime](https://img.shields.io/badge/runtime-ucode%20%2B%20Rust-orange)](#架构与特性)
[![License](https://img.shields.io/badge/license-GPLv3-blue)](LICENSE)

将 [UFI-TOOLS](https://github.com/kanoqwq/UFI-TOOLS) 原生移植为 OpenWrt 25.12 `.apk` 插件，完整复用 OpenWrt 原生蜂窝/热点/短信/流量服务，并在独立 Linux Mount Namespace 中为现有 UFI-TOOLS 生态插件（如 OpenList、EasyTier、AdGuardHome、Tailscale 等）提供隔离的 Android 13 兼容运行环境。

---

## 支持的 OpenWrt 固件仓库

| 固件仓库 | 适配机型 | 短信后端 | 切卡后端 |
| :--- | :--- | :--- | :--- |
| [kanoqwq/e5-linux](https://github.com/kanoqwq/e5-linux) | E5 / T551M / 畅行 60 等系列 | `ubus call e5-sms` | `data-sim` |
| [kanoqwq/mu300-linux](https://github.com/kanoqwq/mu300-linux) | MU300 / F50 / F50 Pro / V50 / U30 Air 等 | `mu300-sms` + `/etc/mu300/sms` | `data-sim` / `mu300-physical-sim` |
| [kanoqwq/u30pro_openwrt](https://github.com/kanoqwq/u30pro_openwrt) | U30 Pro 系列 | `mu300-sms` + `/etc/mu300/sms` | `data-sim` / `mu300-physical-sim` |

> 三个固件均支持 `apk add --allow-untrusted --no-network` **零外网离线安装**，无 Python 运行时依赖；精简固件缺少 `curl`、`ucode-mod-digest` 或 `ucode-mod-rtnl` 时自动回退到 `uclient-fetch` 与纯 `ucode` 实现。

---

## 主要功能

- **Web 控制台（默认端口 `:2333`）**：完整保留 UFI-TOOLS 界面与多语言（中文 / English / 日本語 / Tiếng Việt），支持主题自定义、壁纸上传、系统监控（CPU 频率与核占用、内存、经硬件校准过滤的 SoC/板载温度、电池电参、实时网速）。
- **蜂窝与射频管理**：
  - 实时信号与小区信息（4G/5G RSRP / SINR / 频段 / 频点 / PCI / QAM / MCS）。
  - 锁频段 / 解锁频段、锁基站（PCI + 频点）/ 解锁基站，按 SIM1/SIM2 隔离作用域，复用 `/usr/libexec/unisoc-modem/lock`。
  - 双卡与多实体卡切换（兼容 `data-sim` 与 V50 / F50 Pro / U30 Pro `mu300-physical-sim`）。
  - APN 增删改查、手动应用与自动模式（含 IPv4 / IPv6 / IPv4v6）。
  - AT 终端调试（复用 `/usr/libexec/unisoc-modem/at`，严格遵守 NR0 唯一 URC 原则，不抢占 `/dev/stty_nr*`，硬屏蔽危险命令 `AT+SPENGMD=0,1,0`）。
- **热点、短信、流量与定时任务**：
  - Wi-Fi 热点开关、SSID/密码/加密/信道/频宽/国家码配置与已连接客户端管理。
  - 短信收发、多卡区分及独立短信转发守护（钉钉加签、CURL Webhook、SMTP `msmtp`、黑名单与低电量/超流量提醒）。
  - 流量日/月/账单周期统计与限额自动断网（复用 `ubus call unisoc.traffic`）。
  - 基于 `uloop` 精确截止时间定时器的定时任务（切卡、切网络模式、开关 Wi-Fi、发短信、锁频/锁基站、AT、Shell）。
- **LuCI 集成（`服务 -> UFI-TOOLS`）**：
  - 查看运行状态、一键打开控制台、重启服务、配置端口/IPv6/登录认证与修改口令（SHA-256 哈希即时生效）。
  - **虚拟环境与数据管理**：查看虚拟环境与配置目录占用空间、一键打包下载完整备份或仅虚拟环境备份（`.tar.gz`）、上传备份校验与一键恢复、安全清理虚拟环境或恢复出厂设置。

---

## 架构与特性

1. **纯 `ucode` 后端 + 零依赖 Rust `ufi-vroot`**：
   - API 路由、鉴权（KanoAuth HMAC-MD5 + 分段 SHA-256）、守护进程与 `vroot-mgr` 全部采用 OpenWrt 原生 `ucode` 编写。
   - `ufi-vroot` 使用无第三方 crate 依赖的 Rust 静态编译（`aarch64-unknown-linux-musl`），在缺少 `uhttpd-mod-ucode` 时同时提供完整透传自定义 HTTP 头的轻量 HTTP/1.1 + CGI 桥接服务。
2. **隔离的 Android 13 兼容插件环境（不污染宿主机 `/`）**：
   - 借助 Linux `CLONE_NEWNS` + `tmpfs` + 递归 bind mount + `pivot_root`，将插件所需的 `/data`、`/sdcard`、`/storage/emulated/0`、`/cache`、`/system/bin`、`/apex`、`/linkerconfig` 全部映射至宿主机单个可配置目录（默认 `/opt/ufi-tools/vroot`），**真实 OpenWrt 根目录保持 100% 干净**。
   - 虚拟 `/system/bin` 内置静态 ARM64 BusyBox（396 applets + `ASH_BASH_COMPAT`）、Android 13 Toybox（236 applets）、AOSP Android 13 Bionic 运行时（`linker64`、`libc.so`、`libm.so`、`libdl.so`、`liblog.so`）及 Android 命令兼容层（`getprop` / `setprop` / `su` / `svc` / `curl` 等），可直接运行 UPX 压缩的 Android NDK Bionic 二进制（如 `openlist-android-arm64`）。
   - 后台插件与宿主机共享 PID 与网络命名空间，监听端口与虚拟网卡直接生效；`/sdcard/ufi_tools_boot.sh` 随服务开机自动执行。

---

## 安装与使用

### 安装 / 升级

将编译好的 `.apk` 上传到设备 `/tmp/` 后执行：

```sh
apk add --allow-untrusted /tmp/ufi-tools-1.3.3-r15.apk
/etc/init.d/ufi-tools status
```

无外网环境下可加 `--no-network` 参数：

```sh
apk add --allow-untrusted --no-network /tmp/ufi-tools-1.3.3-r14.apk
```

安装完成后：

- 浏览器访问 `http://<设备IP>:2333`（初始默认口令为 **`admin`**，请在 LuCI 后台 `服务 -> UFI-TOOLS` 中修改）。
- 在 LuCI 后台进入 **服务 -> UFI-TOOLS** 管理端口、口令、服务重启及虚拟环境备份/恢复/清理。
- 命令行诊断：`ufi-vroot status` 或 `ubus call ufi.tools status`。

### 卸载与残留清理

直接执行 `apk del ufi-tools` 会停止服务并安全卸载 Mount Namespace，默认保留 `/opt/ufi-tools/vroot` 与 `/etc/ufi-tools` 以防重装丢失已装插件与配置。

如需彻底清理宿主机存储目录，请在卸载前进入 LuCI **服务 -> UFI-TOOLS -> 虚拟环境与数据管理** 点击 **「清理虚拟环境」**（或先打包备份下载后再清理），随后再执行 `apk del ufi-tools`。

---

## 构建与打包

### 方式一：使用 OpenWrt 25.12 SDK

```sh
# 将本仓库放入 OpenWrt SDK 的 package/ufi-tools
make package/ufi-tools/compile V=s
# 产物位于 bin/packages/aarch64_generic/base/ufi-tools-*.apk
```

### 方式二：使用独立打包脚本

在装有 Rust（`aarch64-unknown-linux-musl` 目标）与 `apk-tools v3`（支持 `apk mkpkg`）的环境运行：

```sh
# 如需重新构建内置的静态 ARM64 BusyBox / Toybox 与 Bionic 运行时：
sh scripts/build-android-userland.sh

# 编译 ufi-vroot 并生成 OpenWrt 25.12 .apk（输出至 out/）
sh scripts/build-apk.sh
```

---

## 目录结构

```text
.
├── Makefile                                  # OpenWrt 25.12 包构建定义
├── vroot/                                    # Rust 编写的 Mount Namespace 沙箱与 HTTP/CGI 桥接 (ufi-vroot)
│   ├── Cargo.toml
│   ├── .cargo/config.toml
│   └── src/
│       ├── main.rs                           # Mount Namespace / pivot_root / 虚拟 /system/bin 与 Bionic 装配
│       ├── httpd.rs                          # 全请求头透传 HTTP/1.1 -> CGI 桥接服务
│       └── applets.rs
├── files/
│   ├── etc/config/ufi_tools                  # UCI 默认配置
│   ├── etc/init.d/ufi-tools                  # procd 服务脚本 (vroot + httpd:2333 + daemon)
│   ├── etc/uci-defaults/95-ufi-tools
│   ├── usr/libexec/ufi-tools/
│   │   ├── daemon.uc                         # ucode uloop/ubus 守护进程 (定时任务/流量限额/短信转发)
│   │   ├── vroot-mgr                         # 虚拟环境与配置备份/校验/恢复/安全清理工具
│   │   ├── bin/                              # 静态 ARM64 BusyBox & Toybox
│   │   ├── bionic/                           # AOSP Android 13 Bionic 运行时 (linker64 / libc / liblog 等)
│   │   └── shims/                            # 虚拟 /system/bin 兼容层 (getprop/setprop/su/svc/curl 等)
│   ├── usr/share/ufi-tools/
│   │   ├── api.uc                            # uhttpd-mod-ucode /api/* 入口
│   │   └── www/                              # UFI-TOOLS Web 前端与 CGI 入口 (cgi-bin/ufi-api)
│   ├── usr/share/ucode/ufi_tools/*.uc        # 模块化 ucode API (cellular/apn/sms/hotspot/tasks/proxy 等)
│   ├── usr/share/luci/menu.d/                # LuCI 菜单项
│   ├── usr/share/rpcd/acl.d/                 # LuCI rpcd / cgi-io ACL 权限
│   └── www/luci-static/resources/view/       # LuCI 配置与虚拟环境管理界面
├── scripts/
│   ├── build-apk.sh                          # 独立 APKv3 打包脚本
│   ├── build-android-userland.sh             # 虚拟环境 Android 13 用户态构建脚本
│   └── liblog_stub.c                         # 零依赖 Bionic liblog.so 源码
└── tests/                                    # 自动化测试套件 (ucode 单测 / E2E / Proxy / Bionic / vroot-mgr)
```

---

## 测试

在 OpenWrt 25.12 ARM64 容器（如 `mu300` / `u30pro` rootfs）中挂载本仓库至 `/work` 后运行：

```sh
sh /work/tests/run_ucode_tests.sh        # ucode 语法检查与 55 项单元测试
sh /work/tests/test_apk_e2e.sh           # APK 安装、鉴权、蜂窝/切卡/APN/vroot 全链路 E2E
sh /work/tests/test_vroot_mgr.sh         # 虚拟环境备份/安全校验/清理/恢复测试
sh /work/tests/test_proxy.sh             # 外部反代与 SSRF 拦截测试
sh /work/tests/test_openlist_bionic.sh   # 真实 openlist-android-arm64 Bionic 运行测试
```

---

## 致谢与许可证

- 上游项目：[kanoqwq/UFI-TOOLS](https://github.com/kanoqwq/UFI-TOOLS)
- OpenWrt 固件适配：[kanoqwq/e5-linux](https://github.com/kanoqwq/e5-linux)、[kanoqwq/mu300-linux](https://github.com/kanoqwq/mu300-linux)、[kanoqwq/u30pro_openwrt](https://github.com/kanoqwq/u30pro_openwrt)
- 本仓库采用 **[GNU General Public License v3.0 (GPLv3)](LICENSE)** 开源。
