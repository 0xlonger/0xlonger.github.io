# 下载页维护说明（DOWNLOADS.md）

站点下载页已改造为「元数据 + 外链」模式：仓库不再托管下载用二进制，页面只读取
`products/<产品>/download/releases.json` 中的元数据并渲染级联下载选择器。

## 相关文件

| 文件 | 作用 |
| --- | --- |
| `js/download.js` | 共享下载组件：级联下拉、平台检测推荐、校验码/提取码复制、更新日志折叠 |
| `js/vendor/marked.min.js` | GFM Markdown 渲染库（marked 12.0.2，MIT，本地托管） |
| `js/vendor/purify.min.js` | HTML 消毒库（DOMPurify 3.1.6，Apache-2.0/MPL-2.0，本地托管） |
| `js/vendor/marked-alert.umd.js` | GitHub 警报块扩展（marked-alert 2.1.2，MIT，本地托管） |
| `css/download.css` | 下载组件样式（仅下载页引入，复用全站 token，自动适配深浅色/移动端） |
| `products/<产品>/download/releases.json` | 每个产品的下载元数据（版本、链接、校验码、更新日志） |
| `products/<产品>/download/index.html` | 下载页骨架：`#download-app` 容器 + 静态备用链接 + “更多版本/源代码”卡片 |

工作原理：页面加载后 `download.js` fetch 同目录的 `releases.json`，按
作者 → 版本 → 变种 → 系统 → 架构 → 下载方式 六级级联渲染；默认选最新稳定版并按浏览器
平台预选系统/架构，显示“推荐下载”。无变种的级自动隐藏；某级全项目只有一个选项时置灰；
当前组合下不可用的选项保留展示但禁用。JS 关闭或数据加载失败时显示页面内的静态备用链接。

## releases.json 结构

```jsonc
{
  "product": "QuickNorthKorea",     // 产品目录名
  "name": "一键恩情",                // 展示名
  "defaultAuthor": "龙ger_longer",  // 页面加载时默认选中的作者
  "releases": [                      // 一个版本（×作者×变种）一条；新版本放最前面
    {
      "author": "龙ger_longer",     // 作者*
      "version": "2.0",             // 版本号*（字符串，随意命名，如 "11"、"2.0-Beta"）
      "date": "2026-07-05",         // 发布日期，可省略（""）
      "latest": true,               // 该作者的最新稳定版标记（每个作者最多一条 true）
      "stable": true,               // false = 测试版，结果区会提示
      "variant": null,               // 变种，无则 null（显示为“标准版”）；全项目都无变种时该级自动隐藏
      "changelog": "## 更新内容\n- 条目1\n- 条目2", // 更新日志：整段 Markdown 字符串，可省略（""）；页面折叠展示
      "notes": "备注文字",           // 版本级备注，可省略
      "assets": [                    // 一个平台构建一条
        {
          "os": "Windows",          // 系统*：具体值 / "通用"（完全通用）/ 数组（部分通用，见下）
          "arch": "x86_64",         // 架构*：具体值 / "通用"（完全通用）/ 数组（部分通用，见下）
          "size": "解压后 155 MiB",  // 展示文本，可省略；原样显示为「大小」，见「体积展示与单位」
          "sizeBytes": 68157440,     // 下载文件精确字节数，可省略；推荐填写，见「体积展示与单位」
          "minOsVersion": "10 1809", // 最低系统版本，可省略；写法见「系统版本检测」
          "maxOsVersion": "11",      // 最高系统版本，可省略；与 min 组合表示支持范围
          "format": "AppImage",      // 打包格式，可省略；如 AppImage/DEB/RPM/安装版/便携版
          "distro": ["Debian系"],    // 适用发行版，可省略；具体名或系名，见「Linux 打包格式与发行版」
          "notes": "构建级备注",     // 可省略
          "checksums": {             // 校验码，可省略；支持多算法，页面提供复制按钮
            "sha256": "…",
            "md5": "…"
          },
          "channels": [              // 下载方式*，至少一条；排前面的优先被推荐
            {
              "label": "GitHub Releases 直链", // 下拉框中显示的名称
              "type": "direct",      // direct=文件直链(按钮为“下载”)；netdisk/page=跳转(按钮为“前往”，新标签打开)
              "url": "https://…",
              "code": "long",        // 网盘访问密码/提取码，可省略；页面提供复制按钮
              "notes": "渠道备注"    // 可省略，如分卷说明
            }
          ]
        }
      ]
    }
  ]
}
```

