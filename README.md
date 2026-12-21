# 自健 FitSelf

个人自用的安卓健身 App（v2.7.0 界面仿华为运动健康）：**首页今日三环 + 今日步数 + AI 跟练 + 运动（训练计划 / 动作库 / 户外跑）+ 数据（周统计 / 12 周热力图 / 体重 / 勋章）+ 我的（资料 / 权限与传感器 / 设置 / 一键更新）**，内置实时合成运动音乐与节拍、热更新。

**v2.7.0 新增 App 整包轻量更新**：手机端每次检查到新版，不管当前落后多少个版本，都直接对照线上最新版，只下载「最新版对应的累计轻量包」（相对安卓原生壳基线只含变更/新增的网页资源，一般几十 KB），校验清单、大小、SHA-256 和逐文件哈希后自动应用并重启，不再每次下载 4 MB 完整 APK；改了原生壳或条件不满足时才回退下载最新完整安装包。**v2.7.0 本身新增了原生热加载通道，需要安装一次完整 APK；从 2.7.0 起后续网页/功能更新都走轻量更新。**
**v2.6.0 新增 AI 跟练**：首页「AI 跟练」入口或计划/动作详情一键开始，教练小健全程带练——AI 真人示范视频（有视频的动作自动播放）或 AI 卡通教练动画，动作要领字幕轮播 + 语音插播（准备阶段讲要领、训练中随次数轮换新要领并播报「注意要领」、第 2 组起语音提醒组数、休息时预告下一组要领），按节拍自动跟拍计数（即使关了普通跟拍计数，AI 跟练也强制开启），配乐节奏同步。
纯原生安卓壳（WebView + 离线网页资源），APK 约 3.7 MB（含 214 张动作示意图 + 8 张计划封面），不依赖任何商业服务，断网可练。

- 最新安装包（GitHub Release 直链）：<https://github.com/zfdtyjx/fit-self-app/releases/latest>
- 更新清单（App 启动时自动读取）：<https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/version.json>

## 功能

