// toolbar
const tb = document.querySelector('#top_btn')
if (tb) {
    let ctTimer = null
    let ctTimer1 = null
    const ct = document.querySelector('.container')
    tb.style.transition = 'all .3s'
    const fn = debounce(() => {
        if (ct.scrollTop > 100) {
            tb.style.display = ''
            ctTimer1 && clearTimeout(ctTimer1)
            ctTimer1 = setTimeout(() => {
                tb.style.opacity = '1'
            }, 300);
        } else {
            tb.style.opacity = '0'
            ctTimer && clearTimeout(ctTimer)
            ctTimer = setTimeout(() => {
                tb.style.display = 'none'
            }, 300);
        }
    }, 50)
    if (ct) {
        ct.addEventListener('scroll', fn)
    }
}

const _cloudSync = localStorage.getItem('isCloudSync');
if (_cloudSync == null || _cloudSync == undefined) {
    localStorage.setItem('isCloudSync', true);
    initTheme()
}

let REFRESH_TIME = getRefteshRate((val) => {
    let refreshRateSelect = document.querySelector('#refreshRateSelect')
    refreshRateSelect && (refreshRateSelect.value = val.toString())
})

let isNeedToken = true
const MODEL = document.querySelector("#MODEL")
let QORS_MESSAGE = null
let smsSender = null
let psw_fail_num = 0;

// 初始化全局数据代理对象
window.UFI_DATA = new Proxy({}, {
    set(target, prop, value) {
        target[prop] = value;
        chartUpdater && chartUpdater(prop, value)
        return true;
    }
});

//customHead
(() => {
    getCustomHead().then((head_text) => {
        if (head_text) {
            try {
                const parser = new DOMParser();
                const doc = parser.parseFromString(head_text, 'text/html');

                doc.querySelectorAll('style, link, meta').forEach(el => {
                    document.head.appendChild(el.cloneNode(true));
                });

                doc.querySelectorAll('script').forEach(scriptEl => {
                    try {
                        const newScript = document.createElement('script');
                        if (scriptEl.src) {
                            newScript.src = scriptEl.src;
                        } else {
                            newScript.textContent = scriptEl.textContent;
                        }
                        if (scriptEl.type) newScript.type = scriptEl.type;

                        document.head.appendChild(newScript);
                    } catch (e) {
                        createToast(t('toast_head_resove_failed'));
                    }
                })
            } catch (e) {
                createToast(t('toast_head_resove_failed'));
            }
        }
    })
})();

//ttyd
if (!localStorage.getItem('ttyd_port')) {
    localStorage.setItem('ttyd_port', 1146)
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js')
        .then(reg => {
            console.log('Service Worker 注册成功:', reg);
        })
        .catch(err => {
            console.error('Service Worker 注册失败:', err);
        });
}

const overlay = document.createElement('div')
overlay.className = 'loading-overlay'
overlay.innerHTML = "<p>Loading...</p>"
document.body.appendChild(overlay)

//判断一下是否需要token
const needToken = async (shouldThrowError = false, fetchMaxRetries = 3) => {
    let retries = 0
    let res = null

    while (retries < fetchMaxRetries) {
        try {
            res = await (await fetchWithTimeout(`${KANO_baseURL}/need_token`, { headers: { ...common_headers } }, 1000)).json()
            if (res) {
                break
            }
        } catch {
            if (overlay) {
                overlay.innerHTML = `<p>${t('backend_not_respond')}, ${t('toast_retries')} ${retries + 1} ...</p>`
            }
        } finally {
            retries++
        }
    }

    if (!res) {
        if (shouldThrowError) {
            throw new Error(t('toast_connect_failed') + `, ${t('toast_retries')}：${retries}`)
        }
        isNeedToken = true
    } else {
        if (res.need_token) {
            isNeedToken = true
        } else {
            isNeedToken = false
        }
    }

    let tkInput = document.querySelector('#TOKEN')
    let tkLabel = document.querySelector("#TOKEN_LABEL")
    if (isNeedToken) {
        tkInput && (tkInput.style.display = "")
        if (tkLabel) {
            tkLabel.style.display = ""
            tkLabel.textContent = t('token_div_1')
        }
    } else {
        tkInput && (tkInput.style.display = "none")
        if (tkLabel) {
            tkLabel.style.display = ""
            tkLabel.textContent = t('token_disabled_hint', '当前已关闭登录口令验证，点击确认直接进入')
        }
    }
};

needToken(true, 30).then(() => {
    overlay && (overlay.style.opacity = '0')
    setTimeout(() => {
        let container = document.querySelector('.container')
        container.style.opacity = 1
        container.style.filter = 'none'
        overlay && overlay.remove()
    }, 100);
    try { initSimSlot().finally(() => main_func()) } catch { }
}).catch((e) => {
    if (overlay) {
        overlay.innerHTML = `
        <p>${e.message}</p>
        <div><button onclick="location.reload()">${t('common_refresh_btn')}</button></div>
        `
    }
})

function main_func() {

    checkBroswer()

    //读取展示列表
    const _stor = localStorage.getItem('showList')
    const showList = _stor != null ? JSON.parse(_stor) : {
        statusShowList: [
            {
                "name": "QORS_MESSAGE",
                "isShow": true
            },
            {
                "name": "network_type",
                "isShow": true
            },
            {
                "name": "wifi_access_sta_num",
                "isShow": true
            },
            {
                "name": "battery",
                "isShow": true
            },
            {
                "name": "rssi",
                "isShow": true
            },
            {
                "name": "cpu_temp",
                "isShow": true
            },
            {
                "name": "cpu_usage",
                "isShow": true
            },
            {
                "name": "mem_usage",
                "isShow": true
            },
            {
                "name": "realtime_time",
                "isShow": true
            },
            {
                "name": "monthly_tx_bytes",
                "isShow": true
            },
            {
                "name": "daily_data",
                "isShow": true
            },
            {
                "name": "current_now",
                "isShow": true
            },
            {
                "name": "voltage_now",
                "isShow": true
            },
            {
                "name": "realtime_rx_thrpt",
                "isShow": true
            }
        ],
        signalShowList: [
            {
                "name": "Z5g_rsrp",
                "isShow": true
            },
            {
                "name": "Nr_snr",
                "isShow": true
            },
            {
                "name": "nr_rsrq",
                "isShow": true
            },
            {
                "name": "Nr_bands",
                "isShow": true
            },
            {
                "name": "Nr_fcn",
                "isShow": true
            },
            {
                "name": "Nr_bands_widths",
                "isShow": true
            },
            {
                "name": "Nr_pci",
                "isShow": true
            },
            {
                "name": "nr_rssi",
                "isShow": true
            },
            {
                "name": "Nr_cell_id",
                "isShow": true
            },
            {
                "name": "lte_rsrp",
                "isShow": true
            },
            {
                "name": "Lte_snr",
                "isShow": true
            },
            {
                "name": "lte_rsrq",
                "isShow": true
            },
            {
                "name": "Lte_bands",
                "isShow": true
            },
            {
                "name": "Lte_fcn",
                "isShow": true
            },
            {
                "name": "Lte_bands_widths",
                "isShow": true
            },
            {
                "name": "Lte_pci",
                "isShow": true
            },
            {
                "name": "lte_rssi",
                "isShow": true
            },
            {
                "name": "Lte_cell_id",
                "isShow": true
            },
            {
                "name": "Lte_ulDLQam",
                "isShow": true
            },
            {
                "name": "Lte_ulDlMcs",
                "isShow": true
            },
            {
                "name": "Lte_ulDLBler",
                "isShow": true
            },
            {
                "name": "Nr_ulDLQam",
                "isShow": true
            },
            {
                "name": "Nr_ulDlMcs",
                "isShow": true
            },
            {
                "name": "Nr_ulDLBler",
                "isShow": true
            },
        ],
        propsShowList: [
            {
                "name": "boot_time",
                "isShow": true
            },
            {
                "name": "client_ip",
                "isShow": true
            },
            {
                "name": "model",
                "isShow": true
            },
            {
                "name": "cr_version",
                "isShow": true
            },
            {
                "name": "iccid",
                "isShow": true
            },
            {
                "name": "imei",
                "isShow": true
            },
            {
                "name": "imsi",
                "isShow": true
            },
            {
                "name": "ipv6_wan_ipaddr",
                "isShow": true
            },
            {
                "name": "lan_ipaddr",
                "isShow": true
            },
            {
                "name": "mac_address",
                "isShow": true
            },
            {
                "name": "msisdn",
                "isShow": true
            },
            {
                "name": "internal_available_storage",
                "isShow": true
            },
            {
                "name": "external_available_storage",
                "isShow": true
            }
        ]

    }

    // #拖动管理 list为当前最新正确顺序
    const saveDragListData = (list, callback) => {
        //拖动状态更改
        const children = Array.from(list.querySelectorAll('input'))
        let id = null
        if (list.id == 'draggable_status') id = 'statusShowList'
        if (list.id == 'draggable_signal') id = 'signalShowList'
        if (list.id == 'draggable_props') id = 'propsShowList'
        if (!id) return
        //遍历
        showList[id] = children.map((item) => ({
            name: item.dataset.name,
            isShow: item.checked
        }))
        localStorage.setItem('showList', JSON.stringify(showList))
        //保存
        callback && callback(list)
    }

    //初始化drag触发器
    DragList("#draggable_status", (list) => saveDragListData(list, (d_list) => {
        localStorage.setItem('statusShowListDOM', d_list.innerHTML)
    }))
    DragList("#draggable_signal", (list) => saveDragListData(list, (d_list) => {
        localStorage.setItem('signalShowListDOM', d_list.innerHTML)
    }))
    DragList("#draggable_props", (list) => saveDragListData(list, (d_list) => {
        localStorage.setItem('propsShowListDOM', d_list.innerHTML)
    }))

    //渲染listDOM
    const listDOM_STATUS = document.querySelector("#draggable_status")
    const listDOM_SIGNAL = document.querySelector("#draggable_signal")
    const listDOM_PROPS = document.querySelector("#draggable_props")
    const statusDOMStor = localStorage.getItem('statusShowListDOM')
    const signalDOMStor = localStorage.getItem('signalShowListDOM')
    const propsDOMStor = localStorage.getItem('propsShowListDOM')
    statusDOMStor && (listDOM_STATUS.innerHTML = statusDOMStor)
    signalDOMStor && (listDOM_SIGNAL.innerHTML = signalDOMStor)
    propsDOMStor && (listDOM_PROPS.innerHTML = propsDOMStor)

    //按照showList初始化排序模态框
    listDOM_STATUS.querySelectorAll('input').forEach((item) => {
        let name = item.dataset.name
        let foundItem = showList.statusShowList.find(i => i.name == name)
        if (foundItem) {
            item.checked = foundItem.isShow
        }
    })
    listDOM_SIGNAL.querySelectorAll('input').forEach((item) => {
        let name = item.dataset.name
        let foundItem = showList.signalShowList.find(i => i.name == name)
        if (foundItem) {
            item.checked = foundItem.isShow
        }
    })
    listDOM_PROPS.querySelectorAll('input').forEach((item) => {
        let name = item.dataset.name
        let foundItem = showList.propsShowList.find(i => i.name == name)
        if (foundItem) {
            item.checked = foundItem.isShow
        }
    })

    const isNullOrUndefiend = (obj) => {
        let isNumber = typeof obj === 'number'
        if (isNumber) {
            //如果是数字类型，直接返回
            return true
        }
        return obj != undefined || obj != null
    }

    let isIncludeInShowList = (dicName) => (
        showList.statusShowList.find(i => i.name == dicName)
        || showList.propsShowList.find(i => i.name == dicName)
        || showList.signalShowList.find(i => i.name == dicName)
    )

    function notNullOrundefinedOrIsShow(obj, dicName, flag = false) {
        let isNumber = typeof obj[dicName] === 'number'
        if (isNumber) {
            return isIncludeInShowList(dicName) || flag
        }
        let isReadable = obj[dicName] != null && obj[dicName] != undefined && obj[dicName] != ''
        //这里需要遍历一下是否显示的字段
        return isReadable && isIncludeInShowList(dicName)
    }

    function notNullOrundefinedOrIsShowDiffName(obj, dicName, showName, flag = false) {
        let isNumber = typeof obj[dicName] === 'number'
        if (isNumber) {
            return isIncludeInShowList(dicName) || flag
        }
        let isReadable = obj[dicName] != null && obj[dicName] != undefined && obj[dicName] != ''
        //这里需要遍历一下是否显示的字段
        return isReadable && isIncludeInShowList(showName)
    }

    //初始化所有按钮
    const initRenderMethod = async () => {
        initSimSlot()
        initPluginSetting()
        initTheme()
        initBGBtn()
        initChangeTokenData()
        adbQuery()
        loadTitle()
        initATBtn()
        initCellularSpeedTestBtn()
        initUSBStatusManagementBtn()
        initAdvanceTools()
        initTerms()
        initCheckWeakToken()
        initTTYD()
        initScheduledTask()
        initSmsForwardModal()
        rebootDeviceBtnInit()
        initShutdownBtn()
        initUpdateSoftware()
        initCellularSwitch()
        initNetworkDebug()
        initBandForm()
        initAmap()
        initSimSwitch()
        initAPNManagement()
    }

    const onTokenConfirm = debounce(async () => {
        try {
            createToast(t('toast_login_checking'), '', 2000)
            await needToken()
            let tokenInput = document.querySelector('#TOKEN')
            let token = tokenInput && (tokenInput.value)
            if (isNeedToken) {
                if (!token || !token?.trim()) return createToast(t('toast_please_input_token'), 'red')
                KANO_TOKEN = SHA256(token.trim()).toLowerCase()
            } else {
                KANO_TOKEN = null
            }
            common_headers.authorization = KANO_TOKEN
            try {
                const res = await fetchWithTimeout(`${KANO_baseURL}/baseDeviceInfo`, { headers: { ...common_headers } }, 3000)
                if (res.status === 401) {
                    return createToast(t('toast_token_failed'), 'red')
                }
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`)
                }
            } catch (e) {
                if (e.status === 401) {
                    return createToast(t('toast_token_failed'), 'red')
                }
                throw e
            }
            createToast(t('toast_login_success'), 'green')
            if (KANO_TOKEN) {
                localStorage.setItem('kano_sms_token', KANO_TOKEN)
            }
            window.UFI_DATA.loginfo = 'ok'
            closeModal('#tokenModal')
            initRenderMethod()
        }
        catch (e) {
            createToast(t('toast_login_failed_catch'), 'red')
        }
    }, 200)

    let timer_out = null
    function out() {
        window.UFI_DATA.loginfo = undefined
        smsSender && smsSender()
        localStorage.removeItem('kano_sms_token')
        closeModal('#smsList')
        clearTimeout(timer_out)
        timer_out = setTimeout(() => {
            showModal('#tokenModal')
        }, 320);
    }

    let initRequestData = async () => {
        const TOKEN = localStorage.getItem('kano_sms_token')
        if (isNeedToken && !TOKEN) {
            window.UFI_DATA.loginfo = undefined
            return false
        }
        KANO_TOKEN = TOKEN || null
        common_headers.authorization = KANO_TOKEN
        window.UFI_DATA.loginfo = 'ok'
        return true
    }

    let getSms = async () => {
        if (!(await initRequestData())) {
            out()
            return null
        }
        try {
            let res = await getSmsInfo()
            if (!res) {
                createToast(t('client_mgmt_fetch_error') + res.error, 'red')
                return null
            }
            return res.messages ? res.messages : []
        } catch {
            createToast(t('client_mgmt_fetch_error') + res.error, 'red')
            return null
        }
    }

    let isDisabledSendSMS = false
    let sendSMS = async () => {
        const SMSInput = document.querySelector('#SMSInput')
        const PhoneInput = document.querySelector('#PhoneInput')
        const simSlot = document.querySelector('#SMS_SIM_SLOT')
        if (SMSInput && SMSInput.value && SMSInput.value.trim()
            && PhoneInput && PhoneInput.value && Number(PhoneInput.value.trim())
        ) {
            try {
                if (isDisabledSendSMS) return createToast(t('toast_do_not_send_repeatly'), 'red')
                const content = SMSInput.value.trim()
                const number = PhoneInput.value.trim()
                const slot = simSlot.value.trim()
                isDisabledSendSMS = true
                const res = await sendSms_UFI({ content, number, simSlot: slot })
                if (res && res.result == 'success') {
                    SMSInput.value = ''
                    createToast(t('toast_sms_send_success'), 'green')
                    handleSmsRender()
                } else {
                    createToast((res && res.message) ? res.message : t('toast_sms_send_failed'), 'red')
                }
            } catch {
                createToast(t('toast_sms_send_failed_network'), 'red')
                // out()
            }
            isDisabledSendSMS = false
        } else {
            createToast(t('toast_sms_check_phone_and_content'), 'red')
        }
    }

    let isFirstRender = true
    let lastRequestSmsIds = null
    let handleSmsRender = async () => {
        let list = document.querySelector('#sms-list')
        if (!list) createToast(t('toast_sms_list_node_not_found'), 'red')
        if (isFirstRender) {
            list.innerHTML = ` <li><h2 style="padding: 30px;text-align:center;height:100vh">Loading...</h2></li>`
        }
        isFirstRender = false
        showModal('#smsList')
        let res = await getSms()
        if (res && res.length) {
            //防止重复渲染
            let ids = res.map(item => item.id).join('')
            if (ids === lastRequestSmsIds) return
            lastRequestSmsIds = ids
            const dateStrArr = [t('year'), t('month'), '&nbsp;', ':', ':', '']
            res.sort((a, b) => {
                let date_a = a.date.split(',')
                let date_b = b.date.split(',')
                date_a.pop()
                date_b.pop()
                return Number(date_b.join('')) - Number(date_a.join(''))
            })
            // 收集所有id，已读操作
            const allIds = res?.filter(item => item.tag == '1')?.map(item => item.id)
            if (allIds && allIds.length > 0) {
                try {
                    console.log(allIds, '批量已读短信');
                    readSmsByIds(allIds)
                } catch (error) {
                    console.log('批量已读短信失败', error);
                }
            }
            list.innerHTML = res.map(item => {
                let date = item.date.split(',')
                date.pop()
                date = date.map((item, index) => {
                    return item + dateStrArr[index]
                }).join('')
                const contentEl = document.createElement('p')
                contentEl.textContent = escapeHtml(decodeBase64(item.content))
                return `<li class="sms-item" data-sms-id="${item.id}" data-sms-phone="${item.number}" data-sms-content="${item.content}" style="${item.tag == '3' ? 'background-color:#ffc0cb1f;margin-right:15px' : item.tag != '2' ? 'background-color:#0880001f;margin-left:15px' : 'background-color:#ffc0cb1f;margin-right:15px'}">
                                        <div class="arrow" style="${item.tag == '3' ? 'right:-30px;border-color: transparent transparent transparent #ffc0cb1f' : item.tag == '2' ? 'right:-30px;border-color: transparent transparent transparent #ffc0cb1f' : 'left:-30px;border-color: transparent #0880001f transparent transparent'}"></div>
                                        <p style="display: flex;gap: 4px;align-items: center;color:var(--dark-text-color);font-size:16px;margin:4px 0">${item.number} ${item.sim_slot != undefined && item.sim_slot != null ?
                        item.sim_slot == 0 ?
                            `<svg style="opacity:.6" t="1779121439527" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="9101" width="20" height="20"><path fill="var(--dark-text-color)" d="M640 85.333333l200.832 200.832a42.666667 42.666667 0 0 1 12.501333 30.165334V896a42.666667 42.666667 0 0 1-42.666666 42.666667H213.333333a42.666667 42.666667 0 0 1-42.666666-42.666667V128a42.666667 42.666667 0 0 1 42.666666-42.666667h426.666667z m-85.333333 256h-128v85.333334h42.666666v256h85.333334V341.333333z" p-id="9102"></path></svg>` :
                            item.sim_slot == 1 ?
                                `<svg style="opacity:.6" t="1779121620260" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="11752" width="20" height="20"><path fill="var(--dark-text-color)" d="M640 85.333333l200.832 200.832a42.666667 42.666667 0 0 1 12.501333 30.165334V896a42.666667 42.666667 0 0 1-42.666666 42.666667H213.333333a42.666667 42.666667 0 0 1-42.666666-42.666667V128a42.666667 42.666667 0 0 1 42.666666-42.666667h426.666667z m-128 234.666667a128 128 0 0 0-127.786667 120.490667L384 448h85.333333a42.666667 42.666667 0 1 1 74.709334 28.16l-3.498667 3.541333L384 620.672 384 682.666667h256v-85.333334h-102.613333l60.245333-54.186666-0.256-0.426667 0.341333 0.341333A128 128 0 0 0 512 320z" p-id="11753"></path></svg>` :
                                ``
                        : ""}${item.tag == '3' ? ` <span style="font-size:.7rem;color:red">(${t("toast_sms_send_failed")})</span>` : ""}</p>
                                        <p>${contentEl.textContent}</p>
                                        <p style="text-align:right;color:var(--dark-text-color);margin-top:4px">${date}</p>
                                    </li > `
            }).join('')
        } else {
            if (!res) {
                return createToast(t('client_mgmt_fetch_error'), 'red')
                // out()
            }
            list.innerHTML = ` <li> <h2 style="padding: 30px;text-align:center;">${t('no_sms')}</h2></li >`
        }
    }

    let cachedDiagImeiQueryResult = ''
    let diagImeiTimer = null
    const queryImeiFromDIAG = async () => {
        if (diagImeiTimer == null) {
            diagImeiTimer = setTimeout(() => {
                cachedDiagImeiQueryResult = ''
                diagImeiTimer = null
            }, 5 * 60 * 1000);
        }
        if (cachedDiagImeiQueryResult && cachedDiagImeiQueryResult != '') {
            return cachedDiagImeiQueryResult
        }
        let isEnabled = await checkAdvancedFunc()
        if (isEnabled) {
            try {
                const res = await runShellWithRoot(`/data/data/com.minikano.f50_sms/files/imei_reader`)
                const imei = res.content.replace(/IMEI[0-9]:/g, "").split('\n')[getKanoAtSlot()]
                cachedDiagImeiQueryResult = imei
                return imei
            } catch {
                return ''
            }
        }
    }

    const resetDiagImeiCache = () => {
        cachedDiagImeiQueryResult = ''
        diagImeiTimer && clearTimeout(diagImeiTimer)
        diagImeiTimer = null
    }

    const queryImeiFromAT = async () => {
        if (cachedDiagImeiQueryResult && cachedDiagImeiQueryResult != '') {
            return cachedDiagImeiQueryResult
        }
        try {
            const res = await executeATCommand('AT+CGSN', getKanoAtSlot());
            if (res.result) {
                if (res.error) {
                    return ''
                }
                const imei = res.result.replace("OK", "").trim()
                cachedDiagImeiQueryResult = imei
                return imei
            } else {
                !silent && createToast(t('toast_exe_failed'), 'red');
                return false
            }
        } catch {
            return ''
        }
    }

    let StopStatusRenderTimer = null
    let isNotLoginOnce = true
    // 仅在本次打开网页后的首次基础设备信息读取时提示，避免状态刷新重复弹窗。
    let hasNotifiedDataLimitOnPageEntry = false
    const isDataFlowLimitReached = (value) => value === true || value === '1' || value === 1
    const notifyDataLimitFromBaseDeviceInfo = (deviceInfo) => {
        if (hasNotifiedDataLimitOnPageEntry || !isDataFlowLimitReached(deviceInfo?.data_flow_limit_reached)) return
        hasNotifiedDataLimitOnPageEntry = true
        createToast(t('data_flow_limit_reached_toast'), 'red', 5000)
    }

    let handlerStatusRender = async (flag = false) => {
        const status = document.querySelector('#STATUS')
        if (flag) {
            const TOKEN = localStorage.getItem('kano_sms_token')
            if (!TOKEN && isNeedToken) {
                return false
            }
            KANO_TOKEN = TOKEN
            common_headers.authorization = KANO_TOKEN
            status.innerHTML = `
        <li style="padding-top: 15px;">
            <strong class="green" style="margin: 10px auto;margin-top: 0; display: flex;flex-direction: column;padding: 40px;">
                <span style="font-size: 50px;" class="spin">🌀</span>
                <span style="font-size: 16px;padding-top: 10px;">loading...</span>
            </strong>
        </li>`
        }
        let res = await getUFIData()
        if (!res) {
            // out()
            if (flag) {
                status.innerHTML = `<li style="padding-top: 15px;"><strong onclick="copyText(event)" class="green">${t('status_load_failed')}</strong></li>`
                createToast(t('toast_get_data_failed_check_network_pwd'), 'red')
            }
            if ((!KANO_TOKEN || !common_headers.authorization) && isNotLoginOnce) {
                status.innerHTML = `<li style="padding-top: 15px;"><strong onclick="copyText(event)" class="green">${t('status_load_failed')}</strong></li>`
                createToast(t('toast_login_to_get_data'), 'pink')
                isNotLoginOnce = false
            }
            return
        }
        if (res) {
            notifyDataLimitFromBaseDeviceInfo(res)
            // 先使用AT查串
            await queryImeiFromAT()
            // //如果打开了高级功能，且用户已经处于改串后不显串状态，则使用强力查串补充串号显示
            if (!res.imei || res.imei.length === 0) {
                res.imei = await queryImeiFromDIAG()
            }
            //如果设备显串，且和缓存不一致，则清空缓存
            if (res.imei && (res.imei != cachedDiagImeiQueryResult)) {
                resetDiagImeiCache()
            }
            //不管设备是否显串，只要iccid有变更，就清空imei缓存
            if (window.UFI_DATA["iccid"] !== res.iccid) {
                resetDiagImeiCache()
            }

            Object.keys(res).forEach(key => {
                window.UFI_DATA[key] = res[key];
            });

            adbQuery()
            isNotLoginOnce = false
            let html = ''
            try {
                const current_cell = document.querySelector('#CURRENT_CELL')
                const select_current_cell_btn = document.querySelector('#SELECT_CURRENT_CELL_BTN')

                const cellData = res || {}
                const PCI = cellData.Nr_pci || cellData.Lte_pci || ''
                const FCN = cellData.Nr_fcn || cellData.Lte_fcn || ''
                const BAND_STR = cellData.Nr_bands ? "N" + cellData.Nr_bands : (cellData.Lte_bands ? "B" + cellData.Lte_bands : '')
                const RSRP = cellData.Z5g_rsrp || cellData.lte_rsrp || ''
                const SINR = cellData.Nr_snr || cellData.Lte_snr || ''
                const RSRQ = cellData.nr_rsrq || cellData.lte_rsrq || ''

                if (!PCI || !FCN) {
                    if (current_cell) {
                        current_cell.innerHTML = `<tr><td colspan="6" style="opacity:.66;text-align:center;color:var(--dark-text-color)">${t('no_cell_connected')}</td></tr>`
                    }
                    if (select_current_cell_btn) {
                        select_current_cell_btn.onclick = () => {
                            createToast(t('no_cell_connected'), 'pink')
                        }
                    }
                }

                if (select_current_cell_btn) {
                    select_current_cell_btn.onclick = () => onSelectCellRow(PCI, FCN, BAND_STR.includes("N") ? "NR" : BAND_STR.includes("B") ? "LTE" : undefined)
                }
                if (current_cell) {
                    current_cell.innerHTML = `
            <tr onclick="onSelectCellRow(${PCI},${FCN}${BAND_STR.includes("N") ? ",'NR'" : BAND_STR.includes("B") ? ",'LTE'" : ''})" style="cursor: pointer;">
                <td>${BAND_STR}</td>
                <td>${FCN}</td>
                <td>${PCI}</td>
                <td>${kano_parseSignalBar(RSRP)}</td>
                <td>${kano_parseSignalBar(SINR, -10, 30, 13, 0)}</td>
                <td>${kano_parseSignalBar(RSRQ, -20, -3, -9, -12)}</td>
            </tr>
            `
                }
            } catch (e) {
                console.error("render PCI blocks fail:", e);
            }

            try {
                if (QORS_MESSAGE) {
                    res['QORS_MESSAGE'] = QORS_MESSAGE
                }
            } catch { }

            let marked = QORS_MESSAGE;
            let model = res.model;
            let cr_version = res.cr_version;

            let statusHtml_base = {
                QORS_MESSAGE: `${notNullOrundefinedOrIsShow(res, "QORS_MESSAGE") ? `<strong onclick="copyText(event)"  class="green">${marked}</strong>` : ''}`,
                network_type: `${notNullOrundefinedOrIsShow(res, 'network_type') ? `<strong onclick="copyText(event)"  class="green">${t('network_status')}${res.sim_slot != null && !isNaN(res.sim_slot) ? `${genSimIcon(+res.sim_slot)}` : ''}：${res.network_provider} ${res.network_type == '20' ? '5G' : res.network_type == '13' ? '4G' : res.network_type}</strong>` : ''}`,
                wifi_access_sta_num: `${notNullOrundefinedOrIsShow(res, 'wifi_access_sta_num') ? `<strong onclick="copyText(event)"  class="blue">${t('wifi_client_num')}：${res.wifi_access_sta_num}</strong>` : ''}`,
                battery: `${notNullOrundefinedOrIsShow(res, 'battery') && (res.battery_value != '' || res.battery_vol_percent != '') ? `<strong onclick="copyText(event)"  class="green">${res.battery_charging == "1" ? `${t('charging')}` : `${t('battery_level')}`}：${kano_parseSignalBar(res.battery, 1, 100, 50, 10, undefined, " %")}</strong>` : ''}`,
                rssi: `${notNullOrundefinedOrIsShow(res, 'rssi') || notNullOrundefinedOrIsShow(res, 'network_signalbar', true) ? `<strong onclick="copyText(event)"  class="green">${t('rssi')}：${kano_getSignalEmoji(notNullOrundefinedOrIsShow(res, 'rssi') ? res.rssi : res.network_signalbar)}</strong>` : ''}`,
                cpu_temp: `${notNullOrundefinedOrIsShow(res, 'cpu_temp') ? `<strong onclick="copyText(event)"  class="blue">${t('cpu_temp')}：<span style="text-align:center;display:inline-block;width: 8ch;">${String(Number(res.cpu_temp / 1000).toFixed(2)).padStart(5, ' ')} ℃</span></strong>` : ''}`,
                cpu_usage: `${notNullOrundefinedOrIsShow(res, 'cpu_usage') ? `<strong onclick="copyText(event)"  class="blue">${t('cpu_usage')}：<span style="text-align:center;display:inline-block;width: 8ch;">${String(Number(res.cpu_usage).toFixed(2)).padStart(5, ' ')} %</span></strong>` : ''}`,
                mem_usage: `${notNullOrundefinedOrIsShow(res, 'mem_usage') ? `<strong onclick="copyText(event)"  class="blue">${t("ram_usage")}：<span style="text-align:center;display:inline-block;width: 8ch;">${String(Number(res.mem_usage).toFixed(2)).padStart(5, ' ')} %</span></strong>` : ''}`,
                realtime_time: `${notNullOrundefinedOrIsShow(res, 'realtime_time') ? `<strong onclick="copyText(event)"  class="blue">${t('link_realtime')}：${kano_formatTime(Number(res.realtime_time))}${res.monthly_time ? `&nbsp;<span style="color:white">/</span>&nbsp;${t('total_link_time')}: ` + kano_formatTime(Number(res.monthly_time)) : ''}</strong>` : ''}`,
                monthly_tx_bytes: `${notNullOrundefinedOrIsShow(res, 'monthly_tx_bytes') || notNullOrundefinedOrIsShow(res, 'monthly_rx_bytes') ? `<strong onclick="copyText(event)"  class="blue">${t("monthly_rx_bytes")}：<span class="red">${formatBytes(Number((res.monthly_tx_bytes + res.monthly_rx_bytes)))}</span>${(res.data_volume_limit_size || res.flux_data_volume_limit_size) && (res.flux_data_volume_limit_switch == '1' || res.data_volume_limit_switch == '1') ? `&nbsp;<span style="color:white">/</span>&nbsp;${t('total_limit_bytes')}：` + formatBytes((() => {
                    const limit_size = res.data_volume_limit_size ? res.data_volume_limit_size : res.flux_data_volume_limit_size
                    if (!limit_size) return ''
                    return limit_size.split('_')[0] * limit_size.split('_')[1] * Math.pow(1024, 2)
                })()) : ''}</strong>` : ''}`,
                daily_data: `${notNullOrundefinedOrIsShow(res, 'daily_data') ? `<strong onclick="copyText(event)"  class="blue">${t('daily_data')}${res.sim_slot != null && !isNaN(res.sim_slot) ? genSimIcon(+res.sim_slot) : ''}：${formatBytes(res.daily_data)}${res.billing_cycle_start && res.billing_cycle_end ? ` / <span title="${res.billing_cycle_start} – ${res.billing_cycle_end}">${"&nbsp;" + t('billing_cycle_data')}：${res.billing_cycle_data != null ? formatBytes(res.billing_cycle_data) : 'N/A'}</span>` : res.monthly_data ? ` / ${t('monthly_data')}：${formatBytes(res.monthly_data)}` : ''}</strong>` : ''}`,
                current_now: `${notNullOrundefinedOrIsShow(res, 'current_now') && (res.battery_value != '' || res.battery_vol_percent != '') ? `<strong onclick="copyText(event)"  class="blue">${t('battery_current')}：<span style="width: 9ch;text-align:center">${res.current_now / 1000} mA</span></strong>` : ''}`,
                voltage_now: `${notNullOrundefinedOrIsShow(res, 'voltage_now') && (res.battery_value != '' || res.battery_vol_percent != '') ? `<strong onclick="copyText(event)"  class="blue">${t('battery_voltage')}：${(res.voltage_now / 1000000).toFixed(3)} V</strong>` : ''}`,
                realtime_rx_thrpt: `${notNullOrundefinedOrIsShow(res, 'realtime_tx_thrpt') || notNullOrundefinedOrIsShow(res, 'realtime_rx_thrpt') ? `<strong onclick="copyText(event)" class="blue">${t("current_network_speed")}: <span style="text-align:center;white-space:nowrap;overflow:hidden;display:inline-block;width: 14ch;">⬇️&nbsp;${formatBytes(Number((res.realtime_rx_thrpt)))}/S</span><span style="white-space:nowrap;overflow:hidden;text-align:center;display:inline-block;width: 14ch;font-weight:bolder">⬆️&nbsp;${formatBytes(Number((res.realtime_tx_thrpt)))}/S</span></strong>` : ''}`,
            }

            let statusHtml_net = {
                lte_rsrp: notNullOrundefinedOrIsShow(res, 'lte_rsrp') ? `<strong onclick="copyText(event)" class="green">${t('4g_rsrp')}：${kano_parseSignalBar(res.lte_rsrp)}</strong>` : '',
                Lte_snr: notNullOrundefinedOrIsShow(res, 'Lte_snr') ? `<strong onclick="copyText(event)" class="blue">${t('4g_sinr')}：${kano_parseSignalBar(res.Lte_snr, -10, 30, 13, 0)}</strong>` : '',
                Lte_bands: notNullOrundefinedOrIsShow(res, 'Lte_bands') ? `<strong onclick="copyText(event)" class="blue">${t('4g_band')}：B${res.Lte_bands}</strong>` : '',
                Lte_fcn: notNullOrundefinedOrIsShow(res, 'Lte_fcn') ? `<strong onclick="copyText(event)" class="green">${t('4g_freq')}：${res.Lte_fcn}</strong>` : '',
                Lte_bands_widths: notNullOrundefinedOrIsShow(res, 'Lte_bands_widths') ? `<strong onclick="copyText(event)" class="green">${t('4g_bandwidth')}：${res.Lte_bands_widths}</strong>` : '',
                Lte_pci: notNullOrundefinedOrIsShow(res, 'Lte_pci') ? `<strong onclick="copyText(event)" class="blue">${t('4g_pci')}：${res.Lte_pci}</strong>` : '',
                lte_rsrq: notNullOrundefinedOrIsShow(res, 'lte_rsrq') ? `<strong onclick="copyText(event)" class="blue">${t('4g_rsrq')}：${kano_parseSignalBar(res.lte_rsrq, -20, -3, -9, -12)}</strong>` : '',
                lte_rssi: notNullOrundefinedOrIsShow(res, 'lte_rssi') ? `<strong onclick="copyText(event)" class="green">${t('4g_rssi')}：${res.lte_rssi}</strong>` : '',
                Lte_cell_id: notNullOrundefinedOrIsShow(res, 'Lte_cell_id') ? `<strong onclick="copyText(event)" class="green">${t('4g_cell_id')}：${res.Lte_cell_id}</strong>` : '',

                Lte_ulDLQam: notNullOrundefinedOrIsShowDiffName(res, 'Lte_ulQam', "Lte_ulDLQam") || notNullOrundefinedOrIsShowDiffName(res, 'Lte_dlQam', "Lte_ulDLQam") ? `<strong onclick="copyText(event)" style="min-width: 27ch;" class="green">${t('Lte_ulDLQam')}：<span style="flex:1;text-align: center;">⬇️ ${res.Lte_dlQam}&nbsp;&nbsp;&nbsp;⬆️ ${res.Lte_ulQam}</span></strong>` : '',
                Lte_ulDlMcs: notNullOrundefinedOrIsShowDiffName(res, 'Lte_ulMcs', "Lte_ulDlMcs") || notNullOrundefinedOrIsShowDiffName(res, 'Lte_dlMcs', "Lte_ulDlMcs") ? `<strong onclick="copyText(event)" style="min-width: 22ch;" class="green">${t('Lte_ulDlMcs')}：<span style="flex:1;text-align: center;">⬇️ ${res.Lte_dlMcs}&nbsp;&nbsp;&nbsp;⬆️ ${res.Lte_ulMcs}</span></strong>` : '',
                Lte_ulDLBler: notNullOrundefinedOrIsShowDiffName(res, 'Lte_ulBler', "Lte_ulDLBler") || notNullOrundefinedOrIsShowDiffName(res, 'Lte_dlBler', "Lte_ulDLBler") ? `<strong onclick="copyText(event)" style="min-width: 22ch;" class="green">${t('Lte_ulDLBler')}：<span style="flex:1;text-align: center;">⬇️ ${res.Lte_dlBler}&nbsp;&nbsp;&nbsp;⬆️ ${res.Lte_ulBler}</span></strong>` : '',

                Z5g_rsrp: notNullOrundefinedOrIsShow(res, 'Z5g_rsrp') ? `<strong onclick="copyText(event)" class="green">${t('5g_rsrp')}：${kano_parseSignalBar(res.Z5g_rsrp)}</strong>` : '',
                Nr_snr: notNullOrundefinedOrIsShow(res, 'Nr_snr') ? `<strong onclick="copyText(event)" class="green">${t('5g_sinr')}：${kano_parseSignalBar(res.Nr_snr, -10, 30, 13, 0)}</strong>` : '',
                Nr_bands: notNullOrundefinedOrIsShow(res, 'Nr_bands') ? `<strong onclick="copyText(event)" class="green">${t('5g_band')}：N${res.Nr_bands}</strong>` : '',
                Nr_fcn: notNullOrundefinedOrIsShow(res, 'Nr_fcn') ? `<strong onclick="copyText(event)" class="blue">${t('5g_freq')}：${res.Nr_fcn}</strong>` : '',
                Nr_bands_widths: notNullOrundefinedOrIsShow(res, 'Nr_bands_widths') ? `<strong onclick="copyText(event)" class="blue">${t('5g_bandwidth')}：${res.Nr_bands_widths}</strong>` : '',
                Nr_pci: notNullOrundefinedOrIsShow(res, 'Nr_pci') ? `<strong onclick="copyText(event)" class="green">${t('5g_pci')}：${res.Nr_pci}</strong>` : '',
                nr_rsrq: notNullOrundefinedOrIsShow(res, 'nr_rsrq') ? `<strong onclick="copyText(event)" class="green">${t('5g_rsrq')}：${kano_parseSignalBar(res.nr_rsrq, -20, -3, -9, -12)}</strong>` : '',
                nr_rssi: notNullOrundefinedOrIsShow(res, 'nr_rssi') ? `<strong onclick="copyText(event)" class="blue">${t('5g_rssi')}：${res.nr_rssi}</strong>` : '',
                Nr_cell_id: notNullOrundefinedOrIsShow(res, 'Nr_cell_id') ? `<strong onclick="copyText(event)" class="blue">${t('5g_cell_id')}：${res.Nr_cell_id}</strong>` : '',

                Nr_ulDLQam: notNullOrundefinedOrIsShowDiffName(res, 'Nr_dlQam', "Nr_ulDLQam") || notNullOrundefinedOrIsShowDiffName(res, 'Nr_ulQam', "Nr_ulDLQam") ? `<strong onclick="copyText(event)" style="min-width: 27ch;" class="green">${t('Nr_ulDLQam')}：<span style="flex:1;text-align: center;">⬇️ ${res.Nr_dlQam}&nbsp;&nbsp;&nbsp;⬆️ ${res.Nr_ulQam}</span></strong>` : '',
                Nr_ulDlMcs: notNullOrundefinedOrIsShowDiffName(res, 'Nr_ulMcs', "Nr_ulDlMcs") || notNullOrundefinedOrIsShowDiffName(res, 'Nr_dlMcs', "Nr_ulDlMcs") ? `<strong onclick="copyText(event)" style="min-width: 22ch;" class="green">${t('Nr_ulDlMcs')}：<span style="flex:1;text-align: center;">⬇️ ${res.Nr_dlMcs}&nbsp;&nbsp;&nbsp;⬆️ ${res.Nr_ulMcs}</span></strong>` : '',
                Nr_ulDLBler: notNullOrundefinedOrIsShowDiffName(res, 'Nr_dlBler', "Nr_ulDLBler") || notNullOrundefinedOrIsShowDiffName(res, 'Nr_ulBler', "Nr_ulDLBler") ? `<strong onclick="copyText(event)" style="min-width: 22ch;" class="green">${t('Nr_ulDLBler')}：<span style="flex:1;text-align: center;">⬇️ ${res.Nr_dlBler}&nbsp;&nbsp;&nbsp;⬆️ ${res.Nr_ulBler}</span></strong>` : '',
            };

            let statusHtml_other = {
                client_ip: notNullOrundefinedOrIsShow(res, 'client_ip') ? `<strong onclick="copyText(event)" class="blue">${t('client_ip')}：${res.client_ip}</strong>` : '',
                model: notNullOrundefinedOrIsShow(res, 'model') ? `<strong onclick="copyText(event)" class="blue">${t('device_model')}：${model}</strong>` : '',
                cr_version: notNullOrundefinedOrIsShow(res, 'cr_version') ? `<strong onclick="copyText(event)" class="blue">${t('version')}：${cr_version}</strong>` : '',
                iccid: notNullOrundefinedOrIsShow(res, 'iccid') ? `<strong onclick="copyText(event)" class="blue">ICCID：${res.iccid}</strong>` : '',
                imei: notNullOrundefinedOrIsShow(res, 'imei') ? `<strong onclick="copyText(event)" class="blue">IMEI：${res.imei}</strong>` : '',
                imsi: notNullOrundefinedOrIsShow(res, 'imsi') ? `<strong onclick="copyText(event)" class="blue">IMSI：${res.imsi}</strong>` : '',
                ipv6_wan_ipaddr: notNullOrundefinedOrIsShow(res, 'ipv6_wan_ipaddr') ? `<strong onclick="copyText(event)" class="blue">${t('ipv6_addr')}：${res.ipv6_wan_ipaddr}</strong>` : '',
                lan_ipaddr: notNullOrundefinedOrIsShow(res, 'lan_ipaddr') ? `<strong onclick="copyText(event)" class="blue">${t('lan_gateway')}：${res.lan_ipaddr}</strong>` : '',
                mac_address: notNullOrundefinedOrIsShow(res, 'mac_address') ? `<strong onclick="copyText(event)" class="blue">MAC：${res.mac_address}</strong>` : '',
                msisdn: notNullOrundefinedOrIsShow(res, 'msisdn') ? `<strong onclick="copyText(event)" class="blue">${t('msisdn')}：${res.msisdn}</strong>` : '',
                internal_available_storage: (notNullOrundefinedOrIsShow(res, 'internal_available_storage') || notNullOrundefinedOrIsShow(res, 'internal_total_storage')) ? `<strong onclick="copyText(event)" class="blue">${t('internal_storage')}：${formatBytes(res.internal_used_storage)} ${t('used_storage')} / ${formatBytes(res.internal_total_storage)} ${t('total_storage')}</strong>` : '',
                external_available_storage: (notNullOrundefinedOrIsShow(res, 'external_available_storage') || notNullOrundefinedOrIsShow(res, 'external_total_storage')) ? `<strong onclick="copyText(event)" class="blue">${t('sd_storage')}：${formatBytes(res.external_used_storage)} ${t('used_storage')} / ${formatBytes(res.external_total_storage)} ${t('total_storage')}</strong>` : '',
                boot_time: notNullOrundefinedOrIsShow(res, 'boot_time') ? `<strong onclick="copyText(event)" class="blue">${t('boot_time')}：${formatBootTime(res.boot_time)}</strong>` : '',
            };


            html += `<li style="padding-top: 15px;"><p>`
            showList.statusShowList.forEach(item => {
                if (statusHtml_base[item.name] && item.isShow) {
                    html += statusHtml_base[item.name]
                }
            })
            html += `</p></li>`
            html += `<div class="title" style="margin: 6px 0;"><b>${t('signal_params')}</b></div>`

            html += `<li style="padding-top: 15px;"><p>`
            showList.signalShowList.forEach(item => {
                if (statusHtml_net[item.name] && item.isShow) {
                    html += statusHtml_net[item.name]
                }
            })
            html += `</p></li>`
            html += `<div class="title" style="margin: 6px 0;"><b>${t('device_props')}</b></div>`

            html += `<li style="padding-top: 15px;"><p>`
            showList.propsShowList.forEach(item => {
                if (statusHtml_other[item.name] && item.isShow) {
                    html += statusHtml_other[item.name]
                }
            })
            html += `</p></li>`
            status && (status.innerHTML = html)
        }
    }
    handlerStatusRender(true)
    StopStatusRenderTimer = requestInterval(() => handlerStatusRender(), REFRESH_TIME)

    async function initSms() {
        smsSender && smsSender()
        if (!(await initRequestData())) {
            createToast(t('toast_need_login'), 'red')
            return null
        } else {
            isFirstRender = true
            lastRequestSmsIds = null
            handleSmsRender()
            smsSender = requestInterval(() => handleSmsRender(), 2000)
        }
    }

    let clearBtn = document.querySelector('#CLEAR')
    clearBtn.onclick = async () => {
        isFirstRender = true
        lastRequestSmsIds = null
        localStorage.removeItem('kano_sms_token')
        KANO_TOKEN = null
        common_headers.authorization = null
        initRenderMethod()
        await needToken()
        createToast(t('toast_logout'), 'green')
        showModal('#tokenModal')
    }

    //网络协议栈开关
    const networkStackSwitch = async (flag, type = 0, slot = getKanoAtSlot()) => {
        if (type == 0) {
            await executeATCommand(flag ? "AT+SFUN=4" : "AT+SFUN=5", slot)
        } else {
            await executeATCommand(flag ? "AT+SFUN=4" : "AT+SFUN=5", slot)
        }

    }

    // +CREG: 2,0 OK
    // +CREG: 2,2 OK
    // +CREG: 2,2 OK
    // +CREG: 2,8,\"0000\",\"09C6D007\",11 OK
    // 初始化网络开关
    const checkCregStatus = (str) => {
        const match = str.match(/\+CREG:\s*\d,(\d)/);
        if (!match) return false; // 没匹配到当作 false

        return match[1] !== '0';
    }

    const checkCFUNStatus = (str = '') => /\+CFUN:\s*1\b/.test(String(str))

    const getCellularSwitchState = async (slot) => {
        const res = await executeATCommand('AT+CFUN?', slot)
        if (!res?.result || res.error) throw new Error(res?.error || 'AT+CFUN? failed')
        return checkCFUNStatus(res.result)
    }

    const confirmDisableCellularData = () => new Promise((resolve) => {
        const toast = createFixedToast('confirm_disable_cellular_data', `
            <div style="pointer-events:all;width:80vw;max-width:320px;">
                <div class="title" style="margin:0">${t('data_connection_disable_confirm_title')}</div>
                <div style="margin:10px 0;font-size:.72rem;line-height:1.6;">
                    ${t('data_connection_disable_confirm_desc')}
                </div>
                <div style="display:flex;gap:10px;">
                    <button id="confirm_disable_cellular_data_btn" style="width:100%;font-size:.64rem;margin-top:5px">${t('confirm_btn')}</button>
                    <button id="cancel_disable_cellular_data_btn" style="width:100%;font-size:.64rem;margin-top:5px">${t('cancel_btn')}</button>
                </div>
            </div>
        `)
        if (!toast?.el || !toast.close) {
            resolve(false)
            return
        }
        let finished = false
        const finish = (confirmed) => {
            if (finished) return
            finished = true
            toast.close()
            resolve(confirmed)
        }
        toast.el.querySelector('#confirm_disable_cellular_data_btn').onclick = () => finish(true)
        toast.el.querySelector('#cancel_disable_cellular_data_btn').onclick = () => finish(false)
    })

    const initCellularSwitchByEl = async (el) => {
        if (!el) return

        // 未登录时仍允许点击，以明确提示用户需要先登录；不会发出 AT 请求。
        if (!(await initRequestData())) {
            el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            el.disabled = false
            el.onclick = () => createToast(t('toast_please_login'), 'red')
            return
        }

        el.disabled = true
        el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
        try {
            // 登录后和每次刷新都重新读取默认数据槽位，确保状态与操作针对同一张卡。
            await initSimSlot()
            const slot = getKanoAtSlot()
            const cellIsOpen = await getCellularSwitchState(slot)
            el.dataset.cellularSlot = String(slot)
            el.style.backgroundColor = cellIsOpen ? 'var(--dark-btn-color-active)' : ''
            el.disabled = false
        } catch (e) {
            el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            el.disabled = false
            el.onclick = () => initCellularSwitch()
            return
        }

        el.onclick = async () => {
            if (!(await initRequestData())) {
                createToast(t('toast_please_login'), 'red')
                initCellularSwitch()
                return
            }
            el.disabled = true
            try {
                // 操作前再次取槽位及状态，避免默认数据卡在页面打开后被切换时误操作另一张卡。
                await initSimSlot()
                const slot = getKanoAtSlot()
                const cellIsOpen = await getCellularSwitchState(slot)
                if (cellIsOpen && !(await confirmDisableCellularData())) {
                    el.disabled = false
                    return
                }
                createToast(t('toast_changing'), 'pink')
                const result = await executeATCommand(
                    cellIsOpen ? 'AT+SFUN=5' : 'AT+SFUN=4',
                    slot
                )
                if (!result?.result || result.error || !/OK/i.test(result.result)) {
                    throw new Error(result?.error || 'AT+SFUN failed')
                }
                createToast(t('toast_oprate_success'), 'pink')
                await initCellularSwitch()
            } catch (e) {
                createToast(t('toast_oprate_failed'), 'red')
                el.disabled = false
            }
        }
    }

    const initCellularSwitch = async () => {
        const btn = document.querySelector('#CECULLAR_BTN')
        btn && initCellularSwitchByEl(btn)
    }
    initCellularSwitch()

    const renderBandList = (bands, el) => {
        if (!el || !bands || bands.length === 0) return
        bands.sort((a, b) => Number(a) - Number(b))
        bands.map(band => {
            let bandEl = document.createElement('tr')
            let bandInfo = get5GBandInfo(band)
            //已存在无需渲染
            if (document.querySelector(`#bandTable input[data-band="${band}"][data-type="5G"]`)) {
                return
            }
            bandEl.innerHTML = `
            <td><input type="checkbox" data-type="5G" data-band="${band}"></td>
            <td>${bandInfo.band}</td>
            <td>${bandInfo.range}</td>
            <td>${bandInfo.mode}</td>
            <td data-i18n="${bandInfo.i18nKey}">${bandInfo.operator}</td>
            `
            el.appendChild(bandEl)
        })
        initBandsTrClick()
    }

    const LOCK_OP_TIMEOUT = 120 * 1000
    let bandLockBusy = false
    let cellLockBusy = false
    let lastBandLockState = { lte: '', nr: '' }

    const setBtnLoading = (btn, loading, loadingText = null) => {
        if (!btn) return
        if (loading) {
            if (btn.dataset.origHtml === undefined) {
                btn.dataset.origHtml = btn.innerHTML
            }
            btn.disabled = true
            btn.classList.add('is-loading')
            btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${loadingText || t('btn_processing', '处理中...')}</span>`
        } else {
            btn.classList.remove('is-loading')
            btn.disabled = false
            if (btn.dataset.origHtml !== undefined) {
                btn.innerHTML = btn.dataset.origHtml
                delete btn.dataset.origHtml
            }
        }
    }

    const initBandForm = async (fresh = false) => {
        const el = document.querySelector('#bandsForm')
        if (!(await initRequestData()) || !el) {
            return null
        }
        const slot = getKanoAtSlot()
        const freshQ = fresh ? '&fresh=1' : ''
        const [nrRes, lteRes, supRes] = await Promise.all([
            fetchWithTimeout(`/api/lockBandInfo?slot=${slot}&rat=NR${freshQ}`, {}, 30000).then(r => r.json()).catch(() => ({})),
            fetchWithTimeout(`/api/lockBandInfo?slot=${slot}&rat=LTE${freshQ}`, {}, 30000).then(r => r.json()).catch(() => ({})),
            fetchWithTimeout(`/api/getSupportNrBandList?slot=${slot}`, {}, 30000).then(r => r.json()).catch(() => ({}))
        ])

        const bandListEl = document.querySelector("#bandTable")
        if (bandListEl && Array.isArray(supRes?.band_list)) {
            const allowSet = new Set(supRes.band_list.map(b => String(b)))
            // 移除不在 OpenWrt write_caps.nr 可编码列表中的 5G 行（如 n6）
            bandListEl.querySelectorAll('input[data-type="5G"]').forEach(inp => {
                if (!allowSet.has(String(inp.getAttribute('data-band') || ''))) {
                    inp.closest('tr')?.remove()
                }
            })
            renderBandList(supRes.band_list, bandListEl)
        }

        // 全部取消勾选后按 OpenWrt 实际锁定态勾选（自动/未锁时全部保持未勾选）
        const allCheckboxes = document.querySelectorAll('#bandsForm input[type="checkbox"]')
        allCheckboxes.forEach(checkbox => {
            checkbox.checked = false
        })

        const lteLocked = (!lteRes?.is_auto && lteRes?.bands)
            ? String(lteRes.bands).split(',').map(x => x.trim()).filter(Boolean)
            : []
        const nrLocked = (!nrRes?.is_auto && nrRes?.bands)
            ? String(nrRes.bands).split(',').map(x => x.trim()).filter(Boolean)
            : []

        for (let band of lteLocked) {
            const box = document.querySelector(`#bandsForm input[type="checkbox"][data-band="${band}"][data-type="4G"]`)
            if (box) box.checked = true
        }
        for (let band of nrLocked) {
            const box = document.querySelector(`#bandsForm input[type="checkbox"][data-band="${band}"][data-type="5G"]`)
            if (box) box.checked = true
        }

        lastBandLockState = {
            lte: lteLocked.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b).join(','),
            nr: nrLocked.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b).join(',')
        }
        checkBandSelect()
    }

    const submitBandForm = async (e) => {
        e.preventDefault()
        if (bandLockBusy) {
            createToast(t('toast_band_lock_busy', '频段设置正在执行，请稍候…'))
            return null
        }
        if (!(await initRequestData())) {
            out()
            return null
        }
        const form = e.target
        const bands = form.querySelectorAll('input[type="checkbox"]:checked')
        const lte_bands = []
        const nr_bands = []
        if (bands && bands.length) {
            for (let band of bands) {
                const type = band.getAttribute('data-type')
                const b = band.getAttribute('data-band')
                if (type && b) {
                    if (type == '4G') lte_bands.push(b)
                    if (type == '5G') nr_bands.push(b)
                }
            }
        }

        if (lte_bands.length == 0 && nr_bands.length == 0) {
            return unlockAllBand()
        }

        const lockBtn = document.querySelector('#lockBandBtn')
        const unlockBtn = document.querySelector('#unlockBandBtn')
        bandLockBusy = true
        setBtnLoading(lockBtn, true, t('btn_locking_band', '锁频段中…'))
        if (unlockBtn) unlockBtn.disabled = true

        try {
            createToast(t("toast_changing"))
            const slot = getKanoAtSlot()
            const wantLte = lte_bands.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b).join(',')
            const wantNr = nr_bands.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b).join(',')

            // 对齐 OpenWrt：仅对发生变化的制式发送 lock/unlock；若均未变化则按当前勾选制式重应用
            let needLte = wantLte !== lastBandLockState.lte
            let needNr = wantNr !== lastBandLockState.nr
            if (!needLte && !needNr) {
                needLte = lte_bands.length > 0
                needNr = nr_bands.length > 0
            }

            let res1 = null
            let res2 = null
            if (needLte) {
                res1 = await (await fetchWithTimeout("/api/lockBand", {
                    method: "POST",
                    body: JSON.stringify({
                        "slot": slot,
                        "rat": "LTE",
                        "action": lte_bands.length > 0 ? "lock" : "unlock",
                        "bands": lte_bands
                    })
                }, LOCK_OP_TIMEOUT)).json()
            }

            if (needNr) {
                res2 = await (await fetchWithTimeout("/api/lockBand", {
                    method: "POST",
                    body: JSON.stringify({
                        "slot": slot,
                        "rat": "NR",
                        "action": nr_bands.length > 0 ? "lock" : "unlock",
                        "bands": nr_bands
                    })
                }, LOCK_OP_TIMEOUT)).json()
            }

            const lteOk = !needLte || !!res1?.success
            const nrOk = !needNr || !!res2?.success

            // OpenWrt /usr/libexec/unisoc-modem/lock apply 已完成 SFUN 协议栈重启与重拨，不再重复触发 networkStackSwitch
            if (lteOk && nrOk) {
                createToast(t('toast_set_band_success'), 'green')
            } else {
                const errMsg = [(!lteOk && res1?.error) ? `LTE: ${res1.error}` : '', (!nrOk && res2?.error) ? `NR: ${res2.error}` : '']
                    .filter(Boolean).join('; ')
                createToast(errMsg || t('toast_set_band_failed'), 'red')
            }
        } catch (err) {
            createToast(err?.name === 'AbortError' ? t('toast_lock_band_timeout', '锁频段超时，请稍后刷新状态') : t('toast_set_band_failed'), 'red')
        } finally {
            bandLockBusy = false
            setBtnLoading(lockBtn, false)
            if (unlockBtn) unlockBtn.disabled = false
            await initBandForm(true)
        }
    }

    const unlockAllBandReq = async () => {
        return await (await fetchWithTimeout("/api/unlockAllBand", {
            method: "POST",
            body: JSON.stringify({
                "slot": getKanoAtSlot(),
            })
        }, LOCK_OP_TIMEOUT)).json()
    }

    //解除锁定所有频段（对齐 OpenWrt lock apply lte "" + nr ""）
    const unlockAllBand = async () => {
        if (bandLockBusy) {
            createToast(t('toast_band_lock_busy', '频段设置正在执行，请稍候…'))
            return null
        }
        if (!(await initRequestData())) {
            out()
            return null
        }
        const lockBtn = document.querySelector('#lockBandBtn')
        const unlockBtn = document.querySelector('#unlockBandBtn')
        bandLockBusy = true
        setBtnLoading(unlockBtn, true, t('btn_unlocking_band', '解锁频段中…'))
        if (lockBtn) lockBtn.disabled = true

        try {
            createToast(t('toast_changing'), 'green')
            const res = await unlockAllBandReq()
            if (res?.success) {
                toggleAllBandBox(false)
                if (typeof selectAllBand !== 'undefined' && selectAllBand) selectAllBand.checked = false
                createToast(t('toast_oprate_success'), 'green')
            } else {
                createToast(res?.error || t('toast_oprate_failed'), 'red')
            }
        } catch (e) {
            console.error("解锁所有频段失败!:", e)
            createToast(e?.name === 'AbortError' ? t('toast_unlock_band_timeout', '解锁频段超时，请稍后刷新状态') : t("toast_oprate_failed"), 'red')
        } finally {
            bandLockBusy = false
            setBtnLoading(unlockBtn, false)
            if (lockBtn) lockBtn.disabled = false
            await initBandForm(true)
        }
    }

    let getNeighborCells = async (slot = getKanoAtSlot()) => {
        try {
            const { cells: nrNeighborCells } = (await (await fetchWithTimeout(`/api/neighborCellInfo?slot=${slot}&rat=NR`)).json())
            const { cells: lteNeighborCells } = (await (await fetchWithTimeout(`/api/neighborCellInfo?slot=${slot}&rat=LTE`)).json())
            if (nrNeighborCells && nrNeighborCells.length) return { cells: nrNeighborCells, rat: "NR" }
            if (lteNeighborCells && lteNeighborCells.length) return { cells: lteNeighborCells, rat: "LTE" }
            return { cells: [], rat: null }
        } catch (e) {
            console.error('Error fetching neighbor cells:', e)
            return { cells: [], rat: null }
        }
    }

    //锁基站
    let initCellInfo = async (onlyRefreshLockedInfoList = false, fresh = false) => {
        try {
            //已锁基站信息
            const freshQ = fresh ? '&fresh=1' : ''
            const { cells: nrCells, rat: nrRat } = await (await fetchWithTimeout(`/api/lockCellInfo?slot=${getKanoAtSlot()}&rat=NR${freshQ}`, {}, 30000)).json()
            const { cells: lteCells, rat: lteRat } = await (await fetchWithTimeout(`/api/lockCellInfo?slot=${getKanoAtSlot()}&rat=LTE${freshQ}`, {}, 30000)).json()

            const locked_cell_info = [...nrCells.map(r => ({ rat: nrRat, earfcn: r.freq, pci: r.pci })), ...lteCells.map(r => ({ rat: lteRat, earfcn: r.freq, pci: r.pci }))]

            if (locked_cell_info != null && Array.isArray(locked_cell_info)) {
                const lockedCellBodyEl = document.querySelector('#LOCKED_CELL_FORM tbody')
                if (locked_cell_info.length <= 0) {
                    lockedCellBodyEl.innerHTML = `<tr><td colspan="3" style="opacity:.66;text-align:center;color:var(--dark-text-color)">${t('no_locked_cell')}</td></tr>`
                } else {
                    lockedCellBodyEl.innerHTML = locked_cell_info.map(item => {
                        const { earfcn, pci, rat } = item
                        return `
                    <tr>
                        <td>${rat}</td>
                        <td>${pci}</td>
                        <td>${earfcn}</td>
                    </tr>
                `
                    }).join('')
                }
            }

            //基站信息
            if (!onlyRefreshLockedInfoList) {
                const { cells: neighbor_cell_info, rat } = await getNeighborCells()
                const cellBodyEl = document.querySelector('#cellForm tbody')
                if (!neighbor_cell_info || neighbor_cell_info.length <= 0) {
                    cellBodyEl.innerHTML = `<tr><td colspan="6" style="opacity:.66;text-align:center;color:var(--dark-text-color)">${t('no_neighbour_cell')}</td></tr>`
                } else {
                    cellBodyEl.innerHTML = neighbor_cell_info.map(item => {
                        const { band, earfcn, pci, rsrp, rsrq, sinr } = item
                        return `
                    <tr onclick="onSelectCellRow(${pci},${earfcn},'${rat}')">
                        <td>${rat == "NR" ? "N" : "B"}${band}</td>
                        <td>${earfcn}</td>
                        <td>${pci}</td>
                        <td>${kano_parseSignalBar(rsrp)}</td>
                        <td>${kano_parseSignalBar(sinr, -10, 30, 13, 0)}</td>
                        <td>${kano_parseSignalBar(rsrq, -20, -3, -9, -12)}</td>
                    </tr>
                `
                    }).join('')
                }
            }
        } catch (e) {
            console.error("Error fetching neighbor cells:", e.message)
        }
    }

    let cellInfoRequestTimer = null

    initSimSlot().then(() => {
        initBandForm()
        initCellInfo(true)
    })

    const toggleLkcellOpen = (isOpen = false) => {
        const lkCellRefreshBtn = document.querySelector('#lkCellRefreshBtn')
        if (!lkCellRefreshBtn) return
        if (isOpen) {
            cellInfoRequestTimer && cellInfoRequestTimer()
            cellInfoRequestTimer = requestInterval(() => initCellInfo(), REFRESH_TIME + 1500)
            lkCellRefreshBtn.dataset.toggle = "1"
            lkCellRefreshBtn.innerHTML = t('stop_refresh')
        } else {
            cellInfoRequestTimer && cellInfoRequestTimer()
            lkCellRefreshBtn.dataset.toggle = "0"
            cellInfoRequestTimer = null
            lkCellRefreshBtn.innerHTML = t('start_refresh')
        }
    }

    const toggleCellInfoRefresh = (e) => {
        const target = e.target
        if (target) {
            const data = e.target.dataset.toggle
            if (data != "1") {
                toggleLkcellOpen(true)
            } else {
                toggleLkcellOpen(false)
            }
        }
    }

    let onSelectCellRow = (pci, earfcn, rat = undefined) => {
        if (rat && (rat == "NR" || rat == "LTE")) {
            const RAT_NR_CELL_NETTYPE = document.querySelector("#RAT_NR_CELL_NETTYPE")
            const RAT_LTE_CELL_NETTYPE = document.querySelector("#RAT_LTE_CELL_NETTYPE")

            if (RAT_NR_CELL_NETTYPE && rat == "NR") {
                RAT_NR_CELL_NETTYPE.click()
            }

            if (RAT_LTE_CELL_NETTYPE && rat == "LTE") {
                RAT_LTE_CELL_NETTYPE.click()
            }
        }
        let pci_t = document.querySelector('#PCI')
        let earfcn_t = document.querySelector('#EARFCN')
        if (pci_t && earfcn_t && isNaN(pci) == false && isNaN(earfcn) == false) {
            pci_t.value = pci
            earfcn_t.value = earfcn
            createToast(`${t('toast_has_selected')}: ${pci},${earfcn}`, 'green')
        }
    }

    //锁基站
    const submitCellForm = async (e) => {
        e.preventDefault()
        if (cellLockBusy) {
            createToast(t('toast_cell_lock_busy', '基站锁定操作正在执行，请稍候…'))
            return null
        }
        if (!(await initRequestData())) {
            out()
            return null
        }
        const ratEl = e.target.querySelector('input[name="RAT"]:checked')
        const pciEl = e.target.querySelector('#PCI')
        const earfcnEl = e.target.querySelector('#EARFCN')

        if (!ratEl || !pciEl || !earfcnEl) return

        const form = {
            pci: pciEl.value.trim(),
            earfcn: earfcnEl.value.trim(),
            rat: ratEl.value.trim() == '12' ? "LTE" : "NR"
        }

        if (!form.pci || !form.earfcn) {
            createToast(t('toast_data_not_filling_done'), 'red')
            return
        }

        const isNr = form.rat === 'NR'
        const pciNum = Number(form.pci)
        const freqNum = Number(form.earfcn)
        if (!/^[0-9]{1,4}$/.test(form.pci) || !/^[0-9]{1,7}$/.test(form.earfcn) ||
            pciNum < 0 || pciNum > (isNr ? 1007 : 503) ||
            freqNum < (isNr ? 1 : 0) || freqNum > (isNr ? 3279165 : 262143)) {
            createToast(isNr ? t('toast_nr_cell_range', 'NR 频点范围 1–3279165，PCI 范围 0–1007') : t('toast_lte_cell_range', 'LTE 频点范围 0–262143，PCI 范围 0–503'), 'red')
            return
        }

        const lockBtn = document.querySelector('#lockCellBtn') || e.target.querySelector('button[type="submit"]')
        const unlockBtn = document.querySelector('#unlockCellBtn')
        cellLockBusy = true
        setBtnLoading(lockBtn, true, t('btn_locking_cell', '锁基站中…'))
        if (unlockBtn) unlockBtn.disabled = true

        try {
            createToast(t('toast_changing'))
            const res = await (await fetchWithTimeout("/api/lockCell", {
                method: "POST",
                body: JSON.stringify({
                    "slot": getKanoAtSlot(),
                    "rat": form.rat,
                    "action": "lock",
                    "freq": form.earfcn,
                    "pci": form.pci
                })
            }, LOCK_OP_TIMEOUT)).json()

            if (res?.success) {
                pciEl.value = ''
                earfcnEl.value = ''
                createToast(t('toast_set_cell_success'), 'green')
                await initCellInfo(true, true)
            } else {
                createToast(res?.error || t('toast_set_cell_failed'), 'red')
            }
        } catch (err) {
            createToast(err?.name === 'AbortError' ? t('toast_lock_cell_timeout', '锁基站超时，请稍后刷新状态') : t('toast_set_cell_failed'), 'red')
        } finally {
            cellLockBusy = false
            setBtnLoading(lockBtn, false)
            if (unlockBtn) unlockBtn.disabled = false
        }
    }

    let unlockAllCell = async () => {
        if (cellLockBusy) {
            createToast(t('toast_cell_lock_busy', '基站锁定操作正在执行，请稍候…'))
            return null
        }
        if (!(await initRequestData())) {
            out()
            return null
        }
        const lockBtn = document.querySelector('#lockCellBtn')
        const unlockBtn = document.querySelector('#unlockCellBtn')
        cellLockBusy = true
        setBtnLoading(unlockBtn, true, t('btn_unlocking_cell', '解锁基站中…'))
        if (lockBtn) lockBtn.disabled = true

        try {
            createToast(t('toast_changing'))
            const res = await (await fetchWithTimeout(`/api/unlockAllCell?slot=${getKanoAtSlot()}`, {
                method: "POST"
            }, LOCK_OP_TIMEOUT)).json()

            if (res?.success) {
                createToast(t('toast_unlock_cell_success'), 'green')
                await initCellInfo(true, true)
            } else {
                createToast(res?.error || t('toast_unlock_cell_failed'), 'red')
            }
        } catch (err) {
            createToast(err?.name === 'AbortError' ? t('toast_unlock_cell_timeout', '解锁基站超时，请稍后刷新状态') : t('toast_unlock_cell_failed'), 'red')
        } finally {
            cellLockBusy = false
            setBtnLoading(unlockBtn, false)
            if (lockBtn) lockBtn.disabled = false
        }
    }

    //字段显示隐藏
    document.querySelector("#DICTIONARY").onclick = (e) => {
        showModal('#dictionaryModal')
    }

    document.querySelector('#DIC_LIST')?.addEventListener('click', (e) => {
        let target = e.target
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (target.id == 'DIC_LIST') {
            return
        }
        let inputEl = null
        if ((target.tagName).toLowerCase() != 'input') {
            return
        } else {
            inputEl = target
        }
        let id = inputEl.getAttribute('data-name')
        //寻找这个id属于哪个dragList
        const list_id = inputEl.closest("ul").id
        let list_name = null
        if (list_id == "draggable_status") list_name = 'statusShowList'
        if (list_id == "draggable_props") list_name = 'propsShowList'
        if (list_id == "draggable_signal") list_name = 'signalShowList'

        if (list_name == null) return

        let index = showList[list_name].findIndex(i => i.name == id)
        if (index != -1) {
            showList[list_name][index].isShow = inputEl.checked
        }

        localStorage.setItem('showList', JSON.stringify(showList))
    }, false)

    let resetShowListBtnCount = 1
    let resetShowListTimer = null
    let resetShowList = (e) => {
        const target = e.target
        resetShowListTimer && clearTimeout(resetShowListTimer)
        if (resetShowListBtnCount == 1) target.innerHTML = t('btn_confirm_question')
        if (resetShowListBtnCount >= 2) {
            localStorage.removeItem('showList');
            localStorage.removeItem('statusShowListDOM');
            localStorage.removeItem('signalShowListDOM');
            localStorage.removeItem('propsShowListDOM');
            location.reload()
        }
        resetShowListBtnCount++
        resetShowListTimer = setTimeout(() => {
            resetShowListBtnCount = 1
            target.innerHTML = '重置(全选)'
        }, 3000);
    }

    const startRefresh = () => {
        StopStatusRenderTimer = requestInterval(() => handlerStatusRender(), REFRESH_TIME)
        QORSTimer = requestInterval(() => { QOSRDPCommand("AT+CGEQOSRDP=1") }, 10000)
    }
    const stopRefresh = () => {
        StopStatusRenderTimer && StopStatusRenderTimer()
        QORSTimer && QORSTimer()
    }

    //暂停开始刷新
    Array.from(document.querySelectorAll('.REFRESH_BTN'))?.forEach(el => {
        el.onclick = (e) => {
            if (e.target.innerHTML == t('start_refresh')) {
                Array.from(document.querySelectorAll('.REFRESH_BTN')).forEach(ee => {
                    ee.innerHTML = t('stop_refresh')
                })
                createToast(t('toast_start_refresh'), 'green')
                startRefresh()
            } else {
                Array.from(document.querySelectorAll('.REFRESH_BTN')).forEach(ee => {
                    ee.innerHTML = t('start_refresh')
                })
                createToast(t('toast_stop_refresh'), 'green')
                stopRefresh()
            }
        }
    })

    const updateBillingCycleOptions = () => {
        const form = document.querySelector('#DataManagementForm')
        if (!form) return
        const isCycle = form.querySelector('input[name="data_flow_check_daily_or_monthly"]:checked')?.value === 'billing_cycle'
        const dayInput = form.querySelector('input[name="data_flow_settlement_day"]')
        form.querySelector('#ufi_billing_cycle_options').style.display = isCycle ? '' : 'none'
        dayInput.disabled = !isCycle
        dayInput.required = isCycle
        const usage = form.querySelector('#ufi_billing_cycle_usage')
        usage.style.display = isCycle && usage.dataset.settlementDay === dayInput.value ? '' : 'none'
    }
    document.querySelector('#DataManagementForm')?.addEventListener('change', updateBillingCycleOptions)
    document.querySelector('#DataManagementForm input[name="data_flow_settlement_day"]')?.addEventListener('input', updateBillingCycleOptions)

    const dataManagementBtn = document.querySelector("#DataManagement")
    if (dataManagementBtn) dataManagementBtn.onclick = async () => {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            out()
            return
        }
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/get_data_limit`)).json()
            const form = document.querySelector('#DataManagementForm')
            if (!form) return
            const enabled = form.querySelector('input[name="data_flow_limit_enabled"]')
            const maxLimit = form.querySelector('input[name="data_flow_max_limit"]')
            const unit = form.querySelector('select[name="data_flow_max_limit_type"]')
            const notify = form.querySelector('input[name="data_limit_status_forward_enabled"]')
            const status = form.querySelector('#DataFlowLimitStatus')
            const bytes = Number(res.data_flow_max_limit || 0)
            if (enabled) enabled.checked = res.data_flow_limit_enabled === true || res.data_flow_limit_enabled === '1'
            if (notify) notify.checked = res.data_limit_status_forward_enabled === '1'
            if (status) {
                const reached = isDataFlowLimitReached(res.data_flow_limit_reached)
                status.textContent = reached ? "🔴" + t('data_flow_limit_reached') : "🟢" + t('data_flow_limit_not_reached')
                status.style.color = reached ? 'var(--red)' : ''
            }
            if (bytes <= 0) {
                maxLimit.value = '0'
                unit.value = '1'
            } else if (bytes % (1024 ** 4) === 0) {
                maxLimit.value = String(bytes / (1024 ** 4))
                unit.value = '1048576'
            } else if (bytes % (1024 ** 3) === 0) {
                maxLimit.value = String(bytes / (1024 ** 3))
                unit.value = '1024'
            } else {
                maxLimit.value = String((bytes / (1024 ** 2)).toFixed(3)).replace(/\.0+$/, '')
                unit.value = '1'
            }
            const flowType = ['daily', 'monthly', 'billing_cycle'].includes(res.data_flow_check_daily_or_monthly)
                ? res.data_flow_check_daily_or_monthly : 'monthly'
            const radio = form.querySelector(`input[name="data_flow_check_daily_or_monthly"][value="${flowType}"]`)
            if (radio) radio.checked = true
            const dayInput = form.querySelector('input[name="data_flow_settlement_day"]')
            dayInput.value = String(res.data_flow_settlement_day || 1)
            const usage = form.querySelector('#ufi_billing_cycle_usage')
            usage.dataset.settlementDay = dayInput.value
            usage.textContent = res.billing_cycle_start && res.billing_cycle_end
                ? `${res.billing_cycle_start} – ${res.billing_cycle_end} · ${t('billing_cycle_data')}：${res.billing_cycle_data != null ? formatBytes(Number(res.billing_cycle_data)) : 'N/A'}`
                : ''
            updateBillingCycleOptions()
            showModal('#DataManagementModal')
        } catch (e) {
            createToast(t('toast_get_data_usage_failed'), 'red')
        }
    }

    let handleDataManagementFormSubmit = async (e) => {
        e.preventDefault()
        try {
            const formData = new FormData(e.target)
            const flowType = ['daily', 'monthly', 'billing_cycle'].includes(formData.get('data_flow_check_daily_or_monthly'))
                ? formData.get('data_flow_check_daily_or_monthly') : 'monthly'
            const settlementDay = Number(formData.get('data_flow_settlement_day'))
            if (flowType === 'billing_cycle' && (!Number.isInteger(settlementDay) || settlementDay < 1 || settlementDay > 31)) {
                createToast(t('invalid_settlement_day'), 'red')
                return
            }
            const value = String(formData.get('data_flow_max_limit') || '').trim()
            const unit = Number(formData.get('data_flow_max_limit_type'))
            const limit = Number(value)
            const isEnabled = formData.has('data_flow_limit_enabled')
            const hasValidLimit = Number.isFinite(limit) && limit > 0 && [1, 1024, 1048576].includes(unit)
            if (isEnabled && !hasValidLimit) {
                createToast(t('data_flow_max_limit_must_greater_than_0'), 'red')
                return
            }
            // 关闭管理只解除限制，不应丢弃用户此前填写的额度；否则再次打开时会显示为 0 GB。
            const bytes = hasValidLimit ? limit * unit * (1024 ** 2) : -1
            if (hasValidLimit && (!Number.isSafeInteger(Math.floor(bytes)) || bytes > Number.MAX_SAFE_INTEGER)) {
                createToast(t('data_flow_max_limit_invalid'), 'red')
                return
            }
            createToast(t('changing'), 'blue')
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/set_data_limit`, {
                method: 'POST',
                headers: common_headers,
                body: JSON.stringify({
                    data_flow_limit_enabled: isEnabled ? '1' : '0',
                    data_flow_max_limit: String(Math.floor(bytes)),
                    data_flow_check_daily_or_monthly: flowType,
                    ...(flowType === 'billing_cycle' ? { data_flow_settlement_day: settlementDay } : {}),
                    data_limit_status_forward_enabled: formData.has('data_limit_status_forward_enabled') ? '1' : '0'
                })
            })).json()
            if (res.result !== 'success') throw new Error(res.error || t('toast_set_failed'))
            createToast(t('toast_set_success'), 'green')
            closeModal('#DataManagementModal')
        } catch (e) {
            createToast(e?.message || t('toast_set_failed'), 'red')
        }
    };


    // WIFI 热点管理：直接调用本应用的 hotspotctl 后端，不再依赖官方网页接口。
    let currentHotspotStatus = null
    let currentHotspotConfigSnapshot = null
    let currentHotspotCountry = 'auto'
    const hotspotSecurityNeedsPassword = (security) => !['open', 'owe-transition', 'owe'].includes(security)
    const hotspotChannels = {
        '2': Array.from({ length: 14 }, (_, index) => String(index + 1)),
        '5': ['32', '36', '40', '44', '48', '52', '56', '60', '64', '100', '104', '108', '112', '116', '120', '124', '128', '132', '136', '140', '144', '149', '153', '157', '161', '165', '169', '173', '177'],
        '6': Array.from({ length: 59 }, (_, index) => String(1 + index * 4))
    }

    const renderHotspotChannels = (band, selected = 'auto') => {
        const channel = document.querySelector('#HotspotChannel')
        if (!channel) return
        const options = ['auto', ...(hotspotChannels[band] || [])]
        channel.replaceChildren(...options.map((value) => {
            const option = document.createElement('option')
            option.value = value
            option.textContent = value === 'auto' ? t('hotspot_channel_auto') : value
            return option
        }))
        channel.value = options.includes(String(selected)) ? String(selected) : 'auto'
    }

    const buildHotspotConfigPayload = (form) => {
        const timeoutSeconds = Number(form.querySelector('[name="hotspot_timeout"]').value || 0) * 60
        const payload = {
            ssid: form.querySelector('[name="hotspot_ssid"]').value,
            security: form.querySelector('[name="hotspot_security"]').value,
            band: form.querySelector('[name="hotspot_band"]').value,
            channel: form.querySelector('[name="hotspot_channel"]').value,
            max_bandwidth: form.querySelector('[name="hotspot_max_bandwidth"]').value,
            hidden: form.querySelector('[name="hotspot_hidden"]').checked,
            max_clients: Number(form.querySelector('[name="hotspot_max_clients"]').value),
            auto_shutdown: form.querySelector('[name="hotspot_auto_shutdown"]').checked,
            mac_randomization: form.querySelector('[name="hotspot_mac_randomization"]').value,
            bssid: form.querySelector('[name="hotspot_bssid"]').value.trim() || 'auto',
            wifi6: form.querySelector('[name="hotspot_wifi6"]').checked
        }
        if (timeoutSeconds > 0) payload.timeout_seconds = timeoutSeconds
        return payload
    }

    const hotspotConfigSignature = (payload, passphrase) => JSON.stringify({ ...payload, passphrase: hotspotSecurityNeedsPassword(payload.security) ? passphrase : '' })

    const setHotspotPasswordVisibility = () => {
        const password = document.querySelector('#HotspotPassword')
        const show = document.querySelector('#HotspotShowPassword')
        if (password && show) password.type = show.checked ? 'text' : 'password'
    }

    const updateHotspotPasswordRow = () => {
        const security = document.querySelector('#HotspotSecurity')?.value
        const row = document.querySelector('#HotspotPasswordRow')
        const password = document.querySelector('#HotspotPassword')
        const required = hotspotSecurityNeedsPassword(security)
        if (row) row.style.display = required ? '' : 'none'
        if (password) {
            password.required = required
            if (!required) password.value = ''
        }
    }

    const setHotspotStateText = (state = 'unknown') => {
        const stateText = document.querySelector('#HotspotStateText')
        const toggle = document.querySelector('#HotspotToggleBtn')
        const enabled = state === 'enabled'
        if (stateText) {
            const disabled = state === 'disabled'
            const label = enabled ? t('hotspot_state_enabled') : disabled ? t('hotspot_state_disabled') : state
            stateText.textContent = `${enabled ? '🟢' : disabled ? '🔴' : '⚪'}${label}`
            stateText.style.color = disabled ? 'var(--red)' : ''
        }
        if (toggle) {
            toggle.textContent = enabled ? t('hotspot_disable') : t('hotspot_enable')
            toggle.style.backgroundColor = enabled ? 'var(--dark-btn-color-active)' : ''
            toggle.dataset.enabled = String(enabled)
        }
    }

    // runtime_* 是热点实际运行后的协商结果，不是网页中保存的配置值。
    const setHotspotRuntimeText = (status = {}) => {
        const runtimeText = document.querySelector('#HotspotRuntimeText')
        if (!runtimeText) return
        const frequencyMhz = Number(status.runtime_frequency_mhz || 0)
        const band = frequencyMhz >= 2400 && frequencyMhz < 2500 ? '2.4 GHz'
            : frequencyMhz >= 4900 && frequencyMhz < 5925 ? '5 GHz'
                : frequencyMhz >= 5925 && frequencyMhz < 7125 ? '6 GHz'
                    : frequencyMhz >= 57000 && frequencyMhz < 71000 ? '60 GHz' : ''
        const country = String(status.country || '').trim().toUpperCase()
        const channel = String(status.runtime_channel || '').trim()
        const bandwidth = String(status.runtime_bandwidth || '').trim()
        const details = [country, band, channel && `${channel}CH`, bandwidth].filter(Boolean)
        runtimeText.textContent = `${t('hotspot_runtime_status')}${details.length ? details.join(' · ') : '--'}`
    }

    const setHotspotBootAutoStartButton = (enabled) => {
        const button = document.querySelector('#HotspotBootAutoStartBtn')
        if (!button) return
        button.dataset.enabled = String(enabled)
        button.textContent = `${t('hotspot_boot_autostart')}`
        button.style.backgroundColor = enabled ? 'var(--dark-btn-color-active)' : ''
    }

    const setHotspotBootDelaySeconds = (seconds) => {
        const input = document.querySelector('#HotspotBootDelaySeconds')
        if (!input) return
        const value = Number(seconds)
        input.value = Number.isInteger(value) && value >= 0 && value <= 300 ? String(value) : '0'
    }

    const applyHotspotCapabilities = (capabilities = {}) => {
        const band = document.querySelector('#HotspotBand')
        if (!band) return
        const support = { '2': capabilities.band_2g, '5': capabilities.band_5g, '6': capabilities.band_6g }
        for (const option of band.options) {
            if (Object.prototype.hasOwnProperty.call(support, option.value)) option.disabled = support[option.value] === false
        }
        if (band.selectedOptions[0]?.disabled) band.value = capabilities.band_2g === false && capabilities.band_5g ? '5' : '2'
    }

    //WIFI管理逻辑
    const setWIFIManagementFormLoading = (form, loading) => {
        const loadingEl = form?.querySelector('#HotspotLoading')
        const contentEl = form?.querySelector('#HotspotFormContent')
        const actionsEl = form?.querySelector('#HotspotFormActions')
        if (!form) return
        form.setAttribute('aria-busy', String(loading))
        if (loadingEl) loadingEl.style.display = loading ? 'flex' : 'none'
        if (contentEl) contentEl.style.display = loading ? 'none' : 'block'
        if (actionsEl) actionsEl.style.display = loading ? 'none' : 'block'
    }

    let initWIFIManagementForm = async () => {
        const form = document.querySelector('#WIFIManagementForm')
        if (!form || !(await initRequestData())) return null
        const stateText = document.querySelector('#HotspotStateText')
        setWIFIManagementFormLoading(form, true)
        stateText && (stateText.textContent = t('hotspot_state_loading'))
        setHotspotRuntimeText()
        try {
            const res = await apiJson(`${KANO_baseURL}/hotspot`, {}, 15000)
            if (res.result !== 'success') throw new Error(res.error || t('toast_get_data_failed_check_network_pwd'))
            const status = res.status || {}
            currentHotspotStatus = status
            setHotspotStateText(status.state)
            setHotspotRuntimeText(status)
            setHotspotBootAutoStartButton(status.boot_autostart === true || status.boot_autostart === '1')
            setHotspotBootDelaySeconds(status.boot_autostart_delay_seconds)
            applyHotspotCapabilities(res.capabilities)
            const setValue = (name, value) => {
                const el = form.querySelector(`[name="${name}"]`)
                if (el && value !== undefined && value !== null) el.value = String(value)
            }
            setValue('hotspot_ssid', status.ssid)
            setValue('hotspot_security', status.security || 'wpa2')
            setValue('hotspot_password', status.passphrase || '')
            setValue('hotspot_country', status.country || 'auto')
            setValue('hotspot_max_clients', Number(status.max_clients) > 0 ? status.max_clients : 10)
            setValue('hotspot_timeout', Math.round(Number(status.shutdown_timeout_ms || 0) / 60000))
            setValue('hotspot_mac_randomization', ({ '0': 'none', '1': 'persistent', '2': 'non-persistent' })[String(status.mac_randomization)] || 'none')
            setValue('hotspot_bssid', !status.bssid || String(status.bssid).toLowerCase() === 'null' ? 'auto' : status.bssid)
            const bandsRaw = String(status.bands || '')
            const bandValue = bandsRaw.match(/\d+/)?.[0]
            if (bandsRaw.includes('1') && bandsRaw.includes('2')) setValue('hotspot_band', 'bridged')
            else if (bandValue) setValue('hotspot_band', ({ '1': '2', '2': '5', '4': '6' })[bandValue] || 'any')
            const channelValue = String(status.channels || '').match(/(?:^|[=,: ])(\d+)(?:$|[\],} ])/)
            renderHotspotChannels(form.querySelector('[name="hotspot_band"]').value, channelValue?.[1] && channelValue[1] !== '0' ? channelValue[1] : 'auto')
            const maxBandwidth = String(status.max_bandwidth || 'auto')
            const maxBandwidthEl = form.querySelector('[name="hotspot_max_bandwidth"]')
            if (maxBandwidthEl) maxBandwidthEl.value = maxBandwidthEl.querySelector(`option[value="${maxBandwidth}"]`) ? maxBandwidth : 'auto'
            form.querySelector('[name="hotspot_hidden"]').checked = Boolean(status.hidden)
            form.querySelector('[name="hotspot_auto_shutdown"]').checked = Boolean(status.auto_shutdown)
            form.querySelector('[name="hotspot_wifi6"]').checked = Boolean(status.wifi6)
            updateHotspotPasswordRow()
            currentHotspotCountry = String(status.country || 'auto').toLowerCase()
            currentHotspotConfigSnapshot = hotspotConfigSignature(
                buildHotspotConfigPayload(form),
                form.querySelector('[name="hotspot_password"]').value
            )
        } catch (e) {
            console.error('load hotspot:', e)
            stateText && (stateText.textContent = t('hotspot_load_failed'))
            setHotspotRuntimeText()
            createToast(e?.message || t('hotspot_load_failed'), 'red')
        } finally {
            setWIFIManagementFormLoading(form, false)
        }
    }

    const wifiManagementBtn = document.querySelector("#WIFIManagement")
    if (wifiManagementBtn) wifiManagementBtn.onclick = async () => {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        }
        showModal("#WIFIManagementModal")
        await initWIFIManagementForm()
    }

    const hotspotRefreshBtn = document.querySelector('#HotspotRefreshBtn')
    if (hotspotRefreshBtn) hotspotRefreshBtn.onclick = async () => {
        if (hotspotRefreshBtn.disabled) return
        hotspotRefreshBtn.disabled = true
        createToast(t('hotspot_refreshing'))
        try {
            await initWIFIManagementForm()
        } finally {
            hotspotRefreshBtn.disabled = false
        }
    }

    const hotspotBootAutoStartBtn = document.querySelector('#HotspotBootAutoStartBtn')
    if (hotspotBootAutoStartBtn) hotspotBootAutoStartBtn.onclick = async () => {
        if (!(await initRequestData())) {
            return createToast(t('toast_please_login'), 'red')
        }
        const enabled = hotspotBootAutoStartBtn.dataset.enabled !== 'true'
        hotspotBootAutoStartBtn.disabled = true
        createToast(t('toast_changing'), 'pink')
        try {
            const result = await apiJson(`${KANO_baseURL}/hotspot/boot-autostart`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled })
            }, 15000)
            if (result.result !== 'success') throw new Error(result.error || t('toast_oprate_failed'))
            setHotspotBootAutoStartButton(enabled)
            createToast(t('toast_oprate_success'), 'green')
        } catch (error) {
            createToast(error?.message || t('toast_oprate_failed'), 'red')
        } finally {
            hotspotBootAutoStartBtn.disabled = false
        }
    }

    const hotspotBootDelaySaveBtn = document.querySelector('#HotspotBootDelaySaveBtn')
    if (hotspotBootDelaySaveBtn) hotspotBootDelaySaveBtn.onclick = async () => {
        if (!(await initRequestData())) return createToast(t('toast_please_login'), 'red')
        const input = document.querySelector('#HotspotBootDelaySeconds')
        const seconds = Number(input?.value)
        if (!Number.isInteger(seconds) || seconds < 0 || seconds > 300) {
            return createToast(t('hotspot_boot_delay_invalid'), 'red')
        }
        hotspotBootDelaySaveBtn.disabled = true
        createToast(t('toast_changing'), 'pink')
        try {
            const result = await apiJson(`${KANO_baseURL}/hotspot/boot-autostart-delay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ delay_seconds: seconds })
            }, 15000)
            if (result.result !== 'success') throw new Error(result.error || t('toast_save_failed'))
            setHotspotBootDelaySeconds(result.delay_seconds)
            createToast(t('hotspot_boot_delay_saved'), 'green')
        } catch (error) {
            createToast(error?.message || t('toast_save_failed'), 'red')
        } finally {
            hotspotBootDelaySaveBtn.disabled = false
        }
    }

    let handleWIFIManagementFormSubmit = async (e) => {
        e.preventDefault()
        if (!(await initRequestData())) return createToast(t('toast_please_login'), 'red')
        try {
            const form = e.target
            const payload = buildHotspotConfigPayload(form)
            const security = payload.security
            const passphrase = form.querySelector('[name="hotspot_password"]').value
            const country = form.querySelector('[name="hotspot_country"]').value.trim() || 'auto'
            if (hotspotSecurityNeedsPassword(security)) payload.passphrase = passphrase
            if (!Number.isInteger(payload.max_clients) || payload.max_clients < 1) throw new Error(t('hotspot_invalid_form'))
            if (payload.auto_shutdown && !payload.timeout_seconds) throw new Error(t('hotspot_timeout_required'))
            const configChanged = hotspotConfigSignature(payload, passphrase) !== currentHotspotConfigSnapshot
            const countryChanged = country.toLowerCase() !== currentHotspotCountry
            if (!configChanged && !countryChanged) return createToast(t('hotspot_no_changes'), 'green')
            // 任何实际配置变化都由热点服务重启后生效；仅在配置完全相同时不重启。
            payload.restart = configChanged || countryChanged
            if (countryChanged) payload.country = country
            createToast(t('toast_changing'), 'pink')
            const result = await apiJson(`${KANO_baseURL}/hotspot/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }, payload.restart ? 40000 : 20000)
            if (result.result !== 'success') throw new Error(result.error || t('toast_save_failed'))
            if (payload.restart) {
                createToast(t('toast_op_success_reconnect_wifi'), 'green', 8000)
                closeModal('#WIFIManagementModal')
                return
            }
            createToast(t('toast_save_success'), 'green')
            await initWIFIManagementForm()
        } catch (e) {
            createToast(e?.message || t('toast_save_failed'), 'red')
        }
    }

    document.querySelector('#HotspotSecurity')?.addEventListener('change', updateHotspotPasswordRow)
    document.querySelector('#HotspotBand')?.addEventListener('change', (e) => renderHotspotChannels(e.target.value))
    document.querySelector('[name="hotspot_max_bandwidth"]')?.addEventListener('change', (e) => {
        // 受限 ACS 下自动频宽只能搭配自动信道，避免热点配置无法应用。
        if (e.target.value === 'auto') {
            const channel = document.querySelector('#HotspotChannel')
            if (channel) channel.value = 'auto'
        }
    })
    document.querySelector('#HotspotChannel')?.addEventListener('change', (e) => {
        // 选择固定信道后，不能继续使用受限 ACS 的自动频宽。
        if (e.target.value !== 'auto') {
            const maxBandwidth = document.querySelector('[name="hotspot_max_bandwidth"]')
            if (maxBandwidth) maxBandwidth.value = '80'
        }
    })
    document.querySelector('#HotspotShowPassword')?.addEventListener('change', setHotspotPasswordVisibility)
    document.querySelector('#HotspotToggleBtn')?.addEventListener('click', async (e) => {
        if (!(await initRequestData())) return createToast(t('toast_please_login'), 'red')
        const button = e.currentTarget
        const enabled = button.dataset.enabled !== 'true'
        button.disabled = true
        createToast(t('toast_changing'), 'pink')
        try {
            const result = await apiJson(`${KANO_baseURL}/hotspot/state`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) }, 25000)
            if (result.result !== 'success') throw new Error(result.error || t('toast_oprate_failed'))
            setHotspotStateText(result.status?.state)
            createToast(t('toast_oprate_success'), 'green')
        } catch (error) {
            createToast(error?.message || t('toast_oprate_failed'), 'red')
        } finally {
            button.disabled = false
        }
    })

    document.querySelector('#TOKEN').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            onTokenConfirm()
        }
    });

    // title
    const loadTitle = async () => {
        try {
            const { app_ver, model, nickname } = await (await fetch(`${KANO_baseURL}/version_info`, { headers: common_headers })).json()
            if (model == nickname) {
                MODEL.innerHTML = `${model}`
                document.querySelector('#TITLE').innerHTML = `[${model}]UFI-TOOLS v${app_ver}`

            } else {
                MODEL.innerHTML = `${model} (${nickname})`
                document.querySelector('#TITLE').innerHTML = `[${nickname}]UFI-TOOLS v${app_ver}`
            }
            document.querySelector('#MAIN_TITLE').innerHTML = `UFI-TOOLS <span style="font-size:.8rem">v${app_ver}</span>`
        } catch {/*没有，不处理*/ }
    }
    loadTitle()

    //设置背景图片
    const initBGBtn = async () => {
        const btn = document.querySelector('#BG_SETTING')
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = ''
        btn.onclick = () => {
            showModal('#bgSettingModal')
            initBG()
        }
    }
    initBGBtn()

    //设置主题背景
    let handleSubmitBg = async (showSuccessToast = true) => {
        const imgUrl = document.querySelector('#BG_INPUT')?.value
        const bg_checked = document.querySelector('#isCheckedBG')?.checked
        const BG = document.querySelector('#BG')
        const BG_OVERLAY = document.querySelector('#BG_OVERLAY')
        const isCloudSync = document.querySelector("#isCloudSync")

        localStorage.setItem("isCloudSync", isCloudSync.checked)

        if (!BG || bg_checked == undefined || !BG_OVERLAY) return
        if (!bg_checked) {
            BG.style.backgroundImage = 'unset'
            localStorage.removeItem('backgroundUrl')
        } else {
            imgUrl.trim() && (BG.style.backgroundImage = `url(${imgUrl})`)
            imgUrl.trim() && localStorage.setItem('backgroundUrl', imgUrl)
        }
        //发请求同步数据
        if (isCloudSync.checked) {
            try {
                const { result, error } = await (await fetch(`${KANO_baseURL}/set_theme`, {
                    method: 'POST',
                    headers: common_headers,
                    body: JSON.stringify({
                        "backgroundEnabled": bg_checked,
                        "backgroundUrl": localStorage.getItem("backgroundUrl") || '',
                        "textColor": localStorage.getItem("textColor"),
                        "textColorPer": localStorage.getItem("textColorPer"),
                        "themeColor": localStorage.getItem("themeColor"),
                        "colorPer": localStorage.getItem("colorPer"),
                        "saturationPer": localStorage.getItem("saturationPer"),
                        "brightPer": localStorage.getItem("brightPer"),
                        "opacityPer": localStorage.getItem("opacityPer"),
                        "blurSwitch": localStorage.getItem("blurSwitch"),
                        "overlaySwitch": localStorage.getItem("overlaySwitch")
                    })
                })).json()

                if (result == "success") {
                    showSuccessToast && createToast(t('toast_save_success_sync'), 'green')
                    document.querySelector('#fileUploader').value = ''
                    closeModal('#bgSettingModal')
                }
                else throw error || ''
            }
            catch (e) {
                createToast(t('toast_sync_failed'), 'red')
            }
        } else {
            document.querySelector('#fileUploader').value = ''
            closeModal('#bgSettingModal')
            createToast(t('toast_save_success_local'), 'green')
        }
    }

    //手动同步主题
    const syncTheme = () => {
        initTheme(true); initBG()
        createToast(t('toast_sync_success'), 'green')
    }

    //初始化背景图片
    const initBG = async () => {
        const BG = document.querySelector('#BG')
        const imgUrl = localStorage.getItem('backgroundUrl')
        const isCheckedBG = document.querySelector('#isCheckedBG')
        const BG_INPUT = document.querySelector('#BG_INPUT')

        if (!BG || !isCheckedBG || !BG_INPUT) return
        isCheckedBG.checked = imgUrl ? true : false
        if (imgUrl?.length < 9999) {
            BG_INPUT.value = imgUrl
        }
        if (!imgUrl) {
            const BG_OVERLAY = document.querySelector('#BG_OVERLAY')
            // BG_OVERLAY && (BG_OVERLAY.style.background = 'transparent')
            return
        }

        BG.style.backgroundImage = `url(${imgUrl})`
    }
    initBG()


    let rebootBtnCount = 1
    let rebootTimer = null
    let rebootDevice = async (e) => {
        let target = e.target
        if (!(await initRequestData())) {
            out()
            target.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        target.style.backgroundColor = ''
        rebootTimer && clearTimeout(rebootTimer)
        if (rebootBtnCount == 1) target.innerHTML = t('reboot_confirm')
        if (rebootBtnCount == 2) target.innerHTML = t('reboot_confirm_confirm')
        if (rebootBtnCount >= 3) {
            target.innerHTML = t('rebooting')
            try {
                await runShellWithUser("sleep 2 && reboot")
                createToast(t('toast_rebot_success'), 'green')
            } catch {
                createToast(t('toast_reboot_failed'), 'red')
            }
        }
        rebootBtnCount++
        rebootTimer = setTimeout(() => {
            rebootBtnCount = 1
            target.innerHTML = t("reboot")
        }, 3000);
    }

    rebootDeviceBtnInit = async () => {
        let target = document.querySelector('#REBOOT')
        if (!(await initRequestData())) {
            target.onclick = () => createToast(t('toast_please_login'), 'red')
            target.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        target.style.backgroundColor = ''
        target.onclick = rebootDevice
    }
    rebootDeviceBtnInit()

    //重置主题
    let resetThemeBtnTimer = 1
    let isConfirmResetTheme = false
    const resetTheme = async (e) => {
        e.target.innerHTML = t('reset_theme_confirm')
        resetThemeBtnTimer && clearTimeout(resetThemeBtnTimer)
        resetThemeBtnTimer = setTimeout(() => {
            isConfirmResetTheme = false
            e.target.disabled = false
            e.target.innerHTML = t('reset_theme_btn')
        }, 2000)
        if (!isConfirmResetTheme) {
            isConfirmResetTheme = true
            return
        }
        const isSync = localStorage.getItem("isCloudSync", isCloudSync.checked)
        if (isSync == true || isSync == "true") {
            try {
                const { result, error } = await (await fetch(`${KANO_baseURL}/set_theme`, {
                    method: 'POST',
                    headers: common_headers,
                    body: JSON.stringify({})
                })).json()

                if (result == "success") {
                    localStorage.removeItem('themeColor')
                    localStorage.removeItem('textColorPer')
                    localStorage.removeItem('textColor')
                    localStorage.removeItem('saturationPer')
                    localStorage.removeItem('opacityPer')
                    localStorage.removeItem('colorPer')
                    localStorage.removeItem('brightPer')

                    createToast(t('toast_reset_success'), 'green')
                    document.querySelector('#fileUploader').value = ''
                    setTimeout(() => {
                        initBG().then(() => {
                            handleSubmitBg(false)
                        })
                    }, 100);
                }
                else throw error || ''
            }
            catch (e) {
                createToast(t('toast_reset_failed'), 'red')
            }
        } else {
            createToast(t('toast_must_enable_sync_to_reset'), 'red')
        }
        initTheme && initTheme()
        e.target.innerHTML = t('reset_theme_btn')
        e.target.disabled = true
    }

    // 关机指令
    let shutDownBtnCount = 1
    let shutDownBtnTimer = null
    let initShutdownBtn = async () => {
        const btn = document.querySelector('#SHUTDOWN')
        if (!btn) return
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }

        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            if (!(await initRequestData())) {
                btn.onclick = () => createToast(t('toast_please_login'), 'red')
                btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                return null
            }
            shutDownBtnCount++
            btn.innerHTML = t('confirm_shutdown')
            shutDownBtnTimer && clearTimeout(shutDownBtnTimer)
            shutDownBtnTimer = setTimeout(() => {
                shutDownBtnCount = 0
                btn.innerHTML = t('shutdown')
            }, 3000)
            if (shutDownBtnCount < 3) {
                return
            } else {
                btn.innerHTML = t("shutting_down")
            }
            try {
                try {
                    await runShellWithUser("sleep 2 && (poweroff || reboot -p)")
                    createToast(t('toast_shutdown_success'), 'green')
                } catch {
                    createToast(t('toast_shutdown_failed'), 'red')
                }
            } catch {
                createToast(t('toast_login_failed_check_network_and_pwd'), 'red')
            }
        }
    }
    initShutdownBtn()

    // 启用TTYD（如果有）
    let initTTYD = async () => {
        const TTYD = document.querySelector('#TTYD')
        if (!TTYD) return
        const list = TTYD.querySelector('.deviceList')
        if (!list) return
        //fetch TTYD地址，如有，则显示
        try {
            const port = localStorage.getItem('ttyd_port')
            if (!port) return
            const TTYD_INPUT = document.querySelector('#TTYD_INPUT')
            TTYD_INPUT && (TTYD_INPUT.value = port)
            const res = await (await fetch(`${KANO_baseURL}/hasTTYD?port=${port}`, {
                method: "get",
                headers: common_headers
            })).json()
            if (res.code !== '200') {
                TTYD.style.display = 'none'
                list.innerHTML = ``
                return
            }
            console.log('TTYD found')
            TTYD.style.display = ''
            setTimeout(() => {
                const title = TTYD.querySelector('.title strong')
                title && (title.innerHTML = "TTYD")
                list.innerHTML = `
        <li style = "padding:10px">
                    <iframe src="http://${res.ip}" style="border:none;padding:0;margin:0;width:100%;height:400px;border-radius: 10px;overflow: hidden;opacity: .6;"></iframe>
        </li > `
            }, 600);
        } catch {
            // console.log();
        }
    }
    initTTYD()

    let click_count_ttyd = 1
    let ttyd_timer = null
    let enableTTYD = () => {
        click_count_ttyd++
        if (click_count_ttyd >= 4) {
            // 启用ttyd弹窗
            initResServer()
            showModal('#TTYDModal')
            ttyd_timer && clearTimeout(ttyd_timer)
            click_count_ttyd = 1
        }
        ttyd_timer && clearTimeout(ttyd_timer)
        ttyd_timer = setTimeout(() => {
            click_count_ttyd = 1
        }, 1999)
    }

    let handleTTYDFormSubmit = (e) => {
        e.preventDefault()
        const form = e.target
        const formData = new FormData(form);
        const ttyd_port = formData.get('ttyd_port')
        if (!ttyd_port || ttyd_port.trim() == '') return createToast(t('toast_please_input_port'), 'red')
        let ttydNumber = Number(ttyd_port.trim())
        if (isNaN(ttydNumber) || ttydNumber <= 0 || ttydNumber > 65535) return createToast(t('toast_please_input_port_correct'), 'red')
        // 保存ttyd port
        localStorage.setItem('ttyd_port', ttyd_port)
        createToast(t('toast_save_success'), 'green')
        initTTYD()
    }

    let changeResServer = async (e) => {
        e.preventDefault()
        const RES_SERVER_INPUT = document.querySelector('#RES_SERVER_INPUT')
        if (!RES_SERVER_INPUT) return
        const url = RES_SERVER_INPUT.value.trim()
        if (!url || url.length == 0) return createToast("Please input res server!", 'red')
        const res = await (await fetchWithTimeout(`${KANO_baseURL}/set_res_server`, {
            method: 'POST',
            headers: common_headers,
            body: JSON.stringify({ res_server: url })
        }, 5000)).json()
        if (res.result != "success") {
            return createToast(t('toast_save_failed'), 'red')
        }
        createToast(t('toast_save_success'), 'green')
        closeModal('#resServerModal')
    }

    let initResServer = async () => {
        const RES_SERVER_INPUT = document.querySelector('#RES_SERVER_INPUT')
        if (!RES_SERVER_INPUT) return
        try {
            const { res_server } = await (await fetchWithTimeout(`${KANO_baseURL}/get_res_server`, {
                method: 'GET',
                headers: common_headers
            })).json()
            RES_SERVER_INPUT.value = res_server || ''
        } catch {
            // no handle
        }
    }

    function parseCGEQOSRDP(input) {
        const match = input.match(/\+CGEQOSRDP:\s*(.+?)\s*OK/);
        if (!match) {
            return input
        }

        const parts = match[1].split(',').map(Number);
        if (parts.length < 8) {
            return input
        }
        return `QCI：${parts[1]} ⬇️ ${+parts[6] / 1000}Mbps ⬆️ ${+parts[7] / 1000}Mbps`
    }


    const executeATCommand = async (command, slot = null) => {
        let at_slot_value = document.querySelector("#AT_SLOT")?.value
        if (slot == null || slot == undefined) {
            if (isNaN(Number(at_slot_value?.trim())) || at_slot_value == undefined || at_slot_value == null) {
                slot = getKanoAtSlot()
            } else {
                slot = at_slot_value.trim()
            }
        }
        try {
            const command_enc = encodeURIComponent(command)
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/AT?command=${command_enc}&slot=${slot}`, { headers: common_headers }, 20000)).json()
            return res
        } catch (e) {
            return null
        }
    }

    async function QOSRDPCommand(cmd) {
        if (!cmd) return QORS_MESSAGE = null
        let res = await executeATCommand(cmd, getKanoAtSlot())
        if (res && res.result) return QORS_MESSAGE = parseCGEQOSRDP(res.result)
        return QORS_MESSAGE = null
    }
    QOSRDPCommand("AT+CGEQOSRDP=1")
    let QORSTimer = requestInterval(() => { QOSRDPCommand("AT+CGEQOSRDP=1") }, 10000)

    const initHighRailBtn = async (silent = true) => {
        const highRailModeBtn = document.querySelector('#highRailModeBtn')
        if (highRailModeBtn) {
            try {
                const params = "AT+SP5GCMDS=\"get nr synch_param\",44"
                const res = await executeATCommand(params);
                highRailModeBtn.dataset.enabled = '0'
                highRailModeBtn.style.backgroundColor = ''
                if (res) {
                    if (res.error) {
                        if (!silent && typeof AT_RESULT !== 'undefined' && AT_RESULT) {
                            AT_RESULT.innerHTML = `<p style="overflow: hidden;">${res.error}</p>`;
                            createToast(t('toast_exe_failed'), 'red');
                        }
                        return false
                    }
                    if (res.result && res.result.includes('synch_param,44,1')) {
                        highRailModeBtn.dataset.enabled = '1'
                        highRailModeBtn.style.backgroundColor = 'var(--dark-btn-color-active)'
                    }
                }
            } catch {
                highRailModeBtn.dataset.enabled = '0'
            }
        }
    }

    let initATBtn = async () => {
        const el = document.querySelector('#AT')
        if (!(await initRequestData()) || !el) {
            el.onclick = () => createToast(t('please_login'), 'red')
            el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        el.style.backgroundColor = ''
        el.onclick = () => {
            const atSlotEl = document.querySelector('#AT_SLOT')
            if (atSlotEl) atSlotEl.value = String(getKanoAtSlot())
            initHighRailBtn(true)
            showModal('#ATModal')
        }
    }
    initATBtn()


    const handleATFormSubmit = async () => {
        const AT_value = document.querySelector('#AT_INPUT')?.value;
        if (!AT_value || AT_value.trim() === '') {
            return createToast(t('toast_please_input_AT'), 'red');
        }

        const AT_RESULT = document.querySelector('#AT_RESULT');
        AT_RESULT.innerHTML = t('toast_running_please_wait')

        try {
            const res = await executeATCommand(AT_value.trim());

            if (res) {
                if (res.error) {
                    AT_RESULT.innerHTML = `<p style="overflow: hidden;">${res.error}</p>`;
                    createToast(t('toast_exe_failed'), 'red');
                    return;
                }
                //清空imei缓存
                resetDiagImeiCache()
                AT_RESULT.innerHTML = `<p onclick="copyText(event)"  style="overflow: hidden;">${parseCGEQOSRDP(res.result)}</p>`;
                createToast(t('toast_exe_success'), 'green');
            } else {
                createToast(t('toast_exe_failed'), 'red');
            }

        } catch (err) {
            const error = err?.error || t('toast_unknow_err');
            AT_RESULT.innerHTML = `<p style="overflow: hidden;">${error}</p>`;
            createToast(t('toast_exe_failed'), 'red');
        }
    };

    const handleQosAT = async () => {
        const AT_RESULT = document.querySelector('#AT_RESULT');
        AT_RESULT.innerHTML = t('toast_running_please_wait');

        try {
            const res = await executeATCommand('AT+CGEQOSRDP=1');

            if (res) {
                if (res.error) {
                    AT_RESULT.innerHTML = `<p style="overflow: hidden;">${res.error}</p>`;
                    createToast(t('toast_exe_failed'), 'red');
                    return;
                }

                AT_RESULT.innerHTML = `<p onclick="copyText(event)"  style="overflow: hidden;">${parseCGEQOSRDP(res.result)}</p>`;
                createToast(t('toast_exe_success'), 'green');
            } else {
                createToast(t('toast_exe_failed'), 'red');
            }

        } catch (err) {
            const error = err?.error || t('toast_unknow_err');
            AT_RESULT.innerHTML = `<p style="overflow: hidden;">${error}</p>`;
            createToast(t('toast_exe_failed'), 'red');
        }
    };

    const handleAT = async (params, silent = false) => {
        if (!params) return
        // 执行AT
        const AT_RESULT = document.querySelector('#AT_RESULT')
        AT_RESULT.innerHTML = t('toast_running_please_wait')
        try {
            const res = await executeATCommand(params);
            if (res) {
                if (res.error) {
                    AT_RESULT.innerHTML = `<p style="overflow: hidden;">${res.error}</p>`;
                    !silent && createToast(t('toast_exe_failed'), 'red');
                    return false
                }

                AT_RESULT.innerHTML = `<p onclick="copyText(event)"  style="overflow: hidden;">${res.result}</p>`;
                !silent && createToast(t('toast_exe_success'), 'green');
                //只要执行AT了，就默认清空一次imei展示缓存
                resetDiagImeiCache()
                return true
            } else {
                !silent && createToast(t('toast_exe_failed'), 'red');
                return false
            }
        } catch (err) {
            const error = err?.error || t('toast_unknow_err');
            AT_RESULT.innerHTML = `<p style="overflow: hidden;">${error}</p>`;
            !silent && createToast(t('toast_exe_failed'), 'red');
            return false
        }
    }

    //执行时禁用按钮
    const disableButtonWhenExecuteFunc = async (e, func) => {
        const target = e.currentTarget
        target.setAttribute("disabled", "true");
        target.style.opacity = '.5'
        try {
            if (func) {
                await func()
            }
        } finally {
            target.removeAttribute("disabled");
            target.style.opacity = ''
        }
    }

    const socatAlive = async () => {
        let res = await checkAdvancedFunc()
        const socat_status = document.querySelectorAll('.socat_status')
        if (socat_status) {
            socat_status.forEach(item => {
                item.innerHTML = res ? `${t('advanced')}：🟢 ${t('advanced_tools_on')}` : `${t('advanced')}：🔴 ${t('advanced_tools_off')}`
            })
        }
    }
    socatAlive()

    let socatTimerFn = null

    //初始化高级功能按钮
    let initAdvanceTools = async () => {
        const el = document.querySelector('#ADVANCE')
        if (!(await initRequestData()) || !el) {
            el.onclick = () => createToast(t('toast_please_login'), 'red')
            el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        el.style.backgroundColor = ''
        el.onclick = () => {
            showModal('#advanceModal')
            initOnlyRndisMode()
            //循环检测是否开启socat
            socatAlive()
            socatTimerFn && socatTimerFn()
            socatTimerFn = requestInterval(() => socatAlive(), 1000)
        }
    }
    initAdvanceTools()

    const closeAdvanceToolsModal = () => {
        socatTimerFn && socatTimerFn()
        closeModal('#advanceModal')
    }

    //更改口令
    initChangeTokenData = async () => {
        const el = document.querySelector("#CHANGETOKEN")
        if (!(await initRequestData()) || !el) {
            el.onclick = () => createToast(t('toast_please_login'), 'red')
            el.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        el.style.backgroundColor = ''
        el.onclick = async () => {
            showModal('#changeTokenModal')
        }
    }
    initChangeTokenData()

    //更改口令
    const handleChangeToken = async (e) => {
        e.preventDefault()
        const form = e.target
        const formData = new FormData(form);
        const newToken = formData.get('newToken')
        const confirmToken = formData.get('confirmToken')
        const exp = /^(?=.*[a-zA-Z])(?=.*\d).{8,128}$/
        if (!newToken || newToken.trim() == '') return createToast(t('toast_please_input_new_token'), 'red')
        if (!confirmToken || confirmToken.trim() == '') return createToast(t('toast_please_input_new_conform_token'), 'red')
        if (newToken != confirmToken) return createToast(t('toast_token_not_eqal'), 'red')
        if (newToken.trim().length < 8) return createToast(t('toast_token_too_short'), 'red')
        if (!exp.test(newToken)) return createToast(t('toast_token_invalid'), 'red')
        try {
            try {
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/set_token`, {
                    method: 'POST',
                    headers: common_headers,
                    body: JSON.stringify({
                        token: newToken.trim()
                    })
                })).json()
                if (res && res.result == 'success') {
                    createToast(t('toast_change_success'), 'green')
                    const new_token = SHA256(newToken.trim()).toLowerCase()
                    KANO_TOKEN = new_token
                    common_headers.authorization = KANO_TOKEN
                    localStorage.setItem('kano_sms_token', new_token)
                    form.reset()
                    const md = createModal({
                        name: "kano_token_confirm",
                        noBlur: true,
                        isMask: true,
                        title: t('remind_your_token'),
                        contentStyle: "font-size:12px",
                        onClose: () => {
                            return true
                        },
                        onConfirm: () => {
                            return true
                        },
                        content: `<div><p class="title" style="margin:6px 0">${t('remind_your_token_text')}</p><h1 onclick="copyText(event)" style="text-align:center">${newToken}</h1></div>`
                    })
                    closeModal('#changeTokenModal', 300, () => {
                        showModal(md.id)
                    })
                } else {
                    throw t('toast_change_failed')
                }
            } catch {
                createToast(t('toast_change_failed'), 'red')
            }
        } catch {
            createToast(t('toast_login_failed_check_network_and_pwd'), 'red')
            closeModal('#changeTokenModal')
        }
    }

    const onCloseChangeTokenForm = () => {
        const form = document.querySelector("#changeTokenForm")
        form && form.reset()
        closeModal("#changeTokenModal")
    }

    // 控制测速请求的中断器
    let speedFlag = false;
    let speedController = null; // 可重置的变量

    async function startTest(e) {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        }

        if (speedFlag) {
            speedController.abort();
            createToast(t('toast_speed_test_cancel'));
            return;
        }

        speedFlag = true;
        speedController = new AbortController();
        const speedSignal = speedController.signal;

        e.target.style.backgroundColor = 'var(--dark-btn-disabled-color)';
        e.target.innerHTML = t('speedtest_stop_btn');

        const serverUrl = `${KANO_baseURL}/speedtest`;

        const ckSize = document.querySelector('#speedTestModal #ckSize').value;
        const chunkSize = !isNaN(Number(ckSize)) ? Number(ckSize) : 1000;

        const resultDiv = document.getElementById('speedtestResult');

        const url = `${serverUrl}?ckSize=${chunkSize}&cors`;

        resultDiv.textContent = t('speedtest_running_btn');


        let totalBytes = 0;

        // 速度计算
        let lastBytes = 0;
        let lastTime = 0;

        // 滑动窗口
        const speedSamples = [];
        const MAX_SAMPLES = 5;

        let running = true;
        let renderPending = false;

        let currentSpeed = 0;


        function updateUI() {
            if (!running || renderPending) return;

            renderPending = true;

            requestAnimationFrame(() => {
                if (!running) {
                    renderPending = false;
                    return;
                }

                resultDiv.innerHTML = `
                ${t('speedtest_testing')}<br/>
                ${t('speedtest_total_download')}: ${(totalBytes / 1024 / 1024).toFixed(2)} MB<br/>
                ${t('speedtest_current_speed')}: ${currentSpeed.toFixed(2)} Mbps
            `;

                renderPending = false;
            });
        }


        try {

            const res = await fetch(url, {
                signal: speedSignal,
                headers: {
                    ...common_headers
                }
            });


            const reader = res.body.getReader();


            // 从真正开始收到数据计算
            const startTime = performance.now();
            lastTime = startTime;


            while (true) {

                const { done, value } = await reader.read();

                if (done) break;


                totalBytes += value.length;


                const now = performance.now();

                const elapsed = (now - lastTime) / 1000;


                // 每50ms采样
                if (elapsed >= 0.05) {


                    const deltaBytes = totalBytes - lastBytes;


                    const speed =
                        (deltaBytes * 8 / 1024 / 1024) / elapsed;


                    speedSamples.push(speed);


                    if (speedSamples.length > MAX_SAMPLES) {
                        speedSamples.shift();
                    }


                    currentSpeed =
                        speedSamples.reduce(
                            (a, b) => a + b,
                            0
                        ) / speedSamples.length;



                    lastBytes = totalBytes;
                    lastTime = now;


                    updateUI();
                }
            }


            running = false;


            const totalTime =
                (performance.now() - startTime) / 1000;


            const avgSpeed =
                ((totalBytes * 8) / 1024 / 1024) /
                totalTime;


            resultDiv.innerHTML += `
            <br/>✅ ${t('speedtest_done')}<br/>
            ${t('speedtest_total_time')}: ${totalTime.toFixed(2)} ${t('unit_seconds')}<br/>
            ${t('speedtest_avg_speed')}: ${avgSpeed.toFixed(2)} Mbps
        `;


        } catch (err) {

            running = false;

            if (err.name === 'AbortError') {

                resultDiv.innerHTML +=
                    `<br/>⚠️ ${t('speedtest_aborted')}`;

            } else {

                resultDiv.innerHTML =
                    `❌ ${t('speedtest_failed')}: ${err.message}`;
            }

        } finally {

            running = false;

            speedFlag = false;

            e.target.innerHTML =
                t('speedtest_start_btn');

            e.target.style.backgroundColor = '';

        }
    }

    //无限测速
    let loopSpeedTestTimer = null;
    const handleLoopMode = async (e) => {
        if (!(await initRequestData())) {
            createToast(t('please_login'), 'red');
            return null;
        }

        const speedTestButton = document.querySelector('#startSpeedBtn');
        const isStarting = e.target.innerHTML === t('loop_mode_start');

        if (isStarting) {
            e.target.innerHTML = t('loop_mode_stop');
            loopSpeedTestTimer && loopSpeedTestTimer();
            loopSpeedTestTimer = requestInterval(() => {
                if (speedTestButton && speedTestButton.innerHTML === t('speedtest_start')) {
                    speedTestButton.click();
                }
            }, 10);
        } else {
            loopSpeedTestTimer && loopSpeedTestTimer();
            if (speedTestButton && speedTestButton.innerHTML === t('speedtest_stop')) {
                speedTestButton.click();
            }
            e.target.innerHTML = t('loop_mode_start');
        }
    };

    //文件上传
    const handleFileUpload = async (event) => {
        const file = event.target.files[0];
        const MAX_SIZE = 10
        if (file) {
            // 检查文件大小
            if (file.size > MAX_SIZE * 1024 * 1024) {
                // MAX_SIZE MB
                createToast(`${t('toast_file_size_over_limit')}${MAX_SIZE}MB！`, 'red')
            } else {

                //上传图片
                try {
                    const formData = new FormData();
                    formData.append("file", file);
                    const res = await (await fetch(`${KANO_baseURL}/upload_img`, {
                        method: "POST",
                        headers: common_headers,
                        body: formData,
                    })).json()

                    if (res.url) {
                        const BG_INPUT = document.querySelector('#BG_INPUT')
                        const BG = document.querySelector("#BG")
                        const url = `${KANO_baseURL}${res.url}`
                        BG_INPUT.value = url
                        localStorage.setItem('backgroundUrl', url)
                        document.querySelector('#isCheckedBG').checked = true
                        BG.style.backgroundImage = `url(${url})`
                        createToast(t('toast_upload_success'), 'green')
                    }
                    else throw res.error || ''
                }
                catch (e) {
                    console.log(e);
                    createToast(t('toast_upload_failed'), 'red')
                } finally {
                    document.querySelector('#fileUploader').value = ''
                }
            }
        }
    }

    //打赏模态框设置
    const payModalState = localStorage.getItem('hidePayAndGroupModal') || false
    !payModalState && window.addEventListener('load', () => {
        setTimeout(() => {
            showModal('#payModal')
        }, 300);
    })

    const onClosePayModal = () => {
        closeModal('#payModal')
        localStorage.setItem('hidePayAndGroupModal', 'true')
    }

    const handleClosePayModal = (e) => {
        if (e.target.id != 'payModal') return
        onClosePayModal()
    }

    //展开收起
    // 配置观察器_菜单
    (() => {
        const { el: collapseMenuEl } = createCollapseObserver(document.querySelector(".collapse_menu"))
        collapseMenuEl.dataset.name = localStorage.getItem('collapse_menu') || 'open'
        const collapseBtn = document.querySelector('#collapseBtn_menu')
        const switchComponent = createSwitch({
            value: collapseMenuEl.dataset.name == 'open',
            className: 'collapse_menu',
            onChange: (newVal) => {
                if (collapseMenuEl && collapseMenuEl.dataset) {
                    collapseMenuEl.dataset.name = newVal ? 'open' : 'close'
                    localStorage.setItem('collapse_menu', collapseMenuEl.dataset.name)
                }
            }
        });
        collapseBtn.appendChild(switchComponent);
    })();

    //展开收起
    // 配置观察器_基本状态
    collapseGen("#collapse_status_btn", "#collapse_status", "collapse_status")

    //展开收起
    // 配置观察器_TTYD
    collapseGen("#collapse_ttyd_btn", "#collapse_ttyd", "collapse_ttyd")

    //展开收起
    // 配置观察器_锁频
    collapseGen("#collapse_lkband_btn", "#collapse_lkband", "collapse_lkband")

    // 配置观察器_锁基站
    collapseGen("#collapse_lkcell_btn", "#collapse_lkcell", "collapse_lkcell", (isOpen) => {
        if (isOpen == 'open') {
            toggleLkcellOpen(true)
        } else {
            toggleLkcellOpen(false)
        }
    })

    //展开收起
    const collapse_lkcell_stor = localStorage.getItem('collapse_lkcell') || 'open'
    collapse_lkcell_stor == 'open' ? toggleLkcellOpen(true) : toggleLkcellOpen(false)

    //软件更新
    const queryUpdate = async () => {
        if (!(await initRequestData())) {
            return null
        }
        try {
            const res = await fetch(`${KANO_baseURL}/check_update`, {
                method: 'get',
                headers: common_headers
            })
            const { alist_res, base_uri, changelog } = await res.json()
            const contents = alist_res?.data?.content
            if (!contents || contents.length <= 0) return null
            //寻找最新APK
            const content = (contents.filter(item => item.name.includes('.apk')).sort((a, b) => {
                return new Date(b.modified) - new Date(a.modified)
            }))[0]
            if (content) {
                return {
                    name: content.name,
                    base_uri,
                    changelog
                }
            }
        } catch {
            return null
        }
    }

    //安装更新
    const requestInstallUpdate = async () => {
        // const changelogTextContent = document.querySelector('#ChangelogTextContent')
        // changelogTextContent.innerHTML = ''
        const OTATextContent = document.querySelector('#OTATextContent')
        try {
            OTATextContent.innerHTML = `<div>📦 ${t('install_ing')}</div>`
            const _res = await fetch(`${KANO_baseURL}/install_apk`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                }
            })
            const res = await _res.json()
            if (res && res.error) throw new Error(t('install_failed') + ': ' + res.error)
            const res_text = res.result == 'success' ? '✅ ' + t('install_success_refresh') : '❌ ' + t('install_fail_reboot')
            OTATextContent.innerHTML = `<div>${res_text}</div><div>${res.result != 'success' ? res.result : ''}</div>`
        } catch (e) {
            createToast(t('install_done'), 'green')
            let res_text = '✅ ' + t('install_success_refresh')
            console.log(e.message);
            if (e.message.includes(t('install_failed'))) {
                res_text = `❌ ${t('install_failed')}，${t('reason')}${e.message.replace(t('install_failed'), '')}，${t('error_please_reboot_devices')}`
            }
            OTATextContent.innerHTML = `<div>${res_text}</div></div>`
        } finally {
            initUpdateSoftware()
        }
    }

    //立即更新
    let updateSoftwareInterval = null
    const handleUpdateSoftware = async (url) => {
        updateSoftwareInterval && updateSoftwareInterval()
        if (!url || url.trim() == "") return
        const doUpdateEl = document.querySelector('#doUpdate')
        const closeUpdateBtnEl = document.querySelector('#closeUpdateBtn')
        const updateSoftwareModal = document.querySelector('#updateSoftwareModal')

        doUpdateEl.innerHTML = t('one_click_update')

        // 是否启用高级功能
        const isEnabledAdvanceFunc = await checkAdvancedFunc()

        if (!isEnabledAdvanceFunc) {
            let adb_status = await adbKeepAlive()
            if (!adb_status) {
                return createToast(t('adb_not_init'), 'red')
            }
        } else {
            createToast(t('advanced_install'))
            doUpdateEl.innerHTML = t('fast_installing')
        }

        // 更新时禁用按钮
        doUpdateEl && (doUpdateEl.onclick = null)
        doUpdateEl && (doUpdateEl.style.backgroundColor = 'var(--dark-btn-disabled-color)')
        closeUpdateBtnEl && (closeUpdateBtnEl.onclick = null)
        closeUpdateBtnEl && (closeUpdateBtnEl.style.backgroundColor = 'var(--dark-btn-disabled-color)')
        updateSoftwareModal && (updateSoftwareModal.onclick = null)
        try {
            //开始请求下载更新
            await fetch(`${KANO_baseURL}/download_apk`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(
                    {
                        apk_url: url
                    }
                )
            })
        } catch {
            createToast(t('download_request_failed'), 'red')
            initUpdateSoftware()
            return
        }

        //开启定时器，查询更新进度
        const OTATextContent = document.querySelector('#OTATextContent')
        updateSoftwareInterval = requestInterval(async () => {
            try {
                const _res = await fetch(`${KANO_baseURL}/download_apk_status`, {
                    method: 'get',
                    headers: common_headers
                })
                const res = await _res.json()
                if (res && res.error == 'error') throw t('download_failed')
                const status = res.status == "idle" ? `🕒 ${t("download_waiting")}` : res.status == "downloading" ? `🟢 ${t('download_ing')}` : res.status == "done" ? `✅ ${t('download_success')}` : `❌ ${t('download_failed')}`
                OTATextContent.innerHTML = `<div>🔄 ${t('donwload_ing_ota')}...<br/>${t('download_status')}：${status}<br/>📁 ${t('download_progress')}：${res?.percent}%<br/></div>`
                if (res.percent == 100) {
                    updateSoftwareInterval && updateSoftwareInterval()
                    createToast(t('toast_download_success_install'), 'green')
                    // 执行安装
                    requestInstallUpdate()
                }
            } catch (e) {
                OTATextContent.innerHTML = t('toast_download_failed_network')
                updateSoftwareInterval && updateSoftwareInterval()
                initUpdateSoftware()
            }
        }, 500)
    }

    //仅下载更新包到本地
    const handleDownloadSoftwareLink = async (fileLink) => {
        createToast(t('toast_download_start'), 'green')
        const linkEl = document.createElement('a')
        linkEl.href = fileLink
        linkEl.target = '_blank'
        linkEl.style.display = 'none'
        document.body.appendChild(linkEl)
        setTimeout(() => {
            linkEl.click()
            setTimeout(() => {
                linkEl.remove()
            }, 100);
        }, 50);
    }

    //检测更新
    const checkUpdateAction = async (silent = false) => {
        const changelogTextContent = document.querySelector('#ChangelogTextContent')
        const OTATextContent = document.querySelector('#OTATextContent')
        OTATextContent.innerHTML = t('checking_update')
        !silent && (changelogTextContent.innerHTML = '')
        !silent && showModal('#updateSoftwareModal')
        !silent && (socatAlive())

        try {
            const content = await queryUpdate()
            if (content) {
                const { app_ver, app_ver_code } = await (await fetch(`${KANO_baseURL}/version_info`, { headers: common_headers })).json();
                const { name, base_uri, changelog } = content;

                const version = name.match(/V(\d+\.\d+\.\d+)/i)?.[1];
                const appVer = app_ver.match(/(\d+\.\d+\.\d+)/i)?.[1];
                const { date_str, formatted_date } = getApkDate(name);
                let isLatest = false;

                if (version && appVer) {
                    const versionNew = version.trim();
                    const versionCurrent = appVer.trim();

                    // 如果新版本号大于当前版本
                    if (versionNew > versionCurrent) {
                        isLatest = false;
                    }
                    // 如果版本号相同，再比时间
                    else if ((versionNew === versionCurrent) && formatted_date) {
                        const newDate = Number(formatted_date);
                        const currentDate = Number(app_ver_code);

                        if (newDate > currentDate) {
                            isLatest = false;
                        } else {
                            isLatest = true;
                        }
                    }
                }

                // 如果包含 force 标志，强制不是最新
                if (name.includes('force')) {
                    isLatest = false;
                }

                if (!silent) {
                    const doUpdateEl = document.querySelector('#doUpdate')
                    const doDownloadAPKEl = document.querySelector('#downloadAPK')
                    if (doUpdateEl && doDownloadAPKEl) {
                        if (!isLatest) {
                            doUpdateEl.style.backgroundColor = 'var(--dark-btn-color)'
                            doDownloadAPKEl.style.backgroundColor = 'var(--dark-btn-color)'
                            doUpdateEl.onclick = () => handleUpdateSoftware(base_uri + name)
                            doDownloadAPKEl.onclick = () => handleDownloadSoftwareLink(base_uri + "UFI-TOOLS_for_Unisoc_devices.zip")
                        } else {
                            doUpdateEl.onclick = null
                            doUpdateEl.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                            doDownloadAPKEl.style.backgroundColor = 'var(--dark-btn-color)'
                            doDownloadAPKEl.onclick = () => handleDownloadSoftwareLink(base_uri + "UFI-TOOLS_for_Unisoc_devices.zip")
                        }
                        //有强制更新字段，允许更新
                        if (window.UFI_FORCE_ENABLE_UPDATE) {
                            window.UFI_FORCE_ENABLE_UPDATE = false
                            doUpdateEl.style.backgroundColor = 'var(--dark-btn-color)'
                            doDownloadAPKEl.style.backgroundColor = 'var(--dark-btn-color)'
                            doUpdateEl.onclick = () => handleUpdateSoftware(base_uri + name)
                            doDownloadAPKEl.onclick = () => handleDownloadSoftwareLink(base_uri + "UFI-TOOLS_for_Unisoc_devices.zip")
                        }
                    }
                    //获取changeLog
                    // if (!isLatest) {
                    changelogTextContent.innerHTML = changelog
                    // }
                    OTATextContent.innerHTML = `${isLatest ? `<div>${t('is_latest_version')}：V${app_ver} ${app_ver_code}</div>` : `<div>${t('found_update')}:${name}<br/>${date_str ? `${t('release_date')}：${date_str}` : ''}</div>`}`

                }
                return !isLatest ? {
                    isForceUpdate: name.includes('force'),
                    text: version + ' ' + date_str
                } : null

            } else {
                throw new Error(t('error'))
            }
        } catch (e) {
            !silent && (OTATextContent.innerHTML = `${t('connect_update_server_failed')}<br>${e.message ? e.message : ''}`)
            return null
        }
    }

    const initUpdateSoftware = async () => {
        const changelogTextContent = document.querySelector('#ChangelogTextContent')
        changelogTextContent.innerHTML = ''
        const btn = document.querySelector('#OTA')
        if (!btn) return
        const closeUpdateBtnEl = document.querySelector('#closeUpdateBtn')
        closeUpdateBtnEl && (closeUpdateBtnEl.onclick = () => closeModal('#updateSoftwareModal'))
        closeUpdateBtnEl && (closeUpdateBtnEl.style.backgroundColor = 'var(--dark-btn-color)')

        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            const btn = document.querySelector('#OTA')
            if (!(await initRequestData())) {
                btn.onclick = () => createToast(t('toast_please_login'), 'red')
                btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                return null
            }
            checkUpdateAction()
        }
    }
    initUpdateSoftware()

    // OpenWrt 固件版本显示（移除无意义的 Android 网络ADB 与 USB调试状态）
    async function adbQuery() {
        try {
            const version = window.UFI_DATA && window.UFI_DATA.cr_version ? window.UFI_DATA.cr_version : ''
            const adbStatusEl = document.querySelectorAll('.adb_status')
            if (adbStatusEl && adbStatusEl.length > 0) {
                adbStatusEl.forEach((item) => {
                    try {
                        item.innerHTML = version ? `${t('firmware_version')}：${version}` : ''
                    } catch { }
                })
            }
        } catch { }
    }
    adbQuery()

    //执行shell脚本
    const handleShell = async () => {
        const AT_RESULT = document.querySelector('#AD_RESULT')
        let adb_status = await adbKeepAlive()
        if (!adb_status) {
            AT_RESULT.innerHTML = ""
            return createToast(t('toast_ADB_not_init'), 'red')
        }

        AT_RESULT.innerHTML = t('toast_running_please_wait')

        try {
            const res = await (await fetch(`${KANO_baseURL}/one_click_shell`, {
                headers: common_headers
            })).json()
            if (res) {
                if (res.error) {
                    AT_RESULT.innerHTML = res.error;
                    createToast(t('toast_exe_failed'), 'red');
                    return;
                }
                AT_RESULT.innerHTML = res.result;
                createToast(t('toast_exe_done'), 'green');
            } else {
                AT_RESULT.innerHTML = '';
                createToast(t('toast_exe_failed'), 'red');
            }
        } catch (e) {
            AT_RESULT.innerHTML = '';
            createToast(t('toast_exe_failed'), 'red');
        }

    }

    // OpenWrt 版本已移除 OTA 自动检测更新


    //初始化短信转发表单
    const initSmsForward = async (needSwitch = true, method = undefined) => {
        //判断是SMTP还是CURL转发
        if (!method) {
            const { sms_forward_method } = await (await fetchWithTimeout(`${KANO_baseURL}/sms_forward_method`, {
                method: 'GET',
                headers: common_headers
            })).json()
            method = sms_forward_method
        }
        if (method.toLowerCase() == 'smtp') {
            //获取模态框数据
            const data = await (await fetch(`${KANO_baseURL}/sms_forward_mail`, {
                method: 'GET',
                headers: common_headers
            })).json()
            const { smtp_host, smtp_port, smtp_username, smtp_password, smtp_from, smtp_from_name, smtp_to, forward_dev_info } = data
            const smtpHostEl = document.querySelector('#smtp_host')
            const smtpPortEl = document.querySelector('#smtp_port')
            const smtpToEl = document.querySelector('#smtp_to')
            const smtpUsernameEl = document.querySelector('#smtp_username')
            const smtpPasswordEl = document.querySelector('#smtp_password')
            const smtpFromEl = document.querySelector('#smtp_from')
            const smtpFromNameEl = document.querySelector('#smtp_from_name')
            const forwardDevInfoEl = document.querySelector('#smsForwardForm input[name="forward_dev_info"]')
            forwardDevInfoEl.checked = forward_dev_info == "1"
            smtpHostEl.value = smtp_host || ''
            smtpPortEl.value = smtp_port || ''
            smtpUsernameEl.value = smtp_username || ''
            smtpPasswordEl.value = smtp_password || ''
            smtpFromEl.value = smtp_from || ''
            smtpFromNameEl.value = smtp_from_name || ''
            smtpToEl.value = smtp_to || ''
            needSwitch && switchSmsForwardMethodTab({ target: document.querySelector('#smtp_btn') })
        } else if (method.toLowerCase() == 'curl') {
            //获取模态框数据
            const data = await (await fetch(`${KANO_baseURL}/sms_forward_curl`, {
                method: 'GET',
                headers: common_headers
            })).json()
            const { curl_text } = data
            const curlTextEl = document.querySelector('#curl_text')
            curlTextEl.value = curl_text || ''
            needSwitch && switchSmsForwardMethodTab({ target: document.querySelector('#curl_btn') })
        } else if (method.toLowerCase() == 'dingtalk') {
            //获取模态框数据
            const data = await (await fetch(`${KANO_baseURL}/sms_forward_dingtalk`, {
                method: 'GET',
                headers: common_headers
            })).json()
            const { webhook_url, secret, forward_dev_info } = data
            const webhookEl = document.querySelector('#dingtalk_webhook')
            const secretEl = document.querySelector('#dingtalk_secret')
            const forwardDevInfoEl = document.querySelector('#smsForwardDingTalkForm input[name="forward_dev_info"]')
            forwardDevInfoEl.checked = forward_dev_info == "1"
            webhookEl.value = webhook_url || ''
            secretEl.value = secret || ''
            needSwitch && switchSmsForwardMethodTab({ target: document.querySelector('#dingtalk_btn') })
        } else {
            needSwitch && switchSmsForwardMethodTab({ target: document.querySelector('#smtp_btn') })
        }
    }

    //初始化短信转发开关
    const initSmsForwardSwitch = async () => {
        const { enabled } = await (await fetch(`${KANO_baseURL}/sms_forward_enabled`, {
            method: 'GET',
            headers: common_headers
        })).json()
        const collapse_smsforward = document.querySelector('#collapse_smsforward')
        if (!collapse_smsforward) {
            localStorage.setItem('collapse_smsforward', enabled == "1" ? 'open' : 'close')
            return
        }
        if (collapse_smsforward.dataset.name == 'open' && enabled != "1") {
            collapse_smsforward.dataset.name = 'close'
        } else if (collapse_smsforward.dataset.name == 'close' && enabled == "1") {
            collapse_smsforward.dataset.name = 'open'
        }
    }

    //切换短信转发方式
    const switchSmsForwardMethod = (method) => {
        const smsForwardForm = document.querySelector('#smsForwardForm')
        const smsForwardCurlForm = document.querySelector('#smsForwardCurlForm')
        const smsForwardDingTalkForm = document.querySelector('#smsForwardDingTalkForm')
        switch (method.toLowerCase()) {
            case 'smtp':
                smsForwardForm.style.display = 'block'
                smsForwardCurlForm.style.display = 'none'
                smsForwardDingTalkForm.style.display = 'none'
                break
            case 'curl':
                smsForwardForm.style.display = 'none'
                smsForwardCurlForm.style.display = 'block'
                smsForwardDingTalkForm.style.display = 'none'
                break
            case 'dingtalk':
                smsForwardForm.style.display = 'none'
                smsForwardCurlForm.style.display = 'none'
                smsForwardDingTalkForm.style.display = 'block'
                break
            default:
                smsForwardForm.style.display = 'block'
                smsForwardCurlForm.style.display = 'none'
                smsForwardDingTalkForm.style.display = 'none'
                break
        }
        initSmsForward(false, method)
        return method.toLowerCase()
    }

    // 短信转发-电源转发开关
    const collapse_smsforward_power_status_btn = document.querySelector('#collapse_smsforward_power_status_btn')
    const collapse_smsforward_power_status_btn_component = createSwitch({
        value: false,
        onChange: async (checked) => {
            if (checked != undefined) {
                try {
                    await (await fetch(`${KANO_baseURL}/power_status_forward_enabled?enable=${checked ? "1" : "0"}`, {
                        method: 'post',
                        headers: {
                            ...common_headers,
                            'Content-Type': 'application/json'
                        }
                    })).json()
                    createToast(`${t('power_status_forward')} ${checked ? t('enabled') : t('disabled')}`, 'green')
                } catch (e) {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        }
    })
    if (collapse_smsforward_power_status_btn && collapse_smsforward_power_status_btn_component) {
        collapse_smsforward_power_status_btn.appendChild(collapse_smsforward_power_status_btn_component)
    }

    // 短信转发-短信接收方式开关（receiver 广播接收 / polling 轮询）
    const collapse_smsforward_receive_mode_btn = document.querySelector('#collapse_smsforward_receive_mode_btn')
    const collapse_smsforward_receive_mode_btn_component = createSwitch({
        value: false,
        onChange: async (checked) => {
            if (checked != undefined) {
                try {
                    const mode = checked ? "polling" : "receiver"
                    await (await fetch(`${KANO_baseURL}/sms_receive_mode?mode=${mode}`, {
                        method: 'post',
                        headers: {
                            ...common_headers,
                            'Content-Type': 'application/json'
                        }
                    })).json()
                    createToast(`${t('sms_receive_mode')}：${checked ? t('receive_mode_polling') : t('receive_mode_receiver')}`, 'green')
                } catch (e) {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        }
    })
    if (collapse_smsforward_receive_mode_btn && collapse_smsforward_receive_mode_btn_component) {
        collapse_smsforward_receive_mode_btn.appendChild(collapse_smsforward_receive_mode_btn_component)
    }

    //初始化短信转发模态框
    const initSmsForwardModal = async () => {
        const btn = document.querySelector('#smsForward')
        if (!btn) return null
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            initSmsForward()
            initSmsForwardSwitch().then(async () => {
                showModal('#smsForwardModal')
                if (collapse_smsforward_power_status_btn_component) {
                    try {
                        const { enabled } = await (await fetch(`${KANO_baseURL}/power_status_forward_enabled`, {
                            method: 'GET',
                            headers: common_headers
                        })).json()
                        collapse_smsforward_power_status_btn_component.update(enabled == "1")
                    } catch (e) {
                        console.error("power_status_forward_enabled request failed", e)
                    }
                }
                if (collapse_smsforward_receive_mode_btn_component) {
                    try {
                        const { mode } = await (await fetch(`${KANO_baseURL}/sms_receive_mode`, {
                            method: 'GET',
                            headers: common_headers
                        })).json()
                        collapse_smsforward_receive_mode_btn_component.update(mode == "polling")
                    } catch (e) {
                        console.error("sms_receive_mode request failed", e)
                    }
                }
            })
        }
    }
    initSmsForwardModal()

    const handleSmsForwardForm = async (e) => {
        e.preventDefault()
        const form = e.target
        const formData = new FormData(form);
        const smtp_host = formData.get('smtp_host')
        const smtp_port = formData.get('smtp_port')
        const smtp_to = formData.get('smtp_to')
        const smtp_username = formData.get('smtp_username')
        const smtp_password = formData.get('smtp_password')
        const smtp_from = formData.get('smtp_from')
        const smtp_from_name = formData.get('smtp_from_name')
        const forward_dev_info = formData.get('forward_dev_info') != null


        if (!smtp_host || smtp_host.trim() == '') return createToast(t('toast_please_input_smtp_host'), 'red')
        if (!smtp_port || smtp_port.trim() == '') return createToast(t('toast_please_input_smtp_port'), 'red')
        if (!smtp_username || smtp_username.trim() == '') return createToast(t('toast_please_input_smtp_username'), 'red')
        if (!smtp_password || smtp_password.trim() == '') return createToast(t('toast_please_input_smtp_pwd'), 'red')
        // 发件邮箱可留空（回退为用户名），但填了就必须是邮箱，否则服务商必拒收
        if (smtp_from && smtp_from.trim() != '' && !smtp_from.includes('@')) return createToast(t('toast_please_input_smtp_from'), 'red')
        if (!smtp_to || smtp_to.trim() == '') return createToast(t('toast_please_input_smtp_receive'), 'red')

        //请求
        try {
            const res = await (await fetch(`${KANO_baseURL}/sms_forward_mail`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    smtp_host: smtp_host.trim(),
                    smtp_port: smtp_port.trim(),
                    smtp_username: smtp_username.trim(),
                    smtp_password: smtp_password.trim(),
                    smtp_from: smtp_from ? smtp_from.trim() : '',
                    smtp_from_name: smtp_from_name ? smtp_from_name.trim() : '',
                    smtp_to: smtp_to.trim(),
                    forward_dev_info: forward_dev_info ? "1" : "0"
                })
            })).json()
            if (res.result == 'success') {
                createToast(t('toast_smtp_test_mail'), 'green')
                // form.reset()
                // closeModal('#smsForwardModal')
            } else {
                if (res.error) {
                    createToast(res.error, 'red')
                } else {
                    createToast(t('toast_set_failed'), 'red')
                }
            }
        }
        catch (e) {
            createToast(t('toast_request_failed'), 'red')
            return
        }
    }

    const handleSmsForwardCurlForm = async (e) => {
        e.preventDefault()
        const form = e.target
        const formData = new FormData(form);
        const curl_text = formData.get('curl_text')

        if (!curl_text || curl_text.trim() == '') return createToast(t('toast_please_input_curl'), 'red')

        //请求
        try {
            const res = await (await fetch(`${KANO_baseURL}/sms_forward_curl`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                    'Content-Type': 'application/json;charset=UTF-8'
                },
                body: JSON.stringify({
                    curl_text: curl_text.trim(),
                })
            })).json()
            if (res.result == 'success') {
                createToast(t('toast_curl_test_msg'), 'green')
                // form.reset()
                // closeModal('#smsForwardModal')
            } else {
                if (res.error) {
                    createToast(res.error, 'red')
                } else {
                    createToast(t('toast_set_failed'), 'red')
                }
            }
        }
        catch (e) {
            createToast(t('toast_request_failed'), 'red')
            return
        }
    }

    const handleSmsForwardDingTalkForm = async (e) => {
        console.log('钉钉表单提交事件触发')
        e.preventDefault()
        const form = e.target
        const formData = new FormData(form);
        const webhook_url = formData.get('dingtalk_webhook')
        const secret = formData.get('dingtalk_secret')
        const forward_dev_info = formData.get('forward_dev_info') != null


        console.log('钉钉表单数据:', { webhook_url, secret, forward_dev_info })

        if (!webhook_url || webhook_url.trim() == '') return createToast(t('no_dingtalk_url'), 'red')

        //请求
        try {
            const res = await (await fetch(`${KANO_baseURL}/sms_forward_dingtalk`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                    'Content-Type': 'application/json;charset=UTF-8'
                },
                body: JSON.stringify({
                    webhook_url: webhook_url.trim(),
                    secret: secret.trim(),
                    forward_dev_info: forward_dev_info ? "1" : "0"
                })
            })).json()
            if (res.result == 'success') {
                createToast(t('dingtalk_test_msg_success'), 'green')
                // form.reset()
                // closeModal('#smsForwardModal')
            } else {
                if (res.error) {
                    createToast(res.error, 'red')
                } else {
                    createToast(t('toast_set_failed'), 'red')
                }
            }
        }
        catch (e) {
            createToast(t('toast_request_failed'), 'red')
            return
        }
    }

    //切换转发方式
    const switchSmsForwardMethodTab = (e) => {
        const target = e.target
        if (target.tagName != 'BUTTON') return
        const children = target.parentNode?.children
        if (!children) return
        Array.from(children).forEach((item) => {
            if (item != target) {
                item.classList.remove('active')
            }
        })
        target.classList.add('active')
        const method = target.dataset.method
        switchSmsForwardMethod(method)
    }

    // 配置观察器_短信转发开关
    collapseGen("#collapse_smsforward_btn", "#collapse_smsforward", "collapse_smsforward", async (status) => {
        let enabled = undefined
        status == 'open' ? enabled = '1' : enabled = '0'
        if (enabled != undefined) {
            try {
                //开启总开关
                await (await fetch(`${KANO_baseURL}/sms_forward_enabled?enable=${enabled}`, {
                    method: 'post',
                    headers: {
                        ...common_headers,
                        'Content-Type': 'application/json'
                    }
                })).json()
                createToast(`${t('sms_forward')} ${status == 'open' ? t('enabled') : t('disabled')}`, 'green')
            } catch (e) {
                createToast(t('toast_oprate_failed'), 'red')
            }
        }
    })

    //别名设置
    let click_count_nickname = 1
    let nickname_timer = null
    const nicknameSettingClick = () => {
        nickname_timer && clearTimeout(nickname_timer)
        nickname_timer = setTimeout(() => {
            click_count_nickname = 1
        }, 1999)
        click_count_nickname++
        if (click_count_nickname <= 2) {
            return
        }
        click_count_nickname = 1
        openNicknameSetting()
    }

    const openNicknameSetting = async () => {
        try {
            //获取数据
            const { nickname, model } = await (await fetch(`${KANO_baseURL}/version_info`, {
                method: 'GET',
                headers: common_headers
            })).json()


            const { el, close } = createFixedToast('kano_nickname_set_toast', `
            <div style="pointer-events:all;width:80vw;max-width:400px">
            <div class="title" style="margin:0" data-i18n="forward_nickname_setting_btn">${t('forward_nickname_setting_btn')}</div>
            <input maxlength="255" id="kano_nickname_set_phone_list" class="input" style="padding:6px;margin:10px 0 5px 0;width: 100%;box-sizing: border-box;" placeholder="${model}">
            <div style="display:flex;gap:10px">
                <button id="confirm_nickname_set_setting_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="submit_btn">${t("submit_btn")}</button>
                <button id="close_nickname_set_setting_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="cancel_btn">${t("cancel_btn")}</button>
            </div>
            </div>
            `)
            const confirmBtn = el.querySelector("#confirm_nickname_set_setting_btn")
            const closeBtn = el.querySelector("#close_nickname_set_setting_btn")
            const nickNameEl = el.querySelector('#kano_nickname_set_phone_list')

            if (nickNameEl) {
                nickNameEl.value = nickname || ''
            }

            if (confirmBtn) {
                confirmBtn.onclick = async () => {
                    //提交
                    try {
                        const nickName = nickNameEl.value.trim()
                        const res = await (await fetch(`${KANO_baseURL}/set_nickname`, {
                            method: 'post',
                            body: JSON.stringify({
                                nickname: nickName
                            }),
                            headers: {
                                ...common_headers,
                                'Content-Type': 'application/json'
                            }
                        })).json()
                        if (!res.result && res.error) {
                            throw new Error(res.error)
                        }
                        if (res.result && res.result == 'success') {
                            createToast(t('toast_save_success'), 'pink')
                            loadTitle()
                        }
                    } catch (e) {
                        createToast(e?.message || t('toast_save_failed'), 'red')
                    }
                    close()
                }
            }
            if (closeBtn) {
                closeBtn.onclick = () => {
                    close()
                }
            }
            showModal("#" + el.id)
        } catch (e) {
            createToast(t('client_mgmt_fetch_error'), 'red')
            console.error(e)
        }
    }
    const nicknameSettingBtn = document.querySelector('#forward_nickname_setting_btn')
    if (nicknameSettingBtn) {
        nicknameSettingBtn.onclick = openNicknameSetting
    }

    //短信转发规则设置
    const forwardMethodSettingBtn = document.querySelector('#forward_method_setting_btn')
    if (forwardMethodSettingBtn) {
        forwardMethodSettingBtn.onclick = async () => {
            try {
                //获取数据
                const { keywords, phone } = await (await fetch(`${KANO_baseURL}/sms_forward_blacklist`, {
                    method: 'GET',
                    headers: common_headers
                })).json()

                const { el, close } = createFixedToast('kano_sms_forward_rules_toast', `
            <div style="pointer-events:all;width:80vw;max-width:400px">
            <div class="title" style="margin:0" data-i18n="kano_sms_forward_rules_toast_title">${t('kano_sms_forward_rules_toast_title')}</div>
            <p class="title" style="margin-top:10px" data-i18n="phone_black_list">${t('phone_black_list')}</p>
            <textarea id="kano_sms_forward_rules_phone_list" style="width: 100%;box-sizing: border-box;min-height: 5em;" data-i18n-placeholder="phone_black_list_placeholder" placeholder="${t('phone_black_list_placeholder')}"></textarea>
            <p class="title" style="margin-top:10px" data-i18n="keyword_black_list">${t('keyword_black_list')}</p>
            <textarea id="kano_sms_forward_rules_keywords_list" style="width: 100%;box-sizing: border-box;min-height: 6em;" data-i18n-placeholder="keyword_black_list_placeholder" placeholder="${t('keyword_black_list_placeholder')}"></textarea>
            <div style="display:flex;gap:10px">
                <button id="confirm_forward_method_setting_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="submit_btn">${t("submit_btn")}</button>
                <button id="close_forward_method_setting_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="cancel_btn">${t("cancel_btn")}</button>
            </div>
            </div>
            `)
                const confirmBtn = el.querySelector("#confirm_forward_method_setting_btn")
                const closeBtn = el.querySelector("#close_forward_method_setting_btn")
                const phoneListEl = el.querySelector('#kano_sms_forward_rules_phone_list')
                const keywordsListEl = el.querySelector('#kano_sms_forward_rules_keywords_list')

                if (phoneListEl) {
                    phoneListEl.value = phone
                }

                if (keywordsListEl) {
                    keywordsListEl.value = keywords
                }

                if (confirmBtn) {
                    confirmBtn.onclick = async () => {
                        //提交
                        try {
                            if (!/^[0-9\n]*$/.test(phoneListEl.value.trim())) {
                                return createToast(t('phone_param_is_invalid'), 'pink');
                            }
                            const phoneList = phoneListEl.value.trim().split('\n')
                            const keywordsList = keywordsListEl.value.trim().split('\n')
                            const res = await (await fetch(`${KANO_baseURL}/sms_forward_blacklist`, {
                                method: 'post',
                                body: JSON.stringify({
                                    keywords: keywordsList.join('\n'),
                                    phone: phoneList.join('\n')
                                }),
                                headers: {
                                    ...common_headers,
                                    'Content-Type': 'application/json'
                                }
                            })).json()
                            if (!res.result && res.error) {
                                throw new Error(res.error)
                            }
                            if (res.result && res.result == 'success') {
                                createToast(t('toast_save_success'), 'pink')
                            }
                        } catch (e) {
                            createToast(t('toast_save_failed'), 'red')
                        }
                        close()
                    }
                }
                if (closeBtn) {
                    closeBtn.onclick = () => {
                        close()
                    }
                }
                showModal("#" + el.id)
            } catch (e) {
                createToast(t('client_mgmt_fetch_error'), 'red')
                console.error(e)
            }
        }
    }

    // OP
    const OP = (e) => {
        e.preventDefault()
        createToast(t('egg'), 'pink')
        closeModal('#TTYDModal')
        const TTYD = document.querySelector('#TTYD')
        if (!TTYD) return
        const title = TTYD.querySelector('.title strong')
        title && (title.innerHTML = "?")
        const list = TTYD.querySelector('.deviceList')
        list.innerHTML = `
        <li style = "padding:10px">
                    <iframe src="https://cg.163.com/#/mobile" style="border:none;padding:0;margin:0;width:100%;height:600px;border-radius: 10px;overflow: hidden;opacity: 1;"></iframe>
        </li > `
    }

    //内网设置
    const initLANSettings = async () => {
        const btn = document.querySelector('#LANManagement')
        if (!btn) return null
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            //获取当前局域网设置
            try {
                const res = await getData(new URLSearchParams({
                    cmd: 'lan_ipaddr,lan_netmask,mac_address,dhcpEnabled,dhcpStart,dhcpEnd,dhcpLease_hour,mtu,tcp_mss'
                }))
                if (res) {
                    const { lan_ipaddr, lan_netmask, dhcpEnabled, dhcpStart, dhcpEnd, dhcpLease_hour } = res
                    const form = document.querySelector('#LANManagementForm')
                    form.querySelector('input[name="lanIp"]').value = lan_ipaddr || ''
                    form.querySelector('input[name="lanNetmask"]').value = lan_netmask || ''
                    form.querySelector('input[name="dhcpStart"]').value = dhcpStart || ''
                    form.querySelector('input[name="dhcpEnd"]').value = dhcpEnd || ''
                    form.querySelector('input[name="dhcpLease"]').value = dhcpLease_hour.replace('h', '') || ''
                    form.querySelector('input[name="lanDhcpType"]').value = dhcpEnabled == '1' ? 'SERVER' : 'DISABLE'
                    // 设置开关状态
                    const collapse_dhcp = document.querySelector('#collapse_dhcp')
                    if (collapse_dhcp.dataset.name == 'open' && dhcpEnabled != '1') {
                        collapse_dhcp.dataset.name = 'close'
                    } else if (collapse_dhcp.dataset.name == 'close' && dhcpEnabled == '1') {
                        collapse_dhcp.dataset.name = 'open'
                    }

                } else {
                    createToast(t('toast_get_lan_setting_failed'), 'red')
                }
            } catch (e) {
                createToast(t('toast_get_lan_setting_failed'), 'red')
            }
            showModal('#LANManagementModal')
        }
    }
    initLANSettings()

    const onLANModalSubmit = async (e) => {
        e.preventDefault();
        try {
            const cookie = await login()
            if (!cookie) {
                createToast(t('toast_login_failed_check_network_and_pwd'), 'red')
                return null
            }

            const form = e.target; // 获取表单
            const formData = new FormData(form);

            let data = {
                lanIp: '192.168.0.1',
                lanNetmask: '255.255.255.0',
                lanDhcpType: 'DISABLE',
                dhcpStart: '',
                dhcpEnd: '',
                dhcpLease: '',
                dhcp_reboot_flag: '1',
                mac_ip_reset: '0',
            }

            // dhcp开关
            const lanDhcpType = formData.get('lanDhcpType') === 'SERVER';
            if (lanDhcpType) {
                data.lanDhcpType = 'SERVER';
                data.mac_ip_reset = '1';
            } else {
                data.lanDhcpType = 'DISABLE';
                data.mac_ip_reset = '0';
            }

            for (const [key, value] of formData.entries()) {
                const val = value.trim();
                switch (key) {
                    case 'lanIp':
                        if (!val || !isValidIP(val)) return createToast(t('toast_please_input_correct_lanIP'), 'red');
                        data[key] = val;
                        break;
                    case 'lanNetmask':
                        if (!val || !isValidSubnetMask(val)) return createToast(t('toast_please_input_correct_subnet_mask'), 'red');
                        data[key] = val;
                        break;
                    case 'dhcpStart': {
                        if (data.lanDhcpType == 'DISABLE') break
                        if (!val || !isValidIP(val)) return createToast(t('toast_please_input_correct_start_ip'), 'red');
                        const lanIp = formData.get('lanIp')?.trim();
                        const netmask = formData.get('lanNetmask')?.trim();
                        if (!isSameSubnet(val, lanIp, netmask)) {
                            return createToast('DHCP ' + t('toast_start_ip_not_include'), 'red');
                        }

                        if (ipToInt(val) <= ipToInt(lanIp)) {
                            return createToast('DHCP ' + t('toast_start_ip_should_bigger_than_lanIP'), 'red');
                        }
                        data[key] = val;
                        break;
                    }
                    case 'dhcpEnd': {
                        if (data.lanDhcpType == 'DISABLE') break
                        if (!val || !isValidIP(val)) return createToast(t('toast_invalid_end_ip'), 'red');
                        const start = formData.get('dhcpStart')?.trim();
                        const lanIp = formData.get('lanIp')?.trim();
                        const netmask = formData.get('lanNetmask')?.trim();

                        if (!isSameSubnet(val, lanIp, netmask)) {
                            return createToast('DHCP ' + t('toast_end_ip_not_in_subnet'), 'red');
                        }

                        if (start === val) return createToast(t('toast_start_equals_end_ip'), 'red');
                        if (ipToInt(start) > ipToInt(val)) return createToast(t('toast_start_greater_than_end_ip'), 'red');
                        data[key] = val;
                        break;
                    }
                    case 'dhcpLease':
                        if (data.lanDhcpType == 'DISABLE') break
                        if (Number(val) <= 0) return createToast(t('toast_invalid_lease_time'), 'red');
                        data[key] = val;
                        break;
                    default:
                        break;
                }
            }

            const lanIp = formData.get('lanIp')?.trim();
            const netmask = formData.get('lanNetmask')?.trim();
            if (isValidIP(lanIp) && isValidSubnetMask(netmask)) {
                const dhcpStart = formData.get('dhcpStart')?.trim();
                const dhcpEnd = formData.get('dhcpEnd')?.trim();
                const networkAddr = getNetworkAddress(lanIp, netmask);
                const broadcastAddr = getBroadcastAddress(lanIp, netmask);

                // 网关 IP 不能是网络地址或广播地址
                if (lanIp === networkAddr || lanIp === broadcastAddr) {
                    return createToast(t('toast_gateway_is_network_or_broadcast'), 'red');
                }

                // DHCP 起始或结束地址不能是网络地址或广播地址
                if (dhcpStart === networkAddr || dhcpStart === broadcastAddr) {
                    return createToast('DHCP ' + t('toast_start_ip_is_network_or_broadcast'), 'red');
                }

                if (dhcpEnd === networkAddr || dhcpEnd === broadcastAddr) {
                    return createToast('DHCP ' + t('toast_end_ip_is_network_or_broadcast'), 'red');
                }

                // 网关地址不能落在 DHCP 分配范围内
                const lanInt = ipToInt(lanIp);
                const startInt = ipToInt(dhcpStart);
                const endInt = ipToInt(dhcpEnd);
                if (lanInt >= startInt && lanInt <= endInt) {
                    return createToast(t('toast_gateway_in_dhcp_range'), 'red');
                }
            }

            const res = await (await postData(cookie, {
                goformId: 'DHCP_SETTING',
                ...data
            })).json()

            if (res.result == 'success') {
                createToast(t('toast_set_success_reboot'), 'green')
                closeModal('#LANManagementModal')
                setTimeout(() => {
                    //循环等待
                    let newURL = 'http://' + data.lanIp + ':2333'
                    window.location.href = newURL
                }, 30000);
            } else {
                throw t('toast_set_failed')
            }
        }
        catch (e) {
            console.error(e.message)
            // createToast(e.message)
        }
    }

    collapseGen("#collapse_dhcp_switch", "#collapse_dhcp", null, async (status) => {
        const enableDHCP = document.querySelector('#enableDHCP')
        if (!enableDHCP) return
        enableDHCP.value = status == 'open' ? "SERVER" : "DISABLE"
    })

    //设备监控
    collapseGen("#collapse_device_mon_btn", "#collapse_device_mon", 'collapse_device_mon', async (status) => {
    })

    //改变刷新频率
    const changeRefreshRate = (e) => {
        const value = e.target.value
        if (value) {
            stopRefresh()
            REFRESH_TIME = value
            startRefresh()
            createToast(t('toast_current_refresh_rate') + "：" + (value / 1000).toFixed(2) + "S")
            //保存
            localStorage.setItem("refreshRate", value)
        }
    }

    //开关小核心
    const switchCpuCore = async (flag = true) => {
        const AD_RESULT = document.querySelector('#AD_RESULT')
        const shell = `
echo ${flag ? '1' : '0'} > /sys/devices/system/cpu/cpu0/online
echo ${flag ? '1' : '0'} > /sys/devices/system/cpu/cpu1/online
echo ${flag ? '1' : '0'} > /sys/devices/system/cpu/cpu2/online
echo ${flag ? '1' : '0'} > /sys/devices/system/cpu/cpu3/online
        `
        const result = await runShellWithRoot(shell)
        result.success ? createToast(t('toast_exe_success'), 'green') : createToast(t('toast_exe_failed'), 'red')

        AD_RESULT.innerHTML = result.content

    }

    //定时任务管理
    const clearAddTaskForm = () => {
        const form = document.querySelector('#AddTaskForm')
        form.id.value = '' // 清空ID
        form.id.disabled = false // 允许修改 ID
        form.date_time.value = '' // 清空时间
        form.repeatDaily.checked = false // 清空复选框
        form.action.value = '' // 清空动作参数
    }
    const setAddTaskForm = (task) => {
        const form = document.querySelector('#AddTaskForm')
        form.id.value = task.id
        form.id.disabled = true
        form.date_time.value = task.time
        form.repeatDaily.checked = task.repeatDaily
        form.action.value = JSON.stringify(task.actionMap || {}, null, 2)
    }

    const initScheduledTask = async () => {
        const btn = document.querySelector('#ScheduledTaskManagement')
        if (!btn) return null
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            showModal('#ScheduledTasksModal')
            handleInitialScheduledTasks()
        }
    }
    initScheduledTask()

    function appendTaskToList(task) {
        const SCHEDULED_TASK_LIST = document.querySelector('#SCHEDULED_TASK_LIST')
        const li = document.createElement('li')
        li.style.marginBottom = '10px'
        li.style.padding = '0 10px'
        li.style.boxSizing = 'border-box'
        li.style.width = '100%'
        li.style.overflow = 'hidden'

        li.innerHTML = `
    <div style="background: none;display: flex;width: 100%;margin-top: 10px;overflow: auto;" class="card-item">
      <div style="flex:1;margin-right: 10px;">
        <p><span>${t('task_name_label')}</span><span>${task.id}</span></p>
        <p><span>${t('trigger_time_label')}</span><span>${task.time}</span></p>
        <p><span>${t('last_exe')}</span><span>${task.lastRunTimestamp ? (new Date(task.lastRunTimestamp).toLocaleString('zh-cn').replaceAll('/', '-')) : t('not_exec')}${task.hasTriggered ? `（${t('exec_ed')}）` : ""}</span></p>
        <p><span>${t('repeat_daily_label')}</span><span>${task.repeatDaily ? t('yes') : t('no')}</span></p>
        <p><span>${t('action_param')}:</span></p>
        <p class="text_Area"></p>
      </div>
    </div>
    <div style="padding-bottom:10px;text-align: right;">
      <button class="btn editBtn" style="margin: 2px;padding: 4px 6px;" onclick="editTask('${task.id}')">${t('edit')}</button>
      <button class="btn deleteBtn" style="margin: 2px;padding: 4px 6px;">${t('delete')}</button>
    </div>
  `

        const textarea = document.createElement('textarea')
        textarea.disabled = true
        textarea.style.width = '100%'
        textarea.style.fontSize = '12px'
        textarea.style.padding = '6px'
        textarea.rows = 6
        textarea.value = JSON.stringify(task.actionMap || {}, null, 2)
        li.querySelector('.text_Area').appendChild(textarea)

        let timer = null
        let counter = 0
        // 删除功能
        li.querySelector('.deleteBtn').onclick = async () => {
            timer && clearTimeout(timer)
            timer = setTimeout(() => {
                li.querySelector('.deleteBtn').innerHTML = t('delete')
                counter = 0
            }, 1000)
            li.querySelector('.deleteBtn').innerHTML = t('are_you_conform')
            counter += 1
            if (counter >= 2) {
                try {
                    const res = await fetchWithTimeout(`${KANO_baseURL}/remove_task`, {
                        method: 'POST',
                        headers: {
                            ...common_headers,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ id: task.id })
                    })
                    const json = await res.json()
                    if (json.result === 'removed') {
                        createToast(t('toast_delete_success'), 'green')
                        handleInitialScheduledTasks()
                    } else {
                        createToast(t('toast_delete_failed'), 'red')
                    }
                } catch (e) {
                    console.error(e)
                    createToast(t('toast_opration_failed_network'), 'red')
                }
            }
        }

        SCHEDULED_TASK_LIST.appendChild(li)
    }

    const handleInitialScheduledTasks = async () => {
        const SCHEDULED_TASK_LIST = document.querySelector('#SCHEDULED_TASK_LIST')
        SCHEDULED_TASK_LIST.innerHTML = `<li style="backdrop-filter: none;padding-top: 15px;background:transparent;">
            <strong class="green" style="background:transparent;margin: 10px auto;margin-top: 0; display: flex;flex-direction: column;padding: 40px;">
                <span style="font-size: 50px;" class="spin">🌀</span>
                <span style="font-size: 16px;padding-top: 10px;">loading...</span>
            </strong>
        </li>`
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/list_tasks`, {
                method: 'GET',
                headers: common_headers
            })).json()
            if (res && res.tasks && res.tasks.length > 0) {
                SCHEDULED_TASK_LIST.innerHTML = ''
                //倒转
                res.tasks.reverse().forEach((task) => {
                    appendTaskToList(task)
                })
            } else {
                SCHEDULED_TASK_LIST.innerHTML = `<li style="padding:10px">${t('no_scheduled_tasks')}</li>`
            }
        }
        catch (e) {
            console.error(e)
            createToast(t('load_scheduled_task_failed_network'), 'red')
            SCHEDULED_TASK_LIST.innerHTML = ''
            return
        }
    }

    //添加定时任务
    const handleSubmitTask = async (e) => {
        e.preventDefault()
        const form = e.target
        const data = {
            id: form.id.value.trim(),
            time: form.date_time.value.trim(),
            repeatDaily: form.repeatDaily.checked,
            action: {}
        }

        try {
            data.action = form.action.value.trim()
                ? JSON.parse(form.action.value.trim())
                : {}
        } catch (e) {
            return createToast(t('toast_is_not_valid_json'), 'red')
        }

        try {
            const res = await fetchWithTimeout(`${KANO_baseURL}/add_task`, {
                method: 'POST',
                headers: {
                    ...common_headers,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(data)
            })

            const json = await res.json()
            if (json.result === 'success') {
                createToast(t('toast_save_success'), 'green')
                closeModal('#AddTaskModal', 300, () => {
                    showModal("#ScheduledTasksModal")
                })
                handleInitialScheduledTasks()

                //清除字段
                form.id.value = ''
                form.date_time.value = ''
                form.repeatDaily.checked = false
                form.action.value = ''
            } else {
                createToast(t('toast_add_failed'), 'red')
            }
        } catch (e) {
            console.error(e)
            createToast(t('toast_network_error'), 'red')
        }
    }

    const addTask = () => {
        clearAddTaskForm()
        showModal('#AddTaskModal')
    }

    const refreshTask = () => {
        handleInitialScheduledTasks()
    }

    const editTask = (id) => {
        closeModal("#ScheduledTasksModal", 300, async () => {
            clearAddTaskForm()
            const form = document.querySelector('#AddTaskForm')
            form.id.value = id
            //拿取最新数据
            try {
                const res = await fetchWithTimeout(`${KANO_baseURL}/get_task?id=${id}`, {
                    headers: {
                        ...common_headers,
                        'Content-Type': 'application/json'
                    },
                })
                const json = await res.json()
                //预填充表单
                setAddTaskForm(json)
                form.id.disabled = true // 禁止修改 ID
                setTimeout(() => {
                    showModal('#AddTaskModal')
                }, 100);
            } catch (e) {
                console.error(e)
                createToast(t('toast_request_error'), 'red')
            }
        })
    }

    const closeAddTask = () => {
        closeModal('#AddTaskModal', 300, () => {
            showModal("#ScheduledTasksModal")
            clearAddTaskForm()
        })
    }

    const fillAction = async (e, actionName, extraTarget = null) => {
        e.preventDefault()
        const curSlot = String(getKanoAtSlot())
        // 统一 OpenWrt 定时任务动作（无旧版 goformId）
        const actionList = {
            "转发设备信息": {
                "kano_do_sms_forward_action": "1"
            },
            "AT指令": {
                "kano_do_at_cmd_action": "1",
                "slot": curSlot,
                "cmd": ""
            },
            "user_shell": {
                "kano_do_user_shell_action": "1",
                "cmd": ""
            },
            "root_shell": {
                "kano_do_root_shell_action": "1",
                "cmd": ""
            },
            "打开数据": {
                "kano_do_root_shell_action": "1",
                "cmd": "svc data enable"
            },
            "关闭数据": {
                "kano_do_root_shell_action": "1",
                "cmd": "svc data disable"
            },
            "关机": {
                "kano_do_user_shell_action": "1",
                "cmd": "reboot -p"
            },
            "重启": {
                "kano_do_user_shell_action": "1",
                "cmd": "reboot"
            },
            "解锁基站": {
                "kano_do_cells_lock_action": "1",
                "slot": curSlot,
                "cmd": "unlock_all"
            },
            "锁基站": {
                "kano_do_cells_lock_action": "1",
                "slot": curSlot,
                "cmd": "lock",
                "rat": "",
                "freq": "",
                "pci": ""
            },
            "解锁所有频段": {
                "kano_do_bands_lock_action": "1",
                "slot": curSlot,
                "cmd": "unlock_all"
            },
            "锁频段": {
                "kano_do_bands_lock_action": "1",
                "slot": curSlot,
                "cmd": "lock",
                "rat": "",
                "bands": ""
            },
            "发送短信": {
                "kano_do_send_sms_action": "1",
                "slot": curSlot,
                "number": "",
                "body": ""
            },
            "开启WIFI": {
                "kano_do_wifi_action": "1",
                "enabled": "1"
            },
            "关闭WIFI": {
                "kano_do_wifi_action": "1",
                "enabled": "0"
            },
            "5G/4G/3G": {
                "kano_do_net_mode_action": "1",
                "slot": curSlot,
                "mode": "auto"
            },
            "5G NSA": {
                "kano_do_net_mode_action": "1",
                "slot": curSlot,
                "mode": "nsa"
            },
            "5G SA": {
                "kano_do_net_mode_action": "1",
                "slot": curSlot,
                "mode": "sa"
            },
            "仅4G": {
                "kano_do_net_mode_action": "1",
                "slot": curSlot,
                "mode": "4g"
            },
            "切SIM卡": {
                "kano_do_sim_switch_action": "1",
                "target": extraTarget != null ? String(extraTarget) : "0"
            },
            "切SIM卡1": {
                "kano_do_sim_switch_action": "1",
                "target": "0"
            },
            "切SIM卡2": {
                "kano_do_sim_switch_action": "1",
                "target": "1"
            }
        }
        const taskAction = document.querySelector('#taskAction')
        if (!taskAction) return
        const action = actionList[actionName]
        if (action) {
            if (actionName == "发送短信") {
                const { el, close } = createFixedToast('kano_sms_body', `
                <div style="pointer-events:all;width:80vw;max-width:300px;">
                <div class="title" style="margin:0" data-i18n="please_input_sms_body_and_phone">${t('please_input_sms_body_and_phone')}</div>
                <input type="text" id="KANO_SMS_PHONE_NUMBER_FORWARD" style="padding:6px;width:100%;margin:10px 0" data-i18n-placeholder="phone_number" placeholder="${t("phone_number")}" ></input>
                <textarea data-i18n-placeholder="sms_content" placeholder="${t("sms_content")}" id="KANO_SMS_TEXT_FORWARD" style="padding:4px;width:100%;box-sizing:border-box;min-height: 10em;"></textarea>
                <div style="display:flex;gap:10px">
                    <button id="close_sms_body_toast_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="confirm_btn">${t("confirm_btn")}</button>
                    <button id="close_sms_body_toast_btn1" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="cancel_btn">${t("cancel_btn")}</button>
                </div>
                </div>
                `, 'red')
                const btn = el.querySelector('#close_sms_body_toast_btn')
                const btn2 = el.querySelector('#close_sms_body_toast_btn1')
                const phone = el.querySelector("#KANO_SMS_PHONE_NUMBER_FORWARD")
                const text = el.querySelector("#KANO_SMS_TEXT_FORWARD")

                if (!btn && !btn2 && !text && !phone) {
                    close()
                    return
                }
                btn2.onclick = () => {
                    close()
                }
                if (taskAction) {
                    try {
                        const data = JSON.parse(taskAction.value.trim())
                        if (data.number) phone.value = data.number
                        if (data.body) text.value = data.body
                    } catch (e) {}
                }
                btn.onclick = () => {
                    const parsedVal = text.value.trim()
                    const parsedPhone = phone.value.trim()
                    if (!parsedPhone || !/^\+?[0-9]+$/.test(parsedPhone)) return createToast(t("please_input_correct_phone_number"), 'pink')
                    if (!parsedVal) return createToast(t("sms_content_not_empty"), 'pink')
                    action.number = parsedPhone
                    action.body = parsedVal
                    taskAction.value = JSON.stringify(action, null, 2)
                    createToast(t("toast_save_success"), 'pink')
                    close()
                }
                return
            }

            if (actionName == "转发设备信息") {
                try {
                    const { enabled } = await (await fetch(`${KANO_baseURL}/sms_forward_enabled`, {
                        method: 'GET',
                        headers: common_headers
                    })).json()
                    if (enabled != "1") {
                        return createToast(t("action_forward_dev_info_notice") + "<br>" + t("action_forward_dev_info_notice_fail"), "pink", 5000)
                    }
                } catch (e) {
                    console.error("获取短信转发信息失败：", e)
                    return createToast(t('client_mgmt_fetch_error', 'pink'))
                }
            }

            if (actionName == "锁基站") {
                createFormToast({
                    id: 'kano_fill_task_action_form',
                    title: t('lock_cell_title'),
                    fields: [
                        {
                            name: 'rat',
                            label: "RAT",
                            type: 'select',
                            options: [
                                { value: 'LTE', label: '4G' },
                                { value: 'NR', label: '5G' }
                            ]
                        },
                        {
                            name: 'freq',
                            label: "FREQ",
                            type: 'text',
                            placeholder: "FREQ"
                        },
                        {
                            name: 'pci',
                            label: "PCI",
                            type: 'text',
                            placeholder: "PCI"
                        }
                    ]
                }, async (formData, close) => {
                    if (!formData.rat) return createToast(t('toast_data_not_filling_done'), 'pink')
                    if (!formData.freq) return createToast(t('toast_data_not_filling_done'), 'pink')
                    if (!formData.pci) return createToast(t('toast_data_not_filling_done'), 'pink')
                    action.rat = formData.rat
                    action.freq = formData.freq
                    action.pci = formData.pci
                    taskAction.value = JSON.stringify(action, null, 2)
                    createToast(t('toast_oprate_success'), 'green')
                    close()
                })
                return
            }

            if (actionName == "锁频段") {
                createFormToast({
                    id: 'kano_fill_task_action_form',
                    title: t('lock_band_title'),
                    fields: [
                        {
                            name: 'rat',
                            label: "RAT",
                            type: 'select',
                            options: [
                                { value: 'LTE', label: '4G' },
                                { value: 'NR', label: '5G' }
                            ]
                        },
                        {
                            name: 'bands_lte',
                            label: "4G",
                            type: 'checkbox-group',
                            options: [
                                { value: '1', label: 'B1' },
                                { value: '3', label: 'B3' },
                                { value: '5', label: 'B5' },
                                { value: '8', label: 'B8' },
                                { value: '34', label: 'B34' },
                                { value: '38', label: 'B38' },
                                { value: '39', label: 'B39' },
                                { value: '40', label: 'B40' },
                                { value: '41', label: 'B41' },
                            ]
                        },
                        {
                            name: "bands_5g",
                            label: "5G",
                            type: 'checkbox-group',
                            options: [
                                { value: '1', label: 'N1' },
                                { value: '5', label: 'N5' },
                                { value: '8', label: 'N8' },
                                { value: '28', label: 'N28' },
                                { value: '41', label: 'N41' },
                                { value: '78', label: 'N78' }
                            ]
                        }

                    ]
                }, async (formData, close) => {
                    console.log("formData:", formData)
                    if (!formData.rat) return createToast(t('toast_data_not_filling_done'), 'pink')
                    action.rat = formData.rat
                    const bands_lte = formData.bands_lte ? formData.bands_lte.join(',') : ''
                    const bands_5g = formData.bands_5g ? formData.bands_5g.join(',') : ''
                    if (formData.rat == 'LTE' && !bands_lte) return createToast(t('toast_data_not_filling_done'), 'pink')
                    if (formData.rat == 'NR' && !bands_5g) return createToast(t('toast_data_not_filling_done'), 'pink')
                    console.log("bands_lte:", bands_lte, "bands_5g:", bands_5g)
                    action.bands = formData.rat == 'LTE' ? bands_lte : bands_5g
                    taskAction.value = JSON.stringify(action, null, 2)
                    createToast(t('toast_oprate_success'), 'green')
                    close()
                })
                return
            }

            if (actionName == "AT指令") {
                createFormToast({
                    id: 'kano_fill_task_action_form',
                    title: t('at_cmd'),
                    fields: [
                        {
                            name: 'cmd',
                            label: t('at_cmd'),
                            type: 'textarea',
                            placeholder: "AT+CREG?",
                            minHeight: '8em'
                        }
                    ]
                }, async (formData, close) => {
                    if (!formData.cmd) return createToast(t('toast_data_not_filling_done'), 'pink')
                    action.cmd = formData.cmd
                    taskAction.value = JSON.stringify(action, null, 2)
                    createToast(t('toast_oprate_success'), 'green')
                    close()
                })
                return
            }

            if (actionName == "user_shell" || actionName == "root_shell") {
                createFormToast({
                    id: 'kano_fill_task_action_form',
                    title: "Shell Command",
                    fields: [
                        {
                            name: 'cmd',
                            label: "Command",
                            type: 'textarea',
                            placeholder: "Enter shell command...",
                            minHeight: '10em'
                        }
                    ]
                }, async (formData, close) => {
                    if (!formData.cmd) return createToast(t('toast_data_not_filling_done'), 'pink')
                    action.cmd = formData.cmd
                    taskAction.value = JSON.stringify(action, null, 2)
                    createToast(t('toast_oprate_success'), 'green')
                    close()
                })
                return
            }

            if (actionName != "发送短信") {
                taskAction.value = JSON.stringify(action, null, 2)
            }
        }
    }

    //拖拽上传插件
    (() => {
        const dropZone = document.getElementById('pluginDropZone');

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.style.border = '2px dashed #007bff';
        });

        dropZone.addEventListener('dragleave', () => {
            dropZone.style.border = '2px solid transparent';
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.style.border = '2px solid transparent';
            const files = e.dataTransfer.files;

            if (files.length > 0) {
                const fakeEvent = {
                    target: {
                        files: files
                    }
                };
                handlePluginFileUpload(fakeEvent);
            }
        });

    })()


    //插件上传
    const handlePluginFileUpload = (event) => {
        return new Promise((resolve, reject) => {
            const file = event.target.files[0];

            if (!file) return;

            if (file.size > 10240 * 1024) {
                const msg = `${t('toast_file_size_not_over_than')}${10240}KB！`
                createToast(msg, 'red')
                reject({ msg, data: null })
                return
            }

            const reader = new FileReader();
            reader.readAsText(file);

            reader.onload = (e) => {
                const str = e.target.result;
                const custom_head = document.querySelector("#custom_head");
                if (!custom_head) return;

                const pluginRegex = /<!--\s*\[KANO_PLUGIN_START\]\s*(.*?)\s*-->([\s\S]*?)<!--\s*\[KANO_PLUGIN_END\]\s*\1\s*-->/g;

                let matched = false;
                let match;
                let msgs = ''
                while ((match = pluginRegex.exec(str)) !== null) {
                    console.log("匹配到一个插件集");

                    matched = true;

                    const pluginName =
                        (match[1].trim() || match[3].trim() || file.name).replace(/-->/g, "").trim();
                    const pluginContent = match[2].trim();

                    custom_head.value += `<!-- [KANO_PLUGIN_START] ${pluginName} -->\n${pluginContent}\n<!-- [KANO_PLUGIN_END] ${pluginName} -->\n\n`;

                    if (!plugins.some(el => el.name === pluginName)) {
                        plugins.push({
                            name: pluginName,
                            content: pluginContent
                        });
                    } else {
                        //替换插件
                        let index = plugins.findIndex(el => el.name === pluginName)
                        if (index !== -1) {
                            plugins[index] = {
                                name: pluginName,
                                content: pluginContent
                            }
                            msgs += `<p>${t('plugin_override_mod')}</p>`
                        }
                    }
                }
                if (msgs) {
                    createToast(msgs, 'pink', 5000)
                }

                if (matched) {
                    createToast(t('toast_add_success_save_to_submit'), 'green');
                    resolve({ msg: 'added as plugin set' });
                } else {
                    // 不含插件头尾，手动包裹整个为一个插件
                    const pluginName = file.name;
                    custom_head.value += `<!-- [KANO_PLUGIN_START] ${pluginName} -->\n${str}\n<!-- [KANO_PLUGIN_END] ${pluginName} -->\n\n\n\n`;
                    if (!plugins.some(el => el.name === pluginName)) {
                        plugins.push({
                            name: pluginName,
                            content: str
                        });
                        createToast(t('toast_add_success_save_to_submit'), 'pink');
                    } else {
                        let index = plugins.findIndex(el => el.name === pluginName)
                        if (index !== -1) {
                            plugins[index] = {
                                name: pluginName,
                                content: str
                            }
                            createToast(`${t('plugin_override_mod')}`, 'pink')
                        }
                    }
                    resolve({ msg: 'added as single plugin' });
                }

                renderPluginList();
            }
        })
    }

    const exportPlugin = () => {
        try {
            if (!currentEditPluginItem) throw Error("plugin not found")
            const b = new Blob([currentEditPluginItem.content], { type: 'text/plain' })
            saveAs(b, `${currentEditPluginItem.name}`)
            createToast(t("download_ing"))
        } catch (e) {
            console.error(e)
            createToast(t('download_failed'), 'red')
        }
    }

    //插件导出
    const pluginExport = async () => {
        try {
            const { text } = await (await fetch(`${KANO_baseURL}/get_custom_head`, {
                headers: common_headers
            })).json()
            if (text) {
                const b = new Blob([text], { type: 'text/plain' })
                const date = (new Date()).toLocaleString("zh-cn").replaceAll(" ", "_").replaceAll("/", "_").replaceAll(":", "_")
                saveAs(b, `UFI-TOOLS_Plugins_${date}.txt`)
            }
        } catch (e) {
            console.error(e)
            createToast(t('toast_get_plugin_failed_check_network'), 'red')
        }
    }

    const onPluginBtn = () => {
        document.querySelector('#pluginFileInput')?.click()
    }

    //初始化插件功能
    let sortable_plugin = null
    let plugins = []
    let currentEditPluginItem = null
    window.ufi_plugins = plugins

    const renderPluginList = () => {
        const listEl = document.getElementById('sortable-list')
        const custom_head = document.querySelector('#custom_head')

        listEl.innerHTML = ''

        plugins.forEach((item, index) => {
            const el = document.createElement('li')
            el.dataset.index = index
            el.style.display = "flex"
            el.style.justifyContent = "space-between"
            el.style.alignItems = "center"
            el.style.width = "100%"
            el.style.gap = "10px"

            const deleteBtn = document.createElement('div')
            deleteBtn.style.height = '20px'
            deleteBtn.classList.add('drag-option', 'delete-btn')
            deleteBtn.innerHTML = `<svg width="20px" height="20px" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg"><path fill="var(--dark-text-color)" d="M736 352.032L736.096 800h-0.128L288 799.968 288.032 352 736 352.032zM384 224h256v64h-256V224z m448 64h-128V202.624C704 182.048 687.232 160 640.16 160h-256.32C336.768 160 320 182.048 320 202.624V288H192a32 32 0 1 0 0 64h32V799.968C224 835.296 252.704 864 288.032 864h447.936A64.064 64.064 0 0 0 800 799.968V352h32a32 32 0 1 0 0-64z"  /><path fill="var(--dark-text-color)" d="M608 690.56a32 32 0 0 0 32-32V448a32 32 0 1 0-64 0v210.56a32 32 0 0 0 32 32M416 690.56a32 32 0 0 0 32-32V448a32 32 0 1 0-64 0v210.56a32 32 0 0 0 32 32"  /></svg>`
            deleteBtn.onclick = () => {
                plugins.splice(index, 1)
                createToast(`${t('deleted_plugin')}：${item.name}，${t('save_to_apply')}！`)
                renderPluginList() // 重新渲染
            }

            const sortBtn = document.createElement('div')
            sortBtn.classList.add('handle', 'drag-option')
            sortBtn.style.height = '20px'
            sortBtn.innerHTML = `<svg width="20px" height="20px" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg"><path fill="var(--dark-text-color)" d="M909.3 506.3L781.7 405.6c-4.7-3.7-11.7-0.4-11.7 5.7V476H548V254h64.8c6 0 9.4-7 5.7-11.7L517.7 114.7c-2.9-3.7-8.5-3.7-11.3 0L405.6 242.3c-3.7 4.7-0.4 11.7 5.7 11.7H476v222H254v-64.8c0-6-7-9.4-11.7-5.7L114.7 506.3c-3.7 2.9-3.7 8.5 0 11.3l127.5 100.8c4.7 3.7 11.7 0.4 11.7-5.7V548h222v222h-64.8c-6 0-9.4 7-5.7 11.7l100.8 127.5c2.9 3.7 8.5 3.7 11.3 0l100.8-127.5c3.7-4.7 0.4-11.7-5.7-11.7H548V548h222v64.8c0 6 7 9.4 11.7 5.7l127.5-100.8c3.7-2.9 3.7-8.5 0.1-11.4z" /></svg>`

            const text = document.createElement('span')
            text.innerHTML = item.disabed ? `<del style="opacity:.6">${item.name}</del>` : item.name
            text.style.padding = '2px 6px'

            text.onclick = () => {
                const editSinglePlugin = document.querySelector('#editSinglePlugin')
                if (editSinglePlugin) {
                    const currentItem = item
                    currentEditPluginItem = item
                    document.querySelector('#currentPluginName').textContent = currentItem.name
                    showModal('#editSinglePluginModal')
                    editSinglePlugin.value = currentItem.content
                    const submitEditSinglePlugin = document.querySelector('#submitEditSinglePlugin')
                    if (submitEditSinglePlugin) {
                        submitEditSinglePlugin.onclick = () => {
                            const index = plugins.findIndex(el => el.name == currentItem.name)
                            if (index != -1 && plugins[index]) {
                                plugins[index].content = editSinglePlugin.value
                                const arr = editSinglePlugin.value.split('\n')
                                if (arr[0].includes("[kano_disabled]") && arr[arr.length - 1].includes("[kano_disabled]")) {
                                    plugins[index].disabed = true
                                } else {
                                    plugins[index].disabed = false
                                }
                                renderPluginList()
                                closeModal('#editSinglePluginModal')
                                editSinglePlugin.value = ''
                                document.querySelector('#currentPluginName').textContent = ''
                                createToast(t('toast_add_success_save_to_submit'), 'pink')
                            }
                        }
                    }
                }
            }

            el.appendChild(sortBtn)
            el.appendChild(text)
            el.appendChild(deleteBtn)
            listEl.appendChild(el)
        })

        const enablePlugin = (flag = false) => {
            const editSinglePlugin = document.querySelector('#editSinglePlugin')
            if (editSinglePlugin) {
                const arr = editSinglePlugin.value.split('\n')
                if (arr[0].includes("[kano_disabled]")) {
                    arr.shift()
                }
                if (arr[arr.length - 1].includes("[kano_disabled]")) {
                    arr.pop()
                }
                editSinglePlugin.value = arr.join('\n')
                !flag && createToast(t('enabled') + "," + t('save_to_apply'))
            }
        }

        const disablePlugin = (flag = false) => {
            const editSinglePlugin = document.querySelector('#editSinglePlugin')
            if (editSinglePlugin) {
                enablePlugin(true)
                editSinglePlugin.value = "<!-- [kano_disabled]\n" + editSinglePlugin.value + "\n[kano_disabled] -->"
                !flag && createToast(t('disabled') + "," + t('save_to_apply'))
            }
        }

        //挂载
        window.disablePlugin = disablePlugin
        window.enablePlugin = enablePlugin

        // 初始化或重新绑定拖拽
        if (sortable_plugin && sortable_plugin.destroy) {
            sortable_plugin.destroy()
            sortable_plugin = null
        }

        sortable_plugin = new Sortable(listEl, {
            animation: 150,
            handle: '.handle',
            onEnd: (evt) => {
                const moved = plugins.splice(evt.oldIndex, 1)[0]
                plugins.splice(evt.newIndex, 0, moved)
                renderPluginList() // 拖动后重新渲染
            }
        })

        // 同步 textarea 内容
        custom_head.value = plugins.map(item =>
            `<!-- [KANO_PLUGIN_START] ${item.name} -->\n${item.content}\n<!-- [KANO_PLUGIN_END] ${item.name} -->\n\n\n\n`
        ).join('')

        // 同步插件数量
        const PLUGINS_NUM = document.querySelector('#PLUGINS_NUM')
        if (PLUGINS_NUM) PLUGINS_NUM.innerHTML = plugins.length
    }

    const initPluginSetting = async () => {
        const btn = document.querySelector('#PLUGIN_SETTING')
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
            return null
        }
        btn.style.backgroundColor = 'var(--dark-btn-color)'
        btn.onclick = async () => {
            showModal('#PluginModal')

            try {
                const { text } = await (await fetch(`${KANO_baseURL}/get_custom_head`, {
                    headers: common_headers
                })).json()
                const custom_head = document.querySelector('#custom_head')
                custom_head.value = text || ''

                // 提取插件
                const pluginRegex = /<!--\s*\[KANO_PLUGIN_START\]\s*(.*?)\s*-->([\s\S]*?)<!--\s*\[KANO_PLUGIN_END\]\s*\1\s*-->/g;
                plugins.length = 0
                let match
                while ((match = pluginRegex.exec(text)) !== null) {
                    const name = match[1].trim()
                    const content = match[2].trim()
                    const disabed = content.includes('[kano_disabled]')
                    plugins.push({ name, content, disabed })
                }

                renderPluginList() // 初始化渲染
            } catch (e) {
                console.error(e)
                createToast(t('toast_get_plugin_failed'), 'red')
            }
        }
    }
    initPluginSetting()

    const clearPluginText = () => {
        const custom_head = document.querySelector('#custom_head')
        custom_head.value = ''
        createToast(t('toast_clear_success_save_to_submit'), 'green')
        plugins.length = 0
        renderPluginList()
    }

    const savePluginSetting = async (e) => {
        const custom_head = document.querySelector('#custom_head')
        if ((await initRequestData())) {
            setCustomHead(custom_head.value?.trim() || '').then(async ({ result, error }) => {
                if (result != "success") {
                    if (error)
                        createToast(error, 'red')
                    else
                        createToast(t('plugin_save_fail_network'), 'red')
                } else {
                    createToast(t('save_plugin_success_refresh'), 'green')
                    closeModal('#PluginModal')
                    setTimeout(() => {
                        location.reload()
                    }, 2000)
                }
            })
        } else {
            createToast(t("not_login_not_save_plugin"), 'yellow')
        }
    }

    const handleDisableFOTA = async () => {
        const AD_RESULT = document.querySelector('#AD_RESULT')
        try {
            //看看是不是开启了高级功能
            AD_RESULT.innerHTML = `<strong class="green" style="font-size: 12px;">${t('disable_update_ing')}...</strong>`
            if (await checkAdvancedFunc()) {
                createToast(t('toast_advanced_checked'), '')
                let res0 = await runShellWithRoot("pm disable com.zte.zdm")
                let res1 = await runShellWithRoot("pm uninstall -k --user 0 com.zte.zdm ")
                let res2 = await runShellWithRoot("pm uninstall -k --user 0 cn.zte.aftersale")
                let res3 = await runShellWithRoot("pm uninstall -k --user 0 com.zte.zdmdaemon")
                let res4 = await runShellWithRoot("pm uninstall -k --user 0 com.zte.zdmdaemon.install")
                let res5 = await runShellWithRoot("pm uninstall -k --user 0 com.zte.analytics")
                let res6 = await runShellWithRoot("pm uninstall -k --user 0 com.zte.neopush")
                let res7 = await runShellWithRoot("am force-stop com.zte.zdm")
                AD_RESULT.innerHTML = `
                <div style="min-width:200px;font-size:12px">
                <p>${t('advanced_checked_disabled_update')}</p>
                <p>${res0.content}</p>
                <p>${res1.content}</p>
                <p>${res2.content}</p>
                <p>${res3.content}</p>
                <p>${res4.content}</p>
                <p>${res5.content}</p>
                <p>${res6.content}</p>
                <p>${res7.content}</p>
                </div>`
            } else {
                createToast(t('toast_not_enabled_advanced_tools'), '')
                let adb_status = await adbKeepAlive()
                if (!adb_status) {
                    AT_RESULT.innerHTML = ""
                    return createToast(t('toast_ADB_not_init'), 'red')
                }
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/disable_fota`, {
                    method: 'get',
                    headers: common_headers
                })).json()
                if (!res.error) {
                    createToast(t('update_has_disabled'), 'green')
                    AD_RESULT.innerHTML = `<strong class="green" style="font-size: 12px;">${t('use_adb_to_disabled_update')}</strong>`
                } else {
                    createToast(t('update_disabled_failed'), 'red')
                    AD_RESULT.innerHTML = `<strong class="red" style="font-size: 12px;">${t('update_disabled_failed')}</strong>`
                }
            }
        } catch (e) {
            console.error(e)
            AD_RESULT.innerHTML = `<strong class="red" style="font-size: 12px;">${t('update_disabled_failed')}</strong>`
            createToast(t('error'), 'red')
        }
    }

    const getBoot = async () => {
        try {
            const AD_RESULT = document.querySelector('#AD_RESULT')
            AD_RESULT.innerHTML = ''
            const res = await runShellWithRoot("getprop ro.boot.slot_suffix")
            let ab = res.content.includes('a') ? "A" : "B"
            createToast(`${t('your_boot_slot')}：${ab}`, '')
            await runShellWithRoot('mkdir /data/data/com.minikano.f50_sms/files/uploads')
            const outFile = `boot_${ab.toLowerCase()}.img`
            await runShellWithRoot(`rm -f /data/data/com.minikano.f50_sms/files/uploads/${outFile}`)
            const command = `dd if=/dev/block/by-name/boot_${ab.toLowerCase()} of=/data/data/com.minikano.f50_sms/files/uploads/${outFile}`
            let result = await runShellWithRoot(command)
            if (result.success) {
                AD_RESULT.innerHTML = `<strong style="font-size: 12px;">${t('your_boot_slot')}：${ab}，${t('downloading')}：boot_${ab}.img...</strong>`
            }
            //开始下载
            const outLink = `/api/uploads/${outFile}`
            const a = document.createElement('a')
            a.href = outLink
            a.download = outFile
            a.click()
        } catch {
            createToast(t("error"), 'red')
        }
    }

    let cellularSpeedFlag = false;
    let cellularSpeedController = null;
    let loopCellularTimer = null;
    let isCellularTestLooping = false;
    let totalBytes = 0;
    let isSingleTesting = false
    const getCellularStartBtn = () => document.querySelector('#CellularTestModal #startSpeedBtn')
    const singleTest = debounce((e) => {
        isSingleTesting = true
        if (cellularSpeedFlag) {
            isSingleTesting = false
        }
        startCellularTestRealtime(e, true)
    }, 500)

    function runSingleTest(e) {
        singleTest(e)
    }

    async function startCellularTestRealtime(e, flag = false) {
        if (isCellularTestLooping && e) {
            return
        }
        const isSingleRun = flag === true
        let runBytes = 0
        try {
            if (!cellularSpeedFlag) {
                flag && (totalBytes = 0)
            }
            const resultEl = document.getElementById('CellularTestResult');
            const url = document.getElementById('CellularTestUrl').value.trim();
            const rawThreadNum = Number(document.querySelector('#thread_num').textContent);

            if (!url) {
                createToast(t('cellular_pls_input_url'), 'red');
                return;
            }

            if (cellularSpeedFlag) {
                // 停止测速
                cellularSpeedController?.abort();
                createToast(t('speedtest_aborted'), 'orange');
                cellularSpeedFlag = false;
                e && (e.target.innerText = t('speedtest_start_btn'));
                return;
            }

            // 启动测速
            cellularSpeedFlag = true;
            cellularSpeedController = new AbortController();

            const maxThreadNum = 5;
            const batchSize = 8;
            const threadNum = Math.min(rawThreadNum, maxThreadNum);

            if (rawThreadNum > maxThreadNum) {
                createToast(`${t('thread_imit')} ${maxThreadNum},${t('avoid_overload')}`, 'orange');
            }

            e && (e.target.innerText = t('speedtest_stop_btn'));
            resultEl.innerHTML = `${t('speed_test_ing')} (${threadNum} ${t('thread')})...<br/><span>${t('preparing')}...</span>`;

            let startTime = performance.now();
            let lastUpdateTime = startTime;
            let lastBytes = 0;
            let firstResponseReceived = false;

            const readTasks = [];

            // 分批发起测速请求，并立即开始读取
            for (let i = 0; i < threadNum; i++) {
                const testUrl = `${KANO_baseURL}/proxy/--${url}?t=${Math.random()}`;

                const task = (async () => {
                    try {
                        const res = await fetch(testUrl, {
                            signal: cellularSpeedController.signal,
                            cache: 'no-store',
                        });

                        const reader = res.body?.getReader();
                        if (!reader) return;

                        while (true) {
                            const { done, value } = await reader.read();
                            if (done) break;

                            totalBytes += value.length;
                            runBytes += value.length;

                            if (!firstResponseReceived && value.length > 0) {
                                firstResponseReceived = true;
                            }
                        }
                    } catch (_) {
                        // 忽略异常
                    }
                })();

                readTasks.push(task);

                // 批处理延迟，避免同时连接过多
                if ((i + 1) % batchSize === 0) {
                    await new Promise(res => setTimeout(res, 100));
                }
            }

            // 每 100ms 更新一次速度
            const interval = setInterval(() => {
                const now = performance.now();
                const deltaTime = (now - lastUpdateTime) / 1000;
                const deltaBytes = totalBytes - lastBytes;
                const speedMbps = (deltaBytes * 8 / 1024 / 1024) / deltaTime;

                resultEl.innerHTML = `
            ${t('cellular_speed_test_thread')}${rawThreadNum}<br/>
            ${t('speedtest_current_speed')}: ${speedMbps.toFixed(2)} Mbps<br/>
            ${t('speedtest_total_download')}: ${(totalBytes / 1024 / 1024).toFixed(2)} MB
        `;
                lastUpdateTime = now;
                lastBytes = totalBytes;
            }, 100);

            // 响应慢提示
            setTimeout(() => {
                if (!firstResponseReceived && cellularSpeedFlag) {
                    resultEl.innerHTML += `<br/><span>${t('cellular_speed_test_slow')}</span>`;
                }
            }, 2000);

            try {
                await Promise.all(readTasks);
            } catch (_) {
                // 忽略中断异常
            }

            clearInterval(interval);
            cellularSpeedFlag = false;
            e && (e.target.innerText = t('speedtest_start_btn'));

            const totalTime = (performance.now() - startTime) / 1000;
            const avgSpeed = ((runBytes * 8) / 1024 / 1024) / totalTime;

            if (runBytes === 0) {
                resultEl.innerHTML += `<br/><span style="color:red;">${t('cellular_speed_test_failed')}</span>`;
            } else {
                resultEl.innerHTML += `<br/>${t('speedtest_avg_speed')}: ${avgSpeed.toFixed(2)} Mbps`;
            }

            // 循环测速
            if (!isCellularTestLooping) return;
            loopCellularTimer = setTimeout(() => {
                if (isCellularTestLooping) startCellularTestRealtime(); // 不传 e
            }, 500);
        } finally {
            if (isSingleRun) {
                isSingleTesting = false
            }
        }
    }

    const loopTest = debounce((event) => {
        const btn = event.target;
        const startBtn = getCellularStartBtn()

        if (isSingleTesting) {
            return
        }

        isCellularTestLooping = !isCellularTestLooping;

        if (isCellularTestLooping) {
            btn.innerText = t('loop_mode_stop');
            totalBytes = 0
            startBtn && (startBtn.disabled = true)
            startCellularTestRealtime();
        } else {
            btn.innerText = t('loop_mode_start');
            clearTimeout(loopCellularTimer);
            cellularSpeedController?.abort();
            cellularSpeedFlag = false;
            startBtn && (startBtn.disabled = false)
        }
    }, 500)

    function handleCellularLoopMode(event) {
        loopTest(event)
    }

    function closeCellularTest(selector) {
        closeModal(selector);
        isCellularTestLooping = false;
        clearTimeout(loopCellularTimer);
        cellularSpeedController?.abort();
        cellularSpeedFlag = false;
        const startBtn = getCellularStartBtn()
        startBtn && (startBtn.disabled = false)
    }

    const onThreadNumChange = (event) => {
        document.querySelector('#thread_num').innerHTML = event.target.value;
    };

    const initCellularSpeedTestBtn = async () => {
        const btn = document.querySelector('#CellularSpeedTestBtn')
        const stor = localStorage.getItem("cellularTestUrl")
        if (stor) {
            const CellularTestUrl = document.querySelector('#CellularTestUrl')
            CellularTestUrl && (CellularTestUrl.value = stor)
        }
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            return null
        }
        btn.onclick = async () => {
            showModal('#CellularTestModal')
        }
    }
    initCellularSpeedTestBtn()

    const saveCellularTestUrl = (e) => {
        const target = e.target
        if (target?.value?.trim()) {
            localStorage.setItem("cellularTestUrl", target.value.trim())
        }
    }

    //从插件商店下载插件并安装
    const installPluginFromStore = async (url, name) => {
        const { close, el } = createFixedToast('download_ing', t('download_ing'))
        try {
            const res = await fetchWithTimeout(`${KANO_baseURL}/proxy/--${url}`, {
                method: 'GET',
            })
            if (!res.ok) {
                createToast(t('download_failed'), 'red')
                close()
                return
            }
            const text = await res.text()
            createToast(t('install_ing'), 'pink', 3000, () => {
                close() // 关闭下载中提示
            })
            await handlePluginFileUpload({
                target: {
                    files: [new File([text], name, { type: 'text/plain' })]
                }
            })
        } catch {
            createToast(t('download_failed'), 'red')
        } finally {
            close()
        }
    }

    //渲染插件
    const renderPluginItems = (items, download_url) => {
        const items_el = document.querySelector('#plugin_store .plugin-items')
        items_el.innerHTML = '' //清空之前的内容
        items.forEach(plugin => {
            const exsits_plugin_index = plugins.findIndex(el => el.name == plugin.name)
            const li = document.createElement('li')
            li.className = 'plugin-item'
            li.innerHTML = `
                            <div class="plugin-title">
                            ${plugin.name}
                            </div>
                            <div class="info">
                                <span>MD5:${plugin?.hash_info?.md5}</span><br>
                                <span>last-modified: ${new Date(plugin?.modified).toLocaleString('zh-cn')}</span>
                            </div>
                            <div class="actions">
                                <button style="background:${exsits_plugin_index === -1 ? '' : 'var(--dark-btn-color-active)'}" onclick="installPluginFromStore('${download_url}/${plugin.name}','${plugin.name}')">${exsits_plugin_index === -1 ? t('one_click_install') : t('reinstall')}</button>
                                <button onclick="downloadUrl('${download_url}/${plugin.name}')">${t('only_download')}</button>
                            </div>
                        `
            items_el.appendChild(li)
        })
    }

    const scrollToElementWithScrollContainerAndElement = ({ scrollContainer, el, highLightKeyWord }) => {
        // 计算 el 相对于 scrollContainer 的位置
        const topOffset = -15
        const elTop = el.getBoundingClientRect().top;
        const containerTop = scrollContainer.getBoundingClientRect().top;
        const relativeTop = elTop - containerTop + scrollContainer.scrollTop + topOffset;

        // 平滑滚动到该位置
        scrollContainer.scrollTo({
            top: relativeTop,
            behavior: 'smooth'
        });
        if (highLightKeyWord) {
            //高亮此插件
            let outerEl = el.parentElement
            outerEl.style.boxShadow = '0 0 4px 1px yellow'
            setTimeout(() => {
                outerEl.style.boxShadow = ''
            }, 5000);
        }
    }

    //搜索插件，滚动到合适位置
    const scrollToElement = (elementsName = '#plugin_store .plugin-title', keyword, highLightKeyWord = true) => {
        let found = false
        let foundList = []
        let scrollContainer = null
        document.querySelectorAll(elementsName).forEach(el => {
            const find = el.textContent?.toLowerCase()?.includes(keyword?.toLowerCase())
            if (find) {
                // 找到最近的可滚动容器
                scrollContainer = el.parentElement;
                while (scrollContainer && scrollContainer.scrollHeight <= scrollContainer.clientHeight) {
                    scrollContainer = scrollContainer.parentElement;
                }

                if (scrollContainer) {
                    scrollToElementWithScrollContainerAndElement({
                        scrollContainer, el, highLightKeyWord
                    })
                    foundList.push(el)
                    found = true
                } else {
                    found = false
                }
            }
        });

        console.log(foundList);

        if (scrollContainer) {
            if (foundList.length > 0) {
                scrollToElementWithScrollContainerAndElement({
                    scrollContainer,
                    el: foundList[0],
                    highLightKeyWord
                })
            }
        }

        return found
    }

    //插件市场
    const plugin_store_modal = document.querySelector('#plugin_store')
    plugin_store_modal.onclick = (e) => {
        e.stopPropagation()
        const pluginModal = document.querySelector('#PluginModal')
        const classList = Array.from(e?.target?.classList || [])
        const id = e.target.id
        if (classList && classList.includes('mask')) {
            if (id) {
                closeModal(`#${id}`);
                setTimeout(() => {
                    showModal('#PluginModal')
                }, 200);
            }
        }
    }

    const plugin_store = document.querySelector('#plugin_store_btn')
    const pluginsResultRes = []
    let timer_input = null
    const PLUGIN_STORE_REPO_DEFAULT = `${KANO_baseURL}/plugins_store`
    let plugin_store_repo = PLUGIN_STORE_REPO_DEFAULT
    const initPluginStore = (e) => {
        //隐藏插件功能模态框
        const pluginModal = document.querySelector('#PluginModal')
        pluginModal.style.display = 'none'

        const plugin_store_close_btn = document.querySelector('#plugin_store_close_btn')
        plugin_store_close_btn.onclick = () => {
            closeModal('#plugin_store', 200, () => {
                showModal('#PluginModal')
            })
        }

        const pluginSearchInputEl = document.querySelector("#pluginSearchInput")
        if (pluginSearchInputEl) {
            const searchListEl = document.querySelector("#plugin_store .searchList")
            if (searchListEl) {
                pluginSearchInputEl.oninput = (e) => {
                    const keyword = e.target.value.trim()
                    const foundList = []
                    searchListEl.innerHTML = ''
                    if (pluginsResultRes.length > 0) {
                        pluginsResultRes.forEach(el => {
                            let name_lower = el.name.toLowerCase()
                            let keyword_lower = keyword.toLowerCase()
                            if (keyword_lower && name_lower.includes(keyword_lower)) {
                                foundList.push(el)
                            }
                        })
                    }
                    if (foundList.length) {
                        searchListEl.style.display = 'block'
                        foundList.forEach(el => {
                            const itemEl = document.createElement("div")
                            itemEl.className = "searchListItem"
                            itemEl.innerHTML = el.name
                            itemEl.onclick = () => {
                                pluginSearchInputEl.value = el.name
                                document.querySelector("#pluginSearchBtn").click()
                            }
                            searchListEl.appendChild(itemEl)
                        })
                    } else {
                        searchListEl.style.display = 'none'
                    }
                }
                pluginSearchInputEl.onblur = () => {
                    timer_input && clearTimeout(timer_input)
                    timer_input = setTimeout(() => {
                        searchListEl.style.display = 'none'
                    }, 200);
                }
            }
        }
        showModal('#plugin_store')
        const items = document.querySelector('#plugin_store .plugin-items')
        //loading
        items.innerHTML = `
        <li style="padding-top: 15px;overflow:hidden">
            <strong class="green" style="text-align: center;margin: 10px auto;margin-top: 0; display: flex;flex-direction: column;padding: 40px;">
                <span style="font-size: 50px;" class="spin">🌀</span>
                <span style="font-size: 16px;padding-top: 10px;">loading...</span>
            </strong>
        </li>
        `
        const total = document.querySelector('#plugin_store .total')
        //加载插件
        pluginsResultRes.length = 0
        fetchWithTimeout(plugin_store_repo)
            .then(res => res.json())
            .then(({ res, download_url }) => {
                const data = res.data || {}
                items.innerHTML = ''
                if (data && data.content && data.content.length > 0) {
                    pluginsResultRes.push(...data.content)
                    total.innerHTML = `${t('plugin_modal_num')}: ${data.content.length}`
                    //分页
                    const pageSize = 10
                    const totalPages = Math.ceil(data.content.length / pageSize)
                    let pageNum = 0
                    const cur_page_el = document.querySelector('#plugin_store_cur_page')
                    const total_page_el = document.querySelector('#plugin_store_total_page')
                    cur_page_el.innerHTML = pageNum + 1
                    total_page_el.innerHTML = totalPages
                    renderPluginItems(data.content.slice(pageNum * pageSize, pageNum * pageSize + pageSize), download_url)

                    //下一页
                    const nextPageBtn = document.querySelector('#plugin_store_next_page')
                    nextPageBtn.style.backgroundColor = totalPages <= 1 ? 'var(--dark-btn-disabled-color)' : ''
                    nextPageBtn.onclick = () => {
                        pageNum++
                        if (pageNum >= totalPages - 1) {
                            nextPageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                        } else {
                            nextPageBtn.style.backgroundColor = ''
                        }
                        if (pageNum >= totalPages) {
                            pageNum = totalPages - 1
                            return
                        }
                        prevageBtn.style.backgroundColor = ''
                        cur_page_el.innerHTML = pageNum + 1
                        total_page_el.innerHTML = totalPages
                        renderPluginItems(data.content.slice(pageNum * pageSize, pageNum * pageSize + pageSize), download_url)
                    }

                    //上一页
                    const prevageBtn = document.querySelector('#plugin_store_prev_page')
                    prevageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                    prevageBtn.onclick = () => {
                        pageNum--
                        if (pageNum <= 0) {
                            prevageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                        } else {
                            prevageBtn.style.backgroundColor = ''
                        }
                        if (pageNum < 0) {
                            pageNum = 0
                            return
                        }
                        nextPageBtn.style.backgroundColor = ''
                        cur_page_el.innerHTML = pageNum + 1
                        total_page_el.innerHTML = totalPages
                        renderPluginItems(data.content.slice(pageNum * pageSize, pageNum * pageSize + pageSize), download_url)
                    }

                    //搜索插件
                    const pluginSearchBtn = document.querySelector('#pluginSearchBtn')
                    pluginSearchBtn.onclick = () => {
                        const pluginSearchInput = document.querySelector('#pluginSearchInput')
                        const keyword = pluginSearchInput.value.trim()

                        const scrollToFirstPage = () => {
                            pageNum = 0
                            prevageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                            nextPageBtn.style.backgroundColor = ''
                            cur_page_el.innerHTML = pageNum + 1
                            renderPluginItems(data.content.slice(pageNum * pageSize, pageNum * pageSize + pageSize), download_url)
                            scrollToElement('#plugin_store .plugin-title', data.content[0].name, false)
                        }

                        if (!keyword || keyword == '') {
                            return scrollToFirstPage()
                        }

                        //寻找存在的页面页码并跳转

                        const cur_index = data.content.findIndex(plugin => {
                            return plugin.name?.toLowerCase()?.includes(keyword?.toLowerCase())
                        })

                        if (cur_index == -1) {
                            createToast(`${t('no_plugins_found')}：${keyword}`, 'red')
                            return scrollToFirstPage()
                        }

                        pageNum = Math.floor(cur_index / pageSize)

                        if (pageNum == 0) {
                            prevageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                            nextPageBtn.style.backgroundColor = ''
                        } else if (pageNum == totalPages - 1) {
                            prevageBtn.style.backgroundColor = ''
                            nextPageBtn.style.backgroundColor = 'var(--dark-btn-disabled-color)'
                        } else {
                            prevageBtn.style.backgroundColor = ''
                            nextPageBtn.style.backgroundColor = ''
                        }

                        cur_page_el.innerHTML = pageNum + 1
                        renderPluginItems(data.content.slice(pageNum * pageSize, pageNum * pageSize + pageSize), download_url)
                        scrollToElement('#plugin_store .plugin-title', keyword)
                        return
                    }

                    const plugin_search_reset_btn = document.querySelector('#pluginSearchResetBtn')
                    plugin_search_reset_btn.onclick = () => {
                        const pluginSearchInput = document.querySelector('#pluginSearchInput')
                        pluginSearchInput.value = '';
                        pluginSearchBtn.click() //触发搜索
                    }

                } else {
                    items.innerHTML = `<li style="padding:10px">${t('no_plugins_found')}</li>`
                }
            })
            .catch(err => {
                console.error(err)
                items.innerHTML = `<li style="padding:10px">${t('error_loading_plugins')}</li>`
            })

    }

    plugin_store.onclick = () => {
        const customRepoInput = document.querySelector('#customRepoInput')
        if (customRepoInput) {
            customRepoInput.disabled = false
            customRepoInput.style.opacity = 1;
        }
        plugin_store_repo = PLUGIN_STORE_REPO_DEFAULT
        initPluginStore()
    }

    const handlePluginStoreSearchInput = (e) => {
        if (e.code.toLowerCase() == 'enter') {
            const pluginSearchBtn = document.querySelector('#pluginSearchBtn')
            if (pluginSearchBtn) {
                pluginSearchBtn.click()
            }
        }
    }

    const saveCustomRepo = (flag = false) => {
        const customRepoInput = document.querySelector('#customRepoInput')
        if (!customRepoInput) return
        customRepoInput.disabled = false
        customRepoInput.style.opacity = 1;
        if (!customRepoInput.value || customRepoInput.value.trim() === "") {
            localStorage.removeItem("kano_plugin_store_repo")
            plugin_store_repo = PLUGIN_STORE_REPO_DEFAULT
            initPluginStore()
        } else {
            let value = customRepoInput.value.trim()
            if (flag) {
                value = `/api/proxy/--${value}`
            } else {
                value = value.replaceAll("/api/proxy/--", "")
            }
            customRepoInput.value = value
            plugin_store_repo = value
            localStorage.setItem("kano_plugin_store_repo", value)
            initPluginStore()
        }
        customRepoInput.disabled = true
        customRepoInput.style.opacity = .5;
    }

    let customRepoResetTimer = null
    let customRepoResetFlag = false
    const resetCustomRepo = () => {
        const customRepoInput = document.querySelector('#customRepoInput')
        if (!customRepoInput) return
        plugin_store_repo = PLUGIN_STORE_REPO_DEFAULT
        if (customRepoResetFlag == true) return
        customRepoResetFlag = true
        clearTimeout(customRepoResetTimer)
        setTimeout(() => {
            customRepoResetFlag = false
        }, 1000);
        initPluginStore()
        customRepoInput.disabled = false
        customRepoInput.style.opacity = 1;
    }

    const initCustomRepoInput = () => {
        const customRepoInput = document.querySelector('#customRepoInput')
        if (!customRepoInput) return
        const repo = localStorage.getItem("kano_plugin_store_repo") || ''
        customRepoInput.value = repo
    }
    initCustomRepoInput()

    const handleForceIMEI = async () => {
        if (!await checkAdvancedFunc()) return createToast(t("need_advance_func"), 'red')
        const AT_RESULT = document.querySelector('#AT_RESULT')
        if (AT_RESULT) {
            AT_RESULT.innerHTML = t('toast_running_please_wait')
            try {
                const res = await runShellWithRoot(`/data/data/com.minikano.f50_sms/files/imei_reader`)
                //清空imei展示缓存
                resetDiagImeiCache()
                AT_RESULT.innerHTML = `<p style="font-weight:bolder;overflow:hidden" onclick="copyText(event)">${res.content.replaceAll('\n', "<br>")}</p>`
            } catch {
                AT_RESULT.innerHTML = ""
            }
        }
    }

    const getSELinuxStatus = async () => {
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/SELinux`)).json()
            let result = res.selinux.toLowerCase()
            if (result !== "permissive" && result !== "disabled" && result != "0") {
                createToast(t('not_support_firmware'), "pink", 10000);
            }
        } catch {
        }
    }
    getSELinuxStatus()

    const initTerms = async () => {
        if (!(await initRequestData())) {
            return null
        }
        // 用户协议
        const md = createModal({
            name: "kano_terms",
            noBlur: true,
            isMask: true,
            title: t('useTermsTitle'),
            contentStyle: "font-size:12px",
            confirmBtnText: t('accept'),
            closeBtnText: t('decline'),
            onClose: () => {
                createToast(t('please_accept_terms'))
                return false
            },
            onConfirm: () => {
                const text = document.querySelector("#kano_term_confirm_text")
                // 哎呀，你怎么又没认真看😯
                if (text.value.trim() != t("term_confirm_text")) {
                    createToast(t('please_read_terms'))
                    return false
                }
                localStorage.setItem('read_terms', '1')
                fetchWithTimeout(`${KANO_baseURL}/accept_terms`, {
                    method: "post",
                    headers: common_headers,
                }).then(r => r.json()).then(res => {
                    if (res.result == "success") {
                        createToast(t('accept'))
                    }
                }).finally((res) => {
                    //同意后检查弱口令
                    initCheckWeakToken()
                })
                return true
            },
            content: `${t('useTerms')}<div style="font-size: .9rem;margin-top: 10px;"><span>${t('please_input')}:"${t('term_confirm_text')}"</span><input id="kano_term_confirm_text" type="text" style="width: 100%;margin: 6px 0;padding: 6px;"></div>`
        })
        const cache = localStorage.getItem('read_terms')
        if (cache == '1') {
            return
        }
        try {
            if (await getTermsAcceptance()) {
                if (cache != "1") {
                    localStorage.setItem('read_terms', '1')
                }
                return
            }
            showModal(md.id)
        } catch {
            if (cache != "1" && cache != null && cache != undefined) {
                showModal(md.id)
            }
        }
    }
    initTerms()

    const initCheckWeakToken = async () => {
        if (!(await initRequestData())) {
            return null
        }

        // 没同意用户许可就不要显示
        if (!(await getTermsAcceptance())) {
            return null
        }

        if (await checkWeakToken()) {
            const stor_name = 'weakTokenToastLater'
            const threeDaysMill = 259200000
            try {
                const now_exp = localStorage.getItem(stor_name)
                if (now_exp) {
                    if (now_exp - Date.now() > 0) {
                        const t = new Date(now_exp - Date.now())
                        console.log(`弱口令弹窗还剩：${t.getTime() / 1000 / 60 / 60 / 24} 天`);
                        //三天内不提示
                        return
                    }
                } else {
                    throw new Error("now_exp为空")
                }
            } catch {
                console.error("weakTokenToastLater格式不合法,即将删除此stor");
                localStorage.removeItem(stor_name)
            }
            const { el, close } = createFixedToast('weak_token_toast', `
                <div style="pointer-events:all;width:80vw;max-width:300px;">
                <div class="title" style="margin:0" data-i18n="system_notice">${t('system_notice')}</div>
                <p>${t("weak_token_detected")}</p>
                <div style="display:flex;gap:10px">
                    <button id="close_weak_token_toast_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="change_token_now">${t("change_token_now")}</button>
                    <button id="close_3_days_weak_token_toast_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="three_days_later">${t("three_days_later")}</button>
                </div>
                </div>
                `, 'red')
            const btn = el.querySelector('#close_weak_token_toast_btn')
            const btn3Days = el.querySelector('#close_3_days_weak_token_toast_btn')

            if (!btn) {
                close()
                return
            }
            btn.onclick = () => {
                close()
                showModal("#changeTokenModal")
            }

            if (!btn3Days) {
                close()
                return
            }
            btn3Days.onclick = () => {
                localStorage.setItem(stor_name, Date.now() + threeDaysMill)
                createToast(t('three_days_later_info'))
                close()
            }
        }
    }
    initCheckWeakToken()

    // OpenWrt 版本已移除 device_id / userid 上报与黑名单等级机制
    const initMessage = async () => null

    const togglePort = async (port, flag, isBootup = false, v6 = false) => {
        try {
            if (!await checkAdvancedFunc()) {
                createToast(t("need_advance_func"), 'red');
                return false;
            }

            const addCmd = (useV6) => {
                const bin = useV6 ? 'ip6tables' : 'iptables';
                return `${bin} -A INPUT -p tcp --dport ${port} -j DROP`;
            };

            const delCmd = (useV6) => {
                const bin = useV6 ? 'ip6tables' : 'iptables';
                return `${bin} -D INPUT -p tcp --dport ${port} -j DROP`;
            };

            // 删除当前系统中的 DROP 规则
            const cleanupCmd = (useV6) => {
                const bin = useV6 ? 'ip6tables' : 'iptables';
                return `for table in filter nat mangle raw security; do ${bin}-save -t $table 2>/dev/null | grep -- '--dport ${port} .*DROP' | sed 's/-A/-D/' | while read line; do ${bin} $line 2>/dev/null; done; done`;
            };

            const saveBootup = async (cmd, proto) => {
                const line = `(${cmd} >/dev/null 2>&1 &) # UFI-TOOLS ${proto} ${port}`;
                const shell = `grep -qxF '${line}' /sdcard/ufi_tools_boot.sh 2>/dev/null || echo '${line}' >> /sdcard/ufi_tools_boot.sh`;
                await runShellWithRoot(shell);
            };

            const removeAllBootup = async () => {
                await runShellWithRoot(`sed -i '/# UFI-TOOLS .* ${port}/d' /sdcard/ufi_tools_boot.sh 2>/dev/null`);
            };

            // 先清理当前系统旧规则，避免重复
            let r0 = await runShellWithRoot(cleanupCmd(false));
            if (!r0.success) return false;

            if (v6) {
                let r0v6 = await runShellWithRoot(cleanupCmd(true));
                if (!r0v6.success) return false;
            }

            // 当前系统立即生效
            if (flag) {
                // flag=true：放行端口
                // 前面 cleanup 已经删除 DROP，这里不需要再 -D
            } else {
                // flag=false：阻止端口
                let r1 = await runShellWithRoot(addCmd(false));
                if (!r1.success) return false;

                if (v6) {
                    let r1v6 = await runShellWithRoot(addCmd(true));
                    if (!r1v6.success) return false;
                }
            }

            // 开机脚本持久化
            await removeAllBootup();

            if (isBootup) {
                if (flag) {
                    // 开机后放行：删除 DROP
                    await saveBootup(delCmd(false), 'v4');
                    if (v6) await saveBootup(delCmd(true), 'v6');
                } else {
                    // 开机后阻止：添加 DROP
                    await saveBootup(addCmd(false), 'v4');
                    if (v6) await saveBootup(addCmd(true), 'v6');
                }
            }

            return true;
        } catch (e) {
            createToast(e);
            return false;
        }
    };

    const port_iptables = document.querySelector('#port_iptables')
    const dev_bootup = document.querySelector("#dev_bootup")
    const dev_ipv6 = document.querySelector("#dev_ipv6")

    const toggleTTYD = async (flag) => {
        if (!await checkAdvancedFunc()) return createToast(t("need_advance_func"), 'red')
        const bootUp = dev_bootup.checked
        const v6 = dev_ipv6.checked
        const res = togglePort("1146", flag, bootUp, v6)
        if (!res) createToast(t("toast_oprate_failed"), "red")
        createToast(t("toast_oprate_success"), 'green')
    }

    const toggleLogCat = async (flag) => {
        try {
            const { result } = await (await fetchWithTimeout(`${KANO_baseURL}/set_log_status`, {
                method: "POST",
                headers: common_headers,
                body: JSON.stringify({ debug_log_enabled: flag ? true : false })
            })).json()
            if (result.success) {
                throw new Error('Failed to toggle LogCat')
            }
            createToast(t("toast_oprate_success"), 'green')
        }
        catch {
            createToast(t("toast_oprate_failed"), "red")
        }
    }

    const toggleAutoUpdate = async (flag) => {
        try {
            const { result } = await (await fetchWithTimeout(`${KANO_baseURL}/set_auto_update_status`, {
                method: "POST",
                headers: common_headers,
                body: JSON.stringify({ auto_update_enabled: flag ? true : false })
            }, 3000)).json()
            if (result.success) {
                throw new Error('Failed to set_auto_update_status')
            }
            createToast(t("toast_oprate_success"), 'green')
        }
        catch {
            createToast(t("toast_oprate_failed"), "red")
        }
    }

    const toggleWakeLock = async (flag) => {
        try {
            const { result } = await (await fetchWithTimeout(`${KANO_baseURL}/set_wakelock_status`, {
                method: "POST",
                headers: common_headers,
                body: JSON.stringify({ wakelock_enabled: flag ? true : false })
            })).json()
            if (result.success) {
                throw new Error('Failed to set_wakelock_status')
            }
            createToast(t("toast_oprate_success"), 'green')
        }
        catch {
            createToast(t("toast_oprate_failed"), "red")
        }
    }

    const resetTTYDPort = () => {
        const port = localStorage.getItem('ttyd_port')
        if (port != '1146') {
            localStorage.setItem('ttyd_port', '1146')
            initTTYD && initTTYD()
            createToast(t('toast_oprate_success'), '')
        }
    }
    let clearUppBtnCounter = 0
    let clearUppBtnTimer = null
    const clearAPPUploadData = async () => {
        clearUppBtnCounter++
        if (clearUppBtnCounter <= 3) {
            clearUppBtnTimer && clearTimeout(clearUppBtnTimer)
            clearUppBtnTimer = setTimeout(() => {
                clearUppBtnCounter = 0
            }, 5000);
            return createToast('Click {num} times to confirm'.replace('{num}', (4 - clearUppBtnCounter)), 'pink', 3000)
        }
        clearUppBtnCounter = 0

        const res = await fetchWithTimeout(`${KANO_baseURL}/delete_all_uploads_data`, {
            method: 'post',
            headers: common_headers
        })
        const { result, deleted_list } = await res.json()
        if (result != "success") {
            createToast(t("toast_oprate_failed"), "red")
            return
        }
        if (deleted_list) {
            let listString = ''
            for (let key in deleted_list) {
                listString += `${key}: <b>${deleted_list[key] ? 'OK' : "FAILED"}</b><br>`
            }
            if (listString.trim() == '') {
                createToast(t('toast_oprate_success'), '')
                return
            }
            const { el, close } = createFixedToast('kano_del_appdata_success', `
                <div style="pointer-events:all;width:80vw;max-width:400px;">
                <div class="title" style="margin:0" data-i18n="system_notice">${t('system_notice')}</div>
                <p>${listString}</p>
                <div style="display:flex;gap:10px">
                    <button id="confirm_kano_del_appdata_toast_btn" style="width:100%;font-size:.64rem;margin-top:5px" data-i18n="close_btn">${t("close_btn")}</button>
                </div>
                </div>
                `, 'red')
            const close_btn = el.querySelector("#confirm_kano_del_appdata_toast_btn")

            if (close_btn) {
                close_btn.onclick = () => {
                    close()
                }
            }
        } else {
            createToast(t('toast_oprate_success'), '')
        }
    }

    const setPort = async (flag) => {
        if (!await checkAdvancedFunc()) return createToast(t("need_advance_func"), 'red')
        const port = port_iptables.value
        const bootUp = dev_bootup.checked
        const v6 = dev_ipv6.checked
        if (!port) return createToast("Please input a valid port (1 - 65535)")
        const res = await togglePort(port, flag, bootUp, v6)
        if (!res) createToast(t("toast_oprate_failed"), "red")
        createToast(t("toast_oprate_success"), 'green')
    }

    const toggleADBIP = async (flag) => {
        if (!await checkAdvancedFunc()) return createToast(t("need_advance_func"), 'red')
        const bootUp = dev_bootup.checked
        const v6 = dev_ipv6.checked
        const res = togglePort("5555", flag, bootUp, v6)
        if (!res) createToast(t("toast_oprate_failed"), "red")
        createToast(t("toast_oprate_success"), 'green')
    }

    //高铁模式
    handleHighRailMode = async (e) => {
        if (!(await initRequestData())) {
            return null
        }
        const HighRailModeAT = "AT+SP5GCMDS=\"set nr param\",35,"
        const target = e.target
        const isEnabled = target.dataset.enabled === '1'
        try {
            if (isEnabled) {
                //关闭高铁模式
                const res = await handleAT(HighRailModeAT + "0", true)
                if (!res) throw new Error('Failed to enable High Rail Mode')
                target.dataset.enabled = '0'
                target.style.backgroundColor = ''
            } else {
                //开启高铁模式
                const res = await handleAT(HighRailModeAT + "1", true)
                if (!res) throw new Error('Failed to enable High Rail Mode')
                target.dataset.enabled = '1'
                target.style.backgroundColor = 'var(--dark-btn-color-active)'
            }
            createToast(t("toast_oprate_success_reboot"), 'green')
        } catch {
            createToast(t('toast_exe_failed'), 'red')
        }
    }

    //初始化休眠选项卡     
    const initSleepTime = async () => {
        const target = document.querySelector("#SLEEP_TIME")
        if (!target) return
        if (!(await initRequestData())) {
            target.disabed = true
            target.style.background = "var(--dark-btn-disabled-color)"
            return null
        }
        target.disabed = false
        target.style.background = ""
        // 从设备获取数据
        const { sleep_sysIdleTimeToSleep } = await getData(new URLSearchParams({
            cmd: "sleep_sysIdleTimeToSleep"
        }))
        if (sleep_sysIdleTimeToSleep == "") {
            target.style.display = 'none'
        } else {
            target.style.display = ''
        }
        target.value = sleep_sysIdleTimeToSleep

    }
    initSleepTime()

    const changeSleepTime = async (e) => {
        if (!(await initRequestData())) {
            createToast(t("toast_need_login"), 'red');
            e.preventDefault()
            return false;
        }
        const target = e.target
        if (!target) return

        try {

            const res = await postData(await login(), {
                goformId: "SET_WIFI_SLEEP_INFO",
                sleep_sysIdleTimeToSleep: target.value
            })

            const { result } = await res.json()

            if (result != "success") {
                throw new Error("fail!")
            }

            createToast(t('toast_oprate_success'), 'green')
            initSleepTime()
        } catch {
            createToast(t('toast_oprate_failed'), 'red')
        }
    }

    //初始化APN信息框内容
    const setAPNExtendedFieldVisibility = (columns = []) => {
        const supported = new Set(columns)
        const fields = {
            proxy: ['proxy'], port: ['port'], server: ['server'], mmsc: ['mmsc'],
            mms_proxy: ['mmsproxy'], mms_port: ['mmsport'], mcc_mnc: ['mcc', 'mnc'],
            type: ['type'], pdp_method: ['protocol'], roaming_protocol: ['roaming_protocol'],
            bearer: ['bearer'], mvno_type: ['mvno_type'], mvno_match_data: ['mvno_match_data']
        }
        Object.entries(fields).forEach(([name, requiredColumns]) => {
            const visible = requiredColumns.every(column => supported.has(column))
            document.querySelectorAll(`#APNViewModal [name="${name}"], #APNEditModal [name="${name}"]`).forEach(el => {
                const row = el.closest('.flex.items-center')
                if (row) row.style.display = visible ? '' : 'none'
            })
        })
    }

    const renderAPNViewModalContet = (res = {}) => {
        // 信息框初始化
        const APNViewModal = document.querySelector('#APNViewModal')
        if (APNViewModal) {
            const profileNameEl = APNViewModal.querySelector('input[name="profile_name"]')
            const apnEl = APNViewModal.querySelector('input[name="apn"]')
            const unameEl = APNViewModal.querySelector('input[name="username"]')
            const pwdEl = APNViewModal.querySelector('input[name="password"]')
            const authMethodEl = APNViewModal.querySelector('input[name="auth_method"]')
            const pdpMethodEl = APNViewModal.querySelector('input[name="pdp_method"]')
            const selected = res.kano_apn_selected || res
            const setValue = (name, value = '') => {
                const el = APNViewModal.querySelector(`[name="${name}"]`)
                if (el) el.value = value ?? ''
            }

            if (profileNameEl) {
                profileNameEl.value = selected.name || res.apn_m_profile_name || res.m_profile_name || res.profile_name || ''
            }
            if (apnEl) {
                apnEl.value = selected.apn || res.apn_wan_apn || res.apn_ipv6_wan_apn || ''
            }
            if (unameEl) {
                unameEl.value = selected.user || res.ppp_username_ui || res.apn_ppp_username || ''
            }
            if (pwdEl) {
                pwdEl.value = res.ppp_passwd_ui || res.apn_ppp_passwd || ''
            }
            if (authMethodEl) {
                authMethodEl.value = kanoApnAuthToUi(selected.authType) || String(res.ppp_auth_mode_ui || res.apn_ppp_auth_mode || '').toLowerCase()
            }
            if (pdpMethodEl) {
                pdpMethodEl.value = selected.protocol || res.apn_pdp_type || ''
            }
            setValue('proxy', selected.proxy)
            setValue('port', selected.port)
            setValue('server', selected.server)
            setValue('mmsc', selected.mmsc)
            setValue('mms_proxy', selected.mmsProxy)
            setValue('mms_port', selected.mmsPort)
            setValue('mcc_mnc', selected.mcc && selected.mnc ? `${selected.mcc} / ${selected.mnc}` : '')
            setValue('type', selected.type)
            setValue('roaming_protocol', selected.roamingProtocol || t('apn_roaming_protocol_auto'))
            setValue('bearer', selected.bearer == null ? '' : String(selected.bearer))
            setValue('mvno_type', selected.mvnoType)
            setValue('mvno_match_data', selected.mvnoMatchData)
        }
    }

    //初始化APN修改框内容
    const renderAPNEditModalContet = (res = {}) => {
        // 信息框初始化
        const APNEditModal = document.querySelector('#APNEditModal')
        if (APNEditModal) {
            const profileNameEl = APNEditModal.querySelector('input[name="profile_name"]')
            const apnEl = APNEditModal.querySelector('input[name="apn"]')
            const unameEl = APNEditModal.querySelector('input[name="username"]')
            const pwdEl = APNEditModal.querySelector('input[name="password"]')
            const authMethodEl = APNEditModal.querySelector('select[name="auth_method"]')
            const pdpMethodEl = APNEditModal.querySelector('select[name="pdp_method"]')
            const setValue = (name, value = '') => {
                const el = APNEditModal.querySelector(`[name="${name}"]`)
                if (el) el.value = value ?? ''
            }

            if (profileNameEl) {
                profileNameEl.value = res.name || res.apn_m_profile_name || res.m_profile_name || res.profile_name || ''
            }
            if (apnEl) {
                apnEl.value = res.apn || res.apn_wan_apn || ""
            }
            if (unameEl) {
                unameEl.value = res.user || res.apn_ppp_username || ""
            }
            if (pwdEl) {
                pwdEl.value = res.apn_ppp_passwd || ""
            }
            if (authMethodEl) {
                authMethodEl.value = kanoApnAuthToUi(res.authType) || String(res.apn_ppp_auth_mode || 'none').toLowerCase()
            }
            if (pdpMethodEl) {
                pdpMethodEl.value = kanoApnProtocolToUi(res.protocol || res.apn_pdp_type)
            }
            setValue('proxy', res.proxy)
            setValue('port', res.port)
            setValue('server', res.server)
            setValue('mmsc', res.mmsc)
            setValue('mms_proxy', res.mmsProxy)
            setValue('mms_port', res.mmsPort)
            setValue('mcc_mnc', res.mcc && res.mnc ? `${res.mcc} / ${res.mnc}` : '')
            setValue('type', res.type || 'default')
            setValue('roaming_protocol', res.roamingProtocol ? kanoApnProtocolToUi(res.roamingProtocol) : '')
            setValue('bearer', String(res.bearer ?? 0))
            setValue('mvno_type', res.mvnoType || '')
            setValue('mvno_match_data', res.mvnoMatchData || '')
        }
    }

    //APN手动与自动切换的点击事件
    const onChangeIsAutoFrofile = async (flag) => {
        const autoProfileEl = document.querySelector('#APNManagementForm #autoProfileEl')
        const profileEl = document.querySelector('#APNManagementForm #profileEl')
        if (autoProfileEl && profileEl) {
            if (flag) {
                autoProfileEl.style.display = ""
                profileEl.style.display = "none"
            } else {
                autoProfileEl.style.display = "none"
                profileEl.style.display = ""
            }
        }
    }

    // APN 编辑框数据提取
    const getAPNEditFormData = ({ index = 0 }) => {
        const APNEditModal = document.querySelector('#APNEditModal')

        if (!APNEditModal) return null
        if (index == null || index == undefined) return null
        const profileNameEl = APNEditModal.querySelector('input[name="profile_name"]') || {}
        const apnEl = APNEditModal.querySelector('input[name="apn"]') || {}
        const unameEl = APNEditModal.querySelector('input[name="username"]') || {}
        const pwdEl = APNEditModal.querySelector('input[name="password"]') || {}
        const authMethodEl = APNEditModal.querySelector('select[name="auth_method"]') || {}
        const pdpMethodEl = APNEditModal.querySelector('select[name="pdp_method"]') || {}
        const valueOf = (name) => APNEditModal.querySelector(`[name="${name}"]`)?.value?.trim() || ''

        if (!apnEl.value.trim()) return { validationError: t('please_input_full_profile') }
        const profileName = profileNameEl.value.trim() || apnEl.value.trim()

        const extended = {
            proxy: valueOf('proxy'), port: valueOf('port'), server: valueOf('server'), mmsc: valueOf('mmsc'),
            mms_proxy: valueOf('mms_proxy'), mms_port: valueOf('mms_port'), type: valueOf('type'),
            roaming_protocol: valueOf('roaming_protocol'), bearer: valueOf('bearer'),
            mvno_type: valueOf('mvno_type'), mvno_match_data: valueOf('mvno_match_data')
        }
        const hostPattern = /^[A-Za-z0-9][A-Za-z0-9.-]*$/
        const portValid = (value) => !value || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535)
        if (![extended.proxy, extended.server, extended.mms_proxy].every(value => !value || hostPattern.test(value))) {
            return { validationError: t('apn_invalid_host') }
        }
        if (!portValid(extended.port) || !portValid(extended.mms_port)) return { validationError: t('apn_invalid_port') }
        if (extended.mmsc && !/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(extended.mmsc)) return { validationError: t('apn_invalid_mmsc') }
        const apnTypePattern = /^(\*|[a-z][a-z0-9_-]{0,63})$/
        const types = extended.type.split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
        if (!types.length || types.some(value => !apnTypePattern.test(value))) return { validationError: t('apn_invalid_type') }
        const mvnoPatterns = { spn: /^.{1,64}$/, imsi: /^[0-9]{5,15}[xX*]*$/, gid: /^[0-9A-Fa-f]{2,32}$/, iccid: /^[0-9]{15,22}$/ }
        if (extended.mvno_type && (!extended.mvno_match_data || !mvnoPatterns[extended.mvno_type]?.test(extended.mvno_match_data))) {
            return { validationError: t('apn_invalid_mvno_match') }
        }
        if (!extended.mvno_type && extended.mvno_match_data) return { validationError: t('apn_invalid_mvno_match') }

        const baseProfile = {
            "profile_name": profileName,
            "wan_dial": "*99#",
            "apn_wan_dial": "*99#",
            "apn_select": "manual",
            "apn_pdp_type": pdpMethodEl.value ? pdpMethodEl.value : "IPv4v6",
            "pdp_type": pdpMethodEl.value ? pdpMethodEl.value : "IPv4v6",
            "apn_pdp_select": "auto",
            "apn_pdp_addr": "",
            "pdp_select": "auto",
            "pdp_addr": "",
            "index": index,
            ...extended,
        }

        const v4Profile = {
            "apn_wan_apn": apnEl.value ? apnEl.value.trim() : "",
            "apn_ppp_auth_mode": authMethodEl.value ? authMethodEl.value : "none",
            "apn_ppp_username": unameEl.value ? unameEl.value.trim() : "",
            "apn_ppp_passwd": pwdEl.value ? pwdEl.value.trim() : "",
            "wan_apn": apnEl.value ? apnEl.value.trim() : "",
            "ppp_auth_mode": authMethodEl.value ? authMethodEl.value : "none",
            "ppp_username": unameEl.value ? unameEl.value.trim() : "",
            "ppp_passwd": pwdEl.value ? pwdEl.value.trim() : "",
            "dns_mode": "auto",
            "prefer_dns_manual": "",
            "standby_dns_manual": "",
        }
        const v6Profile = {
            "apn_ipv6_wan_apn": apnEl.value ? apnEl.value.trim() : "",
            "apn_ipv6_ppp_auth_mode": authMethodEl.value ? authMethodEl.value : "none",
            "apn_ipv6_ppp_username": unameEl.value ? unameEl.value.trim() : "",
            "apn_ipv6_ppp_passwd": pwdEl.value ? pwdEl.value.trim() : "",
            "ipv6_wan_apn": apnEl.value ? apnEl.value.trim() : "",
            "ipv6_ppp_auth_mode": authMethodEl.value ? authMethodEl.value : "none",
            "ipv6_ppp_username": unameEl.value ? unameEl.value.trim() : "",
            "ipv6_ppp_passwd": pwdEl.value ? pwdEl.value.trim() : "",
            "ipv6_dns_mode": "auto",
            "ipv6_prefer_dns_manual": "",
            "ipv6_standby_dns_manual": "",
        }
        if (pdpMethodEl.value == "IPv6") {
            return {
                ...baseProfile,
                ...v6Profile
            }
        }

        if (pdpMethodEl.value == "IP") {
            return {
                ...baseProfile,
                ...v4Profile
            }
        }

        if (pdpMethodEl.value == "IPv4v6") {
            return {
                ...baseProfile,
                ...v4Profile,
                ...v6Profile
            }
        }

        return null
    }

    // APN设置
    const initAPNManagement = async () => {
        const btn = document.querySelector('#APNManagement')
        if (!btn) return null
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            btn.style.background = "var(--dark-btn-disabled-color)"
            return null
        }
        btn.style.background = ""
        const renderData = async (silent = false) => {
            showModal('#APNManagementModal')
            const modalForm = document.querySelector('#APNManagementForm')
            const modalContent = modalForm?.querySelector('.content')
            const loadingEl = modalForm?.querySelector('#APNLoading')
            const submitEl = modalForm?.querySelector('button[name="submit"]')
            const setLoading = (loading) => {
                if (loadingEl) loadingEl.style.display = loading ? 'flex' : 'none'
                if (modalContent) modalContent.style.display = loading ? 'none' : 'flex'
                if (submitEl) submitEl.disabled = loading
            }
            setLoading(true)
            // 加载数据
            let res
            try {
                res = await getAPNData()
            } catch (e) {
                setLoading(false)
                if (silent) return false
                closeModal('#APNManagementModal')
                createToast(e?.message || t('toast_oprate_failed'), 'red')
                return false
            }
            setLoading(false)

            const APNManagementFormEl = document.querySelector('#APNManagementForm')
            const APNManagementForm = document.querySelector('#APNManagementForm .content')
            if (!APNManagementForm) return
            setAPNExtendedFieldVisibility(res.kano_apn_supported_columns)

            const autoProfileEl = APNManagementForm.querySelector('#autoProfileEl')
            const profileEl = APNManagementForm.querySelector('#profileEl')
            if (autoProfileEl && profileEl) {
                if (res.apn_mode == "auto") {
                    autoProfileEl.style.display = ""
                    profileEl.style.display = "none"
                } else {
                    autoProfileEl.style.display = "none"
                    profileEl.style.display = ""
                }
            }

            const currentAPNEl = APNManagementForm.querySelector('span[name="apn_wan_apn"]')
            if (currentAPNEl) currentAPNEl.textContent = res.apn_wan_apn + ` (${res.profile_name || res.m_profile_name || res.profile_name_ui})`

            const autoApnModeEl = APNManagementForm.querySelector('#autoAPNMode')
            const apnModeEl = APNManagementForm.querySelector('#apnMode')
            if (apnModeEl) {
                if (res.apn_mode == "auto") {
                    autoApnModeEl.checked = true
                } else {
                    apnModeEl.checked = true
                }
            }

            const autoProfile = APNManagementForm.querySelector('#autoProfile')
            if (autoProfile) {
                const option = document.createElement('option')
                option.value = res.apn_auto_profile
                option.textContent = res.apn_auto_profile_name || res.apn_m_profile_name || res.m_profile_name || res.profile_name
                // APN 名称来自可编辑的数据库字段，只能作为文本插入，不能使用 innerHTML。
                autoProfile.replaceChildren(option)
            }

            //手动配置文件下拉列表渲染
            const profile = APNManagementForm.querySelector('select[name="profile"]')

            if (profile) {
                let selectedIndex = -1
                profile.selectedIndex =
                    profile.innerHTML = ''
                const profileCount = Number(res.apn_profile_count) || 0
                for (let i = 0; i < profileCount; i++) {
                    if (!res["APN_config" + i]) continue
                    const configs = res["APN_config" + i].split('($)')
                    const configs_v6 = res["ipv6_APN_config" + i]
                    if (configs && configs.length) {
                        const option = document.createElement('option')
                        option.value = configs[0] //第一个值为APN名称
                        option.textContent = configs[0]
                        profile.appendChild(option)
                        // 选择当前使用的配置
                        if (configs[0] == (res.m_profile_name || res.profile_name)) {
                            selectedIndex = i
                        }
                    }
                }
                if (selectedIndex == -1) {
                    selectedIndex = profile.querySelectorAll('option').length - 1
                }
                profile.selectedIndex = selectedIndex
            }

            //渲染APN列表（预览）
            renderAPNViewModalContet(res)

            //保存profile
            const onSaveProfile = (method = "add") => {
                return async (e) => {
                    e.preventDefault()
                    if (!(await initRequestData())) {
                        createToast(t("toast_need_login"), 'red');
                        return false;
                    }

                    const manualProfileEl = APNManagementForm.querySelector('#manualProfile')

                    let index = manualProfileEl.selectedIndex

                    // 如果是添加配置的话，index应该是列表总数(+1)
                    if (method == "add") {
                        const options = APNManagementForm.querySelectorAll('#manualProfile option')
                        if (options.length) {
                            index = options.length
                        }
                    }

                    const formData = getAPNEditFormData({ index })

                    if (!formData || formData.validationError) {
                        createToast(formData?.validationError || t("please_input_full_profile"), 'red')
                        return
                    }

                    const { close: closeProgress } = createFixedToast('apn_save_progress', `⏳ ${t('toast_changing')}`) || {}
                    const submitButton = e.currentTarget
                    if (submitButton) submitButton.disabled = true
                    try {
                        const res = await saveAPNProfile(formData)
                        if (res.result == "success") {
                            createToast(t('toast_save_success'), 'green')
                            closeModal('#APNEditModal', 300, () => {
                                showModal('#APNManagementModal')
                                setTimeout(() => renderData(true), 500)
                            })
                        } else {
                            createToast(t('toast_save_failed'), 'red')
                        }
                    } catch (e) {
                        createToast(e?.message || t('toast_save_failed'), 'red')
                    } finally {
                        if (submitButton) submitButton.disabled = false
                        closeProgress && closeProgress()
                    }
                }
            }

            // 手动模式
            // 绑定添加的事件
            const addAPNBtn = APNManagementForm.querySelector('#addAPNProfile')
            if (addAPNBtn) addAPNBtn.onclick = async (e) => {
                e.preventDefault()
                const title = document.querySelector('#APNEditModal #APN_MOD_TITLE')
                if (title) title.textContent = t("add_apn")
                if (!(await initRequestData())) {
                    createToast(t("toast_need_login"), 'red');
                    return false;
                }
                closeModal('#APNManagementModal', 300, () => {
                    showModal('#APNEditModal')
                    //异步加载数据
                    renderAPNEditModalContet({ name: '', apn: '', user: '', authType: -1, protocol: 'IP', roamingProtocol: '', type: 'default', bearer: 0 })
                    // 保存
                    const submitBtn = document.querySelector('#APNEditModal button[name="submit"]')
                    if (submitBtn && APNManagementFormEl) {
                        submitBtn.onclick = onSaveProfile("add")
                    }
                })
            }

            // 绑定编辑的事件
            const editAPNBtn = APNManagementForm.querySelector('#editAPNProfile')
            if (editAPNBtn) editAPNBtn.onclick = async (e) => {
                e.preventDefault()
                const title = document.querySelector('#APNEditModal #APN_MOD_TITLE')
                if (title) title.textContent = t("edit_apn")
                if (!(await initRequestData())) {
                    createToast(t("toast_need_login"), 'red');
                    return false;
                }
                closeModal('#APNManagementModal', 300, () => {
                    showModal('#APNEditModal')
                    // 获取当前选中的配置文件index
                    const profileEl = APNManagementForm.querySelector('#profileEl select[name="profile"]')
                    if (profileEl) {
                        const index = profileEl.selectedIndex
                        const entry = res.kano_apn_entries?.[index]
                        if (entry) renderAPNEditModalContet(entry)
                    }
                    // 保存
                    const submitBtn = document.querySelector('#APNEditModal button[name="submit"]')
                    if (submitBtn && APNManagementFormEl) {
                        submitBtn.onclick = onSaveProfile("mod")
                    }

                })
            }

            // 绑定删除的事件
            const delAPNBtn = APNManagementForm.querySelector('#delAPNProfile')
            if (delAPNBtn) delAPNBtn.onclick = async (e) => {
                e.preventDefault()
                if (!(await initRequestData())) {
                    createToast(t("toast_need_login"), 'red');
                    return false;
                }
                // 获取当前选中的配置文件index
                const profileEl = APNManagementForm.querySelector('#profileEl select[name="profile"]')
                if (profileEl) {
                    const index = profileEl.selectedIndex
                    const { close: closeProgress } = createFixedToast('apn_delete_progress', `${t('toast_changing')}`) || {}
                    if (delAPNBtn) delAPNBtn.disabled = true
                    try {
                        const res = await deleteAPNProfile(index)
                        if (res && res.result == "success") {
                            createToast(t('toast_delete_success'), 'green')
                            setTimeout(() => renderData(true), 500)
                        } else {
                            createToast(t('toast_delete_failed'), 'red')
                        }
                    } catch (e) {
                        createToast(t('toast_delete_failed'), 'red')
                    } finally {
                        if (delAPNBtn) delAPNBtn.disabled = false
                        closeProgress && closeProgress()
                    }
                }
            }

            //绑定切换自动手动事件
            const submitBtn = APNManagementFormEl.querySelector('button[name="submit"]')
            if (submitBtn && APNManagementFormEl) {
                submitBtn.onclick = async (e) => {
                    e.preventDefault()
                    if (!(await initRequestData())) {
                        createToast(t("toast_need_login"), 'red');
                        return false;
                    }
                    const autoAPNModeEl = APNManagementForm.querySelector('#autoAPNMode')
                    const apnModeEl = APNManagementForm.querySelector('#apnMode')
                    let apn_mode = "manual"
                    let profile_name = ""
                    let index = 0
                    if (autoAPNModeEl.checked) {
                        apn_mode = "auto"
                    } else if (apnModeEl.checked) {
                        apn_mode = "manual"
                        const manualProfile = APNManagementForm.querySelector('#manualProfile')
                        if (manualProfile) {
                            profile_name = manualProfile.value
                            index = manualProfile.selectedIndex
                        }
                    }

                    if (apn_mode == "manual" && !profile_name) {
                        return createToast(t('please_select_apn_profile'), 'red')
                    }

                    const { close: closeProgress } = createFixedToast('apn_select_progress', `⏳ ${t('toast_changing')}`) || {}
                    if (submitBtn) submitBtn.disabled = true
                    try {
                        const res = await switchAPNAuto({ isAuto: apn_mode == "auto", index })
                        if (res.result == "success") {
                            createToast(t('toast_oprate_success'), 'green')
                            setTimeout(() => renderData(true), 500)
                        } else {
                            createToast(t('toast_oprate_failed'), 'red')
                        }
                    } catch (e) {
                        createToast(t('toast_oprate_failed'), 'red')
                    } finally {
                        if (submitBtn) submitBtn.disabled = false
                        closeProgress && closeProgress()
                    }
                }
            }
        }
        btn.onclick = renderData
    }
    initAPNManagement()

    //查看APN
    const onViewAPNProfile = async (e) => {
        e.preventDefault()
        if (!(await initRequestData())) {
            createToast(t("toast_need_login"), 'red');
            return false;
        }
        const isAuto = document.querySelector('#autoAPNMode')?.checked
        const selectedIndex = document.querySelector('#manualProfile')?.selectedIndex
        const entry = isAuto
            ? kanoApnProfiles.find(item => Number(item.id) === kanoApnAutoId)
            : kanoApnProfiles[selectedIndex]
        if (!entry) {
            createToast(t('please_select_apn_profile'), 'red')
            return false
        }
        renderAPNViewModalContet({ kano_apn_selected: entry })
        closeModal('#APNManagementModal', 300, () => {
            showModal('#APNViewModal')
        })
    }

    const fetchUSBStatusList = async (el) => {
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/usb_status`, {
                method: "GET",
                headers: common_headers
            })).json()
            if (!res) { throw new Error('No data') }
            let isGadgetMode = res.details.typec_mode == "gadget"
            el.innerHTML = `<div style="display: flex;margin-bottom:10px;flex-direction:column"><div>${t('max_speed')}：${isGadgetMode ? res.details.gadget_speed : formatSpeed(res.maxSpeed)}</div><div>${t('usb_status')}：${res.details.typec_mode}/${!isGadgetMode ? t('host_usb_exp') : t('device_usb_exp')}</div></div>
            <ul class="deviceList" style="display: flex;flex-direction: column;gap: 10px;">
                ${res.details.devices.map(device => `<li style="padding: 10px;">
                            <div>${t('path')}：${device.path}</div>
                            <div>${t('device_name')}： ${device.product}</div>
                            <div>${t('speed')}：${formatSpeed(device.speed)}</div>
                        </li>`).join('')}
            </ul>`.trim()
        } catch {
            el.innerHTML = `<div style="text-align:center;padding:20px 0">${t('no_usb_list')}</div>`
        }
    }

    //usb管理
    let stopRefreshUSBStatusInterval = null
    const initUSBStatusManagementBtn = async () => {
        const btn = document.querySelector('#USBStatusManagement')
        if (!(await initRequestData())) {
            btn.onclick = () => createToast(t('toast_please_login'), 'red')
            return null
        }
        btn.onclick = async () => {
            showModal('#USBStatusModal')
            //加载数据
            const el = document.querySelector('#USBStatusModal .content')
            if (!el) return
            el.innerHTML = `<div style="text-align:center;padding:20px 0">Loading...</div>`
            stopRefreshUSBStatusInterval && stopRefreshUSBStatusInterval()
            fetchUSBStatusList(el)
            stopRefreshUSBStatusInterval = requestInterval(() => fetchUSBStatusList(el), REFRESH_TIME + 1000)
        }
    }
    initUSBStatusManagementBtn()

    const closeUSBStatusModal = () => {
        closeModal('#USBStatusModal', 300, () => {
            stopRefreshUSBStatusInterval && stopRefreshUSBStatusInterval()
        })
    }

    const handleOpenUploadFilesList = async () => {
        let res = await runShellWithUser(`ls /data/data/com.minikano.f50_sms/files/uploads/`)
        if (!res.success) return createToast(t('read_file_fail'), 'red')
        if (res.content && res.content.content != null) {
            let { el, close } = createFixedToast('kano_edit_ufi_media_file_list_message', `
                <div style="pointer-events:all;width:90vw;max-width:800px;">
                    <div class="title" style="margin:0" data-i18n="file_manager">${t("file_manager")}</div>
                    <div style="margin:10px 0;display: flex;flex-direction: column;gap: 6px;max-height: 50vh;overflow: auto;font-size: .7rem;" class="inner">
                      ${res.content.content.split('\n').map(item => (item.trim() ? `<div class="kano_uploads_file_item" data-item="${item}" style="padding: 10px 10px;background: var(--dark-tag-color);border-radius: 6px;display:flex;align-items: center;">
                      <span onclick="copyText({target:{innerText:'/api/uploads/${item}'}})" style="flex:1;overflow: hidden;text-overflow: ellipsis;white-space: nowrap;">${item}</span>
                      <button style="margin-right:6px;padding: 0;display: flex;" onclick="downloadUrl('/api/uploads/${item}','${item}')"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" t="1770319174878" viewBox="0 0 1024 1024" version="1.1" p-id="1583" width="20" height="20"><path d="M896 672c-17.066667 0-32 14.933333-32 32v128c0 6.4-4.266667 10.666667-10.666667 10.666667H170.666667c-6.4 0-10.666667-4.266667-10.666667-10.666667v-128c0-17.066667-14.933333-32-32-32s-32 14.933333-32 32v128c0 40.533333 34.133333 74.666667 74.666667 74.666667h682.666666c40.533333 0 74.666667-34.133333 74.666667-74.666667v-128c0-17.066667-14.933333-32-32-32z" fill="var(--dark-text-color)" p-id="1584"/><path d="M488.533333 727.466667c6.4 6.4 14.933333 8.533333 23.466667 8.533333s17.066667-2.133333 23.466667-8.533333l213.333333-213.333334c12.8-12.8 12.8-32 0-44.8-12.8-12.8-32-12.8-44.8 0l-157.866667 157.866667V170.666667c0-17.066667-14.933333-32-32-32s-34.133333 14.933333-34.133333 32v456.533333L322.133333 469.333333c-12.8-12.8-32-12.8-44.8 0-12.8 12.8-12.8 32 0 44.8l211.2 213.333334z" fill="var(--dark-text-color)" p-id="1585"/></svg></button>
                      <button style="margin-right:6px;padding: 0;display: flex;" onclick="openLink('/api/uploads/${item}')"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" t="1770319810359" viewBox="0 0 1024 1024" version="1.1" p-id="3490" width="20" height="20"><path d="M942.2 486.2C847.4 286.5 704.1 186 512 186c-192.2 0-335.4 100.5-430.2 300.3-7.7 16.2-7.7 35.2 0 51.5C176.6 737.5 319.9 838 512 838c192.2 0 335.4-100.5 430.2-300.3 7.7-16.2 7.7-35 0-51.5zM512 766c-161.3 0-279.4-81.8-362.7-254C232.6 339.8 350.7 258 512 258c161.3 0 279.4 81.8 362.7 254C791.5 684.2 673.4 766 512 766z" p-id="3491" fill="var(--dark-text-color)"/><path d="M508 336c-97.2 0-176 78.8-176 176s78.8 176 176 176 176-78.8 176-176-78.8-176-176-176z m0 288c-61.9 0-112-50.1-112-112s50.1-112 112-112 112 50.1 112 112-50.1 112-112 112z" p-id="3492" fill="var(--dark-text-color)"/></svg></button>
                      <button class="delete_file" style="padding: 0;display: flex;"><svg width="20px" height="20px" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg"><path fill="var(--dark-text-color)" d="M736 352.032L736.096 800h-0.128L288 799.968 288.032 352 736 352.032zM384 224h256v64h-256V224z m448 64h-128V202.624C704 182.048 687.232 160 640.16 160h-256.32C336.768 160 320 182.048 320 202.624V288H192a32 32 0 1 0 0 64h32V799.968C224 835.296 252.704 864 288.032 864h447.936A64.064 64.064 0 0 0 800 799.968V352h32a32 32 0 1 0 0-64z"></path><path fill="var(--dark-text-color)" d="M608 690.56a32 32 0 0 0 32-32V448a32 32 0 1 0-64 0v210.56a32 32 0 0 0 32 32M416 690.56a32 32 0 0 0 32-32V448a32 32 0 1 0-64 0v210.56a32 32 0 0 0 32 32"></path></svg></button></div>` : "")).join('')}
                    </div>
                    <div style="text-align:right">
                        <button style="font-size:.64rem" id="upload_media_file_btn" data-i18n="upload_file_limit_100mb">${t('upload_file_limit_100mb')}</button>
                        <button style="font-size:.64rem" id="close_edit_media_file_list_message_btn" data-i18n="close_btn">${t('close_btn')}</button>
                    </div>
                </div>
                `)

            //文件列表
            let filesEl = document.querySelectorAll('#kano_edit_ufi_media_file_list_message .kano_uploads_file_item')
            filesEl.forEach(el => {
                let data = el.dataset.item
                if (data && data.trim()) {
                    let elBtn = el.querySelector('.delete_file')
                    if (!elBtn) return
                    let delCountDown = 3
                    let delTimer = null
                    elBtn.onclick = async () => {
                        let delFile = data.trim()
                        delCountDown--
                        delTimer && clearTimeout(delTimer)
                        delTimer = setTimeout(() => {
                            delCountDown = 3
                        }, 3000);
                        if (delCountDown > 0) {
                            createToast(t('click_times_to_delete').replaceAll("$count$", ` ${delCountDown} `))
                            return
                        }
                        delCountDown = 3
                        try {
                            const { result, error } = await (await fetchWithTimeout(`${KANO_baseURL}/delete_img`, {
                                method: "POST",
                                headers: common_headers,
                                body: JSON.stringify({
                                    file_name: delFile
                                })
                            })).json()
                            if (result == "success") {
                                createToast(t('toast_delete_success'), "pink")
                                el.remove()
                            } else {
                                createToast(t('toast_delete_failed') + error, "red")
                            }
                        } catch (e) {
                            createToast(t('toast_delete_failed') + e, "red")
                        }
                    }
                }
            })
            let btn = el.querySelector('#close_edit_media_file_list_message_btn')
            let uploadBtn = el.querySelector('#upload_media_file_btn')

            if (!btn) {
                close()
                return
            }
            btn.onclick = async () => {
                close()
            }

            if (uploadBtn) {
                uploadBtn.onclick = () => {
                    let fileInput = document.createElement('input')
                    fileInput.type = "file"
                    const handleFileChange = async (event) => {
                        let file = event.target.files[0];
                        if (!file) return
                        let url = await uploadFileKano(file, true)
                        if (!url) return
                        createToast(`${url} ${t('toast_upload_success')}!`, "pink", 8000)
                        close()
                        setTimeout(() => {
                            handleOpenUploadFilesList()
                        }, 400);
                        fileInput.removeEventListener('change', handleFileChange);
                        fileInput = null;
                    }
                    fileInput.addEventListener('change', handleFileChange)
                    fileInput.click()
                }
            }


        } else {
            createToast(t('no_file'), 'pink')
        }
    }

    const CELL_SIGNAL_HISTORY_LIMIT = 30
    const cellSignalHistory = {
        labels: Array(CELL_SIGNAL_HISTORY_LIMIT).fill(''),
        rsrp: { lte: [], nr: [] },
        sinr: { lte: [], nr: [] }
    }
    let cellSignalHistoryCursor = -1
    let cellSignalCharts = []
    let stopCellSignalRefresh = null
    let cellSignalSensitiveVisible = false

    const cellSignalDisplayValue = (value) => {
        if (value === null || value === undefined) {
            return 'N/A'
        }
        const normalized = String(value).trim()
        if (!normalized || normalized.toUpperCase() === 'NA') return 'N/A'
        return normalized
    }

    const cellSignalSensitiveFields = new Set(['imsi', 'iccid', 'cellId', 'tac', 'enodebId', 'gnbId'])

    const maskCellSignalValue = (value) => {
        const display = cellSignalDisplayValue(value)
        if (display === 'N/A' || cellSignalSensitiveVisible) return display
        if (display.length <= 4) return '•'.repeat(display.length)
        const headLength = display.length > 10 ? 5 : 3
        const tailLength = display.length > 7 ? 3 : 2
        return `${display.slice(0, headLength)}${'•'.repeat(Math.max(3, display.length - headLength - tailLength))}${display.slice(-tailLength)}`
    }

    const cellSignalSummaryValue = (field, value) =>
        cellSignalSensitiveFields.has(field) ? maskCellSignalValue(value) : cellSignalDisplayValue(value)

    const getCellSignalNetworkLabel = (snapshot) => {
        const values = [snapshot.rat, snapshot.netMode]
            .map(cellSignalDisplayValue)
            .filter(value => value !== 'N/A')
        return [...new Set(values)].join(' · ') || 'N/A'
    }

    const getCellSignalSnapshot = () => {
        const data = window.UFI_DATA || {}
        const raw = data.currentCellInfo || {}
        const rawInfo = raw.info || {}
        const lte = Object.prototype.hasOwnProperty.call(rawInfo, 'lte') ? rawInfo.lte : (data.Lte_bands || data.lte_rsrp ? {
            rssi: data.rssi,
            band: data.Lte_bands,
            earfcn: data.Lte_fcn,
            earfcnDl: data.Lte_earfcnDl,
            earfcnUl: data.Lte_earfcnUl,
            pci: data.Lte_pci,
            rsrp: data.lte_rsrp,
            rsrq: data.lte_rsrq,
            sinr: data.Lte_snr,
            bandWidth: data.Lte_bands_widths,
            cellId: data.Lte_cell_id,
            enodebId: data.Lte_enodebId,
            tsMode: data.Lte_tsMode,
            sa: data.Lte_sa,
            ssp: data.Lte_ssp,
            rrcState: data.Lte_rrcState,
            tac: data.Lte_tac,
            cqi: data.Lte_cqi,
            ri: data.Lte_ri,
            puschRb: data.Lte_puschRb,
            pdschRb: data.Lte_pdschRb,
            ulQam: data.Lte_ulQam,
            dlQam: data.Lte_dlQam,
            ulMcs: data.Lte_ulMcs,
            dlMcs: data.Lte_dlMcs,
            ulBler: data.Lte_ulBler,
            dlBler: data.Lte_dlBler,
            ulMcsHistogram: data.Lte_ulMcsHistogram,
            dlMcsHistogram: data.Lte_dlMcsHistogram
        } : null)
        const nr = Object.prototype.hasOwnProperty.call(rawInfo, 'nr') ? rawInfo.nr : (data.Nr_bands || data.Z5g_rsrp ? {
            rssi: data.rssi,
            band: data.Nr_bands,
            earfcnDl: data.Nr_fcn,
            pci: data.Nr_pci,
            rsrp: data.Z5g_rsrp,
            rsrq: data.nr_rsrq,
            sinr: data.Nr_snr,
            bandWidth: data.Nr_bands_widths,
            gnbId: data.Nr_gnb_id,
            cellId: data.Nr_cell_id,
            ulQam: data.Nr_ulQam,
            dlQam: data.Nr_dlQam,
            ulMcs: data.Nr_ulMcs,
            dlMcs: data.Nr_dlMcs,
            ulBler: data.Nr_ulBler,
            dlBler: data.Nr_dlBler
        } : null)

        return {
            rat: raw.rat ?? data.network_type,
            netMode: raw.netMode ?? data.network_provider,
            imsi: raw.imsi ?? data.imsi,
            iccid: raw.iccid ?? data.iccid,
            simSlot: data.sim_slot,
            lte,
            nr
        }
    }

    const cellSignalParam = (label, field) => `
        <div class="cell-signal-param">
            <span class="cell-signal-param-label">${label}</span>
            <strong class="cell-signal-param-value" data-cell-field="${field}">N/A</strong>
        </div>`

    const renderCellSignalTech = (tech, title, fields) => `
        <section class="cell-signal-tech is-empty" id="cell-signal-${tech}">
            <div class="cell-signal-tech-header">
                <span class="cell-signal-tech-title">${title}</span>
                <span class="cell-signal-badge" data-cell-badge>Not connected</span>
            </div>
            <div class="cell-signal-primary">
                <div class="cell-signal-primary-item">
                    <span class="cell-signal-param-label">RSRP · dBm</span>
                    <div data-cell-signal="rsrp"></div>
                </div>
                <div class="cell-signal-primary-item">
                    <span class="cell-signal-param-label">SINR · dB</span>
                    <div data-cell-signal="sinr"></div>
                </div>
                <div class="cell-signal-primary-item">
                    <span class="cell-signal-param-label">RSRQ · dB</span>
                    <div data-cell-signal="rsrq"></div>
                </div>
            </div>
            <div class="cell-signal-section-title" data-i18n="cell_signal_radio_cell">${t('cell_signal_radio_cell')}</div>
            <div class="cell-signal-params">
                ${fields.radio.map(([label, field]) => cellSignalParam(label, field)).join('')}
            </div>
            <div class="cell-signal-section-title" data-i18n="cell_signal_link_scheduling">${t('cell_signal_link_scheduling')}</div>
            <div class="cell-signal-params">
                ${fields.link.map(([label, field]) => cellSignalParam(label, field)).join('')}
            </div>
        </section>`

    const getCellSignalModalContent = () => {
        const lteFields = {
            radio: [
                ['Band', 'band'], ['Bandwidth', 'bandWidth'], ['PCI', 'pci'],
                ['EARFCN', 'earfcn'], ['EARFCN DL', 'earfcnDl'], ['EARFCN UL', 'earfcnUl'], [t('cell_signal_rssi_level'), 'rssi'],
                ['E-NodeB ID', 'enodebId'], ['Cell ID', 'cellId'], ['TAC', 'tac'],
                ['RRC State', 'rrcState'], ['TS Mode', 'tsMode'], ['SA', 'sa'], ['SSP', 'ssp']
            ],
            link: [
                ['DL QAM', 'dlQam'], ['UL QAM', 'ulQam'], ['DL MCS', 'dlMcs'],
                ['UL MCS', 'ulMcs'], ['DL BLER', 'dlBler'], ['UL BLER', 'ulBler'],
                ['CQI', 'cqi'], ['RI', 'ri'], ['PDSCH RB', 'pdschRb'], ['PUSCH RB', 'puschRb']
            ]
        }
        const nrFields = {
            radio: [
                ['Band', 'band'], ['Bandwidth', 'bandWidth'], ['NR-ARFCN DL', 'earfcnDl'],
                ['PCI', 'pci'], ['GNB ID', 'gnbId'], ['Cell ID', 'cellId'], [t('cell_signal_rssi_level'), 'rssi']
            ],
            link: [
                ['DL QAM', 'dlQam'], ['UL QAM', 'ulQam'], ['DL MCS', 'dlMcs'],
                ['UL MCS', 'ulMcs'], ['DL BLER', 'dlBler'], ['UL BLER', 'ulBler']
            ]
        }

        return `
            <div class="cell-signal-dashboard">
                <div class="cell-signal-summary">
                    <div class="cell-signal-summary-item"><span data-i18n="cell_signal_live_status">${t('cell_signal_live_status')}</span><strong><i class="cell-signal-live"></i><span data-cell-summary="updated">--:--:--</span></strong></div>
                    <div class="cell-signal-summary-item"><span data-i18n="cell_signal_network_type">${t('cell_signal_network_type')}</span><strong data-cell-summary="network">N/A</strong></div>
                    <div class="cell-signal-summary-item"><span data-i18n="cell_signal_sim_slot">${t('cell_signal_sim_slot')}</span><strong data-cell-summary="simSlot">N/A</strong></div>
                    <div class="cell-signal-summary-item"><span>IMSI</span><strong class="cell-signal-shrinkable" data-cell-summary="imsi" role="button" tabindex="0">N/A</strong></div>
                    <div class="cell-signal-summary-item"><span>ICCID</span><strong class="cell-signal-shrinkable" data-cell-summary="iccid" role="button" tabindex="0">N/A</strong></div>
                </div>
                <div class="cell-signal-charts">
                    <div class="cell-signal-chart-card">
                        <div class="cell-signal-chart-title"><span data-i18n="cell_signal_rsrp_history">${t('cell_signal_rsrp_history')}</span> · dBm</div>
                        <div class="cell-signal-chart-wrap"><canvas id="cellSignalRsrpChart"></canvas></div>
                    </div>
                    <div class="cell-signal-chart-card">
                        <div class="cell-signal-chart-title"><span data-i18n="cell_signal_sinr_history">${t('cell_signal_sinr_history')}</span> · dB</div>
                        <div class="cell-signal-chart-wrap"><canvas id="cellSignalSinrChart"></canvas></div>
                    </div>
                </div>
                <div class="cell-signal-tech-grid">
                    ${renderCellSignalTech('lte', '4G LTE', lteFields)}
                    ${renderCellSignalTech('nr', '5G NR', nrFields)}
                </div>
            </div>`
    }

    const renderCellSignalBar = (value, type) => {
        const display = cellSignalDisplayValue(value)
        if (display === 'N/A') return '<span class="cell-signal-param-value">N/A</span>'
        if (type === 'sinr') return kano_parseSignalBar(display, -10, 30, 13, 0, undefined, ' dB')
        if (type === 'rsrq') return kano_parseSignalBar(display, -20, -3, -9, -12, undefined, ' dB')
        return kano_parseSignalBar(display, -125, -81, -90, -100, undefined, ' dBm')
    }

    const updateCellSignalTech = (tech, values) => {
        const section = document.querySelector(`#cell-signal-${tech}`)
        if (!section) return
        section.classList.toggle('is-empty', !values)
        const data = values || {}
        const badge = section.querySelector('[data-cell-badge]')
        if (badge) {
            const band = cellSignalDisplayValue(data.band)
            const width = cellSignalDisplayValue(data.bandWidth)
            badge.textContent = values
                ? `${band === 'N/A' ? t('cell_signal_connected') : `${tech === 'nr' ? 'N' : 'B'}${band}`}${width !== 'N/A' ? ` · ${width}` : ''}`
                : t('cell_signal_not_connected')
        }
        section.querySelectorAll('[data-cell-field]').forEach(el => {
            const field = el.dataset.cellField
            const value = field === 'earfcnDl' && !data[field] ? data.earfcn : data[field]
            const display = cellSignalSensitiveFields.has(field) ? maskCellSignalValue(value) : cellSignalDisplayValue(value)
            el.textContent = display
            el.title = display
        })
        section.querySelectorAll('[data-cell-signal]').forEach(el => {
            const field = el.dataset.cellSignal
            el.innerHTML = renderCellSignalBar(data[field], field)
        })
    }

    const updateCellSignalTechOrder = (snapshot) => {
        const lteSection = document.querySelector('#cell-signal-lte')
        const nrSection = document.querySelector('#cell-signal-nr')
        if (!lteSection || !nrSection) return

        const isNsa = String(snapshot.netMode || '').toUpperCase().includes('NSA')
        const nrFirst = !isNsa && Boolean(snapshot.nr) && !snapshot.lte
        lteSection.style.order = nrFirst ? '2' : '1'
        nrSection.style.order = nrFirst ? '1' : '2'
    }

    const resetCellSignalHistory = () => {
        cellSignalHistory.labels.splice(0, cellSignalHistory.labels.length, ...Array(CELL_SIGNAL_HISTORY_LIMIT).fill(''))
        cellSignalHistoryCursor = -1
        Object.values(cellSignalHistory.rsrp).forEach(values => {
            values.splice(0, values.length)
        })
        Object.values(cellSignalHistory.sinr).forEach(values => {
            values.splice(0, values.length)
        })
    }

    const cellSignalNumber = (value) => {
        if (cellSignalDisplayValue(value) === 'N/A') return null
        const number = Number(value)
        return Number.isFinite(number) ? number : null
    }

    const createCellSignalChart = (canvasId, metric, range) => {
        const canvas = document.getElementById(canvasId)
        if (!canvas || typeof Chart === 'undefined') return null
        const textColor = getTextColor()
        return new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: {
                datasets: [
                    { label: `LTE ${metric.toUpperCase()}`, data: [], borderColor: '#38bdf8', backgroundColor: '#38bdf826', pointBackgroundColor: '#38bdf8' },
                    { label: `NR ${metric.toUpperCase()}`, data: [], borderColor: '#a78bfa', backgroundColor: '#a78bfa26', pointBackgroundColor: '#a78bfa' }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                // The live transition is driven below so the viewport and newest
                // sample always advance in the same animation frame.
                animation: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: { labels: { color: textColor, boxWidth: 10, boxHeight: 2, font: { size: 10 } } },
                    tooltip: {
                        callbacks: {
                            title: items => {
                                const slot = Math.round(Number(items[0]?.parsed?.x)) + CELL_SIGNAL_HISTORY_LIMIT - 1
                                return cellSignalHistory.labels[slot] || ''
                            },
                            label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y ?? 'N/A'} ${metric === 'rsrp' ? 'dBm' : 'dB'}`
                        }
                    }
                },
                elements: {
                    line: { tension: 0.35, borderWidth: 2, spanGaps: true },
                    point: { radius: 1.5, hoverRadius: 4, borderWidth: 0 }
                },
                scales: {
                    x: {
                        type: 'linear',
                        min: -(CELL_SIGNAL_HISTORY_LIMIT - 1),
                        max: 0,
                        grid: { display: false },
                        ticks: {
                            color: textColor,
                            maxTicksLimit: 6,
                            maxRotation: 0,
                            font: { size: 9 },
                            callback: value => {
                                const slot = Math.round(Number(value)) + CELL_SIGNAL_HISTORY_LIMIT - 1
                                return cellSignalHistory.labels[slot] || ''
                            }
                        },
                        border: { display: false }
                    },
                    y: {
                        min: range[0],
                        max: range[1],
                        grid: { color: 'rgba(148, 163, 184, .12)' },
                        ticks: { color: textColor, font: { size: 9 } },
                        border: { display: false }
                    }
                }
            }
        })
    }

    const updateCellSignalHistory = (snapshot) => {
        const sampledAt = new Date()
        const refreshTime = Math.max(100, Number(REFRESH_TIME) || 1000)
        const time = sampledAt.toLocaleTimeString([], { hour12: false }) +
            (refreshTime < 1000 ? `.${String(sampledAt.getMilliseconds()).padStart(3, '0')}` : '')
        cellSignalHistoryCursor += 1
        const x = cellSignalHistoryCursor
        cellSignalHistory.labels.shift()
        cellSignalHistory.labels.push(time)
        cellSignalHistory.rsrp.lte.push({ x, y: cellSignalNumber(snapshot.lte?.rsrp) })
        cellSignalHistory.rsrp.nr.push({ x, y: cellSignalNumber(snapshot.nr?.rsrp) })
        cellSignalHistory.sinr.lte.push({ x, y: cellSignalNumber(snapshot.lte?.sinr) })
        cellSignalHistory.sinr.nr.push({ x, y: cellSignalNumber(snapshot.nr?.sinr) })

        // Keep a few windows in memory. Re-indexing only off-screen points without animation
        // prevents long-running modals from accumulating an unbounded history.
        const retainedPoints = CELL_SIGNAL_HISTORY_LIMIT * 4
        if (cellSignalHistory.rsrp.lte.length > retainedPoints) {
            const removeCount = CELL_SIGNAL_HISTORY_LIMIT
            Object.values(cellSignalHistory.rsrp).forEach(values => values.splice(0, removeCount))
            Object.values(cellSignalHistory.sinr).forEach(values => values.splice(0, removeCount))
        }

        cellSignalCharts.forEach(entry => {
            const { chart, metric } = entry
            const ltePoints = cellSignalHistory[metric].lte
            const nrPoints = cellSignalHistory[metric].nr
            const previousLte = ltePoints[ltePoints.length - 2]?.y
            const previousNr = nrPoints[nrPoints.length - 2]?.y

            if (x === 0) {
                chart.data.datasets[0].data = ltePoints.map(point => ({ x: 0, y: point.y }))
                chart.data.datasets[1].data = nrPoints.map(point => ({ x: 0, y: point.y }))
                chart.update('none')
                return
            }

            const targetLte = ltePoints[ltePoints.length - 1].y
            const targetNr = nrPoints[nrPoints.length - 1].y
            const targetLtePoints = ltePoints.map(point => ({ x: point.x - x, y: point.y }))
            const targetNrPoints = nrPoints.map(point => ({ x: point.x - x, y: point.y }))
            const stagedLte = targetLtePoints.map(point => ({ x: point.x + 1, y: point.y }))
            const stagedNr = targetNrPoints.map(point => ({ x: point.x + 1, y: point.y }))
            stagedLte[stagedLte.length - 1].y = previousLte ?? targetLte
            stagedNr[stagedNr.length - 1].y = previousNr ?? targetNr
            const duration = Math.max(80, Math.min(400, refreshTime * 0.55))
            const interpolate = (from, to, progress) =>
                Number.isFinite(from) && Number.isFinite(to) ? from + (to - from) * progress : to

            entry.animationFrame && cancelAnimationFrame(entry.animationFrame)
            chart.data.datasets[0].data = stagedLte
            chart.data.datasets[1].data = stagedNr
            const startedAt = performance.now()
            const animate = now => {
                const linearProgress = Math.min(1, (now - startedAt) / duration)
                const progress = 1 - Math.pow(1 - linearProgress, 2)
                stagedLte.forEach((point, index) => {
                    point.x = targetLtePoints[index].x + 1 - progress
                })
                stagedNr.forEach((point, index) => {
                    point.x = targetNrPoints[index].x + 1 - progress
                })
                stagedLte[stagedLte.length - 1].y = interpolate(previousLte, targetLte, progress)
                stagedNr[stagedNr.length - 1].y = interpolate(previousNr, targetNr, progress)
                chart.update('none')

                if (linearProgress < 1) {
                    entry.animationFrame = requestAnimationFrame(animate)
                    return
                }
                entry.animationFrame = null
                chart.data.datasets[0].data = targetLtePoints
                chart.data.datasets[1].data = targetNrPoints
                chart.update('none')
            }
            entry.animationFrame = requestAnimationFrame(animate)
        })
    }

    const getCellSignalEyeIcon = () => `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.3 12s3.5-6 9.7-6 9.7 6 9.7 6-3.5 6-9.7 6-9.7-6-9.7-6Z"></path>
            <circle cx="12" cy="12" r="2.8"></circle>
            ${cellSignalSensitiveVisible ? '' : '<path class="cell-signal-eye-slash" d="M4 4 20 20"></path>'}
        </svg>`

    const updateCellSignalPrivacyButton = () => {
        const button = document.querySelector('#cellSignalPrivacyToggle')
        if (!button) return
        const label = t(cellSignalSensitiveVisible ? 'cell_signal_hide_sensitive' : 'cell_signal_show_sensitive')
        button.innerHTML = getCellSignalEyeIcon()
        button.title = label
        button.setAttribute('aria-label', label)
        button.classList.toggle('is-visible', cellSignalSensitiveVisible)
    }

    const toggleCellSignalSensitive = () => {
        cellSignalSensitiveVisible = !cellSignalSensitiveVisible
        updateCellSignalPrivacyButton()
        updateCellSignalModal(false)
    }

    const attachCellSignalPrivacyButton = () => {
        const title = document.querySelector('#kano_cell_signal_modal > .title')
        if (!title || title.querySelector('#cellSignalPrivacyToggle')) return
        const button = document.createElement('button')
        button.id = 'cellSignalPrivacyToggle'
        button.type = 'button'
        button.className = 'cell-signal-privacy-toggle'
        button.onclick = toggleCellSignalSensitive
        title.appendChild(button)
        updateCellSignalPrivacyButton()
    }

    const fitCellSignalSummaryValue = (el) => {
        if (!el) return
        el._cellSignalRestoreTimer && clearTimeout(el._cellSignalRestoreTimer)
        el.classList.remove('is-fitted')
        el.style.fontSize = ''
        const availableWidth = el.clientWidth
        const contentWidth = el.scrollWidth
        const baseFontSize = parseFloat(getComputedStyle(el).fontSize) || 13
        if (availableWidth > 0 && contentWidth > availableWidth) {
            const fittedSize = Math.max(6, Math.min(baseFontSize, baseFontSize * availableWidth / contentWidth * 0.96))
            el.style.fontSize = `${fittedSize}px`
        }
        el.classList.add('is-fitted')
        el._cellSignalRestoreTimer = setTimeout(() => {
            el.classList.remove('is-fitted')
            el.style.fontSize = ''
            el._cellSignalRestoreTimer = null
        }, 2500)
    }

    const attachCellSignalShrinkActions = () => {
        document.querySelectorAll('#kano_cell_signal_modal .cell-signal-shrinkable').forEach(el => {
            el.onclick = () => fitCellSignalSummaryValue(el)
            el.onkeydown = event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    fitCellSignalSummaryValue(el)
                }
            }
        })
    }

    const updateCellSignalModal = (appendHistory = true) => {
        const root = document.querySelector('#kano_cell_signal_modal')
        if (!root) return
        const snapshot = getCellSignalSnapshot()
        const summary = {
            updated: new Date().toLocaleTimeString([], { hour12: false }),
            network: getCellSignalNetworkLabel(snapshot),
            simSlot: snapshot.simSlot,
            imsi: snapshot.imsi,
            iccid: snapshot.iccid
        }
        root.querySelectorAll('[data-cell-summary]').forEach(el => {
            const value = summary[el.dataset.cellSummary]
            const display = cellSignalSummaryValue(el.dataset.cellSummary, value)
            el.textContent = display
            el.title = display
        })
        updateCellSignalTech('lte', snapshot.lte)
        updateCellSignalTech('nr', snapshot.nr)
        updateCellSignalTechOrder(snapshot)
        updateCellSignalPrivacyButton()
        if (appendHistory) updateCellSignalHistory(snapshot)
    }

    const releaseCellSignalModal = () => {
        document.querySelectorAll('#kano_cell_signal_modal .cell-signal-shrinkable').forEach(el => {
            el._cellSignalRestoreTimer && clearTimeout(el._cellSignalRestoreTimer)
        })
        stopCellSignalRefresh && stopCellSignalRefresh()
        stopCellSignalRefresh = null
        cellSignalCharts.forEach(({ chart, animationFrame }) => {
            animationFrame && cancelAnimationFrame(animationFrame)
            chart.destroy()
        })
        cellSignalCharts = []
        resetCellSignalHistory()
    }

    const startCellSignalRefresh = () => {
        let active = true
        let timer = null
        const schedule = () => {
            timer = setTimeout(() => {
                if (!active) return
                updateCellSignalModal()
                schedule()
            }, Math.max(100, Number(REFRESH_TIME) || 1000))
        }
        schedule()
        return () => {
            active = false
            timer && clearTimeout(timer)
        }
    }

    const showCellSignalInfoModal = () => {
        const id = '#kano_cell_signal_modal'
        if (document.querySelector(id)) return
        releaseCellSignalModal()
        cellSignalSensitiveVisible = false
        const md = createModal({
            showConfirm: false,
            name: id.substring(1),
            isMask: false,
            titleI18nKey: 'cell_signal_details',
            title: t('cell_signal_details'),
            maxWidth: '1100px',
            content: getCellSignalModalContent(),
            onClose: () => {
                releaseCellSignalModal()
                return true
            }
        })
        if (!md?.id) return
        showModal(md.id)
        attachCellSignalPrivacyButton()
        attachCellSignalShrinkActions()
        requestAnimationFrame(() => {
            resetCellSignalHistory()
            try {
                const rsrpChart = createCellSignalChart('cellSignalRsrpChart', 'rsrp', [-130, -70])
                if (rsrpChart) cellSignalCharts.push({ chart: rsrpChart, metric: 'rsrp' })
                const sinrChart = createCellSignalChart('cellSignalSinrChart', 'sinr', [-20, 40])
                if (sinrChart) cellSignalCharts.push({ chart: sinrChart, metric: 'sinr' })
            } catch (e) {
                console.error('Cell signal chart initialization failed:', e)
            }
            updateCellSignalModal()
            stopCellSignalRefresh = startCellSignalRefresh()
        })
    }

    const showNetConnInfoModal = async () => {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        }
        const id = "#kano_net_info_modal"
        const res = await getNetConnInfo()
        let intervalFn = requestInterval(() => {
            getNetConnInfo().then(res => {
                const contentEl = document.querySelector('#kano_net_info_modal .content')
                if (contentEl) {
                    contentEl.innerHTML = renderConnectStatusContent(res)
                }
            })
        }, REFRESH_TIME + 114, id)
        const md = createModal({
            showConfirm: false,
            name: id.replace('#', ''),
            isMask: false,
            titleI18nKey: 'network_conn_info',
            title: t('network_conn_info'),
            maxWidth: "400px",
            contentStyle: "font-size:.7rem;line-height:1.5",
            onClose: () => {
                intervalFn && intervalFn()
                return true
            },
            content: renderConnectStatusContent(res)
        })
        md.id && showModal(md.id)
    }

    const resetUsageModalData = () => {
        const tbody = document.querySelector('#DataUsageHistoryBody')
        if (!tbody) return
        const sumEl = document.querySelector("#data_usage_history_sum")
        const avgEl = document.querySelector("#data_usage_history_avg")
        if (!sumEl) return
        if (!avgEl) return
        sumEl.textContent = "N/A"
        avgEl.textContent = "N/A"
        tbody.innerHTML = '<tr style="cursor: pointer;"><td colspan="2" data-i18n="no_data">' + t('no_data') + '</td></tr>'
        //默认日期间隔10天
        const startTimeEl = document.querySelector('#start_time_data_usage_history')
        const endTimeEl = document.querySelector('#end_time_data_usage_history')
        const today = new Date()
        const start = new Date(today);
        start.setDate(start.getDate() - 10);
        if (startTimeEl) {
            startTimeEl.value = formatLocalDate(start)
        }
        if (endTimeEl) {
            endTimeEl.value = formatLocalDate(today)
        }
        const simSlotEl = document.querySelector('#data_usage_history_sim_slot')
        if (simSlotEl) {
            simSlotEl.value = 'current'
        }
        updateDataHistoryChart({
            items: []
        })
    }
    const openDataUsageHistory = async () => {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        }
        resetUsageModalData()
        doDataUsageHistorySearch()
        showModal('#DataUsageHistoryModal')
    }

    const doDataUsageHistorySearch = async () => {
        const startTimeEl = document.querySelector('#start_time_data_usage_history')
        const endTimeEl = document.querySelector('#end_time_data_usage_history')
        if (!startTimeEl || !endTimeEl) return
        const startTime = startTimeEl.value
        const endTime = endTimeEl.value

        const tbody = document.querySelector('#DataUsageHistoryBody')
        if (!tbody) return
        const sumEl = document.querySelector("#data_usage_history_sum")
        const avgEl = document.querySelector("#data_usage_history_avg")
        if (!sumEl) return
        if (!avgEl) return
        sumEl.textContent = "N/A"
        avgEl.textContent = "N/A"
        tbody.innerHTML = '<tr style="cursor: pointer;"><td colspan="2" data-i18n="no_data">' + t('no_data') + '</td></tr>'

        if (!startTime || !endTime) {
            if (!startTime) createToast(t('please_input_start_date'), 'pink')
            if (!endTime) createToast(t('please_input_end_date'), 'pink')
            return
        }

        const end = new Date(endTime);
        const start = new Date(startTime);
        const today = new Date();

        end.setHours(0, 0, 0, 0);
        start.setHours(0, 0, 0, 0);
        today.setHours(0, 0, 0, 0);
        if (end > today) {
            return createToast(t('please_input_correct_date'), 'pink')
        }
        if (start > end) {
            return createToast(t('start_date_not_bigger_than_end_date'), 'pink')
        }
        const diffDays = Math.floor((end - start) / (24 * 60 * 60 * 1000));
        if (diffDays > 400) {
            return createToast(t('date_range_over_400'), 'pink');
        }
        tbody.innerHTML = '<tr style="cursor: pointer;"><td colspan="2"><strong class="green" style="display: flex;flex-direction: column;"><span style="font-size: 2rem;" class="spin">🌀</span><span style="font-size: .8rem;padding-top: 10px;">loading...</span></strong></td></tr>'
        const simSlotEl = document.querySelector('#data_usage_history_sim_slot')
        const res = await getDailyUsageRange(new Date(startTime), new Date(endTime), 'date-range', simSlotEl?.value || 'current')
        tbody.innerHTML = ''
        if (res.length == 0) {
            tbody.innerHTML = '<tr style="cursor: pointer;"><td colspan="2" data-i18n="no_data">' + t('no_data') + '</td></tr>'
            return
        }
        let sumBytes = 0
        res.forEach(item => {
            let tr = document.createElement('tr')
            let dateTd = document.createElement('td')
            let timeTd = document.createElement('td')
            dateTd.textContent = item.date
            timeTd.textContent = item.usage == 0 ? "0 B" : formatBytes(item.usage)
            tr.appendChild(dateTd)
            tr.appendChild(timeTd)
            tbody.appendChild(tr)
            sumBytes += parseInt(item.usage)
        })

        let avgBytes = sumBytes / res.length

        sumEl.textContent = sumBytes == 0 ? '0 B' : formatBytes(sumBytes)
        avgEl.textContent = avgBytes == 0 ? '0 B' : formatBytes(avgBytes)

        //更新图表
        updateDataHistoryChart({
            items: res, sum: sumBytes, avg: avgBytes
        })
    }

    const initVolteSwitchByEl = async (VoLTE_Switch, slot = getKanoAtSlot()) => {
        //获取当前状态
        try {
            let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/getVoLteState?slot=${slot}`)).json()
            VoLTE_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
            VoLTE_Switch.onclick = async (e) => {
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/setVoLteState`, {
                    method: "POST",
                    headers: common_headers,
                    body: JSON.stringify({
                        volte: enabled ? "0" : "1",
                        slot
                    })
                })).json()
                if (res.success) {
                    enabled = !enabled
                    VoLTE_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                    createToast(t('toast_oprate_success'), 'pink')
                } else {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        } catch (e) {
            createToast(t('toast_request_error'), 'red')
        }
    }

    //初始化VoLTE开关
    const initVoLteSwitch = async () => {
        const VoLTE_Switch1 = document.querySelector("#VoLTE_Switch1")
        const VoLTE_Switch2 = document.querySelector("#VoLTE_Switch2")
        VoLTE_Switch1 && initVolteSwitchByEl(VoLTE_Switch1, 0)
        VoLTE_Switch2 && initVolteSwitchByEl(VoLTE_Switch2, 1)
    }

    const wlkSwitch = async (wlkBtn, slot) => {
        try {
            //获取当前状态
            let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/getBaseBandPreferToData?slot=${slot}`)).json()
            wlkBtn.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
            wlkBtn.onclick = async (e) => {
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/setBaseBandPreferToData`, {
                    method: "POST",
                    headers: common_headers,
                    body: JSON.stringify({
                        enabled: enabled ? "0" : "1",
                        slot: getKanoAtSlot()
                    })
                })).json()
                if (res.success) {
                    enabled = !enabled
                    wlkBtn.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                    createToast(t('toast_oprate_success'), 'pink')
                } else {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        } catch (e) {
            createToast(t('toast_request_error'), 'red')
        }
    }

    //初始化捂脸卡专属开关
    const initWlkSwitch = async () => {
        const wlkBtn = document.querySelector("#WLK_DATA_PREFER")
        const wlkBtn2 = document.querySelector("#WLK_DATA_PREFER2")
        if (!wlkBtn && !wlkBtn2) return
        wlkSwitch(wlkBtn, 0)
        wlkSwitch(wlkBtn2, 1)
    }

    const initVoNrSwitchByEl = async (VoNR_Switch, slot = getKanoAtSlot()) => {
        try {
            //获取当前状态
            let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/getVoNrState?slot=${slot}`)).json()
            VoNR_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
            VoNR_Switch.onclick = async (e) => {
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/setVoNrState?slot=${slot}`, {
                    method: "POST",
                    headers: common_headers,
                    body: JSON.stringify({
                        vonr: enabled ? "0" : "1",
                        slot
                    })
                })).json()
                if (res.success) {
                    enabled = !enabled
                    VoNR_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                    createToast(t('toast_oprate_success'), 'pink')
                } else {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        } catch (e) {
            createToast(t('toast_request_error'), 'red')
        }
    }

    //初始化VoNr开关
    const initVoNrSwitch = async () => {
        const VoNR_Switch1 = document.querySelector("#VoNR_Switch1")
        const VoNR_Switch2 = document.querySelector("#VoNR_Switch2")
        VoNR_Switch1 && initVoNrSwitchByEl(VoNR_Switch1, 0)
        VoNR_Switch2 && initVoNrSwitchByEl(VoNR_Switch2, 1)
    }

    const initEndcSwitchByEl = async (Endc_Switch, slot = getKanoAtSlot()) => {
        try {
            //获取当前状态
            let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/getEndcState?slot=${slot}`)).json()
            Endc_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
            Endc_Switch.onclick = async (e) => {
                const res = await (await fetchWithTimeout(`${KANO_baseURL}/setEndcState?slot=${slot}`, {
                    method: "POST",
                    headers: common_headers,
                    body: JSON.stringify({
                        enabled: enabled ? "0" : "1",
                        slot
                    })
                })).json()
                if (res.success) {
                    enabled = !enabled
                    Endc_Switch.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                    createToast(t('toast_oprate_success'), 'pink')
                } else {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        } catch (e) {
            createToast(t('toast_request_error'), 'red')
        }
    }

    //初始化En-dc开关
    // Endc_Switch1
    const initEndcSwitch = async () => {
        const Endc_Switch1 = document.querySelector("#Endc_Switch1")
        Endc_Switch1 && initEndcSwitchByEl(Endc_Switch1, 0)
    }

    //初始化网络选择
    const initNetworkButtons = async () => {
        const NR_LTE_GSM_WCDMA_1 = document.querySelector("#NR_LTE_GSM_WCDMA_1")
        const LTE_ONLY_1 = document.querySelector("#LTE_ONLY_1")
        const SA_ONLY_1 = document.querySelector("#SA_ONLY_1")
        const NSA_ONLY_1 = document.querySelector("#NSA_ONLY_1")

        const NR_LTE_GSM_WCDMA_2 = document.querySelector("#NR_LTE_GSM_WCDMA_2")
        const LTE_ONLY_2 = document.querySelector("#LTE_ONLY_2")
        const SA_ONLY_2 = document.querySelector("#SA_ONLY_2")
        const NSA_ONLY_2 = document.querySelector("#NSA_ONLY_2")
        //获取当前状态
        try {
            let { mode0, mode1 } = await (await fetchWithTimeout(`${KANO_baseURL}/getNetworkMode`)).json()
            const buttons = [NR_LTE_GSM_WCDMA_1, LTE_ONLY_1, SA_ONLY_1, NSA_ONLY_1]
            const buttons1 = [NR_LTE_GSM_WCDMA_2, LTE_ONLY_2, SA_ONLY_2, NSA_ONLY_2]

            buttons.forEach(btn => {
                if (!btn) return
                if (btn.dataset.mode == mode0) {
                    btn.style.backgroundColor = "var(--dark-btn-color-active)"
                } else {
                    btn.style.backgroundColor = ""
                }
            })

            buttons1.forEach(btn => {
                if (!btn) return
                if (btn.dataset.mode == mode1) {
                    btn.style.backgroundColor = "var(--dark-btn-color-active)"
                } else {
                    btn.style.backgroundColor = ""
                }
            })

            buttons.forEach(btn => {
                if (!btn) return
                btn.onclick = async (e) => {
                    const { close } = createFixedToast("setNetworkMode_btn", t('toast_changing'))
                    try {
                        let { mode1: m1 } = await (await fetchWithTimeout(`${KANO_baseURL}/getNetworkMode`)).json()
                        const res = await (await fetchWithTimeout(`${KANO_baseURL}/setNetworkMode`, {
                            method: "POST",
                            headers: common_headers,
                            body: JSON.stringify({
                                slot: 0,
                                mode0: btn.dataset.mode,
                                mode1: m1
                            })
                        }, LOCK_OP_TIMEOUT)).json()
                        if (res.success) {
                            buttons.forEach(b => {
                                if (!b) return
                                b.style.backgroundColor = b.dataset.mode == btn.dataset.mode ? "var(--dark-btn-color-active)" : ""
                            }
                            )
                            createToast(t('toast_oprate_success'), 'pink')
                        } else {
                            createToast(res.error || t('toast_oprate_failed'), 'red')
                        }
                    } catch (e) {
                        createToast(t('toast_oprate_failed'), 'red')
                    } finally {
                        close()
                    }
                }
            })

            buttons1.forEach(btn => {
                if (!btn) return
                btn.onclick = async (e) => {
                    const { close } = createFixedToast("setNetworkMode_btn", t('toast_changing'))
                    try {
                        let { mode0: m0 } = await (await fetchWithTimeout(`${KANO_baseURL}/getNetworkMode`)).json()
                        const res = await (await fetchWithTimeout(`${KANO_baseURL}/setNetworkMode`, {
                            method: "POST",
                            headers: common_headers,
                            body: JSON.stringify({
                                slot: 1,
                                mode0: m0,
                                mode1: btn.dataset.mode
                            })
                        }, LOCK_OP_TIMEOUT)).json()
                        if (res.success) {
                            buttons1.forEach(b => {
                                if (!b) return
                                b.style.backgroundColor = b.dataset.mode == btn.dataset.mode ? "var(--dark-btn-color-active)" : ""
                            }
                            )
                            createToast(t('toast_oprate_success'), 'pink')
                        } else {
                            createToast(res.error || t('toast_oprate_failed'), 'red')
                        }
                    } catch (e) {
                        createToast(t('toast_oprate_failed'), 'red')
                    } finally {
                        close()
                    }
                }
            })
        } catch (e) {
            createToast(t('toast_request_error'), 'red')
            console.error(e)
        }
    }

    const initOpenWrtLockControls = async () => {
        const autoBtn = document.querySelector("#OPENWRT_LOCK_AUTO_APPLY")
        const resetBtn = document.querySelector("#OPENWRT_LOCK_RESET")
        const slot = getKanoAtSlot()
        if (autoBtn) {
            try {
                let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/lockAutoApply?slot=${slot}`)).json()
                autoBtn.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                autoBtn.onclick = async () => {
                    const { close } = createFixedToast("openwrt_lock_auto", t('toast_changing'))
                    try {
                        const res = await (await fetchWithTimeout(`${KANO_baseURL}/lockAutoApply?slot=${slot}`, {
                            method: "POST",
                            headers: common_headers,
                            body: JSON.stringify({ slot, enabled: enabled ? "0" : "1" })
                        }, 30000)).json()
                        if (res.success) {
                            enabled = !enabled
                            autoBtn.style.backgroundColor = enabled ? "var(--dark-btn-color-active)" : ""
                            createToast(t('toast_oprate_success'), 'pink')
                        } else {
                            createToast(res.error || t('toast_oprate_failed'), 'red')
                        }
                    } catch {
                        createToast(t('toast_oprate_failed'), 'red')
                    } finally {
                        close()
                    }
                }
            } catch {}
        }
        if (resetBtn) {
            resetBtn.onclick = async () => {
                const { close } = createFixedToast("openwrt_lock_reset", t('toast_changing'))
                setBtnLoading(resetBtn, true, t('btn_resetting_locks', '清除中…'))
                try {
                    const res = await (await fetchWithTimeout(`${KANO_baseURL}/lockReset?slot=${slot}`, {
                        method: "POST",
                        headers: common_headers,
                        body: JSON.stringify({ slot })
                    }, LOCK_OP_TIMEOUT)).json()
                    if (res.success) {
                        createToast(t('toast_oprate_success'), 'pink')
                        initNetworkDebugModal()
                        initBandForm(true)
                        initCellInfo(true, true)
                    } else {
                        createToast(res.error || t('toast_oprate_failed'), 'red')
                    }
                } catch {
                    createToast(t('toast_oprate_failed'), 'red')
                } finally {
                    setBtnLoading(resetBtn, false)
                    close()
                }
            }
        }
    }

    const initNetworkDebugModal = () => {
        initVoLteSwitch()
        initVoNrSwitch()
        initNetworkButtons()
        initEndcSwitch()
        initOpenWrtLockControls()
    }

    //仅Rndis
    // ONLY_RNDIS
    const initOnlyRndisMode = async () => {
        try {
            const ONLY_RNDIS = document.querySelector("#ONLY_RNDIS")
            if (!ONLY_RNDIS) return
            let { enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/getOnlyRndisSwitch`)).json()
            ONLY_RNDIS.style.backgroundColor = enabled == "1" ? "var(--dark-btn-color-active)" : ""
            ONLY_RNDIS.onclick = async () => {
                try {
                    createToast(t('toast_changing'))
                    try {
                        await (await fetchWithTimeout(`${KANO_baseURL}/setOnlyRndisSwitch`, {
                            method: "POST",
                            headers: common_headers,
                            body: JSON.stringify({
                                enabled: enabled == "1" ? "0" : "1"
                            })
                        }, 50 * 1000)).json()
                    } catch {
                        console.log("setOnlyRndisSwitch请求失败,但是可能请求已经到达")
                    }
                    if (enabled == "1") {
                        createToast(t('toast_oprate_success_reboot', 'pink'))
                    } else {
                        createToast(t('toast_oprate_success'), 'pink')
                    }
                    enabled = enabled == "1" ? "0" : "1"
                    ONLY_RNDIS.style.backgroundColor = enabled == "1" ? "var(--dark-btn-color-active)" : ""
                } catch (e) {
                    createToast(t('toast_oprate_failed'), 'red')
                }
            }
        } catch (e) {
            console.error(e)
        }
    }

    //网络调试
    const initNetworkDebug = async () => {
        const el = document.querySelector("#NetworkDebug")
        if (!(await initRequestData())) {
            el.onclick = () => createToast(t('toast_please_login'), 'red')
            el.style.backgroundColor = "var(--dark-btn-disabled-color)"
            return null
        }
        el.style.backgroundColor = ""
        el.onclick = () => {
            initNetworkDebugModal()
            showModal("#NetworkDebugModal")
        }
    }
    initNetworkDebug()

    let amapToastTimer = null
    const latDelta = 0.005
    const lonDelta = 0.008
    const refreshMapEl = async () => {
        try {
            const { lat, lon, ageMs } = await (await fetchWithTimeout(`${KANO_baseURL}/get_current_location`)).json()

            if (lat == null || lon == null) {
                createToast(t('location_init_failed'), "pink")
                return
            }
            const locationKano = document.querySelector("#locationKano")
            if (locationKano) {
                locationKano.innerText = `${t("lon")}:${lon.toFixed(6)}, ${t("lat")}:${lat.toFixed(6)} [${ageMs ? formatAge(ageMs) : "-"}]`
            }

            const mapIframe = document.querySelector("#mapIframe")
            if (!mapIframe) return
            const isZh = currentLang == 'zh'
            const [gcjLon, gcjLat] = wgs84_to_gcj02(lon, lat)
            mapIframe.src = t('map_url')
                .replaceAll("{{minLat}}", lat - latDelta)
                .replaceAll("{{maxLat}}", lat + latDelta)
                .replaceAll("{{minLon}}", lon - lonDelta)
                .replaceAll("{{maxLon}}", lon + lonDelta)
                .replaceAll("{{lon}}", isZh ? gcjLon : lon)
                .replaceAll("{{lat}}", isZh ? gcjLat : lat)
                .replaceAll("{{name}}", t('location_title'))

            const { close } = createFixedToast("toast_location_success", `<span style="color:pink">${t("get_location_success")}</span>`)
            amapToastTimer && clearTimeout(amapToastTimer)
            amapToastTimer = setTimeout(() => {
                close()
            }, 3000);
        } catch (e) {
            console.error(e)
            createToast(t('get_location_failed'), "pink")
        }
    }

    const initAmap = async () => {
        const el = document.querySelector("#AMAP_BTN")
        if (!el) return null
        if (!(await initRequestData())) {
            el.onclick = () => createToast(t('toast_please_login'), 'red')
            el.style.backgroundColor = "var(--dark-btn-disabled-color)"
            return null
        }
        el.style.backgroundColor = ""
        el.onclick = async () => {
            showModal("#amapModal")
            await refreshMapEl()
        }
    }
    initAmap()

    const refreshMap = async () => {
        await refreshMapEl()
    }

    const copyLocation = async () => {
        try {
            const { lat, lon } = await (await fetchWithTimeout(`${KANO_baseURL}/get_current_location`)).json()
            copyText({ target: { innerText: `${t("lon")}:${lon}, ${t("lat")}:${lat}` } })
        }
        catch { }
    }

    const openMapBlank = async () => {
        const { lat, lon } = await (await fetchWithTimeout(`${KANO_baseURL}/get_current_location`)).json()
        const a = document.createElement("a")
        const isZh = currentLang == 'zh'
        const [gcjLon, gcjLat] = wgs84_to_gcj02(lon, lat)
        a.href = t('map_url')
            .replaceAll("{{minLat}}", lat - latDelta)
            .replaceAll("{{maxLat}}", lat + latDelta)
            .replaceAll("{{minLon}}", lon - lonDelta)
            .replaceAll("{{maxLon}}", lon + lonDelta)
            .replaceAll("{{lon}}", isZh ? gcjLon : lon)
            .replaceAll("{{lat}}", isZh ? gcjLat : lat)
            .replaceAll("{{name}}", t('location_title'))
        a.target = "_blank"
        a.click()
    }

    const closeMap = () => {
        const locationKano = document.querySelector("#locationKano")
        if (locationKano) {
            locationKano.innerText = `Lat:-, Lon:-`
        }

        const mapIframe = document.querySelector("#mapIframe")
        if (mapIframe) {
            mapIframe.src = ""
        }
        closeModal('#amapModal')
    }

    const doBeep = async () => {
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        }
        const el = document.querySelector("#Beep_El")
        if (!el) return null
        const isBeep = el.dataset.beep
        if (isBeep == "1") {
            el.style.backgroundColor = ""
            el.dataset.beep = "0"
        } else {
            el.style.backgroundColor = "var(--dark-btn-color-active)"
            el.dataset.beep = "1"
        }
        try {
            const { result, beep } = await (await fetchWithTimeout("/api/beep_my_device", { method: "post", body: JSON.stringify({ beep: el.dataset.beep }) })).json()
            if (result == "success") {
                createToast(beep == "1" ? t('beep') + " " + t('usb_debugging_active') : t('beep') + " " + t('close_btn'), 'pink')
            } else {
                throw t("toast_oprate_failed")
            }
        } catch (e) {
            console.error(e)
            createToast(t('toast_oprate_failed'), "red")
        }
    }

    //SIM卡变动需要更新界面
    window.kanoSimChangedAction = () => {
        initBandForm()
        initCellInfo(true)
    }

    const pluginSubmitBtn = document.querySelector('#pluginSubmitBtn')
    if (pluginSubmitBtn) {
        pluginSubmitBtn.onclick = () => {
            createToast(t('plugin_post_request_toast'), '', 8000)
            const to = "plugin@kano.ink";
            const subject = t('plugin_post_request');
            window.location.href =
                `mailto:${to}?subject=${encodeURIComponent(subject)}`;
        }
    }

    //取消自启AT
    const cancelBootUpATActions = async (action) => {
        if (!action) return
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/removeBasebandAutoBootUpActions`, {
                method: "POST",
                body: JSON.stringify({
                    "slot": getKanoAtSlot(),
                    [action]: "1"
                })
            })).json()
            if (res.success && res.result[action]) {
                createToast(t('toast_oprate_success', 'pink'))
            } else {
                throw Error(res.error)
            }
        } catch (e) {
            createToast(t('toast_oprate_failed', 'red'))
            console.error("取消AT开机自启失败：", e)
        }
    }

    //手动触发自启
    const reRunBootUpATActions = async () => {
        try {
            const res = await (await fetchWithTimeout(`${KANO_baseURL}/reRunBootupAtActions`, {
                method: "POST",
            })).json()
            if (res.success) {
                createToast(t('toast_oprate_success', 'pink'))
                console.log("手动触发AT开机自启:", res.status)
            } else {
                throw Error(res.error)
            }
        } catch (e) {
            createToast(t('toast_oprate_failed', 'red'))
            console.error("手动触发AT开机自启失败：", e)
        }
    }

    // OpenWrt 锁定自启与重置已集成于 initOpenWrtLockControls()

    //省电模式模态框开关
    const openPowerSaveModeModal = async () => {
        const el = document.querySelector("#PowerSavingModeBtn")
        if (!el) return null
        if (!(await initRequestData())) {
            createToast(t('toast_please_login'), 'red')
            return null
        } else {
            el.style.backgroundColor = ""
            initPowerSaveModeSwitch()
            showModal("#powerSaveModal")
        }
    }

    //省电模式开关
    const powerSaveModeData = new Proxy({
        enabled: false,
        charge_auto_enabled: false
    }, {
        set: (target, prop, value) => {
            target[prop] = value;
            if (prop == "enabled") {
                const el = document.querySelector("#PowerSavingMode")
                if (el) {
                    el.update && el.update(value)
                }
            }
            if (prop == "charge_auto_enabled") {
                const autoOffEl = document.querySelector("#PowerSavingModeAutoOff")
                if (autoOffEl) {
                    autoOffEl.update && autoOffEl.update(value)
                }
            }
            return true;
        }
    });

    const createPowerSaveModeBtns = () => {
        const el = document.querySelector("#PowerSavingMode")
        const autoOffEl = document.querySelector("#PowerSavingModeAutoOff")
        if (!el || !autoOffEl) return null

        const switchComponent = createSwitch({
            value: powerSaveModeData.enabled,
            onChange: (newValue) => {
                powerSaveModeData.enabled = newValue
            }
        });

        const switchAutoOffComponent = createSwitch({
            value: powerSaveModeData.charge_auto_enabled,
            onChange: (newValue) => {
                powerSaveModeData.charge_auto_enabled = newValue
            }
        });

        el.appendChild(switchComponent);
        el.update = switchComponent.update;
        autoOffEl.appendChild(switchAutoOffComponent);
        autoOffEl.update = switchAutoOffComponent.update;
    }
    try { createPowerSaveModeBtns() } catch (e) { console.error("省电模式开关组件初始化失败:", e) }

    const initPowerSaveModeSwitch = async () => {
        try {
            const { power_saving_mode_enabled, charge_auto_enabled } = await (await fetchWithTimeout(`${KANO_baseURL}/power_saving_mode`)).json()
            powerSaveModeData.enabled = power_saving_mode_enabled
            powerSaveModeData.charge_auto_enabled = charge_auto_enabled
        } catch (e) {
            console.error("省电模式开关初始化失败:", e)
        }
    }

    const commitPowerSaveMode = async () => {
        try {
            const { result } = await (await fetchWithTimeout(`${KANO_baseURL}/power_saving_mode`, {
                method: "POST",
                body: JSON.stringify({
                    enabled: powerSaveModeData.enabled,
                    charge_auto_enabled: powerSaveModeData.charge_auto_enabled
                })
            })).json()
            if (result == "success") {
                createToast(`${t('toast_oprate_success')}`, 'pink')
            }
        } catch (e) {
            console.error("省电模式开关切换失败:", e)
            createToast(t('toast_oprate_failed'), 'red')
        }
    }

    let simSwitchBusy = false
    let lastSimSwitchTarget = "0"

    const waitSimSwitchJob = async (jobId, timeoutMs = 180000) => {
        const deadline = Date.now() + timeoutMs
        while (Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 1200))
            const st = await (await fetchWithTimeout(`/api/switch_sim_status?id=${encodeURIComponent(jobId)}`, {}, 15000)).json()
            if (st.state === 'done') {
                if (st.ok) return { ok: true }
                return { ok: false, error: st.error || t('toast_sim_switch_failed', '切换上网卡失败') }
            }
            if (st.state === 'error') {
                return { ok: false, error: st.error || t('toast_sim_switch_failed', '切换上网卡失败') }
            }
        }
        return { ok: false, error: t('toast_sim_switch_timeout', '切卡等待超时，请刷新确认当前上网卡') }
    }

    // 对齐 OpenWrt /usr/libexec/unisoc-modem/data-sim（支持双卡槽及 V50/U30 Pro/F50 Pro 物理多卡）
    const switchDataCard = async (target = "0") => {
        if (simSwitchBusy) {
            createToast(t('toast_sim_switch_busy', '正在切换上网卡，请稍候…'))
            return false
        }
        if (!(await initRequestData())) {
            out()
            return false
        }
        simSwitchBusy = true
        const { close } = createFixedToast('kano_sim_switch_busy', t('toast_sim_switching', '⏳ 正在切换上网卡（蜂窝将短暂断开）…'))
        try {
            const res = await (await fetchWithTimeout("/api/switch_sim", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ target: String(target) })
            }, 30000)).json()

            if (!res?.ok) {
                createToast(res?.error || t('toast_sim_switch_failed', '切换上网卡失败'), 'red')
                return false
            }

            if (!res.unchanged && res.id && res.state !== 'done') {
                const done = await waitSimSwitchJob(res.id)
                if (!done.ok) {
                    createToast(done.error || t('toast_sim_switch_failed', '切换上网卡失败'), 'red')
                    return false
                }
            }

            createToast(t('toast_sim_switch_success', '上网卡切换成功'), 'green')
            await initSimSlot()
            await initBandForm(true)
            await initCellInfo(true, true)
            return true
        } catch (e) {
            createToast(e?.message || t('toast_sim_switch_failed', '切换上网卡失败'), 'red')
            return false
        } finally {
            simSwitchBusy = false
            close()
        }
    }

    const getSimSubIds = async () => {
        try { return (await (await fetchWithTimeout("/api/getSubIds")).json()).subIds } catch { }
    }

    const renderTaskSimSwitchBtns = (info) => {
        const box = document.querySelector('#taskSimSwitchBtns')
        if (!box) return
        if (!info || !info.supported || !Array.isArray(info.options) || info.options.length <= 1) {
            box.innerHTML = ''
            return
        }
        box.innerHTML = info.options.map(opt => {
            const val = String(opt.value).replace(/[^A-Za-z0-9_-]/g, '')
            if (val === '0') return `<button class="btn" onclick="fillAction(event,'切SIM卡','0')" data-i18n="action_sim1">${t('action_sim1', '切SIM卡1')}</button>`
            if (val === '1') return `<button class="btn" onclick="fillAction(event,'切SIM卡','1')" data-i18n="action_sim2">${t('action_sim2', '切SIM卡2')}</button>`
            const lbl = String(opt.label || val).replace(/[<>&"]/g, '')
            return `<button class="btn" onclick="fillAction(event,'切SIM卡','${val}')">${t('action_switch_sim_prefix', '切')}${lbl}</button>`
        }).join('')
    }

    const initSimSwitch = async () => {
        const SIM_SWITCH = document.querySelector("#SIM_SWITCH")
        if (!SIM_SWITCH) return
        try {
            const resp = await fetchWithTimeout("/api/sim_info", {}, 15000)
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
            const info = await resp.json()
            if (info && Array.isArray(info.options) && info.options.length > 0) {
                SIM_SWITCH.innerHTML = info.options.map(opt =>
                    `<option value="${String(opt.value)}">${String(opt.label)}</option>`
                ).join('')
                const cur = String(info.current_target ?? info.slot ?? info.options[0].value)
                SIM_SWITCH.value = cur
                lastSimSwitchTarget = SIM_SWITCH.value
                SIM_SWITCH.disabled = !info.supported || !info.ready || info.options.length <= 1
                SIM_SWITCH.title = !info.supported ? t('sim_switch_unsupported_tip', '当前机型仅单卡或未启用切卡') : (!info.ready ? t('sim_switch_not_ready_tip', 'SIM 切换尚未就绪') : '')
                renderTaskSimSwitchBtns(info)
            } else {
                const slot = await initSimSlot()
                SIM_SWITCH.value = String(slot)
                lastSimSwitchTarget = SIM_SWITCH.value
            }
        } catch {
            try {
                const slot = await initSimSlot()
                SIM_SWITCH.value = String(slot)
            } catch {
                SIM_SWITCH.value = "0"
            }
            lastSimSwitchTarget = SIM_SWITCH.value
        }

        SIM_SWITCH.onchange = async () => {
            const target = SIM_SWITCH.value.trim()
            if (!target || target === lastSimSwitchTarget) return
            SIM_SWITCH.disabled = true
            try {
                const ok = await switchDataCard(target)
                if (ok) {
                    lastSimSwitchTarget = target
                    await initSimSwitch()
                } else {
                    SIM_SWITCH.value = lastSimSwitchTarget
                }
            } finally {
                SIM_SWITCH.disabled = false
            }
        }
    }
    initSimSwitch()

    const LEVELS = {
        D: { color: '#00e5ff', bg: 'rgba(0,229,255,0.15)' },
        I: { color: '#4caf50', bg: 'rgba(76,175,80,0.18)' },
        W: { color: '#ff9800', bg: 'rgba(255,152,0,0.18)' },
        E: { color: '#f44336', bg: 'rgba(244,67,54,0.18)' }
    }

    const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]))

    // 日志 toast：只建一次，往列表追加；下载按钮导出全部日志；关闭按钮 / logger.destroy() 关闭弹窗并中止日志流
    let allLogs = []            // 全部累计日志（导出用，不受列表 100 条限制）
    let logToastEl = null
    let logToastClose = null
    let activeLogDestroy = null
    let logPaused = false       // UI 暂停：停止渲染，但日志继续收集
    let pausedLogs = []         // 暂停期间收到的日志，恢复时补渲染
    let sseLogSingleton = null  // 单例：同时只允许一条日志流
    const MAX_LOG_ROWS = 100

    // 下载累计日志为 CSV
    const downloadLogsCsv = () => {
        if (!allLogs.length) return

        const csvEscape = (v) => {
            const s = String(v ?? '')
            return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
        }

        const header = ['time', 'level', 'tag', 'msg']
        const rows = allLogs.map(l =>
            [l.time, l.level, l.tag, l.msg].map(csvEscape).join(',')
        )
        const csv = [header.join(','), ...rows].join('\r\n')

        // BOM 让 Excel 正确识别 UTF-8
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `ufi_tools_logs_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.csv`
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
    }

    // 暂停/继续：暂停时 UI 冻结，恢复时把暂停期间攒的日志一次性补上
    const toggleLogPause = () => {
        logPaused = !logPaused
        const btn = logToastEl && logToastEl.querySelector('#pause_sse_log_btn')
        if (btn) btn.textContent = logPaused ? '▶' : '⏸'

        if (!logPaused && pausedLogs.length) {
            const batch = pausedLogs.splice(0)
            appendLogRows(batch)
        }
    }

    const ensureLogToast = () => {
        if (logToastEl && logToastEl.isConnected) return true

        const ret = createFixedToast('kano_sse_log', `
            <div style="pointer-events:all;position:relative;">
                <div style="position:absolute;top:2px;right:4px;z-index:10;display:flex;gap:6px;align-items:center;">
                    <button id="pause_sse_log_btn" title="暂停/继续"
                        style="display: flex;justify-content: center;align-items:center;width: 30px;height: 30px;line-height: 19px;border-radius: 50%;font-size:.8rem;border:none;background:transparent;cursor:pointer;color:#ffb74d;">⏸</button>
                    <button id="download_sse_log_btn" title="下载CSV"
                        style="display: flex;justify-content: center;align-items:center;width: 30px;height: 30px;line-height: 19px;border-radius: 50%;font-size:.8rem;border:none;background:transparent;cursor:pointer;color:#4fc3f7;">⬇</button>
                    <button id="close_sse_log_btn"
                        style="display: flex;justify-content: center;align-items:center;width: 30px;height: 30px;line-height: 19px;border-radius: 50%;font-size:.8rem;border:none;background:transparent;cursor:pointer;color:#888;">✕</button>
                </div>
                <div id="kano_sse_log_body" style="font-family:monospace;font-size:12px;line-height:1.6;text-align:left;;overflow-y:auto;border-radius: 10px;width: calc(100vw - 20px);height: calc(100vh - 55px);">
                    <div id="kano_sse_log_list"></div>
                </div>
            </div>
        `)
        if (!ret || !ret.el) {
            console.error('[SSE-LOG] createFixedToast 返回异常：', ret)
            return false
        }

        logToastEl = ret.el
        logToastClose = ret.close

        const pauseBtn = logToastEl.querySelector('#pause_sse_log_btn')
        if (pauseBtn) pauseBtn.onclick = toggleLogPause

        const downloadBtn = logToastEl.querySelector('#download_sse_log_btn')
        if (downloadBtn) downloadBtn.onclick = downloadLogsCsv

        const closeBtn = logToastEl.querySelector('#close_sse_log_btn')
        if (closeBtn) closeBtn.onclick = () => {
            if (activeLogDestroy) {
                activeLogDestroy()
            } else {
                logToastClose && logToastClose()
                logToastEl = null
                logToastClose = null
            }
        }
        return true
    }

    const appendLogRows = (logs) => {
        if (!ensureLogToast()) return
        const list = logToastEl.querySelector('#kano_sse_log_list')
        const body = logToastEl.querySelector('#kano_sse_log_body')
        if (!list || !body) return

        for (const log of logs) {
            const lv = LEVELS[log.level] || { color: '#ffffff', bg: 'rgba(255,255,255,0.1)' }
            const row = document.createElement('div')
            row.style.cssText = `margin:4px 0;padding:4px 8px;border-radius:4px;background:${lv.bg};word-break:break-all;`
            row.innerHTML = `
                <span style="color:#888;">[${escapeHtml(log.time)}]</span>
                <span style="color:#4fc3f7;font-weight:bold;">${escapeHtml(log.tag)}</span>
                <span style="color:${lv.color};font-weight:bold;">${escapeHtml(log.level)}</span>
                <div style="color:${lv.color};margin-top:2px;">${escapeHtml(log.msg)}</div>
            `
            list.appendChild(row)
        }

        // 限制条数，防止无限增长
        while (list.children.length > MAX_LOG_ROWS) {
            list.removeChild(list.firstChild)
        }
        body.scrollTop = body.scrollHeight   // 自动滚到最新
    }

    // 实时追加：不批处理，来一条显示一条；全量数据同时进 allLogs 供导出
    const showLogToast = (json) => {
        allLogs.push(json)
        if (logPaused) {
            pausedLogs.push(json)
            return
        }
        appendLogRows([json])
    }

    const useSseLog = (pwd, type = "console") => {
        // 单例：重复调用先销毁上一个，避免出现关不掉的僵尸流
        if (sseLogSingleton) {
            sseLogSingleton.destroy()
        }

        let abortController = null
        let running = false
        let destroyed = false

        // 销毁：关闭日志流 + 关闭弹窗 + 清空累计日志
        const destroy = () => {
            destroyed = true
            activeLogDestroy = null
            if (abortController) abortController.abort()
            allLogs = []
            logPaused = false
            pausedLogs = []
            if (logToastClose) {
                logToastClose()
                logToastEl = null
                logToastClose = null
            }
            if (sseLogSingleton === logger) sseLogSingleton = null
        }

        const logger = async () => {
            if (running || destroyed) return
            running = true
            activeLogDestroy = destroy
            abortController = new AbortController()

            try {
                const resp = await fetch('/api/log/stream?pwd=' + pwd, {
                    headers: common_headers,
                    signal: abortController.signal
                })
                const reader = resp.body.getReader()
                const decoder = new TextDecoder()
                let buffer = ''

                while (!destroyed) {
                    const { value, done } = await reader.read()
                    if (done) break

                    buffer += decoder.decode(value, { stream: true })

                    const events = buffer.split('\n\n')
                    buffer = events.pop() || ''

                    for (const ev of events) {
                        const dataLine = ev.split('\n').find(l => l.startsWith('data: '))
                        if (!dataLine) continue
                        try {
                            const json = JSON.parse(dataLine.slice(6))

                            if (type == "console") {
                                const lv = LEVELS[json.level] || { color: '#ffffff', bg: 'rgba(255,255,255,0.08)' }
                                console.log(
                                    `%c[${json.time}] %c${json.tag} %c${json.level} %c${json.msg}`,
                                    'color:#888888',
                                    'color:#4fc3f7;font-weight:bold',
                                    `color:${lv.color};font-weight:bold`,
                                    `color:${lv.color};font-weight:bold;background:${lv.bg};` +
                                    'padding:2px 6px;border-radius:4px'
                                )
                            } else {
                                showLogToast(json)
                            }
                        } catch (e) { /* 非 JSON 行忽略 */ }
                    }
                }
            } catch (e) {
                if (!e || e.name !== 'AbortError') {
                    console.error('[SSE-LOG] 日志流断开：', e)
                }
            } finally {
                running = false
            }
        }

        logger.destroy = destroy
        sseLogSingleton = logger
        return logger
    }
    // useSseLog(SHA256("KanoLOG233!@#" + "cf52a1cf-482e-4c7d-8ca8-d717c4c1e6df"))()

    //挂载方法到window
    const methods = {
        useSseLog,
        switchDataCard,
        getSimSubIds,
        commitPowerSaveMode,
        openPowerSaveModeModal,
        exportPlugin,
        saveCustomRepo,
        resetCustomRepo,
        doBeep,
        closeMap,
        refreshMap,
        copyLocation,
        openMapBlank,
        initSms,
        openNicknameSetting,
        nicknameSettingClick,
        resetUsageModalData,
        openDataUsageHistory,
        doDataUsageHistorySearch,
        showCellSignalInfoModal,
        showNetConnInfoModal,
        handleOpenUploadFilesList,
        clearAPPUploadData,
        closeUSBStatusModal,
        onCloseChangeTokenForm,
        handleChangeToken,
        toggleLogCat,
        toggleWakeLock,
        toggleAutoUpdate,
        changeResServer,
        onChangeIsAutoFrofile,
        onViewAPNProfile,
        changeSleepTime,
        setPort,
        resetTTYDPort,
        initTTYD,
        togglePort,
        toggleTTYD,
        unlockAllBand,
        handleForceIMEI,
        handlePluginStoreSearchInput,
        installPluginFromStore,
        saveCellularTestUrl,
        onThreadNumChange,
        closeCellularTest,
        handleCellularLoopMode,
        startCellularTestRealtime,
        runSingleTest,
        getBoot,
        handleDisableFOTA,
        refreshTask,
        savePluginSetting,
        fillAction,
        closeAddTask,
        addTask,
        editTask,
        handleSubmitTask,
        clearPluginText,
        pluginExport,
        closeAdvanceToolsModal,
        syncTheme,
        switchCpuCore,
        changeRefreshRate,
        onPluginBtn,
        handlePluginFileUpload,
        OP,
        onLANModalSubmit,
        switchSmsForwardMethodTab,
        handleSmsForwardCurlForm,
        handleSmsForwardForm,
        handleSmsForwardDingTalkForm,
        handleShell,
        enableTTYD,
        unlockAllCell,
        sendSMS,
        resetShowList,
        handleDataManagementFormSubmit,
        handleWIFIManagementFormSubmit,
        handleFileUpload,
        handleATFormSubmit,
        submitBandForm,
        submitCellForm,
        resetTheme,
        handleSubmitBg,
        disableButtonWhenExecuteFunc,
        startTest,
        handleLoopMode,
        onClosePayModal,
        handleTTYDFormSubmit,
        handleQosAT,
        handleAT,
        onSelectCellRow,
        handleClosePayModal,
        toggleCellInfoRefresh,
        onTokenConfirm,
        executeATCommand,
        toggleADBIP
    }

    try {
        Object.keys(methods).forEach((method) => {
            window[method] = methods[method]
        })
        Object.keys(methods).forEach((method) => {
            globalThis[method] = methods[method]
        })
    }
    catch { }

    // 初始化语言包
    (() => {
        const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
        const langToLoad = savedLang || detectBrowserLang();
        loadLanguage(langToLoad);
    })();


    (() => {
        const wrap = (p) => new Proxy(p, {
            get(t, prop, r) {
                if (prop === "lan_ipaddr") return location.hostname;
                return Reflect.get(t, prop, r);
            },
            set(t, prop, val, r) {
                if (prop === "lan_ipaddr") return true; // 吞掉覆盖
                return Reflect.set(t, prop, val, r);
            }
        });

        const installUfiHook = () => {
            // 如果已经是我们包过的，就别重复包
            const already = window.UFI_DATA;
            let _val = already ? wrap(already) : undefined;

            // 有些页面把 UFI_DATA 定义成不可配置，这里要 try
            try {
                Object.defineProperty(window, "UFI_DATA", {
                    configurable: true,
                    get() { return _val; },
                    set(v) { _val = wrap(v); }
                });

                // 关键：定义完后，把当前值再写回去一次，确保 getter 里不空
                if (already) window.UFI_DATA = already;
            } catch {
                // 如果不可 redefine，那就只能退化为：直接替换一次（不保证后续重新赋值还能拦）
                try { window.UFI_DATA = _val; } catch { }
            }
        };
        const checkAdvanceFunc = async () => {
            const res = await runShellWithRoot('whoami')
            if (res.content) {
                if (res.content.includes('root')) {
                    return true
                }
            }
            return false
        }
        let hasDoneTtydFix = false
        let hasDoneIframeFix = false
        let hasDoneFix = false
        let oHostName = null
        let installed = false
        let interval = setInterval(async () => {
            if (UFI_DATA.loginfo != "ok") { return }
            //补齐参数
            if (UFI_DATA) {
                if (!oHostName) {
                    oHostName = UFI_DATA.lan_ipaddr
                }
                if (!installed) {
                    installUfiHook();
                    installed = true
                }
                // UFI_DATA.lan_ipaddr = location.hostname
            }
            //修复TTYD
            const ttyd = document.querySelector("#TTYD iframe")
            if (ttyd && !hasDoneTtydFix) {
                ttyd.src = `http://${location.hostname}:1146`
                hasDoneTtydFix = true
            }
            const IFRAME = document.querySelector(".container iframe")
            if (IFRAME && !hasDoneIframeFix) {
                const src = IFRAME.src.replace(oHostName, location.hostname)
                IFRAME.src = src
                hasDoneIframeFix = true
            }
            if (runShellWithRoot && !hasDoneFix) {
                if (await checkAdvanceFunc()) {
                    await runShellWithRoot(`chmod -R 777 /data/data/com.minikano.f50_sms/files/uploads`)
                    hasDoneFix = true
                }
            }

            if (hasDoneFix && hasDoneIframeFix && hasDoneTtydFix && installed && oHostName) {
                console.log("清除定时器");
                clearInterval(interval);
            }
        }, 500)
    })()


}