## 体积展示与单位

结果区的体积信息有两个来源，二选一：

| 字段 | 用途 | 页面表现 |
| --- | --- | --- |
| `size` | 直接写好的展示文本（可以带说明，如“解压后 155 MiB”“APK 91.8 MiB”） | 原样显示为「大小：…」 |
| `sizeBytes` | 下载文件的精确字节数（整数） | 仅在没写 `size` 时，自动换算为「下载文件大小：66.7 MiB」 |

规则：

- 只给了 `sizeBytes`、没有直接写 `size` 时，页面自动换算并**标注为「下载文件大小」**，
  以区别于“解压后大小”这类非下载体积的描述。
- 自动换算**统一使用二进制单位** `B / KiB / MiB / GiB / TiB`，不使用 `KB / MB / GB / TB` 等十进制单位。
- 展示体积**最多保留一位小数**（四舍五入），整数不补 `.0`：如 `512 B`、`1.5 KiB`、`66.7 MiB`、`1 GiB`。
- `sizeBytes` 同时用于自动推荐时比较体积（优先于从 `size` 文本解析），因此能拿到精确字节数时建议填写；
  两个字段都写时，`size` 负责展示、`sizeBytes` 负责比较。
- 手写的 `size` 文本原样展示、不会被自动换算；需要统一单位时请直接改写该文本，或改用 `sizeBytes` 让页面换算。
- 旧数据仍兼容：没有 `sizeBytes` 时，体积比较会从 `size` 文本解析第一个「数字+单位」
  （支持 `B/KB/MB/GB/TB` 及 `KiB/MiB/GiB/TiB`）；解析不出视为最大。

## 系统 / 架构的通用与部分通用

`os` 和 `arch` 支持三种写法：

| 写法 | 含义 | 示例 |
| --- | --- | --- |
| 具体值 | 只适用于该系统/架构 | `"os": "Windows"` |
| `"通用"`（或 `"*"` / `"any"`） | 完全通用，适用于任何系统/架构 | `"os": "通用", "arch": "通用"` |
| 数组 | 部分通用：只适用于列出的值 | `"os": ["Windows", "Linux"]`、`"arch": ["x86_64", "x86"]` |

页面行为：

- 下拉框选项 = 数据中所有具体值（数组自动展开）；存在完全通用构建时，末尾追加「通用」选项。
- **选择具体系统/架构时，只命中明确覆盖该值的构建（具体值或部分通用数组），不会指向完全通用构建**。
  通用包通常内置全部架构的库和运行时、体积更大，指定选项应拿到精简包；通用包只通过「通用」选项获取。
- 选择「通用」选项时，只匹配完全通用的构建。
- 部分通用不会生成合并选项：如 `["Windows","Linux"]` 会在系统下拉框里同时提供 Windows 和 Linux
  两个可选值，结果区「系统」一栏显示真实覆盖范围（`Windows / Linux`）。
- **自动检测推荐**：把所有覆盖检测平台的构建（具体、部分通用、完全通用）都纳入候选，
  **取体积最小者为推荐**；体积相同或都无法解析时，优先覆盖范围更小的构建。
  体积比较优先用 asset 的 `sizeBytes`（精确字节数，推荐填写；只填它时页面也会展示为「下载文件大小」），
  否则从 `size` 文本解析
  第一个「数字+单位」（支持 B/KB/MB/GB/TB 及 KiB/MiB/GiB/TiB）；解析不出视为最大。
  推荐命中通用包时下拉框选「通用」，命中具体/部分通用包时选检测到的具体值。
- 检测不到平台或没有覆盖检测平台的构建时，按可选项降级并提示。
- 结果区元信息按真实覆盖展示：具体值原样、数组用 ` / ` 连接、完全通用显示「通用（不限）」。

## 系统版本检测与最低/最高要求

asset 可填 `minOsVersion`（最低版本）和 `maxOsVersion`（最高版本），两者都可省略，
组合起来表示支持范围（如只兼容 Win7 ~ Win10 1809、不兼容 Win11 的老程序）。
自动检测会识别访客的系统版本并比对：

