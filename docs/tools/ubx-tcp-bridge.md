---
icon: lucide/cable
---

# `ubx_tcp_bridge.py` — Read-Only UBX USB-to-TCP Fanout Bridge

`tools/ubx_tcp_bridge.py` owns a single u-blox USB/UART serial port exclusively and fans
out the raw UBX byte stream to one or more local TCP clients (`127.0.0.1:5019` by default).
It is the shared live-receiver frontend for [`x300tx`](../x300tx/index.md),
[`x300jam`](../x300jam/index.md), and [`revive_candidates`](revive-candidates.md).

!!! note "Read-only by design"

    `ubx_tcp_bridge.py` **never writes configuration or reset commands** to the receiver.
    It sends only read-only diagnostic polls and immediately disconnects any TCP client
    that attempts to write bytes upstream.

## Why This Bridge Exists

1. **Single serial-port owner**: macOS/Linux serial ports split bytes unpredictably when
   two processes open `/dev/cu.usbmodem*` at once. The bridge opens the port with
   `exclusive=True` and fans out identical raw bytes to every connected TCP client (for
   example, running `revive_candidates` and `x300tx`/`x300jam` against the same live-sky
   reference receiver).
2. **No stale GPS timestamps**: every client socket uses `TCP_NODELAY`. If a slow client
   accumulates more than **65,536 bytes** in its outbound queue, the bridge disconnects it
   instead of buffering stale timestamps (`slow_clients` counter).
3. **Read-only PPS & identity polling**: periodically polls identity, RF monitor, and
   (with `--pps`) time-pulse metadata without altering any receiver RAM or flash settings.

!!! warning "The bridge does not associate PPS edges"

    Passing `--pps` only polls read-only `TIM-TP`, `CFG-TP5`/`CFG-VALGET`, and
    `NAV-TIMELS` messages from the u-blox receiver. Associating those labels with physical
    X300 PPS hardware edges happens inside [`x300tx`](../x300tx/pps-alignment.md) or
    [`x300jam`](../x300jam/usage.md), not in the bridge.

## Usage

### Basic fanout (time, navigation, `revive_candidates`)

```bash
/usr/bin/python3 tools/ubx_tcp_bridge.py \
  --serial /dev/cu.usbmodem11301 \
  --baud 115200 \
  --host 127.0.0.1 \
  --port 5019
```

### With `--pps` (required for `x300tx --gps-pps` and `x300jam --gps-pps`)

```bash
/usr/bin/python3 tools/ubx_tcp_bridge.py \
  --serial /dev/cu.usbmodem11301 \
  --baud 115200 \
  --host 127.0.0.1 \
  --port 5019 \
  --pps
```

Stop the bridge cleanly with `Ctrl-C` (`SIGINT`) or `SIGTERM`.

## CLI Reference

| Option | Default | Description |
|---|---|---|
| `--serial <path>` | *(required)* | Serial device path (e.g. `/dev/cu.usbmodem11301` or `/dev/ttyACM0`). Opened with `exclusive=True`. |
| `--baud <rate>` | `115200` | UART baud rate. |
| `--host <ip>` | `127.0.0.1` | TCP listen address (keep loopback unless deliberately exposing read-only stream). |
| `--port <port>` | `5019` | TCP listen port. |
| `--pps` | off | Enable read-only 10 Hz `TIM-TP` polling and 5 s `CFG-TP5` / `CFG-VALGET` / `NAV-TIMELS` readbacks. |

## Read-Only UBX Polls Sent to the Receiver

Every poll frame is constructed with valid UBX sync bytes (`0xB5 0x62`) and Fletcher-8
checksums; no `CFG-SET`, `CFG-VALSET`, or `CFG-RST` message is ever emitted.

### Always polled every 5 seconds

| Message | Class / ID | Purpose |
|---|---|---|
| `MON-VER` | `0x0A 0x04` | Receiver firmware/hardware identity (verifies `ZED-F9P` or `ZED-F9K`) |
| `SEC-UNIQID` | `0x27 0x03` | Hardware chip unique ID |
| `MON-RF` | `0x0A 0x38` | L1/L2 RF front-end AGC, noise, and CW jamming indicators |
| `TIM-TP` | `0x0D 0x01` | Time-pulse quantization error and next-pulse time label |

### Additional polls when `--pps` is enabled

| Cadence | Message | Class / ID | Purpose |
|---|---|---|---|
| **Every 0.1 s (10 Hz)** | `TIM-TP` | `0x0D 0x01` | Fresh next-pulse second labels for PPS edge association |
| **Every 5 s** | `CFG-TP5` (payload `0x00`) | `0x06 0x31` | Readback of `TIMEPULSE0` settings (ZED-F9P) |
| **Every 5 s** | `CFG-VALGET` (18 `CFG-TP-*` keys) | `0x06 0x8B` | RAM-layer `TIMEPULSE0` readback fallback for **ZED-F9K** (which NAKs `CFG-TP5`) |
| **Every 5 s** | `NAV-TIMELS` | `0x01 0x26` | Current leap seconds and upcoming leap-second event guard |

## JSON Lifecycle Output

The bridge prints single-line JSON events to `stdout` on startup and shutdown:

```json
{"event": "ready", "serial": "/dev/cu.usbmodem11301", "endpoint": "127.0.0.1:5019", "pps_polling": true, "receiver_configuration_changed": false}
```

On `SIGINT`/`SIGTERM`:

```json
{"event": "stopped", "serial_bytes": 184320, "connections": 3, "slow_clients": 0}
```

- `slow_clients > 0` means a client failed to drain its TCP buffer within the 64 KiB cap
  and was intentionally dropped to prevent stale time data.

## Client Compatibility and Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `Resource busy` / `could not open port` | Another app (such as Eldir, u-center, or a prior bridge) still holds the serial port. Close it first (`exclusive=True` prevents double-open). |
| Client disconnects immediately after connecting | The client sent bytes to the TCP socket. `ubx_tcp_bridge.py` is strictly read-only and closes any connection that writes data. |
| `x300tx` / `x300jam` says `waiting for CFG-TP5/CFG-VALGET and NAV-TIMELS` | Restart the bridge with `--pps`. |
| `no valid NAV-TIMEGPS` or `PRN X missing SF1,SF2,SF3` | The bridge never enables receiver output messages. Enable `NAV-TIMEGPS`, `NAV-PVT`, `RXM-SFRBX`, `NAV-SIG`/`NAV-SAT` (and `RXM-RAWX` on F9P) directly on the receiver USB port first, while the bridge is stopped. |

## Related Pages

- [`x300tx` PPS alignment](../x300tx/pps-alignment.md)
- [`x300jam` commands](../x300jam/commands.md)
- [`revive_candidates`](revive-candidates.md)
