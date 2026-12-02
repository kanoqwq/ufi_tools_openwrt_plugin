function SHA256(e) { function t(e, t) { var n = (65535 & e) + (65535 & t); return (e >> 16) + (t >> 16) + (n >> 16) << 16 | 65535 & n } function n(e, t) { return e >>> t | e << 32 - t } function r(e, t) { return e >>> t } function o(e, t, n) { return e & t ^ ~e & n } function i(e, t, n) { return e & t ^ e & n ^ t & n } function a(e) { return n(e, 2) ^ n(e, 13) ^ n(e, 22) } function s(e) { return n(e, 6) ^ n(e, 11) ^ n(e, 25) } function c(e) { return n(e, 7) ^ n(e, 18) ^ r(e, 3) } function u(e) { return n(e, 17) ^ n(e, 19) ^ r(e, 10) } var l = 8, d = 1; return e = function (e) { e = e.replace(/\r\n/g, "\n"); for (var t = "", n = 0; n < e.length; n++) { var r = e.charCodeAt(n); r < 128 ? t += String.fromCharCode(r) : r > 127 && r < 2048 ? (t += String.fromCharCode(r >> 6 | 192), t += String.fromCharCode(63 & r | 128)) : (t += String.fromCharCode(r >> 12 | 224), t += String.fromCharCode(r >> 6 & 63 | 128), t += String.fromCharCode(63 & r | 128)) } return t }(e), function (e) { for (var t = d ? "0123456789ABCDEF" : "0123456789abcdef", n = "", r = 0; r < 4 * e.length; r++)n += t.charAt(e[r >> 2] >> 8 * (3 - r % 4) + 4 & 15) + t.charAt(e[r >> 2] >> 8 * (3 - r % 4) & 15); return n }(function (e, n) { var r, l, d, p, h, f, m, g, _, b, v, $, S = new Array(1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298), y = new Array(1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225), C = new Array(64); e[n >> 5] |= 128 << 24 - n % 32, e[15 + (n + 64 >> 9 << 4)] = n; for (var _ = 0; _ < e.length; _ += 16) { r = y[0], l = y[1], d = y[2], p = y[3], h = y[4], f = y[5], m = y[6], g = y[7]; for (var b = 0; b < 64; b++)C[b] = b < 16 ? e[b + _] : t(t(t(u(C[b - 2]), C[b - 7]), c(C[b - 15])), C[b - 16]), v = t(t(t(t(g, s(h)), o(h, f, m)), S[b]), C[b]), $ = t(a(r), i(r, l, d)), g = m, m = f, f = h, h = t(p, v), p = d, d = l, l = r, r = t(v, $); y[0] = t(r, y[0]), y[1] = t(l, y[1]), y[2] = t(d, y[2]), y[3] = t(p, y[3]), y[4] = t(h, y[4]), y[5] = t(f, y[5]), y[6] = t(m, y[6]), y[7] = t(g, y[7]) } return y }(function (e) { for (var t = Array(), n = (1 << l) - 1, r = 0; r < e.length * l; r += l)t[r >> 5] |= (e.charCodeAt(r / l) & n) << 24 - r % 32; return t }(e), e.length * l)) }
function gsmEncode(text) { function encodeText(text) { let encoded = []; for (let i = 0; i < text.length; i++) { const char = text[i]; const codePoint = char.codePointAt(0); if (codePoint <= 0xFFFF) { encoded.push((codePoint >> 8) & 0xFF); encoded.push(codePoint & 0xFF) } else { const highSurrogate = 0xD800 + ((codePoint - 0x10000) >> 10); const lowSurrogate = 0xDC00 + ((codePoint - 0x10000) & 0x3FF); encoded.push((highSurrogate >> 8) & 0xFF); encoded.push(highSurrogate & 0xFF); encoded.push((lowSurrogate >> 8) & 0xFF); encoded.push(lowSurrogate & 0xFF) } } return encoded } function toHexString(byteArray) { return byteArray.map(byte => byte.toString(16).padStart(2, '0')).join('') } const encodedBytes = encodeText(text); return toHexString(encodedBytes) }

