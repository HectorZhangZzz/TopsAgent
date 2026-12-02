<p align="center"><img src="customization/tops-agent/assets/icon-192.png" width="72" alt="TopsAgent"></p>
<h1 align="center">TopsAgent</h1>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>
<p align="center">A foundational harness maintained by TopsFuture for the EA6530 platform, based on DeepSeek Harness 0.2.2-rc.1.</p>
<p align="center"><a href="#getting-started">Getting started</a> · <a href="#current-features">Features</a> · <a href="#intended-use">Intended use</a> · <a href="https://docs.topsfuture.com/docs/1.7.0/em20dk_intro">Board documentation</a></p>

Work with code, files, and tasks in your browser. Use the right sidebar to access a system terminal and hardware metrics, then extend the harness with your own EA6530 applications.

![Workspace running on the development board](docs/images/workspace.png)

## Current features

| Capability | Current status |
| --- | --- |
| Conversations and tasks | Standard mode with configurable model services for code, files, and commands |
| Workspace | Browse and edit files, and run tasks within the session workspace |
| Scheduling and reminders | Standard mode retains scheduling capabilities |
| System terminal | Embedded in the right sidebar, with regular system accounts or root authenticated using the account's current password |
| Performance monitor | Updates CPU, memory, NPU, media, network, and storage metrics every second, with a 60-second history |
| Themes and mobile | A white theme with blue brand accents and a graphite dark theme, with layouts for narrow mobile screens |
| Official plugins | Upload .topsagent files and verify them against the device's release catalog; the official catalog is currently empty |
| Workspace sandbox | Bubblewrap verified on the board; new sessions default to workspace-write, with broader permissions handled through the approval flow |

<table><tr><td width="65%"><img src="docs/images/performance.png" alt="Performance monitor with one-second updates"></td><td width="35%"><img src="docs/images/mobile.png" alt="Performance monitor on a mobile screen"></td></tr><tr><td>Desktop performance monitor</td><td>Mobile layout</td></tr></table>

These screenshots were captured on the development board using the Chinese UI. Metrics appear as unavailable when an engine is asleep or its driver provides no readings. Media metrics show driver-reported FPS.

## Intended use

| Suitable for | Requirements and boundaries |
| --- | --- |
| Prototypes, demonstrations, and development on EM20-DK | Verified with Linux riscv64 and Node.js 24.21.0; the bundled terminal extensions target CPython 3.12 |
| Code, scripts, files, and maintenance tasks on a single device | Model inference is provided by the configured model service |
| Applications built around board tools | NPU inference and video analysis require integration with models, SDKs, or plugins |
| Restricting file modifications to a workspace | The current sandbox permits host-file reads and network access; multi-tenancy, confidential-data isolation, and hard resource quotas require further integration |

The current development configuration exposes the Web interface without a login for testing on a controlled development network. Configure access controls for the deployment environment when exposing the service to users. The terminal authenticates independently with system accounts.

## Getting started

We recommend giving the following instruction to an agent with terminal and SSH access, along with the connection details for your development board.

```text
Deploy TopsAgent to the EA6530 EM20-DK development board I have authorized you to access.
Repository https://github.com/HectorZhangZzz/TopsAgent
First read AGENTS.md and DEPLOY_WITH_AGENT.md, and refer to
https://docs.topsfuture.com/docs/1.7.0/em20dk_intro.
Check the board, operating system, network, and any existing installation.
Prepare the dependencies and deploy the current version.
Start the service and verify its functionality, then provide the access URL,
verification results, and rollback location.
Configure model API credentials locally on the target device.
```

Prepare an EM20-DK accessible over SSH and a working model API service. The agent follows the deployment steps for the target environment. A complete first-time deployment on a new board still requires on-device validation. The detailed guides below are currently in Chinese. [Agent deployment guide](DEPLOY_WITH_AGENT.md) · [Official EM20-DK documentation](https://docs.topsfuture.com/docs/1.7.0/em20dk_intro)

## Development and deployment

| Directory | Purpose |
| --- | --- |
| customization/tops-agent-core | Source for modes, plugins, terminal, performance monitor, and sandbox |
| customization/tops-agent | Branding, themes, and mobile adaptations |
| deployment | Pinned dependencies, native adaptations, service templates, and runtime overrides required for the current deployment |

Updated December 2, 2026. Revalidate the deployment when changing upstream or firmware versions. Check file integrity with `sha256sum -c SHA256SUMS`.

Third-party code retains its original licenses. Font, icon, and brand-asset provenance is documented in the [third-party notices](customization/tops-agent/THIRD_PARTY_NOTICES.md).
