<p align="right">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="docs/images/lab-02-edge-harness.svg" alt="Edge Harness Logo" width="84" height="84" />
</p>

<p align="center">
  <code>ANOTHER SOLUTION LAB // LAB-02 · BY HECTOR</code>
</p>

<h1 align="center">Edge Harness</h1>

<p align="center">
  <strong>A browser-based Web Agent workbench for edge development boards &amp; single-device Linux, built on DeepSeek Harness 0.2.2-rc.1.</strong><br />
  <sub>Chat, workspace editor, embedded system terminal, 1-second hardware telemetry &amp; Bubblewrap sandbox in one lightweight bench.</sub>
</p>

<p align="center">
  <a href="#current-features">Features</a> ·
  <a href="#intended-use--verified-baseline">Verified baseline</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#development-and-deployment">Directory layout</a>
</p>

---

> **Ship real closure, not toys · Give focus back to human Spark.**
>
> Work with code, files, and shell tasks directly in your browser while monitoring live system terminal and CPU/memory/NPU/media metrics in the right sidebar, backed by Bubblewrap workspace sandboxing.

![Workspace running on the development board](docs/images/workspace.png)

## Current features

| Capability | Current status |
| --- | --- |
| Conversations and tasks | Standard mode with configurable model services for code, files, and commands |
| Workspace | Browse and edit files, and run tasks within the session workspace |
| Scheduling and reminders | Standard mode retains scheduling capabilities |
| System terminal | Embedded in the right sidebar, with regular system accounts or root authenticated via system passwords |
| Performance monitor | Updates CPU, memory, NPU, media, network, and storage metrics every second with a 60-second history |
| Themes and mobile | Crisp light blue and graphite dark themes, responsive on narrow mobile viewports |
| Extension packages | Upload `.topsagent` packages and verify against the release manifest; default catalog is empty |
| Workspace sandbox | Bubblewrap verified on hardware; new sessions default to `workspace-write` with approval flow for elevated scope |

<table>
  <tr>
    <td width="65%"><img src="docs/images/performance.png" alt="Performance monitor with one-second updates"></td>
    <td width="35%"><img src="docs/images/mobile.png" alt="Performance monitor on a mobile screen"></td>
  </tr>
  <tr>
    <td>Desktop performance monitor</td>
    <td>Mobile layout</td>
  </tr>
</table>

Screenshots were captured on real edge hardware using the Chinese UI. Metrics appear as unavailable when an engine is asleep or its driver reports no readings; media metrics display driver-reported FPS.

## Intended use & verified baseline

> **Verified Hardware Baseline**: RISC-V Edge NPU board (EA6530 / EM20-DK) running Linux `riscv64`, Node.js `24.21.0`, and CPython `3.12` for bundled terminal extensions.

| Suitable for | Requirements and boundaries |
| --- | --- |
| Prototypes, demos, and extension dev on edge boards | Verified on EA6530 / EM20-DK (`linux/riscv64`, Node.js `24.21.0`, CPython `3.12`) |
| Single-device code, script, file, and ops workflows | Model inference is served by your configured model API endpoint |
| Extending device workflows around local hardware tools | NPU inference and video analytics connect via external models, SDKs, or plugins |
| Constraining file edits to a workspace | Current sandbox permits host-file reads and network access; multi-tenancy, secret isolation, and hard resource quotas require further adaptation |

The current development configuration exposes the Web interface without login for testing on a controlled LAN. Configure access controls before exposing externally; the terminal authenticates independently with OS accounts.

## Getting started

Hand the following instruction to an agent with terminal and SSH access along with your target board connection details:

```text
Deploy edge-harness to the edge development board I have authorized you to access
(verified baseline: EA6530 / EM20-DK).
Repository: https://github.com/another-solution-lab/edge-harness
First read AGENTS.md and DEPLOY_WITH_AGENT.md.
Check the board, OS, network, and any existing installation.
Prepare dependencies, deploy the current version, start and verify the service,
then report the access URL, verification output, and rollback location.
Configure model API credentials locally on the target device.
```

Prepare an SSH-reachable target board and a working model API service. First-time deployment on a new board still requires on-device validation. Detailed guides (currently in Chinese): [Agent deployment guide](DEPLOY_WITH_AGENT.md) · [EM20-DK board reference](https://docs.topsfuture.com/docs/1.7.0/em20dk_intro).

## Development and deployment

| Directory | Purpose |
| --- | --- |
| `customization/tops-agent-core` | Source for modes, plugins, terminal, performance monitor, and sandbox |
| `customization/tops-agent` | UI themes and mobile adaptations |
| `deployment` | Pinned dependencies, native adaptations, service templates, and runtime overrides |

Updated December 4, 2026. Revalidate when changing upstream or firmware versions. Verify file integrity with `sha256sum -c SHA256SUMS`.

Third-party code retains its original licenses; asset provenance is documented in [third-party notices](customization/tops-agent/THIRD_PARTY_NOTICES.md).

---

<p align="center">
  <sub><strong>世界不只有一种解法 · Beyond Default. Turn Sparks into Runnable Solutions.</strong></sub><br />
  <sub>An open engineering lab backed by <strong>另一种解 (Another Solution)</strong> · Code IP belongs to respective creators.</sub>
</p>