| 系统 | 写法示例 | 说明 |
| --- | --- | --- |
| Windows | `"7"`、`"10"`、`"10 1809"`、`"10 17763"`、`"11"` | 版本+发行号（如 1809）或直接构建号；内部换算成构建号比较 |
| Android | `"9"`、`"9 (API 28)"`、`"28"` | 版本号或 API 级别（≥20 的数字按 API 处理）；统一换算成 API 比较 |
| macOS / Linux 等 | `"11"`、`"12.5"` | 点分版本号逐段比较 |
| 多系统/通用构建 | `{"Windows": "10 1809", "Android": "9 (API 28)"}` | 对象写法，按系统分别声明（推荐） |

行为：

- 自动推荐先剔除不在支持范围（低于 min 或高于 max）或发行版不符的构建，再在兼容构建里取体积最小；
  全部不兼容时仍展示体积最小的构建，但给出醒目警告、不显示「推荐下载」徽标。
- 结果区展示「系统版本要求」（范围显示为 `Windows 7 ~ 10 1809`，仅 min 显示 `… 及以上`，
  仅 max 显示 `最高 …`）；手动选到不兼容构建时同样显示红色警告，但不禁止下载。
- 检测不到具体版本/发行版时判定为 unknown：只展示要求、不下结论、不误报。

检测能力与限制（浏览器隐私策略决定，属正常现象）：

- Windows：UA 只能区分 7/8/8.1 和「10 或 11」；Chrome/Edge 等 Chromium 浏览器可通过
  高熵接口（`userAgentData.getHighEntropyValues`）拿到真实构建号，精确区分 Win10 各发行版
  （1809=17763 等）与 Win11（≥22000）。Firefox/Safari 拿不到构建号时只做主版本比较，
  Win10/11 分不清的场景按 unknown 处理。
- Android：UA 自带版本号，换算 API 级别比较；Chromium 高熵接口可进一步精确。
- macOS：UA 版本号被浏览器冻结在 10.15.7，Chromium 高熵接口可拿真实版本；其他浏览器按 unknown 处理。
- Linux：UA 通常不含版本，版本判定为 unknown；部分 UA 带发行版标记（Ubuntu/Fedora/Debian/
  Linux Mint/Arch/Manjaro/openSUSE/CentOS/Deepin/UOS/Kali 等），可识别则参与发行版匹配。
- 高熵接口请求设 1.5 秒超时兜底，不会阻塞页面渲染。

## 同义写法归一

系统和架构的常见同义写法会自动归一，匹配与下拉去重都按归一后的值处理：

| 归一值 | 等价写法 |
| --- | --- |
| `x86_64` | `x64`、`amd64`、`x86-64`、`x86_64h` |
| `x86` | `i386`、`i486`、`i586`、`i686`、`ia32`、`x86_32`、`x86-32` |
| `arm64_v8a` | `arm64-v8a`、`aarch64_v8a` |
| `arm64` | `aarch64`、`armv8` |
| `armeabi_v7a` | `armeabi-v7a`、`armv7a` |
| `armv7` | `armv7l`、`armhf` |
| `riscv64` | `riscv64gc` |
| `ppc64le` | `ppc64el` |
| `loongarch64` | `loong64` |
| `Windows` | `win`、`windows`（大小写不敏感） |
| `macOS` | `osx`、`mac os x`、`mac` |

连字符与下划线等价（`arm64-v8a` ≡ `arm64_v8a`）；未收录的写法原样保留。
数据里写任意等价形式均可，页面下拉框显示归一后的规范名。

## Linux 打包格式与发行版

Linux 构建往往同时提供多种打包格式、各适用不同发行版系，用两个可选字段描述：

- `format`：打包格式，如 `"AppImage"`、`"DEB"`、`"RPM"`、`"tar.gz"`，也可用于
  Windows 的 `"安装版"` / `"便携版"` 等。只要项目里任一构建填了 format，
  级联中就会出现「打包格式」一级（位于架构之后、下载方式之前）；
  没填 format 的构建显示为「未注明」。全项目都没填时该级自动隐藏。
- `distro`：适用发行版，字符串或数组。可写具体名（`"Ubuntu"`、`"Fedora"`…），
  也可写系名，自动展开：
  - `Debian系` → Debian、Ubuntu、Linux Mint、Pop!_OS、elementary、Zorin、Deepin、UOS、Kali、Raspbian、MX Linux
  - `RHEL系` → RHEL、Red Hat、Fedora、CentOS、Rocky、AlmaLinux、openEuler、Anolis、Oracle Linux
  - `Arch系` → Arch、Manjaro、EndeavourOS、Garuda
  - `SUSE系` → openSUSE、SUSE、SLES

