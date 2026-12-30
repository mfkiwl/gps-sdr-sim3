---
icon: lucide/sliders-horizontal
---

# x300tx options & troubleshooting

Clean Markdown reference for `x300tx` (`player/x300tx.cpp`), focused on **live revive PRN
transmission** with PRS10C 10 MHz + live-sky ZED-F9K/F9P 1 PPS.

## Timing model (`--gps-pps`)

After verifying external 10 MHz lock and latching local PPS to zero, `x300tx` pairs three
consecutive hardware PPS edges with fresh `TIM-TP` / `NAV-TIMEGPS` labels and freezes
`(H_ref, G_ref)`. Every transmitted sample $n$ maps to GPS model time:

$$
G_{\text{model}}(n) = G_{\text{ref}} + (H_{\text{start}} - H_{\text{ref}}) + \frac{n}{F_{s,\text{actual}}} + \Delta t_{\text{tx}} - \Delta t_{\text{sky}}
$$

- Host UTC (`--pps-host-utc-bound-sec`) selects and validates the **integer second** only;
  it never injects fractional phase.
- The reference never moves during a burst, and queued IQ is never retimed.
- See [PPS alignment contract](pps-alignment.md) for full protocol details.

## Option Reference (Live Revive)

### Core revive & scenario options

| Option | Default | Description |
|---|---|---|
| `-e <rinex_nav>` | *(required)* | Frozen RINEX GPS navigation archive containing historical templates (up to 8 h lookback) for every revived PRN. |
| `-l <lat,lon,alt>` | — | Static DUT location in degrees and ellipsoid height (metres). Mutually exclusive with `-c`. |
| `-c <x,y,z>` | — | Static DUT ECEF position in metres. Mutually exclusive with `-l`. |
| `-P <list>` | all visible | Comma-separated PRNs to render (e.g. `10,23,24,25`). When all `-P` PRNs are `:revive`, no current-epoch ephemeris set is required in `-e`. |
| `-S <spec>` | none | Synthetic satellite spec: `PRN:revive[,PRN:revive...]` (also supports `force`, `overhead`, `az/el`, `clone=SRC`; do not mix families). |
| `-d <seconds>` | `300` (`0.1` dry-run) | Finite TX duration in seconds. Mutually exclusive with `--stream`. |
| `--stream` | off | Stream continuously until `SIGINT`/`SIGTERM`. Mutually exclusive with `-d`. |
| `-p [gain]` | path-loss model | Optional fixed per-channel digital gain (default `128` when `-p` is given without a value). |
| `-i` | iono enabled | Disable Klobuchar ionospheric delay model. |
| `-v` | off | Verbose channel/ephemeris logging. |

### X300 radio & clock options

| Option | Default | Description |
|---|---|---|
| `--addr <ip>` | `192.168.10.2` | USRP X300 IP address. |
| `--channel <N>` | `0` | TX channel index (`0` = RF A, `1` = RF B). |
| `--antenna <name>` | `TX/RX` | TX antenna port name. |
| `--rate <Hz>` | `2500000` | Complex sample rate in Hz (`2500000` = exact $200\text{ MHz} / 80$). |
| `--gain <dB>` | `0` | X300 TX RF gain in dB. |
| `--clock-source <src>` | `external` | 10 MHz reference (`external` for PRS10C, or `gpsdo`). No internal-clock mode. |
| `--time-source <src>` | `external` | 1 PPS source (`external` for F9K/F9P TIMEPULSE0, or `gpsdo`). |
| `--start-lead-sec <s>` / `-r <s>` | `2.0` (live) / `0.25` (offline) | Minimum future margin before `H_start` in `[0.02, 60]` s (alias: `--tx-advance-ns <ns>`). |
| `--prebuffer <N>` | `10` | Bounded render queue capacity in 100 ms epochs (`[1, 50]`; `50` = 5 s buffer). |

### Live UBX, PPS & logging options

| Option | Default | Description |
|---|---|---|
| `--ublox-time-tcp <host:port>` | — | **Use this for live revive.** Gets live GPS time & PPS metadata from `ubx_tcp_bridge.py` while reading navigation from frozen `-e`. Does **not** require `RXM-RAWX`. |
| `--ublox-tcp <host:port>` | — | Live UBX navigation + time (requires `RXM-RAWX` + `SFRBX`). **Rejects `-e` and `:revive`.** |
| `--gps-pps` | off | Associate physical X300 PPS edges with `TIM-TP` / `NAV-TIMEGPS`. Requires `external` clock & time sources and bridge `--pps`. |
| `--pps-host-utc-bound-sec <s>` | — | Operator-declared unsmeared host UTC error bound in `(0, 0.25]`. Required with `--gps-pps`. |
| `--pps-max-delivery-sec <s>` | `0.8` | Max `TIM-TP` label delivery delay after preceding PPS in `(0.02, 0.9]`. |
| `--ublox-warmup-sec <s>` | `60` | Readiness wait timeout in seconds. |
| `--tx-path-delay-sec <s>` | `0` | Optional TX-chain delay $\Delta t_{\text{tx}}$ in `[0, 1]` s (advances model epoch). |
| `--sky-path-delay-sec <s>` | `0` | Optional sky-branch delay $\Delta t_{\text{sky}}$ in `[0, 1]` s (subtracts from model epoch). |
| `--delivery-delay-sec <s>` | `0` | Arrival-time delivery estimate (only **without** `--gps-pps`; rejected with `--gps-pps`). |
| `--model-time-offset-sec <s>` | `0` | Empirical model offset in `[-1, 1]` s (only **without** `--gps-pps`; rejected with `--gps-pps`). |
| `--manifest <file>` | auto unique JSON | Run manifest path. Always use a fresh path per run. |
| `--ublox-record <file.ubx>` | `<manifest>.ubx` | Raw UBX recording + `.rx.csv` arrival timestamps (must be new files). |

