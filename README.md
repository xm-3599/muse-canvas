# Muse Canvas · 分镜工作台

把短片拆成镜头，在画布里选中首帧、构图参考或目标尾帧，用一句话让 GPT 改图、改提示词。把选好的版本和参考图一起送入 Muse，再把生成视频的真实尾帧交给下一镜。

![分镜画布、镜头检查器和时间线](docs/images/01-workspace.webp)

## 在自己的电脑上启动

下载并解压项目，安装 Python 3.9 或更高版本，在含 `serve.py` 的目录启动。工作台使用 Python 标准库，不需要安装 pip 包、Node 或数据库。浏览器打开 [本机工作台](http://127.0.0.1:8765/)。

| 系统 | 启动方法 |
| --- | --- |
| Windows | 双击 `Start-MuseCanvas.cmd`，或运行 `py -3 serve.py` |
| macOS | 运行 `sh Start-MuseCanvas.command`，或运行 `python3 serve.py` |
| Linux | 运行 `python3 serve.py` |

只想先试画布，可以直接打开 `index.html`。GPT 直连和 Muse 扩展使用本机服务。完整的插件流程需要桌面 Chrome 或 Edge、已登录且可生成视频的 Muse 账号。GPT 直连另需具有相应模型权限和额度的 OpenAI API 项目。安装及故障排查见[中文使用说明](使用说明.md)。

## 从一次改帧开始

1. 在《沙海回声》示例里选中第二镜「循迹而行」。点左侧「助手」，选择「构图参考」「图片与提示词」。
2. 输入「把远处沙丘换成傍晚的绿洲，保留旅人的位置、斗篷颜色和行走方向」，点「生成修改草稿」。对照原图，按需改写文字，再点「采用到此镜」。
3. 点击「发送到 Muse」。可以填入草稿，也可以让连接器核对正文和附件后直接提交。完成后从 Muse 面板选择视频回传，或在画布中导入文件。
4. 给下一镜选「继承上镜」，再用「对照画面」看切点。换电脑前，从项目菜单导出含视频的备份。

![编辑目标、原图和修改要求](docs/images/03-keyframe-editor.webp)

![修改前后和可编辑的提示词。图中为本地演示草稿](docs/images/07-review-draft.webp)

![发送前核对指令和需要传递的图片](docs/images/04-muse-handoff.webp)

## 数据与开发

项目保存在当前浏览器。助手通过本机 Python 服务调用 OpenAI，扩展通过已登录的浏览器把当前镜头送到 Muse。源码不含账号或 API 密钥。平台与 Muse、OpenAI 独立开发。跨机迁移、数据位置、三种关键帧的关系及全部七张界面图见[使用说明](使用说明.md)。

| 入口 | 职责 |
| --- | --- |
| `index.html`、`studio.js`、`model.js` | 分镜编辑、镜头状态、浏览器持久化 |
| `workflow.js`、`bridge.js` | 任务包、备份、预览、插件回传 |
| `assistant.js`、`assistant_service.py`、`serve.py` | 编辑目标、草稿预览、本机 OpenAI 请求 |
| `connector/` | Chrome / Edge 的 Manifest V3 扩展 |
| `tests/` | 助手接口、关键帧与扩展回归测试 |

在仓库根目录运行下列测试。JavaScript 测试推荐 Node 22 或更高。最后一项另需支持加载本地扩展的桌面 Chromium 或 Edge，可用 `CHROMIUM_PATH` 指定浏览器程序。测试使用隔离配置和本地对话页，运行时无需 OpenAI 或 Muse 额度。

```sh
python -m unittest discover -s tests
node tests/keyframes.cjs
node tests/connector-browser.cjs
```

源码、内置沙丘示例及本项目界面截图采用 [MIT 许可证](LICENSE)。沙丘及旅人示例由程序绘制。外部服务和用户自行导入的素材适用各自条款。
