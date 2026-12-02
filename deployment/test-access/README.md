# Tops Agent temporary test access

Explicitly enabled at the board owner's request for the test listener on port `3080`. The board now binds `192.168.11.1` for its hotspot, while existing Ethernet DNAT also exposes `192.168.111.105:3080`. Only these two exact board addresses are eligible. Devices that can reach this listener can use the browser owner without supplying a launch token or cookie. This is separate from DeepSeek account login and from Session Log or feedback modules.

The standalone host plugin decorates the existing Connection `admit` and `authorizeIndex` methods. Root, API and WebSocket requests share the existing browser peer. The original Host/Origin rejection and peer disposal remain effective. The network overlay explicitly trusts the Ethernet authority and preserves CLI trusted hosts, so the existing DNAT works without bypassing Origin checks. The package is gated to the reviewed `0.2.2-rc.1` Connection artifact SHA-256 and the two exact listener/Host addresses; it does not replace Connection, edit credentials or change core npm files.

The enabled service uses `tops-test-access.patch.yml`, which includes the existing Tops UI overlay plus this test plugin. The authenticated counterpart `tops-authenticated.patch.yml` disables this plugin while preserving the current listener and its trusted Ethernet authority. The previous service and overlay are backed up under `/opt/tops-agent/backups/20261124-listener-recovery/`.

To restore authentication on the board:

```sh
bash /opt/tops-agent/releases/20261110-01/test-access/restore-auth-board.sh
```

Restoration preserves Tops branding, mobile layout, current model configuration, conversations and the active listener. It selects the authenticated counterpart overlay and verifies anonymous HTTP 401. The local twelve-case test suite includes the real Connection/Cordis context proxies, hotspot and Ethernet authorities, trust rejection, aborted peers and unloading behavior:

```sh
node --test tests/access.test.mjs
```