### No-RF check options

| Option | Opens UHD? | What it checks |
|---|---|---|
| `--check-time` | No | Receiver identity (`ZED-F9P`/`ZED-F9K`) and valid `NAV-TIMEGPS` time readiness |
| `--check-ublox` | No | Receiver-only stream probe for `-d` seconds (default `10` s) |
| `--dry-run` | No | Offline IQ render without hardware or PPS (**rejects `--gps-pps`**) |
| `--check-sync` | Yes (no TX) | External 10 MHz lock and local PPS latch (resets X300 counter) |
| `--check-pps` | Yes (no TX) | External clock + 3 consecutive hardware PPS / `TIM-TP` edge associations (resets X300 counter) |
| `--check-start` | Yes (no TX) | Full warmup, PPS/time start plan, revive scan, and prebuffer deadline margin without TX streamer |

## Mode Compatibility & Revive Policy

### Hard rules enforced by `x300tx`

| Combination | Result | Why |
|---|---|---|
| `--ublox-time-tcp` + `-e` + `-S PRN:revive` + `--gps-pps` | **Allowed** | Standard live revive TX path |
| `--ublox-tcp` + `-e` or `-S PRN:revive` | **Rejected** | `--ublox-tcp` supplies live navigation; use `--ublox-time-tcp` for revive |
| `--ublox-time-tcp` + `-t` or `--gps-week`/`--gps-tow` | **Rejected** | Sample zero is planned automatically from live GPS time |
| `--gps-pps` + `--dry-run` | **Rejected** | Offline dry-run cannot verify physical hardware PPS |
| `--gps-pps` + nonzero `--delivery-delay-sec` or `--model-time-offset-sec` | **Rejected** | PPS sets exact integer-second epoch; do not reuse old ~37 ms arrival offsets |
| Normal / revive mode + `--confirm-controlled-rf` / `--calibration-id` | **Rejected** | Those flags belong exclusively to frozen `--matched-code-target-prns` mode |

### Built-in revive scan constants (`gpssim.h`)

| Constant | Value |
|---|---:|
| Preferred lookback | `4 h` (`14400 s`) |
| Maximum lookback | `8 h` (`28800 s`) |
| Scan step | `15 min` (`900 s`) |
| Minimum past elevation | `20°` |
| Revive refresh interval | `30 min` (`1800 s`) |

## Troubleshooting

| Symptom / Error | Cause & Fix |
|---|---|
| `ERROR: -e and u-blox navigation input are mutually exclusive` | You passed `--ublox-tcp` instead of `--ublox-time-tcp`. Use `--ublox-time-tcp` for frozen RINEX + revive. |
| `fresh CFG-TP5 or CFG-VALGET TIMEPULSE0 readback required` | Restart `tools/ubx_tcp_bridge.py` with `--pps`. |
| `no PPS edge detected before sync timeout` (especially on ZED-F9K) | F9K sets unlocked pulse length to `0`, so no PPS pulses appear until its time pulse locks (leap seconds valid + `TIM-TP` flowing). Wait a few minutes after F9K power-up, then retry `--check-pps`. |
| `TIM-TP epoch disagrees with independent host UTC bound` | Host UTC clock error exceeds `--pps-host-utc-bound-sec`. Check `sntp -t 3 time.apple.com` and sync host time. |
| `Revive PRN XX: no ephemeris found within 8.0h lookback` | Your frozen `-e` RINEX is too old or too short. Fetch a fresh archive covering the past 8 hours and re-run `revive_candidates`. |
| `fixed TX deadline missed before send` | Increase `--start-lead-sec` (e.g. `2` to `4` s) or lower `--prebuffer` slightly, and re-run `--check-start`. |
| `EVENT_CODE_SEQ_ERROR` / `EVENT_CODE_UNDERFLOW` | Host-to-X300 1GbE packet loss or CPU stall (fatal by design). Check NIC MTU/buffers, close heavy background I/O, and re-test finite runs before `--stream`. |
| `UBX record paths must be new writable files` | `--manifest` or `--ublox-record` points to an existing `.ubx` file. Always use a fresh run directory/filename. |