let KANO_baseURL = '/api'
let KANO_PASSWORD = null
let KANO_TOKEN = null
let ACCEPT_TERMS = false
let KANO_COOKIE = null
let KANO_AT_SLOT = 0

const getKanoAtSlot = () => {
    return KANO_AT_SLOT == 0 ? 0 : 1
}

const fetchSimSlot = async () => {
    try {
        console.log('Fetching SIM slot information...')
        const { slot } = await (await fetchWithTimeout(`${KANO_baseURL}/sim_slot`)).json()
        if (slot == 0 || slot == 1) {
            KANO_AT_SLOT = slot
        }
    } catch {
        console.log('Failed to get SIM slot, defaulting to 0')
    }
}

let lastFetchSimSlotTime = 0
let fetchSimSlotPromise = null

const initSimSlot = async () => {
    const now = Date.now()

    // 已有请求正在进行，直接复用这个请求
    if (fetchSimSlotPromise) {
        await fetchSimSlotPromise
        return KANO_AT_SLOT
    }

    // 已经获取过，并且距离上次获取不足 100ms
    if (
        lastFetchSimSlotTime !== 0 &&
        now - lastFetchSimSlotTime < 100
    ) {
        return KANO_AT_SLOT
    }

    fetchSimSlotPromise = fetchSimSlot()

    try {
        await fetchSimSlotPromise
        lastFetchSimSlotTime = Date.now()
    } finally {
        fetchSimSlotPromise = null
    }

    return KANO_AT_SLOT
}

const originFetch = window.fetch

const common_headers = {
    referer: KANO_baseURL + '/index.html',
    host: KANO_baseURL,
    origin: KANO_baseURL,
    authorization: KANO_TOKEN
};

(() => {
    const of = window.fetch

    function hmacSignature(secret, data) {
        const hmacMd5 = CryptoJS.HmacMD5(data, secret)
        const hmacMd5Bytes = CryptoJS.enc.Hex.parse(hmacMd5.toString())

        const mid = Math.floor(hmacMd5Bytes.sigBytes / 2)
        const part1 = CryptoJS.lib.WordArray.create(hmacMd5Bytes.words.slice(0, mid / 4), mid)
        const part2 = CryptoJS.lib.WordArray.create(hmacMd5Bytes.words.slice(mid / 4), mid)

        const sha1 = CryptoJS.SHA256(part1)
        const sha2 = CryptoJS.SHA256(part2)
        const finalHash = CryptoJS.SHA256(sha1.concat(sha2))

        return finalHash.toString(CryptoJS.enc.Hex)
    }

    window.fetch = async (input, init = {}) => {
        const headers = new Headers(init.headers || {})
        const t = Date.now()
        const method = (init.method || 'GET').toUpperCase()

        if (typeof input === 'string' && input.startsWith('/api/proxy')) {
            let token = common_headers.authorization
            if (!token) {
                token = localStorage.getItem('kano_sms_token')
            }
            if (token) {
                headers.set('authorization', token)
            }
        }

        let urlPath = ''
        try {
            const url = new URL(input, window.location.origin)
            urlPath = url.pathname
        } catch {
            urlPath = input
        }

        const signature = hmacSignature('minikano_kOyXz0Ciz4V7wR0IeKmJFYFQ20jd', 'minikano' + method + urlPath + t)
        headers.set('kano-t', t)
        headers.set('kano-sign', signature)

        return of(input, { ...init, headers })
    }
})()

function originFetchWithTimeout(url = '', options = {}, timeout = 10000) {
    const controller = new AbortController()
    const tid = setTimeout(() => controller.abort(), timeout)
    return originFetch(url, {
        ...options,
        signal: controller.signal
    }).finally(() => {
        clearTimeout(tid)
    })
}

function fetchWithTimeout(url = '', options = {}, timeout = 10000) {
    const controller = new AbortController()
    const tid = setTimeout(() => controller.abort(), timeout)
    return fetch(url, {
        ...options,
        signal: controller.signal,
        headers: { ...common_headers, ...(options.headers || {}) }
    }).finally(() => {
        clearTimeout(tid)
    })
}