| 模块 | 说明 |
| --- | --- |
| 动作库 | 93 个动作（开源 free-exercise-db 89 个 + 自建 4 个），启动后自动热更新到 113 个；按肌群 / 器械 / 关键词筛选，动作详情含步骤、要点、常见错误、肌群、建议 BPM 与组次、内置开源示意图（2 帧点击切换，离线可见）；列表和训练播放器也带真实缩略图 |
| 抖音教学 | 15 个动作带抖音教学视频链接（只保存标题 + 原视频分享链接，不下载视频，点击跳转抖音观看） |
| 训练计划 | 8 套内置预设计划（全身新手、燃脂 HIIT、上肢推、上肢拉、下肢力量、核心腹肌、练后拉伸、晨间热身，均配写实健身封面）+ v3 热更新追加 2 套（出差酒店徒手 15 分钟、久坐肩颈腰背放松）+ 自建 / 编辑 / 删除计划 |
| AI 真人示范视频（v2.5.0） | 动作详情页和训练播放器（准备、组间休息）优先播放 **AI 真人示范视频**（1080×1920 竖屏高清、带分解步骤）：下方章节条 ① 准备姿势 ② 屈髋下蹲 ③ 最低点停顿 ④ 发力站起 ⑤ 完整连贯 1 次，播放到哪一步自动高亮并显示要领，点步骤跳转；支持 0.5× 慢放 / 正常 1×、从头播放、🔊 听讲解。视频不打包进 APK（保持安装包轻量），首次打开时从 GitHub raw / jsDelivr 多镜像按需下载（约 1.7 MB/条）并存入本机 IndexedDB，之后离线可看；下载失败显示原因 + 重试，并自动回退矢量示范。**当前已上线 1 个（徒手深蹲）**，其余动作待视频生成额度恢复后按每批 2 条补齐 |
| AI 教练示范（兜底） | AI 教练「小健」矢量动态人物示范：按动作自动匹配深蹲 / 推撑 / 支撑 / 卷腹 / 跳跃 / 划船 / 推举 / 弯举 / 拉伸 / 髋铰链 10 种循环动作模式；还没出真人视频的动作、或视频未加载出来时用它兜底；可在设置里关闭（关闭后视频和矢量都不显示） |
| AI 要领讲解插播 | 动作详情点「听讲解」；训练中每个新动作开始前自动播报动作要领，训练中显示 AI 要领条可随时重听；调用手机系统中文 TTS（原生 `Bridge.speak`），没装语音引擎时只显示文字，可开关 |
| 训练节奏（防太快） | 「我的 → 设置 → 训练节奏」可选慢速（约 3.2 秒/次）/ 标准（约 2.2 秒/次）/ 快速（约 1.5 秒/次）；跟拍计数按节奏换算成“每 N 拍 1 次”，不再每拍都算 1 次，换算结果直接写在动作详情和播放器里；AI 示范动画同步变速，音乐节拍不变 |
| 训练播放器 | 准备倒计时 → 训练 → 组间休息自动流转；次数型跟拍自动计数、时间型倒计时；暂停、+15 秒、+1 次、跳过动作、切歌、提前结束并保存 |
| 运动音乐与节奏 | 4 种风格的**实时合成音乐**（热身 100 / 力量 120 / HIIT 148 / 拉伸 72 BPM，全部 WebAudio 合成，无版权素材）+ 节拍器 + “音乐+节拍”叠加；训练时每个动作自动切到自己的推荐 BPM；也支持选手机本地音乐循环播放并叠加节拍 |
| 步频自动配乐（v2.4.0） | 户外跑 / 健走时用计步传感器（每 0.5 秒采样、滚动 10 秒窗口）测实时步频，新增的「跑步配乐」合成风格 BPM 自动对齐步频（跑 130–195 / 走 80–145，每拍踩一步）；步频变化 ≥3 步/分且间隔 ≥5 秒才调整；本地音乐改为 0.85–1.15 倍保调变速（基准 跑 165 / 走 115 步/分，只是贴近步频，非精确原曲节拍）；无计步权限时用 GPS 速度粗估并标注；户外页显示步频/来源/配乐速度，结束页和训练记录显示平均步频；设置里可开关 |
| 首页三环 | 仿华为运动健康：今日训练时长 / 活动消耗（千卡）/ 完成组数 三个圆环目标，可在「我的 → 编辑」里改每日目标；快捷开始（开始训练 / 燃脂 HIIT / 拉伸放松 / 动作库）；推荐训练卡片可横向滑动 |
| 数据与勋章 | 本周柱状图、本月训练次数 / 时长 / 消耗、近 12 周训练热力图、体重记录（用于消耗估算）、最近记录明细可展开可删除；10 枚成就勋章（初次打卡 / 连续 3·7·14 天 / 训练 10·30 次 / 累计 100·500 分钟 / 消耗 1000 千卡 / 单次 30 分钟） |
| 消耗估算 | 按训练类型 MET（热身 4.0 / 力量 5.0 / HIIT 8.0 / 拉伸 2.3）× 体重(kg) × 时长(h) 估算千卡，结果标为“估算”，仅供参考 |
| 户外跑 GPS | 运动页「户外跑」分段：跑步（7 MET）/ 健走（3.5 MET）两种模式，实时记录距离、用时、配速、估算千卡并画轨迹（Canvas 网格 + 起终点）；约 0.06 公里精度过滤，暂停不累计；结束后保存到训练记录（数据页显示距离/配速/千卡）；位置仅存本机、不上传，只在使用 App 时定位 |
| 权限与传感器 | 我的页「权限与传感器」卡片：定位 / 运动与健身（计步）/ 通知 三项逐项显示状态，点「去开启」调起系统授权弹窗；被系统记住拒绝时点「打开」进系统应用设置；训练完成或户外运动结束发系统通知，可开关 |
| 今日步数 | 读取手机计步传感器（Android 10+ 需“运动与健身”权限），按天保存当日基准，首页三环下方和户外跑页底部显示今日步数（打开 App 后累计） |
| 单实例 | `launchMode="singleInstance"`，不会多开 |
| 亮屏与震动 | 训练页自动 `FLAG_KEEP_SCREEN_ON`；开始 / 完成一组 / 结束震动提示 |

