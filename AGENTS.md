# TopsAgent 部署与维护

面向 EA6530 EM20-DK Linux riscv64，固定基础版本 DeepSeek Harness 0.2.2-rc.1。

- 先阅读 DEPLOY_WITH_AGENT.md，并参考 https://docs.topsfuture.com/docs/1.7.0/em20dk_intro 。
- 检查目标系统、已有安装和网络。使用用户提供的 SSH 连接方式，保留现有配置和会话。
- 依据 deployment 部署当前版本，构建器中的固定路径与摘要在升级时重新复核。
- 发行目录为 /opt/tops-agent/releases/20261124-core，原生包为 /opt/em20-dsh/local。
- 凭证保存在目标设备，Git 和诊断输出排除真实密码、密钥、TLS 私钥和客户会话内容。
- 使用暂存目录与可恢复备份，正在执行的用户任务结束后再重启服务。
- 验证模型配置、文件操作、终端、性能看板和官方插件。真实模型任务按用户授权的验收范围执行。
- 交付实际访问地址、通过的检查、待验证项目和回滚位置。