async function apiJson(url, options = {}, timeout = 5000) {
    const res = await fetchWithTimeout(url, options, timeout)
    const text = await res.text()
    let data = null
    try {
        data = text ? JSON.parse(text) : null
    } catch {
        data = null
    }
    if (!res.ok) {
        const error = new Error(data?.error || text || `HTTP ${res.status}`)
        error.status = res.status
        error.data = data
        throw error
    }
    return data
}

const unsupportedTokenOnly = async () => {
    throw new Error('This feature was removed from the frontend because it depends on deprecated device-side requests.')
}

const login = async () => null
const logout = async () => null
const getLD = async () => null
const getRD = async () => null
const getUFIInfo = async () => null
const processAD = async () => null
const postData = unsupportedTokenOnly
const getData = async () => ({})
const reboot = unsupportedTokenOnly
const removeSmsById = unsupportedTokenOnly
const readSmsByIds = async () => []
const getSmsInfo = async (page = 1, count = 999) => {
    try {
        const { data } = await (await fetchWithTimeout(`/api/get_sms?page=${page}&count=${count}`)).json()
        return { messages: data }
    }
    catch {
        return { messages: [] }
    }
}
const getDataUsage = async () => null
// Android/Unisoc APN adapter.  The modal in main.js predates the local backend and
// expects a profile-shaped object, so keep that UI contract here while the backend
// uses stable carrier row IDs instead of fragile list indexes.
let kanoApnProfiles = []
let kanoApnSelectedId = null
let kanoApnAutoId = null
let kanoApnSupportedColumns = []
const KANO_APN_REQUEST_TIMEOUT = 60 * 1000

const kanoApnProtocolToUi = (value) => {
    const protocol = String(value || 'IPV4V6').toUpperCase()
    if (protocol === 'IPV6' || protocol === 'IPV6ONLY') return 'IPv6'
    if (protocol === 'IP') return 'IP'
    return 'IPv4v6'
}

const kanoApnAuthToUi = (value) => {
    const authType = Number(value)
    if (authType === 1) return 'pap'
    if (authType === 2) return 'chap'
    return 'none'
}

const kanoApnAuthToBackend = (value) => ({ none: -1, pap: 1, chap: 2 }[String(value).toLowerCase()] ?? -1)

const kanoApnToLegacyProfile = (entry) => [
    entry.name || entry.apn || '',
    entry.apn || '',
    '',
    '',
    kanoApnAuthToUi(entry.authType),
    entry.user || '',
    '', // Passwords are never returned from the device.
    kanoApnProtocolToUi(entry.protocol)
].join('($)')

const getAPNData = async () => {
    const data = await apiJson(`/api/apn/list?slot=${getKanoAtSlot()}`, {}, KANO_APN_REQUEST_TIMEOUT)
    kanoApnProfiles = Array.isArray(data.entries) ? data.entries : []
    kanoApnSupportedColumns = Array.isArray(data.supportedColumns) ? data.supportedColumns : []
    kanoApnSelectedId = data.selectedId == null ? null : Number(data.selectedId)
    const operatorDefault = kanoApnProfiles.find(item => Number(item.edited) === 0
        && String(item.type || '').split(',').some(type => type.trim().toLowerCase() === 'default'))
    kanoApnAutoId = operatorDefault ? Number(operatorDefault.id) : kanoApnSelectedId
    const autoProfile = kanoApnProfiles.find(item => Number(item.id) === kanoApnAutoId) || {}
    const selected = kanoApnProfiles.find(item => Number(item.id) === kanoApnSelectedId)
        || kanoApnProfiles.find(item => item.selected)
        || kanoApnProfiles[0]
        || {}
    const isAutoMode = data.mode === 'auto' || (data.mode !== 'manual' && kanoApnSelectedId === kanoApnAutoId && kanoApnAutoId != null && Number(autoProfile.edited) === 0)
    const currentApnStr = data.currentApn || selected.apn || ''
    const result = {
        apn_mode: isAutoMode ? 'auto' : 'manual',
        apn_auto_profile: kanoApnAutoId == null ? '' : String(kanoApnAutoId),
        apn_auto_profile_name: isAutoMode ? (currentApnStr || t('apn_auto_default', '自动（运营商默认）')) : (autoProfile.name || autoProfile.apn || t('apn_auto_default', '自动（运营商默认）')),
        apn_wan_apn: currentApnStr,
        profile_name: selected.name || selected.apn || '',
        m_profile_name: selected.name || selected.apn || '',
        apn_m_profile_name: selected.name || selected.apn || '',
        apn_ppp_username: selected.user || '',
        apn_ppp_passwd: '',
        ppp_username_ui: selected.user || '',
        ppp_passwd_ui: '',
        ppp_auth_mode_ui: kanoApnAuthToUi(selected.authType),
        apn_ppp_auth_mode: kanoApnAuthToUi(selected.authType),
        apn_pdp_type: kanoApnProtocolToUi(selected.protocol),
        apn_profile_count: kanoApnProfiles.length,
        kano_apn_entries: kanoApnProfiles,
        kano_apn_selected: selected,
        kano_apn_supported_columns: kanoApnSupportedColumns
    }
    kanoApnProfiles.forEach((entry, index) => {
        result[`APN_config${index}`] = kanoApnToLegacyProfile(entry)
        result[`ipv6_APN_config${index}`] = kanoApnToLegacyProfile(entry)
    })
    return result
}