## 更新机制（数据补丁 + App 整包轻量更新 + 完整包兜底）

`static/version.json` 是唯一更新清单：

```json
{
  "app_version": "2.7.0",
  "version_code": 10,
  "data_version": 3,
  "apk_url": "https://github.com/zfdtyjx/fit-self-app/releases/download/v2.7.0/fit-self-v2.7.0.apk",
  "apk_name": "fit-self-v2.7.0.apk",
  "apk_sha256": "…",
  "apk_size": 123456,
  "patch_url": "https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/patches/patch_v3.json",
  "lite": {
    "enabled": true, "version": "2.7.0", "version_code": 10,
    "native_code": 10, "min_native_code": 10, "base_content": "2.7.0",
    "url": "https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/updates/fit-self-lite-v2.7.0.zip",
    "size": 365, "sha256": "…", "files": []
  },
  "changelog": "更新日志"
}
```

1. **动作库轻量更新（无需重装）**
   - **每次启动 App（登录）自动检查**，切回前台时每 30 分钟最多再查一次；手动点“检查更新”也会立即检查。
   - 多源自动回退：`raw.githubusercontent.com` → `cdn.jsdelivr.net` → `fastly.jsdelivr.net` → `gcore.jsdelivr.net`，单源超时 6–8 秒；补丁文件也走同一组源。
   - `data_version` 比本地高 → 从本机版本起**逐级**下载增量补丁 `patches/patch_v<n>.json`（每级约 17–19 KB，只含新增/修改的动作和计划）→ 合并进本机存储 → 更新本地数据版本，不重装、不丢记录（v2.6.0 修复：之前新装只合并最后一级补丁，会漏掉中间版本动作）。
   - **看得见的轻量更新**：合并完成后弹窗列出本次变化（动作库 vX → vY：新增/更新几个动作、新增几套计划、新增几个 AI 示范视频，只下载了约 xx KB），首页同时显示绿色横幅；设置页保留最近更新记录（`fss_update_log_v1`）。
   - 点“检查更新”立即有反应：按钮变“检查中…”，更新框实时显示正在连接第几个源 / 正在下载哪一级补丁，结束后用提示条明确说明：发现新版 / 本次轻量更新了什么 / 已是最新 / 失败原因。全部源失败显示“上次检查失败 + 具体原因”，不会误报“已是最新”。
2. **AI 示范视频更新（最轻量：只传视频文件，不重装 App、不发新版）**
   - 示范视频放仓库 `static/videos/<动作 id>.mp4`（H.264 High / yuv420p / 无音轨 / faststart / 1080×1920），封面 `static/videos/posters/<动作 id>.jpg`，在 `static/videos/index.json` 的 `videos` 里登记 `src / poster / dur / size / sha256 / chapters[{t,label,tip}]`（动作 id 与 `data/exercises.json` 一致）。
   - App 每次启动和每次检查更新时读取 `static/videos/index.json`（同样 raw → jsDelivr 多源回退），与内置 `data/demos.json`、本机缓存索引合并；**发现新增视频会算作一次轻量更新，弹出“已自动完成轻量更新”并列出新增的动作名**，首页也显示横幅；旧版 App 不用升级。
   - 首次打开某动作详情时按需下载视频（约 1.7 MB/条，存 IndexedDB `demo:<动作 id>`），之后离线直接播。
