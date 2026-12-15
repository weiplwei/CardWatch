# CardWatch · 卡牌提醒

在电脑上用 Chrome 检查卡牌新帖、补货和预售，通过 Telegram 发到本人私聊或一个群组，也可同时发送。扩展界面为简体中文。无需配置服务器。

**[下载 v1.2.1 试用包](https://github.com/weiplwei/CardWatch/releases/download/v1.2.1/CardWatch-v1.2.1.zip)** · [安装与升级](安装与使用.md) · [反馈问题](https://github.com/weiplwei/CardWatch/issues/new/choose)

## 已安装旧版

v1.2.1 修复了 RipSociety 等主页的数字 ID 作者链接解析错误，并将脚本异常、访问权限与页面跳转分开提示。

暂停监控，解压新版，将新 `CardWatch` 目录里的 6 个文件覆盖到原来加载的目录，保持原路径。进入 `chrome://extensions/` 点击 CardWatch 的重新加载按钮，然后重新打开面板并启动。请勿先卸载，卸载会清除本机配对和记录。

## 和朋友一起接收提醒

先完成本人私聊配对，把同一个机器人添加到群组。点面板的「绑定 Telegram 群组」，用已配对账号在群里发送面板生成的整行命令。点「查找群组」，核对群名再确认。默认只向群组发送后续新帖、补货和预售提醒，勾选「同时发给我」可保留一份私聊。验证与读取异常仅通知本人。群成员无需安装扩展，也不需要 Token。

## 添加监控

在「监控列表」点「＋ 添加监控」，粘贴 Facebook 主页、Walmart.ca 商品详情页或下方 P-Bandai 筛选页的 HTTPS 链接。也可以直接点「一键填入 P-Bandai 海贼王卡牌列表」。点击「加入列表」，检查勾选后点「应用设置并重新检查」或「启动监控」。首次启用 P-Bandai 时请允许 Chrome 访问该站点。可移除自定义目标，预设目标可以取消勾选。

## 第一次使用

1. 下载并解压上面的 ZIP。打开 Chrome 120 或更高版本，在地址栏输入 `chrome://extensions/`。
2. 开启「开发者模式」，点击「加载已解压的扩展程序」，选择里面有 `manifest.json` 的 **CardWatch** 文件夹。加载后请保留该目录。
3. 在 Telegram 打开 [@BotFather](https://t.me/BotFather)，发送 `/newbot` 创建专用机器人。每个人都用自己的机器人。Token 只填到本机扩展面板。
4. 在面板生成配对码，私聊自己新建的机器人，点「开始」后发送配对码。回到面板确认配对，检查手机是否收到测试消息。
5. 确认网站许可后勾选目标并启动。等首轮读取结束，核对各项状态。面板可以关闭，请保持电脑唤醒、联网，Chrome 和监控标签页留在后台。

## 试用范围

| 目标 | 什么时候收到通知 |
| --- | --- |
| [Poke TCG Alerts](https://www.facebook.com/Poketcgalerts) 和 [RipSociety](https://www.facebook.com/profile.php?id=61594057028722) | 首次只记录已有帖子，之后发送新帖链接。没有永久链接时按可识别的作者和正文去重，提醒附主页链接。不限关键词，不追踪评论。 |
| [One Piece Illustration Box Vol. 9](https://www.walmart.ca/en/ip/seort/5FLX7OXLF5G0) 和 [Vol. 10](https://www.walmart.ca/en/ip/seort/160ANQXN7ZV7) | 英文商品页的主报价为 Walmart 自营且可加入购物车时提醒。过滤第三方卖家。首次发现有货也会提醒。 |
| [P-Bandai US 海贼王卡牌](https://p-bandai.com/us/series/onepiece-series?_f_shops=05-0004&_f_series=03-002) | 可选添加。仅在当前结果页的 ONE PIECE CARD GAME 商品上出现独立的 PRE-ORDER 标签时，按商品 ID 提醒。排除推荐位、已结束预售和可识别的纯配件。 |

默认预设两个主页和两款 Walmart 商品。默认每 5 分钟检查一次。前台查看监控页时只读取已加载内容，切走后下一次调度再刷新。首次读取 P-Bandai 若有符合条件的商品也会提示。不会自动翻页或下单。短时补货、隐藏报价、主页排序、页面改版、登录限制和浏览器休眠都可能导致漏报。按正文识别时，编辑、截断或相同正文也可能引起误报或漏报。出现身份验证时，该项会暂停，需在电脑上处理。

**试用状态**　离线模拟测试已覆盖配对、筛选、去重和重试。真实推送和长期运行仍需试用验证。请先用「发送测试消息」验证手机通知，再检查每项的「上次检查」。遇到问题欢迎提交反馈。

## 数据与权限

- `storage` 保存配对、设置、历史和待发提醒。`alarms` 安排检查，`scripting` 在扩展管理的目标标签页读取页面。
- 基础网站权限限于 `www.facebook.com`、`www.walmart.ca` 和 `api.telegram.org`。启用海贼王卡牌预售时才申请 `p-bandai.com` 可选权限。Telegram 接收配对请求、提醒和相关链接。没有项目自建的数据收集服务。
- Token 存在当前 Chrome 用户的扩展本机存储中，未额外加密。请勿分享 Token、配对码、聊天编号、浏览器用户目录或含个人信息的截图。
- 请先阅读 [Meta 的自动采集说明](https://about.fb.com/news/2021/04/how-we-combat-scraping/) 和 [Walmart Canada 使用条款](https://www.walmart.ca/en/help/article/terms-of-use/e4f09ed615244a33b8493381499a07e1)，仅启用已获许可的目标。开源许可仅涵盖项目代码与文档。

## 开发与测试

直接加载仓库里的 `CardWatch/` 即可运行，无需构建。页面识别与事件判定在 `core.js`，调度和 Telegram 配对在 `worker.js`，面板逻辑在 `panel.js`。

使用 Node.js 24 在仓库根目录运行以下命令。测试使用模拟页面和模拟 Telegram 响应，不需要账号或真实 Token。

```sh
npm ci --ignore-scripts
npm test
```

[MIT License](LICENSE)