const saveAPNProfile = async (profile) => {
    const index = Number(profile?.index)
    const existing = Number.isInteger(index) ? kanoApnProfiles[index] : null
    const body = {
        slot: getKanoAtSlot(),
        name: profile?.profile_name || '',
        apn: profile?.apn_wan_apn || profile?.wan_apn || '',
        user: profile?.apn_ppp_username || profile?.ppp_username || '',
        authType: kanoApnAuthToBackend(profile?.apn_ppp_auth_mode || profile?.ppp_auth_mode),
        protocol: profile?.apn_pdp_type || profile?.pdp_type || 'IPv4v6',
        proxy: profile?.proxy ?? '',
        port: profile?.port ?? '',
        server: profile?.server ?? '',
        mmsc: profile?.mmsc ?? '',
        mmsProxy: profile?.mms_proxy ?? profile?.mmsProxy ?? '',
        mmsPort: profile?.mms_port ?? profile?.mmsPort ?? '',
        type: profile?.type ?? 'default',
        // 空值表示交给系统自动处理漫游协议，而不是悄悄写成某个固定协议。
        roamingProtocol: profile?.roaming_protocol ?? profile?.roamingProtocol ?? '',
        bearer: Number(profile?.bearer ?? 0),
        mvnoType: profile?.mvno_type ?? profile?.mvnoType ?? '',
        mvnoMatchData: profile?.mvno_match_data ?? profile?.mvnoMatchData ?? ''
    }
    // A blank password in an edit form means "leave unchanged".  This prevents a
    // read-only APN listing from accidentally clearing credentials.
    const password = profile?.apn_ppp_passwd ?? profile?.ppp_passwd ?? ''
    if (!existing || password) body.password = password
    const data = existing
        ? await apiJson(`/api/apn/${existing.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, KANO_APN_REQUEST_TIMEOUT)
        : await apiJson('/api/apn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, password }) }, KANO_APN_REQUEST_TIMEOUT)
    return { ...data, result: 'success' }
}

const deleteAPNProfile = async (index) => {
    const entry = kanoApnProfiles[Number(index)]
    if (!entry) throw new Error('APN profile does not exist')
    const data = await apiJson(`/api/apn/${entry.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot: getKanoAtSlot() })
    }, KANO_APN_REQUEST_TIMEOUT)
    return { ...data, result: 'success' }
}