3. **App 整包轻量更新（v2.7.0 起；页面 / 逻辑 / 版本升级不再每次下完整 APK）**
   - **直达最新版**：客户端只读线上最新 `version.json`，只下载 `lite.url` 指向的「最新版累计轻量包」；哪怕手机停在 2.7.0 而线上已经 2.8.5，也只下一次 `fit-self-lite-v2.8.5.zip`，绝不逐级下载中间版本的包。
   - **累计轻量包怎么来**：CI 构建前运行 `scripts/gen_lite.py`。原生壳源码（`app/src/**`、`app/res/**`、去掉版本号的 `AndroidManifest.xml`）没变时，包内是「相对最近原生基线所有新增/修改的 `app/assets/www` 文件」；产物写 `static/updates/fit-self-lite-v<ver>.zip`，并把 `lite` 清单写进 `static/version.json`。只保留当前版 + 上一版轻量 zip。
   - **严格校验（任一不满足就回退完整包）**：`lite.version` 必须等于 `app_version`；客户端原生壳基线 `nativeBaseline` 必须等于 `lite.native_code` 且 ≥ `min_native_code`；当前内容版本 ≥ `lite.base_content`；原生下载后校验包大小、整包 SHA-256，解压后再按 `lite_manifest.json` 校验每个文件的路径/大小/SHA-256；全部通过才原子切换 `filesDir/hot/active.json` 并重启加载。
   - **改了原生壳**：`gen_lite.py` 检测到原生源码哈希变化 → 要求 `MainActivity.java` 的 `LITE_NATIVE_BASELINE` 等于 `version_code`（否则构建失败），把当前版本立为新基线；该版本用户需装一次完整 APK，之后该基线下的更新继续走轻量包。
   - **界面反馈**：启动自动弹窗显示「发现新版本 vX（轻量更新约 xx KB，不用下载 x MB 安装包）」；下载中显示百分比 → 已校验正在解压 → 已应用正在重启；失败显示真实原因，可「重试」或「下载完整包」。设置页和更新记录标注「vX（轻量更新，安装包 vY）」。`nativeVersion` / `nativeCode` 始终来自原生壳，`appVersion` 为已应用的轻量内容版本。
   - **完整包兜底**：旧版本 App（如 v2.6.0 及以前，原生壳没有轻量加载通道）、原生壳基线不匹配、轻量包缺失/校验失败时，仍走原流程下载 GitHub Release 最新 APK → 计算 SHA-256 与 `version.json` 比对 → 调起系统安装器。
   - 签名密钥固定（`app/keystore/fitself.jks`，仓库内以 `fitself.jks.b64` 备份），后续版本可直接覆盖安装。

## 目录结构