行为：

- 自动检测识别到发行版时，发行版不符的构建不参与推荐（如 Fedora 用户不会收到 DEB 包推荐）；
  未注明 distro 的构建（如 AppImage）视为不限发行版。
- 识别不到发行版时不做发行版判定，仅按体积等规则推荐，结果区展示「适用发行版」供用户自行判断。
- 结果区展示「打包格式」和「适用发行版」；手动选到发行版不符的构建时显示红色警告，不禁止下载。

示例（同一版本的三个 Linux 构建）：

```jsonc
"assets": [
  { "os": "Linux", "arch": "x86_64", "format": "AppImage", "size": "100MB", "channels": [ … ] },
  { "os": "Linux", "arch": "x86_64", "format": "DEB", "distro": ["Debian系"], "size": "50MB", "channels": [ … ] },
  { "os": "Linux", "arch": "x86_64", "format": "RPM", "distro": ["RHEL系"], "size": "60MB", "channels": [ … ] }
]
```

## 常见维护操作

- **发新版**：在 `releases` 数组最前面插入一条新 release，`latest: true`；把同作者旧版本的
  `latest` 改为 `false`。历史版本条目保留即可继续在页面选择，无需删。
- **加网盘/镜像**：在对应 asset 的 `channels` 里追加 `{label, type: "netdisk", url, code}`。
- **加校验码**：在对应 asset 的 `checksums` 里加 `"sha256": "…"` 等，算法名任意。
- **加体积**：能拿到下载文件的精确字节数就填 `sizeBytes`（整数），页面自动按二进制单位显示为
  「下载文件大小」；需要额外说明（如“解压后…”）时再写 `size` 文本。规则见「体积展示与单位」。
- **加更新日志/备注**：`changelog` 为**整段 Markdown 字符串**（JSON 里用 `\n` 换行），不要拆成数组；
  由本地托管的 **marked**（`js/vendor/marked.min.js`）按完整 **GFM** 语法渲染：
  标题（h1–h6 大小逐级区分）、有序/无序/嵌套列表、任务列表、表格、引用、代码块、
  行内代码、粗体/斜体/删除线、链接、自动链接、分割线、图片等；
  另通过 **marked-alert**（`js/vendor/marked-alert.umd.js`）支持 GitHub 警报块
  （`> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`，带官方图标）；
  渲染结果经 **DOMPurify**（`js/vendor/purify.min.js`）消毒，不会执行任何 HTML/脚本。
  两个库由 `download.js` 动态加载，下载页 HTML 无需额外 `<script>`；
  库加载失败时日志按纯文本保留换行展示，页面其余功能不受影响。
  旧的字符串数组格式仍兼容（自动按无序列表渲染），但建议统一改为字符串。
  备注填 `notes`（版本级）或 asset 的 `notes`（构建级），为纯文本。
- **升级渲染库**：从 jsDelivr 下载新版本覆盖 `js/vendor/` 下同名文件即可：
  `https://cdn.jsdelivr.net/npm/marked@<版本>/marked.min.js`、
  `https://cdn.jsdelivr.net/npm/dompurify@<版本>/dist/purify.min.js`、
  `https://cdn.jsdelivr.net/npm/marked-alert@<版本>/dist/index.umd.js`（保存为 `marked-alert.umd.js`）。
- **加平台构建**：在 `assets` 里追加一条（如 Android / arm64_v8a），下拉框会自动出现新选项。
- **加作者/变种**：直接新增 release 条目并填新的 `author` / `variant`，无需改代码。
- **改“更多版本 / 源代码 / 字体”等固定卡片**：在对应 `download/index.html` 的
  `product-intros dl-extra` 区块里改；同时建议同步更新 `dl-fallback` 备用链接。

## 注意事项

- 本地预览请用 HTTP 服务（如 `python3 -m http.server`），直接双击 file:// 打开时
  fetch 会被浏览器拦截，页面会显示静态备用链接。
- `releases.json` 必须是合法 JSON（不支持注释），改完可用
  `python3 -m json.tool releases.json` 校验。