const switchAPNAuto = async ({ isAuto, index }) => {
    if (isAuto) {
        const data = await apiJson('/api/apn/auto', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slot: getKanoAtSlot() })
        }, KANO_APN_REQUEST_TIMEOUT)
        return { ...data, result: 'success' }
    }
    const entry = kanoApnProfiles[Number(index)]
    if (!entry) throw new Error(t('apn_select_required', '请选择一个 APN 配置'))
    const data = await apiJson(`/api/apn/${entry.id}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot: getKanoAtSlot() })
    }, KANO_APN_REQUEST_TIMEOUT)
    return { ...data, result: 'success' }
}
const getSimPinStatus = async () => null

const sendSms_UFI = async ({ content, number, simSlot = KANO_AT_SLOT }) => {
    return await (await fetchWithTimeout("/api/send_sms", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            "address": number,
            "body": content,
            "simSlot": simSlot
        })
    })).json()
}

const getUFIData = async () => {
    try {
        const deviceInfo = await apiJson(`${KANO_baseURL}/baseDeviceInfo?slot=${getKanoAtSlot()}`)
        if (deviceInfo.sim_slot == "1" || deviceInfo.sim_slot == "0") {
            //卡槽变动，更新数据
            if (deviceInfo.sim_slot != getKanoAtSlot()) {
                console.log(`SIM slot changed from ${getKanoAtSlot()} to ${deviceInfo.sim_slot}, updating...`)
                kanoSimChangedAction && kanoSimChangedAction()
            }
            //设置当前卡槽显示
            if (deviceInfo.sim_slot == "1") {
                KANO_AT_SLOT = 1
            } else {
                KANO_AT_SLOT = 0
            }
        }
        const cellInfo = await (await fetchWithTimeout(`/api/currentCellInfo?slot=${getKanoAtSlot()}`, undefined, 2000)).json()
        const signalLteData = cellInfo.info.lte ? {
            rssi: cellInfo.info.lte.rssi,
            lte_rsrp: cellInfo.info.lte.rsrp,
            Lte_snr: cellInfo.info.lte.sinr,
            Lte_bands: cellInfo.info.lte.band,
            Lte_fcn: cellInfo.info.lte.earfcn,
            Lte_bands_widths: cellInfo.info.lte.bandWidth,
            Lte_pci: cellInfo.info.lte.pci,
            lte_rsrq: cellInfo.info.lte.rsrq,
            Lte_cell_id: cellInfo.info.lte.cellId,
            Lte_ulQam: cellInfo.info.lte.ulQam,
            Lte_dlQam: cellInfo.info.lte.dlQam,
            Lte_ulMcs: cellInfo.info.lte.ulMcs,
            Lte_dlMcs: cellInfo.info.lte.dlMcs,
            Lte_ulBler: cellInfo.info.lte.ulBler,
            Lte_dlBler: cellInfo.info.lte.dlBler,
            Lte_tsMode: cellInfo.info.lte.tsMode,
            Lte_sa: cellInfo.info.lte.sa,
            Lte_ssp: cellInfo.info.lte.ssp,
            Lte_enodebId: cellInfo.info.lte.enodebId,
            Lte_earfcnUl: cellInfo.info.lte.earfcnUl,
            Lte_earfcnDl: cellInfo.info.lte.earfcnDl,
            Lte_rrcState: cellInfo.info.lte.rrcState,
            Lte_tac: cellInfo.info.lte.tac,
            Lte_cqi: cellInfo.info.lte.cqi,
            Lte_ri: cellInfo.info.lte.ri,
            Lte_puschRb: cellInfo.info.lte.puschRb,
            Lte_pdschRb: cellInfo.info.lte.pdschRb,
            Lte_ulMcsHistogram: cellInfo.info.lte.ulMcsHistogram,
            Lte_dlMcsHistogram: cellInfo.info.lte.dlMcsHistogram,
        } : {}
        const signalNrData = cellInfo.info.nr ? {
            rssi: cellInfo.info.nr.rssi,
            Z5g_rsrp: cellInfo.info.nr.rsrp,
            Nr_snr: cellInfo.info.nr.sinr,
            Nr_bands: cellInfo.info.nr.band,
            Nr_fcn: cellInfo.info.nr.earfcnDl,
            Nr_bands_widths: cellInfo.info.nr.bandWidth != null ? cellInfo.info.nr.bandWidth + "M" : "N/A",
            Nr_pci: cellInfo.info.nr.pci,
            nr_rsrq: cellInfo.info.nr.rsrq,
            Nr_cell_id: cellInfo.info.nr.cellId,
            Nr_gnb_id: cellInfo.info.nr.gnbId,
            Nr_ulQam: cellInfo.info.nr.ulQam,
            Nr_dlQam: cellInfo.info.nr.dlQam,
            Nr_ulMcs: cellInfo.info.nr.ulMcs,
            Nr_dlMcs: cellInfo.info.nr.dlMcs,
            Nr_ulBler: cellInfo.info.nr.ulBler,
            Nr_dlBler: cellInfo.info.nr.dlBler,
        } : {}

        const parsedCellInfo = {
            imsi: cellInfo.imsi,
            iccid: cellInfo.iccid,
            currentCellInfo: cellInfo,
            ...signalNrData,
            ...signalLteData
        }

        return {
            ...deviceInfo,
            ...parsedCellInfo,
        }
    } catch (e) {
        console.error(e.message)
        return null
    }
}

async function adbKeepAlive() {
    try {
        const { result } = await apiJson(`${KANO_baseURL}/adb_alive`)
        return result != null && result === 'true'
    } catch {
        return false
    }
}

const getCustomHead = async () => {
    try {
        const { text } = await apiJson(`${KANO_baseURL}/get_custom_head`)
        return text || ''
    } catch {
        return ''
    }
}

const setCustomHead = async (text = '') => {
    try {
        const { result, error } = await apiJson(`${KANO_baseURL}/set_custom_head`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        })
        return { result, error }
    } catch (e) {
        return { result: null, error: e.message }
    }
}

const runShellWithRoot = async (cmd = '', timeout = 10000) => {
    try {
        const { result, error } = await apiJson(`${KANO_baseURL}/root_shell`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                command: cmd.trim(),
                timeout
            })
        }, timeout)
        return error ? { success: false, content: error } : { success: true, content: result }
    } catch (e) {
        return { success: false, content: e.message }
    }
}

const runShellWithUser = async (cmd = '', timeout = 10000) => {
    try {
        const { result, error } = await apiJson(`${KANO_baseURL}/user_shell`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                command: cmd.trim()
            })
        }, timeout)
        return error ? { success: false, content: error } : { success: true, content: result }
    } catch (e) {
        return { success: false, content: e.message }
    }
}

const updateAdminPsw = async (newPsw) => {
    try {
        const { result, error } = await apiJson(`${KANO_baseURL}/update_admin_pwd`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                password: newPsw
            })
        })
        return { result, error }
    } catch (e) {
        return { result: null, error: e.message }
    }
}

const getTermsAcceptance = async () => {
    try {
        const res = await apiJson(`${KANO_baseURL}/version_info`)
        ACCEPT_TERMS = res.accept_terms && res.accept_terms.toString() === 'true'
        return ACCEPT_TERMS
    } catch {
        return false
    }
}

const getNetConnInfo = async () => {
    try {
        const res = await apiJson(`${KANO_baseURL}/connInfo`)
        if (res.result === 'success') {
            return res.data
        }
    } catch (e) {
        console.error('getNetConnInfo Error:', e)
    }
    return null
}

const getDailyUsageRange = async (start, endTime, method = 'date-range', slot = 'all') => {
    if (method == 'date-range') {
        const startTime = new Date(start)
        const end = new Date(endTime)
        startTime.setHours(0, 0, 0, 0)
        end.setHours(23, 59, 59, 999)
        const res = await fetchWithTimeout(
            `${KANO_baseURL}/cellularUsage?startTime=${startTime.getTime()}&endTime=${end.getTime()}&method=${method}&slot=${encodeURIComponent(slot)}`
        );

        const data = await res.json();
        return data.usage
    }

    const result = [];

    for (let d = new Date(start); d <= endTime; d.setDate(d.getDate() + 1)) {
        const dayStart = new Date(d);
        dayStart.setHours(0, 0, 0, 0);

        const dayEnd = new Date(d);
        dayEnd.setHours(23, 59, 59, 999);

        if (dayEnd > endTime) {
            dayEnd.setTime(endTime.getTime());
        }

        const res = await fetchWithTimeout(
            `${KANO_baseURL}/cellularUsage?startTime=${dayStart.getTime()}&endTime=${dayEnd.getTime()}&method=${method}&slot=${encodeURIComponent(slot)}`
        );

        const data = await res.json();

        result.push({
            date: formatLocalDate(dayStart),
            usage: data.usage
        });
    }

    return result;
};