```
fit-self-app/
├── app/
│   ├── AndroidManifest.xml
│   ├── res/                         # 图标、主题、字符串
│   ├── src/com/zd/fitself/MainActivity.java   # 原生壳：资源拦截（优先热更目录）、轻量包下载解压校验、APK 下载校验安装
│   ├── keystore/fitself.jks.b64     # 自用签名密钥（base64）
│   └── assets/www/                  # 全部界面（离线）
│       ├── index.html  style.css  app.js  rhythm.js
│       ├── img/ex/                  # 214 张动作示意图（free-exercise-db 原图压缩，420px 宽 JPEG）
│       ├── img/plans/               # 8 张训练计划封面（760×475 JPEG）
│       └── data/exercises.json  data/plans.json  data/demos.json   # 内置示范视频索引（与 static/videos/index.json 同内容）
├── scripts/
│   ├── build_apk.sh                 # 不依赖 Gradle/Flutter，直接用 aapt2/javac/d8/apksigner 构建
│   ├── make_icons.py                # 生成启动图标（Pillow）
│   ├── fetch_images.py              # 下载并压缩 107 个开源动作 ×2 示意图 → assets/www/img/ex
│   ├── fetch_covers.py              # 下载、裁切 8 张计划封面 → assets/www/img/plans
│   ├── crawl_open.py                # 开源动作库抓取、清洗、翻译、补节奏 → exercises.json
│   ├── crawl_douyin_meta.py         # 抖音动作元信息校验/维护（douyin_links.json）
│   ├── douyin_links.json            # 抖音教学视频标题 + 链接（无视频文件）
│   ├── extra_v2.py                  # 数据补丁 v2 的 20 个新增动作
│   ├── extra_v3.py                  # 数据补丁 v3 动作基线（沿用 20 个，v3 新增在计划）
│   ├── extra_plans_v3.py            # 数据补丁 v3 新增的 2 套训练计划
│   ├── gen_patch.py                 # 新旧库对比，生成增量补丁并更新 version.json
│   └── gen_lite.py                  # v2.7.0 生成 App 整包累计轻量包 + lite 清单（按原生壳基线判定）
├── static/
│   ├── version.json                 # 更新清单（含 lite 字段）
│   ├── patches/patch_v3.json        # 数据增量补丁（由 Actions 生成并提交）
│   ├── updates/                     # v2.7.0 App 整包轻量更新（由 gen_lite.py 生成并提交）
│   │   ├── base_manifest.json       # 原生壳基线指纹 + 基线 www 文件哈希
│   │   └── fit-self-lite-v2.7.0.zip # 最新版累计轻量包（只留当前版 + 上一版）
│   └── videos/                      # v2.5.0 AI 真人示范视频（不进 APK，按需下载）
│       ├── index.json               # 示范视频索引（动作 id → 文件 / 封面 / 分解章节时间点）
│       ├── Bodyweight_Squat.mp4     # 徒手深蹲 1080×1920 8 秒（seedance_2.0_fast 720p 生成 → 超分）
│       └── posters/Bodyweight_Squat.jpg
├── tests/smoke_test.py              # headless Chromium 冒烟测试
├── tests/ai_update_test.py          # 多源回退/失败提示 + AI 示范/讲解自动化测试
├── tests/permission_outdoor_test.py # v2.3 权限卡/步数/通知/户外跑 GPS 轨迹自动化测试
├── tests/tempo_test.py              # v2.3.1 训练节奏（慢/标准/快）与跟拍计数速度自动化测试
├── tests/cadence_test.py            # v2.4.0 步频自动配乐（户外跑步频驱动 BPM / 本地音乐变速 / 设置开关）自动化测试
├── tests/video_demo_test.py         # v2.5.0 AI 真人示范视频（加载/镜像回退/IndexedDB 缓存/离线回放/章节/慢放/兜底/播放器/窄屏）自动化测试
├── tests/update_notify_test.py      # v2.6.0 启动自动弹窗提醒新版+更新内容 / 检查更新即时反馈 / 轻量更新跨级补丁与弹窗记录 自动化测试
├── tests/ai_follow_test.py          # v2.6.0 AI 跟练（首页入口/选课/计划与动作详情按钮/示范舞台/要领轮播+语音插播/强制跟拍计数/休息预告/总结/窄屏）自动化测试
├── tests/app_lite_update_test.py    # v2.7.0 App 整包轻量更新（轻量包识别/只下 KB 增量/进度/自动重启/失败重试与完整包回退/已更新版本显示/直达最新/窄屏）自动化测试
└── .github/workflows/release.yml    # 推送 main → 生成数据与轻量包 → 构建签名 APK → 发布 Release → 回写校验信息
```

## 维护流程

**只更新动作库 / 计划（高频，不重新打包 App）**
1. 新增 `scripts/extra_v4.py`（动作）和/或 `scripts/extra_plans_v4.py`（计划）
2. 把 `static/version.json` 的 `data_version` 改成 `4`
3. 推送 main → Actions 重新生成 `static/patches/patch_v4.json` 并提交 → 手机端下次启动自动合并

