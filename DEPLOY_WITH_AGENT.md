# 使用 Agent 部署

将首页中的部署指令交给具备终端和 SSH 能力的 Agent，提供目标开发板连接方式。首次使用开发板时，参考 [EM20-DK 官方文档](https://docs.topsfuture.com/docs/1.7.0/em20dk_intro) 准备系统和网络。

当前验证组合为 EA6530 EM20-DK、Linux riscv64、Node.js 24.21.0 和 CPython 3.12。目录 deployment 保存当前版本需要的依赖和适配文件。

1. 核对板型、系统版本、网络、磁盘和已有安装。已有用户配置与会话保存在原设备，部署前记录当前服务与回滚位置。
2. 使用 deployment/install-runtime.sh 准备固定 Node.js，设置 DSH_SKIP_NPM=1 可只准备运行时。将 deployment/local-addons 复制到 /opt/em20-dsh/local。
3. 在 /opt/tops-agent/releases/20261124-core 建立发行目录，将 deployment/app 的 package.json 与 package-lock.json 复制到其 app 目录，并将发行目录的 local 链接到 /opt/em20-dsh/local。在固定 Node.js 环境下运行 npm ci --ignore-scripts。
4. 将 deployment/runtime-overrides 覆盖到 app/node_modules，按 deployment/runtime-layout.json 的 retiredPackages 移除停用包，并复核其中的符号链接与文件摘要。所有路径相对于该运行目录。
5. 将 customization/tops-agent-core 复制到发行目录 src，将其 plugins、qa、sandbox 分别复制到发行目录的同名目录。将 customization/tops-agent 复制到发行目录 tops-agent，deployment/test-access 复制到发行目录 test-access，deployment/profiles 的配置复制到发行目录根目录。用 core 的 launcher.py 安装发行目录 bin/tops-agent。
6. deployment/system 保存当前服务与包装器模板。核对其中的绝对路径和实际网络地址。原开发板使用热点 192.168.11.1、有线转发 192.168.111.105，迁移时同步调整可信 Host、测试访问适配、终端监听与 iframe 地址。
7. 将 deployment/terminal-runtime 安装到 /usr/local/lib/tops-terminal。在目标设备侧生成终端证书和 /etc/tops-terminal/terminal.key，将公有证书写入终端目录 terminal.crt，并用目标设备的 SSH 主机公钥生成 known_hosts。证书 SAN 应包含实际访问地址，客户端信任相应 CA。终端使用目标系统当前账号与密码。
8. 启用工作区沙箱时，在发行目录 sandbox 中运行 install.sh，验证 Bubblewrap 版本及命名空间支持，再运行 verify.py。当前隔离允许宿主读取与网络访问。
9. 启动服务后运行 qa/production.py 和插件临时目录测试，再在浏览器验证文件操作、终端、插件格式和每秒性能刷新。真实模型任务按用户授权范围使用本地配置的 API 凭证执行。

Agent 最后应交付实际访问地址、检查结果、待验证项和回滚位置。当前固件组合有实机运行验证，首次新板完整部署仍需目标环境验收。
