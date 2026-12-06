/* ============================================================
   下载页共享组件：级联下拉选择 + 平台检测推荐 + 校验码复制
   数据来源：各下载页目录下的 releases.json（纯静态，无后端）
   维护说明见仓库根目录 DOWNLOADS.md
   v2：下拉框改为自绘组件（不使用原生 <select>），
       不可用选项有明确的置灰视觉样式，跨平台体验一致
   ============================================================ */
(function () {
    'use strict';

    var app = document.getElementById('download-app');
    if (!app) return;

    /* 层级定义：required 的层级必显示；variant 无变种时整级跳过 */
    var LEVELS = [
        { key: 'author',  label: '作者',     required: true },
        { key: 'version', label: '版本',     required: true },
        { key: 'variant', label: '变种',     required: false },
        { key: 'os',      label: '系统',     required: true },
        { key: 'arch',    label: '架构',     required: true },
        { key: 'format',  label: '打包格式', required: false },
        { key: 'channel', label: '下载方式', required: true }
    ];
    var STANDARD_VARIANT = '标准版';
    var UNSPEC_FORMAT = '未注明';

    var data = null;
    var records = [];        // 扁平化后的全部下载条目
    var pools = {};          // 每级的全部候选值（全项目并集，保持数据顺序）
    var visible = {};        // 每级是否显示
    var sel = {};            // 当前选择
    var recommended = null;  // 加载时的推荐组合快照
    var platformHint = '';   // 平台检测降级提示
    var detectedInfo = null; // 检测到的平台/版本详情
    var recommendCompatible = true; // 推荐构建是否满足检测系统的最低要求
    var dds = {};            // 每级的自绘下拉框组件

    /* ---------------- 工具 ---------------- */

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function displayValue(key, raw) {
        if (key === 'variant') return raw == null || raw === '' ? STANDARD_VARIANT : raw;
        if (key === 'format') return raw == null || raw === '' ? UNSPEC_FORMAT : raw;
        return raw;
    }

    function uniqPush(arr, value) {
        if (arr.indexOf(value) === -1) arr.push(value);
    }

    /* ---------------- 同义写法归一 ----------------
       架构：x64/amd64 ≡ x86_64；i386/i686/ia32 ≡ x86；
       arm64-v8a ≡ arm64_v8a；aarch64 ≡ arm64；armeabi-v7a ≡ armeabi_v7a 等。
       系统：win ≡ Windows；osx/mac os x ≡ macOS 等。
       归一后参与匹配与下拉去重，未知写法原样保留。 */

    var ARCH_SYNONYMS = (function () {
        var groups = {
            x86_64: ['x86_64', 'x64', 'amd64', 'x86_64h'],
            x86: ['x86', 'i386', 'i486', 'i586', 'i686', 'ia32', 'x86_32'],
            arm64: ['arm64', 'aarch64', 'armv8'],
            arm64_v8a: ['arm64_v8a', 'aarch64_v8a'],
            armeabi_v7a: ['armeabi_v7a', 'armv7a'],
            armv7: ['armv7', 'armv7l', 'armhf'],
            arm: ['arm', 'armel', 'armv6'],
            riscv64: ['riscv64', 'riscv64gc'],
            ppc64le: ['ppc64le', 'ppc64el'],
            loongarch64: ['loongarch64', 'loong64']
        };
        var map = {};
        Object.keys(groups).forEach(function (canon) {
            groups[canon].forEach(function (name) { map[name] = canon; });
        });
        return map;
    })();

    var OS_SYNONYMS = {
        windows: 'Windows', win: 'Windows',
        android: 'Android',
        linux: 'Linux',
        macos: 'macOS', 'mac os x': 'macOS', osx: 'macOS', mac: 'macOS',
        ios: 'iOS', iphone: 'iOS', ipad: 'iOS',
        chromeos: 'ChromeOS', cros: 'ChromeOS'
    };

    function normArch(v) {
        if (v == null) return v;
        var key = String(v).trim().toLowerCase().replace(/-/g, '_');
        return ARCH_SYNONYMS[key] || String(v).trim();
    }

    function normOs(v) {
        if (v == null) return v;
        var key = String(v).trim().toLowerCase();
        return OS_SYNONYMS[key] || String(v).trim();
    }

    function normField(v, fn) {
        return Array.isArray(v) ? v.map(fn) : fn(v);
    }

    /* ---------------- 系统/架构的通用与部分通用 ----------------
       数据写法：
       - 具体值："Windows" / "x86_64"
       - 完全通用："通用"（或 "*" / "any"），匹配任何系统/架构
       - 部分通用：数组，如 ["Windows","Linux"]、["x86_64","x86"]，
         仅匹配列出的值；下拉框中展开为各个具体选项
       手动选择具体值时，只命中明确覆盖该值的构建（具体值或部分通用数组），
       不会指向完全通用构建；选择“通用”选项时只命中完全通用构建。
       自动检测推荐时，把所有覆盖当前平台的构建（含通用）纳入候选，取体积最小者。 */

    var ANY_LABEL = '通用';

    function isUniversalLevel(key) {
        return key === 'os' || key === 'arch';
    }

    function fieldInfo(v) {
        if (Array.isArray(v)) return { any: false, values: v.slice() };
        if (v === ANY_LABEL || v === '*' || v === 'any') return { any: true, values: [] };
        return { any: false, values: [v] };
    }

    function fieldMatches(raw, selected) {
        var info = fieldInfo(raw);
        if (selected === ANY_LABEL) return info.any;
        // 具体选项只命中明确覆盖该值的构建（具体值或部分通用数组）；
        // 完全通用构建（体积通常更大）仅在选「通用」时命中，避免指定选项指向通用包
        return !info.any && info.values.indexOf(selected) !== -1;
    }

    /* 自动检测用：判断构建是否覆盖检测到的值（完全通用视为覆盖一切） */
    function coversValue(raw, val) {
        var info = fieldInfo(raw);
        return info.any || info.values.indexOf(val) !== -1;
    }

    /* 体积解析：优先用数据里的 sizeBytes（精确字节数），
       否则从 size 文本解析第一个 数字+单位；无法解析记为 Infinity（排序时靠后） */
    function sizeBytes(rec) {
        if (typeof rec.sizeBytes === 'number' && rec.sizeBytes > 0) return rec.sizeBytes;
        var m = String(rec.size || '').match(/(\d+(?:\.\d+)?)\s*(TiB|GiB|MiB|KiB|TB|GB|MB|KB|B)/i);
        if (!m) return Infinity;
        var mult = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12,
                     KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776 };
        return parseFloat(m[1]) * (mult[m[2].toUpperCase()] || 1);
    }

    /* 字节数 → 展示体积：统一用二进制单位（B / KiB / MiB / GiB / TiB），
       不使用 KB / MB / GB 等十进制单位；最多保留一位小数（整数不补 .0）。
       仅在数据只给了 sizeBytes、没有直接写 size 展示文本时使用，
       结果标注为「下载文件大小」，与「解压后 …」这类非下载体积的描述区分。 */
    var SIZE_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];

    function formatBytes(bytes) {
        var n = Number(bytes);
        if (!(n > 0)) return '';
        var unit = 0;
        while (n >= 1024 && unit < SIZE_UNITS.length - 1) {
            n /= 1024;
            unit++;
        }
        if (unit === 0) return Math.round(n) + ' B';
        var value = Math.round(n * 10) / 10;
        // 四舍五入后可能跨到 1024，进位到更大的单位（如 1023.99 KiB → 1 MiB）
        if (value >= 1024 && unit < SIZE_UNITS.length - 1) {
            value = Math.round(value / 1024 * 10) / 10;
            unit++;
        }
        return (value % 1 === 0 ? String(value) : value.toFixed(1)) + ' ' + SIZE_UNITS[unit];
    }

    function levelMatches(r, key, selected) {
        if (isUniversalLevel(key)) return fieldMatches(r[key], selected);
        return displayValue(key, r[key]) === selected;
    }

    function coverageText(raw) {
        var info = fieldInfo(raw);
        return info.any ? '通用（不限）' : info.values.join(' / ');
    }

    function copyText(text, button) {
        function done(ok) {
            var old = button.textContent;
            button.textContent = ok ? '已复制' : '复制失败';
            button.disabled = true;
            setTimeout(function () {
                button.textContent = old;
                button.disabled = false;
            }, 1500);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
        } else {
            fallback();
        }
        function fallback() {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            document.body.removeChild(ta);
            done(ok);
        }
    }

    /* ---------------- 数据扁平化 ---------------- */

    function flatten(json) {
        var list = [];
        (json.releases || []).forEach(function (rel) {
            (rel.assets || []).forEach(function (asset) {
                (asset.channels || []).forEach(function (ch) {
                    list.push({
                        author: rel.author,
                        version: rel.version,
                        variant: rel.variant == null ? null : rel.variant,
                        os: normField(asset.os, normOs),
                        arch: normField(asset.arch, normArch),
                        format: asset.format || null,
                        distro: asset.distro || null,
                        channel: ch.label,
                        url: ch.url,
                        type: ch.type || 'netdisk',
                        code: ch.code || '',
                        channelNotes: ch.notes || '',
                        size: asset.size || '',
                        sizeBytes: Number(asset.sizeBytes) || 0,
                        minOsVersion: asset.minOsVersion || null,
                        maxOsVersion: asset.maxOsVersion || null,
                        date: rel.date || '',
                        latest: !!rel.latest,
                        stable: rel.stable !== false,
                        changelog: rel.changelog || '',
                        notes: [rel.notes || '', asset.notes || ''].filter(Boolean).join(' '),
                        checksums: asset.checksums || ch.checksums || {}
                    });
                });
            });
        });
        return list;
    }

    /* ---------------- 候选与联动 ---------------- */

    function buildPools() {
        var anyFlag = {};
        LEVELS.forEach(function (lv) { pools[lv.key] = []; });
        records.forEach(function (r) {
            LEVELS.forEach(function (lv) {
                if (isUniversalLevel(lv.key)) {
                    var info = fieldInfo(r[lv.key]);
                    info.values.forEach(function (v) { uniqPush(pools[lv.key], v); });
                    if (info.any) anyFlag[lv.key] = true;
                } else {
                    uniqPush(pools[lv.key], displayValue(lv.key, r[lv.key]));
                }
            });
        });
        LEVELS.forEach(function (lv) {
            if (isUniversalLevel(lv.key) && anyFlag[lv.key]) pools[lv.key].push(ANY_LABEL);
        });
        LEVELS.forEach(function (lv) {
            if (lv.required) {
                visible[lv.key] = pools[lv.key].length > 0;
            } else {
                // 变种：只有当项目里存在真实变种时才显示这一级
                visible[lv.key] = records.some(function (r) { return r[lv.key] != null && r[lv.key] !== ''; });
            }
        });
    }

    function matchPrefix(r, levelIndex) {
        for (var i = 0; i < levelIndex; i++) {
            var lv = LEVELS[i];
            if (!visible[lv.key]) continue;
            if (!levelMatches(r, lv.key, sel[lv.key])) return false;
        }
        return true;
    }

    function isEnabled(levelIndex, value) {
        var key = LEVELS[levelIndex].key;
        return records.some(function (r) {
            return levelMatches(r, key, value) && matchPrefix(r, levelIndex);
        });
    }

    function enabledValues(levelIndex) {
        var key = LEVELS[levelIndex].key;
        return pools[key].filter(function (v) { return isEnabled(levelIndex, v); });
    }

    function firstEnabled(levelIndex) {
        var values = enabledValues(levelIndex);
        return values.length ? values[0] : null;
    }

    function currentRecord() {
        var best = null;
        for (var n = 0; n < records.length; n++) {
            var r = records[n];
            var ok = LEVELS.every(function (lv) {
                if (!visible[lv.key]) return true;
                return levelMatches(r, lv.key, sel[lv.key]);
            });
            if (!ok) continue;
            if (!best) { best = r; continue; }
            // 同组合命中多条（如渠道同名）：取体积最小，其次覆盖范围更小，最后按数据顺序
            var s = sizeBytes(r), bs = sizeBytes(best);
            if (s < bs) { best = r; continue; }
            if (s === bs) {
                var spec = (fieldInfo(r.os).any ? 0 : 1) + (fieldInfo(r.arch).any ? 0 : 1);
                var bspec = (fieldInfo(best.os).any ? 0 : 1) + (fieldInfo(best.arch).any ? 0 : 1);
                if (spec > bspec) best = r;
            }
        }
        return best;
    }

    /* ---------------- 平台检测 ---------------- */

    /* Windows NT 版本 → 市场版本；UA 的 NT 10.0 无法区分 Win10/Win11，
       需要 Chromium 高熵接口拿真实构建号（≥22000 为 Win11） */
    var WIN_NT_MAP = {
        '6.1': { major: 7, build: 7601, label: 'Windows 7' },
        '6.2': { major: 8, build: 9200, label: 'Windows 8' },
        '6.3': { major: 8.1, build: 9600, label: 'Windows 8.1' },
        '10.0': { major: 10, build: null, label: 'Windows 10/11' }
    };
    var WIN_RELEASE_BUILDS = {
        '1507': 10240, '1511': 10586, '1607': 14393, '1703': 15063, '1709': 16299,
        '1803': 17134, '1809': 17763, '1903': 18362, '1909': 18363, '2004': 19041,
        '20H2': 19042, '21H1': 19043, '21H2': 19044, '22H2': 19045
    };
    var WIN_MAJOR_BUILDS = { 7: 7600, 8: 9200, 8.1: 9600, 10: 10240, 11: 22000 };
    var ANDROID_API = {
        '5': 21, '5.1': 22, '6': 23, '7': 24, '7.1': 25, '8': 26, '8.1': 27,
        '9': 28, '10': 29, '11': 30, '12': 31, '12.1': 32, '13': 33, '14': 34, '15': 35, '16': 36
    };

    function androidApiOf(ver) {
        var str = String(ver);
        if (ANDROID_API[str] != null) return ANDROID_API[str];
        var major = str.split('.')[0];
        return ANDROID_API[major] != null ? ANDROID_API[major] : null;
    }

    function detectPlatform() {
        return new Promise(function (resolve) {
            var ua = navigator.userAgent || '';
            var os = null;
            if (/Android/i.test(ua)) os = 'Android';
            else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
            else if (/Windows/i.test(ua)) os = 'Windows';
            else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
            else if (/CrOS/i.test(ua)) os = 'ChromeOS';
            else if (/Linux/i.test(ua)) os = 'Linux';

            var info = { os: os, arch: null, osMajor: null, osBuild: null,
                         apiLevel: null, osVersion: null, osLabel: os || '', winAmbiguous: false,
                         distro: null };

            // Linux 发行版：UA 偶尔带发行版标记，尽力识别，识别不到为 null
            if (os === 'Linux') {
                var distroTokens = ['Linux Mint', 'Ubuntu', 'Fedora', 'Debian', 'Manjaro',
                    'openSUSE', 'CentOS', 'Arch', 'Deepin', 'UOS', 'Kali', 'Gentoo', 'Alpine'];
                for (var di = 0; di < distroTokens.length; di++) {
                    if (ua.toLowerCase().indexOf(distroTokens[di].toLowerCase()) !== -1) {
                        info.distro = distroTokens[di];
                        info.osLabel = 'Linux（' + distroTokens[di] + '）';
                        break;
                    }
                }
            }

            var m;
            if (os === 'Windows' && (m = ua.match(/Windows NT (\d+\.\d+)/))) {
                var nt = WIN_NT_MAP[m[1]];
                if (nt) {
                    info.osMajor = nt.major; info.osBuild = nt.build; info.osLabel = nt.label;
                    info.winAmbiguous = m[1] === '10.0';
                }
            } else if (os === 'Android' && (m = ua.match(/Android (\d+(?:\.\d+)*)/))) {
                info.apiLevel = androidApiOf(m[1]);
                info.osLabel = 'Android ' + m[1] + (info.apiLevel ? '（API ' + info.apiLevel + '）' : '');
            } else if (os === 'macOS' && (m = ua.match(/Mac OS X (\d+(?:[._]\d+)*)/))) {
                info.osVersion = m[1].replace(/_/g, '.');
                info.osLabel = 'macOS ' + info.osVersion;
            }

            var uad = navigator.userAgentData;
            if (uad && uad.architecture) {
                if (/arm/i.test(uad.architecture)) info.arch = os === 'Android' ? 'arm64_v8a' : 'arm64';
                else if (/x86/i.test(uad.architecture)) info.arch = 'x86_64';
            }
            if (!info.arch) {
                if (os === 'Android') info.arch = 'arm64_v8a';
                else if (os === 'Windows' || os === 'Linux') info.arch = 'x86_64';
            }

            // Chromium 高熵接口可拿到真实系统版本/构建号；1.5 秒超时兜底，不阻塞页面
            if (uad && typeof uad.getHighEntropyValues === 'function') {
                var settled = false;
                var timer = setTimeout(function () {
                    if (!settled) { settled = true; resolve(info); }
                }, 1500);
                uad.getHighEntropyValues(['platformVersion', 'architecture']).then(function (h) {
                    if (settled) return;
                    settled = true; clearTimeout(timer);
                    try {
                        if (h.architecture) {
                            if (/arm/i.test(h.architecture)) info.arch = os === 'Android' ? 'arm64_v8a' : 'arm64';
                            else if (/x86/i.test(h.architecture)) info.arch = 'x86_64';
                        }
                        var pv = h.platformVersion || '';
                        if (os === 'Windows' && pv) {
                            var build = parseInt(pv.split('.')[2] || '0', 10);
                            if (build > 0) {
                                info.osBuild = build;
                                info.osMajor = build >= 22000 ? 11 : 10;
                                info.winAmbiguous = false;
                                info.osLabel = 'Windows ' + info.osMajor + '（build ' + build + '）';
                            }
                        } else if (os === 'Android' && pv) {
                            var api = androidApiOf(pv);
                            if (api) { info.apiLevel = api; info.osLabel = 'Android ' + pv + '（API ' + api + '）'; }
                        } else if (os === 'macOS' && pv) {
                            info.osVersion = pv; info.osLabel = 'macOS ' + pv;
                        }
                    } catch (e) { /* 忽略高熵数据解析错误 */ }
                    resolve(info);
                }).catch(function () {
                    if (!settled) { settled = true; clearTimeout(timer); resolve(info); }
                });
            } else {
                resolve(info);
            }
        });
    }

    /* ---------------- 系统版本范围 / 发行版 与兼容性 ----------------
       数据写法（asset 级）：
       - minOsVersion / maxOsVersion：最低 / 最高支持版本，均可省略；
         字符串："10 1809"（Windows 版本+发行号）、"10 17763"（直接构建号）、
         "9" / "9 (API 28)" / "28"（Android 版本或 API）、"11"（macOS 等点分版本）；
         对象：{"Windows": "10 1809", "Android": "9 (API 28)"}，多系统/通用构建推荐用。
       - distro：适用发行版，字符串或数组，可写具体名（Ubuntu/Fedora…）
         或系名（Debian系/RHEL系/Arch系/SUSE系，自动展开）。
       判定结果：ok / fail / unknown（检测不到版本/发行版时不妄下结论） */

    function parseRequirement(os, raw) {
        var text = String(raw).trim();
        var m;
        if (os === 'Windows') {
            m = text.match(/^(\d+(?:\.\d+)?)(?:\s+(\S+))?/);
            if (!m) return null;
            var major = parseFloat(m[1]);
            var build = WIN_MAJOR_BUILDS[major] != null ? WIN_MAJOR_BUILDS[major] : null;
            if (m[2]) {
                var tok = m[2].toUpperCase();
                if (WIN_RELEASE_BUILDS[tok] != null) build = WIN_RELEASE_BUILDS[tok];
                else if (/^\d+$/.test(tok) && parseInt(tok, 10) >= 10000) build = parseInt(tok, 10);
            }
            return { major: major, build: build, text: text };
        }
        if (os === 'Android') {
            m = text.match(/API\s*(\d+)/i);
            if (m) return { api: parseInt(m[1], 10), text: text };
            var num = parseFloat(text);
            if (!isNaN(num)) {
                if (num >= 20) return { api: num, text: text };
                var api = androidApiOf(text.split(/\s/)[0]);
                if (api) return { api: api, text: text };
            }
            return null;
        }
        m = text.match(/\d+(?:\.\d+)*/);
        if (!m) return null;
        return { versionArr: m[0].split('.').map(Number), text: text };
    }

    function requirementFor(rec, os, which) {
        var field = which === 'max' ? rec.maxOsVersion : rec.minOsVersion;
        if (!field) return null;
        var raw = typeof field === 'string' ? field : field[os];
        if (!raw) return null;
        return parseRequirement(os, raw);
    }

    /* 检测版本与某一要求比较：-1 低于 / 0 等于 / 1 高于 / null 无法判定 */
    function cmpVersion(det, req) {
        if (det.os === 'Windows') {
            if (det.osBuild != null && req.build != null) {
                return det.osBuild < req.build ? -1 : (det.osBuild > req.build ? 1 : 0);
            }
            if (det.winAmbiguous && req.major >= 10) return null; // UA 分不清 Win10/11 且无构建号
            if (det.osMajor == null) return null;
            if (det.osMajor > req.major) return 1;
            if (det.osMajor < req.major) return -1;
            if (req.build != null && req.build > (WIN_MAJOR_BUILDS[req.major] || 0) && det.osBuild == null) return null;
            return 0;
        }
        if (det.os === 'Android') {
            if (det.apiLevel == null || req.api == null) return null;
            return det.apiLevel < req.api ? -1 : (det.apiLevel > req.api ? 1 : 0);
        }
        var dv = det.osVersion ? String(det.osVersion).split('.').map(Number) : null;
        if (!dv || !req.versionArr) return null;
        for (var i = 0; i < Math.max(dv.length, req.versionArr.length); i++) {
            var a = dv[i] || 0, b = req.versionArr[i] || 0;
            if (a > b) return 1;
            if (a < b) return -1;
        }
        return 0;
    }

    function versionStatus(rec, det) {
        if (!rec.minOsVersion && !rec.maxOsVersion) return 'ok';
        if (!det || !det.os || !coversValue(rec.os, det.os)) return 'unknown';
        var minReq = requirementFor(rec, det.os, 'min');
        var maxReq = requirementFor(rec, det.os, 'max');
        if (!minReq && !maxReq) return 'unknown';
        var unknown = false;
        if (minReq) {
            var c1 = cmpVersion(det, minReq);
            if (c1 === null) unknown = true;
            else if (c1 < 0) return 'fail';
        }
        if (maxReq) {
            var c2 = cmpVersion(det, maxReq);
            if (c2 === null) unknown = true;
            else if (c2 > 0) return 'fail';
        }
        return unknown ? 'unknown' : 'ok';
    }

    /* ---------------- Linux 发行版 ---------------- */

    var DISTRO_FAMILIES = {
        'Debian系': ['debian', 'ubuntu', 'linux mint', 'pop!_os', 'elementary', 'zorin',
                     'deepin', 'uos', 'kali', 'raspbian', 'mx linux'],
        'RHEL系': ['rhel', 'red hat', 'fedora', 'centos', 'rocky', 'almalinux',
                   'openeuler', 'anolis', 'oracle linux'],
        'Arch系': ['arch', 'manjaro', 'endeavouros', 'garuda'],
        'SUSE系': ['opensuse', 'suse', 'sles']
    };

    function distroSet(raw) {
        var list = Array.isArray(raw) ? raw : [raw];
        var set = [];
        list.forEach(function (v) {
            var key = String(v).trim();
            var fam = DISTRO_FAMILIES[key];
            if (fam) fam.forEach(function (x) { uniqPush(set, x); });
            else uniqPush(set, key.toLowerCase());
        });
        return set;
    }

    function distroText(rec) {
        if (!rec.distro) return '';
        return (Array.isArray(rec.distro) ? rec.distro : [rec.distro]).join(' / ');
    }

    function coversDistro(raw, detDistro) {
        return distroSet(raw).indexOf(String(detDistro).trim().toLowerCase()) !== -1;
    }

    function distroStatus(rec, det) {
        if (!rec.distro) return 'ok';
        if (!det || !det.distro) return 'unknown';
        return coversDistro(rec.distro, det.distro) ? 'ok' : 'fail';
    }

    function compatCheck(rec, det) {
        if (!det || !det.os) return 'unknown';
        if (!coversValue(rec.os, det.os)) return 'unknown';
        var v = versionStatus(rec, det);
        var d = distroStatus(rec, det);
        if (v === 'fail' || d === 'fail') return 'fail';
        if (v === 'unknown' || d === 'unknown') return 'unknown';
        return 'ok';
    }

    /* 版本要求展示：min~max 范围 / 仅 min / 仅 max */
    function versionReqText(rec) {
        var min = rec.minOsVersion, max = rec.maxOsVersion;
        if (!min && !max) return '';
        function fmt(osName, mn, mx) {
            var prefix = osName ? osName + ' ' : '';
            if (mn && mx) return prefix + mn + ' ~ ' + mx;
            if (mn) return prefix + mn + ' 及以上';
            return prefix + '最高 ' + mx;
        }
        if (typeof min === 'string' || typeof max === 'string' || (!min && !max)) {
            var info = fieldInfo(rec.os);
            var osName = info.any ? '' : info.values.join(' / ');
            var mn = typeof min === 'string' ? min : null;
            var mx = typeof max === 'string' ? max : null;
            if (min && typeof min === 'object') return Object.keys(min).map(function (k) {
                return fmt(k, min[k], max && typeof max === 'object' ? max[k] : null);
            }).join(' / ');
            if (max && typeof max === 'object') return Object.keys(max).map(function (k) {
                return fmt(k, null, max[k]);
            }).join(' / ');
            return fmt(osName, mn, mx);
        }
        var keys = {};
        Object.keys(min || {}).forEach(function (k) { keys[k] = true; });
        Object.keys(max || {}).forEach(function (k) { keys[k] = true; });
        return Object.keys(keys).map(function (k) {
            return fmt(k, min ? min[k] : null, max ? max[k] : null);
        }).join(' / ');
    }

    /* 不兼容原因（用于警告文案） */
    function compatReasonText(rec, det) {
        if (versionStatus(rec, det) === 'fail') {
            return '不在该构建支持的系统版本范围内（' + versionReqText(rec) + '）';
        }
        if (distroStatus(rec, det) === 'fail') {
            return '不在该构建的适用发行版范围内（' + distroText(rec) + '）';
        }
        return '不满足该构建的系统要求';
    }

    /* ---------------- 初始推荐 ---------------- */

    function initSelection(detected) {
        var IDX = {};
        LEVELS.forEach(function (lv, i) { IDX[lv.key] = i; });

        sel.author = (data.defaultAuthor && pools.author.indexOf(data.defaultAuthor) !== -1)
            ? data.defaultAuthor : firstEnabled(IDX.author);

        // 最新稳定版：优先 latest 标记，否则取该作者第一个可选版本（数据按新→旧排列）
        var latestRec = null;
        records.forEach(function (r) {
            if (r.author !== sel.author) return;
            if (r.latest && r.stable && !latestRec) latestRec = r;
        });
        sel.version = latestRec ? latestRec.version : firstEnabled(IDX.version);

        if (visible.variant) {
            sel.variant = isEnabled(IDX.variant, STANDARD_VARIANT) ? STANDARD_VARIANT : firstEnabled(IDX.variant);
        }

        // 自动检测：在当前作者/版本/变种下，收集所有覆盖检测平台的构建
        // （具体、部分通用、完全通用都算候选），先剔除低于最低系统要求的，
        // 再取体积最小者为推荐；体积相同或都无法解析时，优先覆盖范围更小的构建。
        var best = null;
        var candidates = [];
        if (detected.os || detected.arch) {
            records.forEach(function (r) {
                if (r.author !== sel.author || r.version !== sel.version) return;
                if (visible.variant && displayValue('variant', r.variant) !== sel.variant) return;
                if (detected.os && !coversValue(r.os, detected.os)) return;
                if (detected.arch && !coversValue(r.arch, detected.arch)) return;
                candidates.push(r);
            });
        }
        var compatible = candidates.filter(function (r) { return compatCheck(r, detected) !== 'fail'; });
        recommendCompatible = compatible.length > 0;
        var pickFrom = compatible.length ? compatible : candidates;
        pickFrom.forEach(function (r) {
            if (!best) { best = r; return; }
            var s = sizeBytes(r), bs = sizeBytes(best);
            if (s < bs) { best = r; return; }
            if (s === bs) {
                var spec = (fieldInfo(r.os).any ? 0 : 1) + (fieldInfo(r.arch).any ? 0 : 1);
                var bspec = (fieldInfo(best.os).any ? 0 : 1) + (fieldInfo(best.arch).any ? 0 : 1);
                if (spec > bspec) best = r;
            }
        });
        if (!compatible.length && candidates.length && detected.os) {
            platformHint = '检测到你的系统为 ' + (detected.osLabel || detected.os) +
                '，' + compatReasonText(best, detected) + '，可能无法正常运行，仍可手动下载。';
        }

        if (best) {
            var osInfo = fieldInfo(best.os), archInfo = fieldInfo(best.arch);
            sel.os = osInfo.any ? ANY_LABEL
                : (detected.os && osInfo.values.indexOf(detected.os) !== -1 ? detected.os : osInfo.values[0]);
            sel.arch = archInfo.any ? ANY_LABEL
                : (detected.arch && archInfo.values.indexOf(detected.arch) !== -1 ? detected.arch : archInfo.values[0]);
        } else {
            // 检测不到平台，或没有覆盖检测平台的构建：按可选项降级
            var osAvailable = visible.os && detected.os &&
                pools.os.indexOf(detected.os) !== -1 && isEnabled(IDX.os, detected.os);
            if (osAvailable) {
                sel.os = detected.os;
            } else if (pools.os.indexOf(ANY_LABEL) !== -1 && isEnabled(IDX.os, ANY_LABEL)) {
                sel.os = ANY_LABEL;
            } else {
                sel.os = firstEnabled(IDX.os);
            }

            var archAvailable = visible.arch && detected.arch &&
                pools.arch.indexOf(detected.arch) !== -1 && isEnabled(IDX.arch, detected.arch);
            if (archAvailable) {
                sel.arch = detected.arch;
            } else if (pools.arch.indexOf(ANY_LABEL) !== -1 && isEnabled(IDX.arch, ANY_LABEL)) {
                sel.arch = ANY_LABEL;
            } else {
                sel.arch = firstEnabled(IDX.arch);
            }

            if (detected.os && !osAvailable && sel.os !== ANY_LABEL) {
                platformHint = '检测到你的系统为 ' + detected.os + '，该项目暂未提供此系统的版本，已为你选择 ' + sel.os + ' 版本。';
            } else if (detected.os && detected.arch && !archAvailable && sel.os === detected.os && sel.arch !== ANY_LABEL) {
                platformHint = '未提供 ' + detected.os + ' / ' + detected.arch + ' 的构建，已为你选择 ' + sel.arch + ' 版本。';
            }
        }

        // 打包格式跟随推荐命中的构建；无推荐时优先“未注明”，再取第一个可选项
        if (visible.format) {
            var bf = best ? displayValue('format', best.format) : null;
            sel.format = (bf && isEnabled(IDX.format, bf)) ? bf
                : (isEnabled(IDX.format, UNSPEC_FORMAT) ? UNSPEC_FORMAT : firstEnabled(IDX.format));
        }

        // 下载方式跟随推荐命中的构建；其渠道不可用时取第一个可选项
        sel.channel = (best && isEnabled(IDX.channel, best.channel)) ? best.channel : firstEnabled(IDX.channel);

        recommended = {};
        LEVELS.forEach(function (lv) { recommended[lv.key] = sel[lv.key]; });
    }

    function isRecommended() {
        if (!recommended || !recommendCompatible) return false;
        return LEVELS.every(function (lv) {
            return !visible[lv.key] || sel[lv.key] === recommended[lv.key];
        });
    }

    /* ---------------- 自绘下拉框 ---------------- */

    function closeDD(dd) {
        if (!dd.open) return;
        dd.open = false;
        dd.menu.hidden = true;
        dd.root.classList.remove('open');
        dd.toggle.setAttribute('aria-expanded', 'false');
        dd.menu.removeAttribute('aria-activedescendant');
    }

    function closeAllDD(except) {
        LEVELS.forEach(function (lv) {
            var dd = dds[lv.key];
            if (dd && dd !== except) closeDD(dd);
        });
    }

    function highlight(dd, index) {
        dd.active = index;
        dd.options.forEach(function (opt, i) {
            opt.node.classList.toggle('dl-dd-active', i === index);
        });
        var opt = dd.options[index];
        if (opt) {
            dd.menu.setAttribute('aria-activedescendant', opt.node.id);
            opt.node.scrollIntoView({ block: 'nearest' });
        }
    }

    function stepHighlight(dd, dir) {
        var n = dd.options.length;
        var i = dd.active;
        for (var step = 0; step < n; step++) {
            i = (i + dir + n) % n;
            if (!dd.options[i].disabled) { highlight(dd, i); return; }
        }
    }

    function openDD(dd) {
        if (dd.toggle.disabled) return;
        closeAllDD(dd);
        dd.open = true;
        dd.menu.hidden = false;
        dd.root.classList.add('open');
        dd.toggle.setAttribute('aria-expanded', 'true');
        var index = -1;
        dd.options.forEach(function (opt, i) {
            if (opt.value === sel[dd.key] && !opt.disabled) index = i;
        });
        if (index === -1) {
            dd.options.forEach(function (opt, i) {
                if (index === -1 && !opt.disabled) index = i;
            });
        }
        if (index !== -1) highlight(dd, index);
        dd.menu.focus();
    }

    function choose(dd, index) {
        var opt = dd.options[index];
        if (!opt || opt.disabled) return;
        sel[dd.key] = opt.value;
        // 下游层级：当前值失效时自动切到第一个可选项
        for (var j = dd.levelIndex + 1; j < LEVELS.length; j++) {
            var down = LEVELS[j];
            if (!visible[down.key]) continue;
            if (!isEnabled(j, sel[down.key])) sel[down.key] = firstEnabled(j);
        }
        closeDD(dd);
        render();
        dd.toggle.focus();
    }

    function buildDD(lv, levelIndex) {
        var field = el('div', 'dl-field');
        var label = el('span', 'dl-label', lv.label);
        label.id = 'dl-label-' + lv.key;

        var root = el('div', 'dl-dd');
        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'dl-dd-toggle';
        toggle.setAttribute('aria-haspopup', 'listbox');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-labelledby', label.id + ' dl-value-' + lv.key);
        var valueEl = el('span', 'dl-dd-value');
        valueEl.id = 'dl-value-' + lv.key;
        var chevron = el('span', 'dl-dd-chevron');
        chevron.setAttribute('aria-hidden', 'true');
        toggle.appendChild(valueEl);
        toggle.appendChild(chevron);

        var menu = el('ul', 'dl-dd-menu');
        menu.hidden = true;
        menu.tabIndex = -1;
        menu.setAttribute('role', 'listbox');
        menu.setAttribute('aria-labelledby', label.id);

        var dd = {
            key: lv.key, levelIndex: levelIndex,
            root: root, toggle: toggle, valueEl: valueEl, menu: menu,
            options: [], open: false, active: -1
        };

        pools[lv.key].forEach(function (v, i) {
            var li = el('li', 'dl-dd-option');
            li.id = 'dl-opt-' + lv.key + '-' + i;
            li.setAttribute('role', 'option');
            li.appendChild(el('span', 'dl-dd-option-text', v));
            li.appendChild(el('span', 'dl-dd-option-mark'));
            li.addEventListener('click', function () { choose(dd, i); });
            li.addEventListener('mousemove', function () {
                if (!dd.options[i].disabled && dd.active !== i) highlight(dd, i);
            });
            menu.appendChild(li);
            dd.options.push({ value: v, node: li, disabled: false });
        });

        toggle.addEventListener('click', function () {
            if (dd.open) { closeDD(dd); } else { openDD(dd); }
        });
        toggle.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                openDD(dd);
            }
        });
        menu.addEventListener('keydown', function (event) {
            switch (event.key) {
                case 'ArrowDown': event.preventDefault(); stepHighlight(dd, 1); break;
                case 'ArrowUp': event.preventDefault(); stepHighlight(dd, -1); break;
                case 'Home': event.preventDefault(); highlightFirst(dd); break;
                case 'End': event.preventDefault(); highlightLast(dd); break;
                case 'Enter':
                case ' ': event.preventDefault(); choose(dd, dd.active); break;
                case 'Escape': event.preventDefault(); closeDD(dd); dd.toggle.focus(); break;
                case 'Tab': closeDD(dd); break;
            }
        });
        root.addEventListener('focusout', function () {
            // 延迟判定：点击选项时焦点会短暂离开，避免在 click 触发前误关菜单
            setTimeout(function () {
                if (!root.contains(document.activeElement)) closeDD(dd);
            }, 0);
        });

        root.appendChild(toggle);
        root.appendChild(menu);
        field.appendChild(label);
        field.appendChild(root);
        dds[lv.key] = dd;
        return field;
    }

    function highlightFirst(dd) {
        for (var i = 0; i < dd.options.length; i++) {
            if (!dd.options[i].disabled) { highlight(dd, i); return; }
        }
    }

    function highlightLast(dd) {
        for (var i = dd.options.length - 1; i >= 0; i--) {
            if (!dd.options[i].disabled) { highlight(dd, i); return; }
        }
    }

    /* ---------------- GFM 渲染：marked + DOMPurify ----------------
       库文件本地托管于 /js/vendor/（marked.min.js、purify.min.js），
       动态加载，下载页 HTML 无需引入额外 <script>。
       marked 负责完整 GFM 语法（表格、任务列表、删除线、自动链接等），
       DOMPurify 负责消毒，杜绝任何 HTML/脚本注入。 */

    var mdReady = null;

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = function () { reject(new Error('load fail: ' + src)); };
            document.head.appendChild(s);
        });
    }

    /* GitHub 警报块标题汉化（图标保留扩展自带的 GitHub 官方 octicon） */
    var ALERT_TITLES = { note: '注意', tip: '提示', important: '重要', warning: '警告', caution: '小心' };

    function ensureMarkdown() {
        if (!mdReady) {
            mdReady = Promise.all([
                window.marked ? Promise.resolve() : loadScript('/js/vendor/marked.min.js'),
                window.DOMPurify ? Promise.resolve() : loadScript('/js/vendor/purify.min.js')
            ]).then(function () {
                if (!window.marked || !window.DOMPurify) throw new Error('markdown libs missing');
                window.marked.setOptions({ gfm: true, breaks: true });
                // 警报块扩展（> [!NOTE] 等）：加载失败不影响其余 GFM 渲染
                var alertReady = window.markedAlert
                    ? Promise.resolve()
                    : loadScript('/js/vendor/marked-alert.umd.js');
                return alertReady.then(function () {
                    if (window.markedAlert) window.marked.use(window.markedAlert());
                }).catch(function () {});
            });
        }
        return mdReady;
    }

    function renderChangelogInto(body, text) {
        ensureMarkdown().then(function () {
            // svg profile 用于保留警报块的官方图标；其余危险内容仍全部清除
            var html = window.DOMPurify.sanitize(window.marked.parse(text), { USE_PROFILES: { html: true, svg: true } });
            body.innerHTML = html;
            Array.prototype.forEach.call(body.querySelectorAll('a'), function (a) {
                a.target = '_blank';
                a.rel = 'noopener';
            });
            Array.prototype.forEach.call(body.querySelectorAll('.markdown-alert-title'), function (title) {
                var alert = title.parentElement;
                var m = alert && alert.className.match(/markdown-alert-(\w+)/);
                var zh = m && ALERT_TITLES[m[1]];
                if (zh && title.lastChild && title.lastChild.nodeType === 3) {
                    title.lastChild.nodeValue = zh;
                }
            });
        }).catch(function () {
            // 库缺失时的兜底：按纯文本保留换行展示，不渲染任何 HTML
            body.textContent = text;
            body.classList.add('dl-md-plain');
        });
    }

    /* ---------------- 渲染 ---------------- */

    function buildUI() {
        app.textContent = '';

        var grid = el('div', 'dl-grid');
        LEVELS.forEach(function (lv, i) {
            if (!visible[lv.key]) return;
            grid.appendChild(buildDD(lv, i));
        });
        app.appendChild(grid);

        if (platformHint) {
            app.appendChild(el('p', 'dl-hint', platformHint));
        }

        var result = el('div', 'dl-result');
        result.setAttribute('aria-live', 'polite');
        app.appendChild(result);

        // 点击组件外部时收起所有菜单
        document.addEventListener('pointerdown', function (event) {
            LEVELS.forEach(function (lv) {
                var dd = dds[lv.key];
                if (dd && dd.open && !dd.root.contains(event.target)) closeDD(dd);
            });
        });

        render();
    }

    function render() {
        // 同步各下拉框的选中值与可选状态
        LEVELS.forEach(function (lv, i) {
            if (!visible[lv.key]) return;
            var dd = dds[lv.key];
            dd.valueEl.textContent = sel[lv.key];
            dd.toggle.title = sel[lv.key];
            dd.options.forEach(function (opt) {
                var ok = isEnabled(i, opt.value);
                opt.disabled = !ok;
                opt.node.classList.toggle('dl-dd-disabled', !ok);
                opt.node.classList.toggle('dl-dd-selected', opt.value === sel[lv.key]);
                opt.node.setAttribute('aria-disabled', String(!ok));
                opt.node.setAttribute('aria-selected', String(opt.value === sel[lv.key]));
            });
            // 全项目只有一个选项时整级置灰（仍展示该选项）；
            // 有多个选项但当前仅一个可选时保持可展开，方便查看被禁用的选项
            var single = pools[lv.key].length <= 1;
            dd.toggle.disabled = single;
            dd.root.classList.toggle('dl-dd-single', single);
            if (single) closeDD(dd);
        });

        var result = app.querySelector('.dl-result');
        result.textContent = '';
        var r = currentRecord();
        if (!r) {
            result.appendChild(el('p', 'dl-empty', '当前组合暂无可用下载，请调整上方选项。'));
            return;
        }

        /* 标题行 */
        var head = el('div', 'dl-result-head');
        var titleText = (data.name || data.product || '') + ' ' + r.version;
        if (r.variant != null && r.variant !== '') titleText += '（' + r.variant + '）';
        head.appendChild(el('h3', 'dl-result-title', titleText));
        if (isRecommended()) head.appendChild(el('span', 'dl-badge', '推荐下载'));
        result.appendChild(head);

        /* 元信息 */
        var meta = el('ul', 'dl-meta');
        if (r.date) meta.appendChild(el('li', null, '发布日期：' + r.date));
        meta.appendChild(el('li', null, '系统：' + coverageText(r.os)));
        meta.appendChild(el('li', null, '架构：' + coverageText(r.arch)));
        /* 体积：优先原样展示数据里的 size 文本（可能是「解压后 …」等说明）；
           只有精确字节数时，换算成二进制单位的「下载文件大小」 */
        var explicitSize = r.size == null ? '' : String(r.size).trim();
        var sizeText = '';
        if (explicitSize) {
            sizeText = '大小：' + explicitSize;
        } else if (r.sizeBytes > 0) {
            sizeText = '下载文件大小：' + formatBytes(r.sizeBytes);
        }
        if (sizeText) meta.appendChild(el('li', null, sizeText));
        if (!r.stable) meta.appendChild(el('li', 'dl-meta-warn', '此版本为非稳定版（测试版）'));
        if (r.minOsVersion || r.maxOsVersion) meta.appendChild(el('li', null, '系统版本要求：' + versionReqText(r)));
        if (r.format) meta.appendChild(el('li', null, '打包格式：' + r.format));
        if (r.distro) meta.appendChild(el('li', null, '适用发行版：' + distroText(r)));
        result.appendChild(meta);

        if (compatCheck(r, detectedInfo) === 'fail') {
            result.appendChild(el('p', 'dl-compat-warn',
                '检测到你的系统为 ' + (detectedInfo.osLabel || detectedInfo.os) +
                '，' + compatReasonText(r, detectedInfo) + '，可能无法正常运行。'));
        }

        /* 备注 */
        if (r.notes) result.appendChild(el('p', 'dl-notes', r.notes));

        /* 更新日志（整段 Markdown，可折叠；兼容旧的字符串数组格式） */
        var changelogText = '';
        if (typeof r.changelog === 'string') {
            changelogText = r.changelog;
        } else if (Array.isArray(r.changelog) && r.changelog.length) {
            changelogText = r.changelog.map(function (line) { return '- ' + line; }).join('\n');
        }
        if (changelogText.trim()) {
            var details = document.createElement('details');
            details.className = 'dl-changelog';
            details.appendChild(el('summary', null, '更新日志'));
            var body = el('div', 'dl-changelog-body');
            renderChangelogInto(body, changelogText);
            details.appendChild(body);
            result.appendChild(details);
        }

        /* 校验码（多算法，支持复制） */
        var algos = Object.keys(r.checksums);
        if (algos.length) {
            var box = el('div', 'dl-checksums');
            box.appendChild(el('p', 'dl-subtitle', '校验码'));
            algos.forEach(function (algo) {
                var row = el('div', 'dl-checksum-row');
                row.appendChild(el('span', 'dl-checksum-algo', algo.toUpperCase()));
                row.appendChild(el('code', 'dl-checksum-value', r.checksums[algo]));
                var btn = el('button', 'btn outline dl-copy', '复制');
                btn.type = 'button';
                btn.addEventListener('click', function () { copyText(r.checksums[algo], btn); });
                row.appendChild(btn);
                box.appendChild(row);
            });
            result.appendChild(box);
        }

        /* 提取码 */
        if (r.code) {
            var codeRow = el('div', 'dl-code-row');
            codeRow.appendChild(el('span', null, '访问密码 / 提取码：'));
            codeRow.appendChild(el('code', 'dl-code-value', r.code));
            var codeBtn = el('button', 'btn outline dl-copy', '复制');
            codeBtn.type = 'button';
            codeBtn.addEventListener('click', function () { copyText(r.code, codeBtn); });
            codeRow.appendChild(codeBtn);
            result.appendChild(codeRow);
        }

        /* 渠道备注 */
        if (r.channelNotes) result.appendChild(el('p', 'dl-notes', r.channelNotes));

        /* 下载 / 跳转按钮 */
        var actions = el('div', 'dl-actions');
        var a = document.createElement('a');
        a.className = 'btn dl-download';
        a.href = r.url;
        a.rel = 'noopener';
        if (r.type === 'direct') {
            a.textContent = '下载 ' + r.version + '（' + r.channel + '）';
        } else {
            a.textContent = '前往 ' + r.channel + ' 下载';
            a.target = '_blank';
        }
        actions.appendChild(a);
        result.appendChild(actions);
    }

    /* ---------------- 启动 ---------------- */

    ensureMarkdown().catch(function () {});

    fetch('releases.json', { cache: 'no-cache' })
        .then(function (resp) {
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            return resp.json();
        })
        .then(function (json) {
            data = json;
            records = flatten(json);
            if (!records.length) throw new Error('empty data');
            buildPools();
            detectPlatform().then(function (detected) {
                detectedInfo = detected;
                initSelection(detected);
                buildUI();
            });
        })
        .catch(function () {
            // 加载失败时保留页面里的静态备用链接，并给出提示
            var note = el('p', 'dl-hint', '下载选项加载失败，请使用下方备用链接，或刷新页面重试。');
            app.insertBefore(note, app.firstChild);
        });
})();