**更新 App（v2.7.0 起分两种情况）**
1. **只改网页资源 / 功能逻辑（`app/assets/www/*`，不动原生壳）**：把 `static/version.json` 的 `app_version` 加一、`version_code` 加一、更新 `changelog` → 推送 main → Actions 运行 `scripts/gen_lite.py` 生成**相对原生基线的累计轻量包**并随 Release 一起提交 `static/updates` 与 `version.json` → 手机上不管落后多少版，下次打开 App 自动发现并只下载最新这一份轻量包，应用后重启即可（也仍会构建并存档同版完整 APK 作为兜底）。
2. **改了安卓原生壳（`MainActivity.java` / `AndroidManifest.xml` / `res` 等）**：把 `MainActivity.java` 的 `LITE_NATIVE_BASELINE` 改成新的 `version_code`（`gen_lite.py` 会校验，不一致会构建失败），并把 `version_code` 递增 → 推送 main → Actions 重新生成完整 APK 和新基线；老原生壳用户本次回退下载最新完整 APK，装好这一版后后续网页更新继续走轻量包。
3. 注意：`gen_lite.py` 在 CI 中紧跟 `crawl_open.py` / `gen_patch.py` 之后运行，保证基线清单与真正打进 APK 的资源一致；本地改完网页资源可先跑 `python3 scripts/gen_lite.py` 自检包大小和文件列表。

**本地构建 / 自检**
```bash
python3 scripts/make_icons.py
python3 scripts/crawl_open.py
python3 scripts/fetch_images.py     # 图片已内置时自动跳过
python3 scripts/fetch_covers.py
./scripts/build_apk.sh              # 输出 dist/fit-self-v<version>.apk
python3 tests/smoke_test.py         # 需要 playwright + chromium
python3 tests/ai_update_test.py     # 热更新回退/失败提示 + AI 示范/讲解
python3 tests/permission_outdoor_test.py  # 权限/步数/通知/户外跑
python3 tests/tempo_test.py          # 训练节奏与跟拍计数速度
python3 tests/cadence_test.py        # 步频自动配乐
python3 tests/video_demo_test.py     # v2.5.0 AI 真人示范视频
python3 tests/update_notify_test.py  # v2.6.0 更新提醒弹窗 + 数据轻量更新
python3 tests/ai_follow_test.py     # v2.6.0 AI 跟练
python3 tests/app_lite_update_test.py  # v2.7.0 App 整包轻量更新
```

**新增一个 AI 示范视频**
1. 生成竖屏视频（9:16、约 8 秒、写实/干净背景、无文字无水印），`ffmpeg` 转成 1080×1920 H.264：`-an -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -profile:v high -level 4.1 -r 24 -g 48 -movflags +faststart`（约 1.5–2 MB）
2. 放到 `static/videos/<动作 id>.mp4`，抽 0.5s 帧存 `static/videos/posters/<动作 id>.jpg`
3. 在 `static/videos/index.json` 的 `videos` 登记（`src / poster / dur / size / sha256 / chapters`），推到 main 即可；App 端下次检查更新自动出现

## 数据来源与边界

- 动作文字、肌群、示意图：开源项目 [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db)（Unlicense），214 张示意图压缩后打包在 App 内（`img/ex/`），缺失时自动回退 GitHub 原图再回退首字占位。
- 训练计划封面：8 张 AI 生成的写实健身照片（无水印、画面无文字/品牌），打包在 `img/plans/`。
- 抖音：只用检索到的标题与原视频分享链接（`scripts/douyin_links.json`），**不下载、不转存视频**，点击跳转抖音原链接。
- 所有训练记录、设置、自建计划、本地音乐只存在手机本机；不上传任何服务器。
- 音乐与节拍全部由 WebAudio 实时合成，不含任何版权音频素材（本地音乐变速用的是系统 WebView 的保调变速，只改播放倍速 0.85–1.15，不修改文件）。
- AI 真人示范视频（v2.5.0）：用豆包视频生成模型 `seedance_2.0_fast`（720p、9:16、8 秒）生成，经本地 lanczos 超分到 1080×1920、H.264 CRF25 转码、去音轨（约 1.7 MB/条），画面无水印无文字；分解步骤字幕由 App 按 `chapters` 时间点叠加。托管在 GitHub 仓库 `static/videos/`，App 按需下载并缓存在本机。
- AI 教练「小健」为内置矢量人物动画，在还没有真人视频的动作或视频加载失败时兜底；AI 要领语音由手机系统中文 TTS 实时朗读；离线可用。
