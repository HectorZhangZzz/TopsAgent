# TopsFuture 官方插件（EA6530）

Tops Agent 的「插件」页接受 TopsFuture 发行的单文件插件，扩展名为 `.topsagent`，最大 4 MiB。文件内容为自包含的 ES Module。版本、显示名、文件长度和 SHA-256 均取自设备发行清单。生产清单目前为空。设备核对整个文件后，将通过验证的内容挂载为 Cordis 子插件并原子写入持久目录。不会安装 npm 依赖、运行安装脚本、访问包仓库或采纳浏览器提交的路径。

## 发行与运行

1. 发行维护人员从 TopsFuture 官方渠道取得面向 EA6530 的 `.topsagent` 文件，在目标版本上完成适配验证。客户端发布者自称或仅包名匹配不能用作授权依据。
2. 随板端软件发行更新本包的 `official-releases.json`。每项包含 `id`、`label`、`version`、`bytes`、`sha256`。每个 ID 同时允许一个版本。替换文件后重启服务加载新清单。HTTP 没有登记或修改清单的接口。
3. 用户在插件页上传相同文件。安装成功后立即生效，复传同版本幂等。模块可以导出 Cordis 插件的 `apply` 和 `inject`，也可以提供默认导出。模块在同一宿主进程中运行，须使用宿主服务或 Node 内置模块，第三方依赖应提前打包进该文件。
4. 已安装文件保存在 `/var/lib/tops-agent/official-plugins/<sha256>.topsagent`。重启后重新校验并加载与当前清单匹配的文件。旧版已安装的 `<sha256>.mjs` 在首次成功校验和加载后自动迁移为新扩展名。撤销或替换摘要后重启会停用旧版本，随后可以上传新版本。校验或挂载失败的文件不计入已安装。

普通用户和测试网络设备使用同一份清单。HTTP 请求继续经过原生 Host、Origin 和 owner 校验。启用开发板既有的局域网免登录模式时，局域网使用者可安装已登记文件。管理员可维护发布清单与设备软件。

## 部署及验证

- 合并 `overlay.yml.in`，用当前 release 绝对路径替换 `RELEASE`。独立包入口为 `plugins/lib/index.js` 与 `plugins/settings/lib/index.js`。
- 对新运行树的 CLI 副本执行 `python3 disable-cli.py /path/to/node_modules/@deepseek-ai/dsh/lib/bin.js`，关闭原始包管理子命令。
- `settings/lib/client.js` 由 `python3 build-settings.py /path/to/pinned/node_modules` 生成。终端执行器可用时，设置页显示「终端」表单。源包 MIT 许可随适配器提供。
- 运行 `DSH_NODE_MODULES=/path/to/pinned/node_modules node --test tests/plugins.test.mjs`。正向用例使用临时目录与独立测试模块，生产清单中不含测试工件。
- 列出已安装项用 GET `/api/tops.plugins`。上传用 POST `/api/tops.plugins.install`，正文为原始文件字节，类型为 `application/octet-stream`。在请求头 `X-Tops-Plugin-Filename` 中传入经 `encodeURIComponent` 编码的文件名。缺少文件名、扩展名错误或 MIME 类型错误返回 415。扩展名有效但未获发行清单授权返回 403。
