# 墨页 Moye

> 吾苦 Typora 收费久矣，遂请 GPT 一同动手，写了个自己愿意天天用的 Markdown 编辑器，取名「墨页」。

墨页是一款轻量的中文 Markdown 编辑器。写作时，光标所在行显示 Markdown 标记，移开后就能看到排版。文稿和草稿保存在本机，日常写作无需联网。

**[下载 Windows 安装包](https://github.com/Myao551/Moye/releases/latest/download/Moye-Setup-x64.msi)** · [免安装版](https://github.com/Myao551/Moye/releases/latest/download/Moye.exe) · [查看所有版本](https://github.com/Myao551/Moye/releases)

![墨页即时渲染界面，左侧是文稿与大纲，右侧是图文混排的《山野手记》](docs/editor.png)

## 下载与安装

适用于 **Windows 10/11 x64**。程序使用系统的 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。无需安装 Node.js 或配置开发环境。

| 文件 | 使用方法 |
| --- | --- |
| [Moye-Setup-x64.msi](https://github.com/Myao551/Moye/releases/latest/download/Moye-Setup-x64.msi) | 双击安装，完成后从开始菜单打开「墨页 Moye」。仅为当前用户安装。 |
| [Moye.exe](https://github.com/Myao551/Moye/releases/latest/download/Moye.exe) | 下载到任意文件夹，双击运行。 |
| [SHA256SUMS.txt](https://github.com/Myao551/Moye/releases/latest/download/SHA256SUMS.txt) | 两个发布文件的 SHA-256 校验值。 |

当前版本未使用代码签名证书。Windows 可能提示发布者未知，请从上面的 GitHub Releases 页面下载。可以在下载目录打开 PowerShell，运行 `Get-FileHash .\Moye-Setup-x64.msi` 核对校验值。

安装版和免安装版共用 `%LOCALAPPDATA%\Moye` 下的本地数据。可在 Windows「设置 → 应用」中卸载安装版。卸载会保留文稿草稿和偏好设置。

## 开始写作

首次打开会看到《山野手记》等四份可编辑的示例。点击正文即可编辑，可以直接勾选任务，点击表格或公式编辑原文。右上角可切换即时渲染、源码和阅读模式。

- 按 **Ctrl + N** 新建，点侧栏文件名旁的更多按钮可重命名、复制或移除草稿。
- 按 **Ctrl + O** 打开已有文稿，也可以将文件拖到程序图标上，或从命令行执行 `.\release\Moye.exe "D:\notes\日记.md"`。
- 按 **Ctrl + S** 写入磁盘。新文稿第一次保存会提示选择路径。通过窗口内拖放导入的是副本，第一次保存仍需选择路径。
- 在右上角更多菜单中导出 HTML，或打开打印窗口并选择保存为 PDF。

<details>
<summary>查看深色模式、代码高亮和公式</summary>

![深色模式下的 Markdown 指南与 Python 代码块](docs/dark.png)

</details>

## 保存与恢复

墨页在停止输入约 240 毫秒后将草稿写入本机 IndexedDB，关闭桌面窗口前会等待写入完成。桌面版的草稿保存在 `%LOCALAPPDATA%\Moye\profile` 中。不同浏览器、端口与桌面版的草稿相互独立。清除应用数据会移除草稿，请将重要文稿另存为文件。

**已保存** 和 **草稿已保存** 表示已保存本机草稿。**已保存到文件** 表示上次写入或打开磁盘文件后尚未编辑。桌面版写回已有文件前会核对内容摘要，发现原文件已改动或被移除会停止写入。可另存为新文件，或重新打开磁盘版本并保留草稿副本。

侧栏重命名只更改草稿名称，并解除与原文件的关联。移除文稿不会删除对应的磁盘文件。

## 快捷键

| 操作 | Windows 快捷键 |
| --- | --- |
| 新建、打开 | Ctrl + N、Ctrl + O |
| 保存、另存为 | Ctrl + S、Ctrl + Shift + S |
| 搜索文稿、文内查找与替换 | Ctrl + K、Ctrl + F |
| 粗体、斜体、删除线 | Ctrl + B、Ctrl + I、Ctrl + Shift + X |
| 行内代码、链接 | Ctrl + E、Ctrl + L |
| 正文、一级至六级标题 | Ctrl + 0、Ctrl + 1 至 6 |
| 撤销、重做 | Ctrl + Z、Ctrl + Y |
| 切换源码、阅读 | Ctrl + /、Ctrl + Shift + R |
| 收起或展开侧栏 | Ctrl + `\` |
| 专注模式、退出 | F8、Esc |
| 偏好设置 | Ctrl + , |
| 打印 | Ctrl + P |

浏览器可能优先处理系统快捷键，可使用界面按钮完成相同操作。

## 格式与边界

- 支持 UTF-8 编码的 `.md`、`.markdown`、`.mdown` 和 `.txt`，打开上限 20 MB。保留 UTF-8 BOM 以及常规 LF 或 CRLF 换行。混合换行会统一。
- 支持标题、列表、任务、引用、链接、图片、分隔线、表格、代码块和 KaTeX 公式。代码块在编辑视图支持 JavaScript、TypeScript 和 Python 的基础高亮。公式可以写成 `$E=mc^2$` 或用一对 `$$` 包围。
- 可粘贴、拖放或选择 4 MB 以内的 PNG、JPEG、WebP、GIF、AVIF 图片，以 data URL 嵌入原文。内嵌图片会增加文件大小。桌面版经打开对话框或命令行载入的文件支持同目录及其子目录内的相对图片路径，禁止访问上级目录。网络图片会向对应站点请求资源。
- 导出 HTML 时嵌入可读取的本地图片，用 MathML 保留公式，网络图片保留链接。原始 HTML 按文本显示。表格通过 Markdown 源码编辑，当前没有 Mermaid、插件系统或云同步。
- 示例配图 [morning.jpg](public/morning.jpg) 使用内置 image_gen 生成。[完整提示词](scripts/image-prompt.md) 随源码保存。将《山野手记》保存为 Markdown 时会嵌入示例图片。

## 本地开发

使用 Node.js 22.12+ 或 24 和 npm。首次安装依赖与下载 WebView2 SDK 需要网络。

```powershell
npm ci
npm run dev
```

按终端输出的地址打开页面，默认是 `http://127.0.0.1:5173/`。构建和测试命令如下。

```powershell
npm test
npm run build
npm run desktop
npm run test:desktop
npm run release
```

- `npm test` 覆盖模式切换、原文和光标保留、大纲、格式切换、编码、转义等核心行为。
- `npm run build` 检查 TypeScript 并生成 `dist/`，需要通过 HTTP 服务访问网页。
- `npm run desktop` 调用 Windows 自带的 .NET Framework 编译器和 PowerShell，校验 WebView2 SDK 的 SHA-256，打包单文件 `release/Moye.exe`。WebView2 的浏览器运行时由系统提供。
- `npm run test:desktop` 用单独的测试目录与 WebView2 配置验证中文路径、BOM、CRLF、图片、文件写回、冲突保护、三种视图和草稿恢复。测试创建的临时数据位于 `.cache/test-*`。
- `npm run release` 重新构建 Windows 程序，通过 WiX 生成当前用户安装包，并在 `release/` 写入两个发布文件的 SHA-256 校验值。

前端入口位于 `src/main.ts`。`src/live.ts` 负责 CodeMirror 6 的排版装饰，`src/format.ts` 处理编辑命令，`src/render.ts` 使用 markdown-it 和 KaTeX 生成阅读视图与导出内容。Windows 窗口与文件操作分别位于 `desktop/Program.cs` 和 `desktop/Files.cs`。图标来自 Tabler Icons，第三方许可随 Windows 程序打包。
