---
icon: lucide/book-open
---

# x300jam usage and reference

Detailed option reference, kinematic model, timing/PPS contracts, and troubleshooting for
`player/x300jam.cpp`.

## Tool boundary

`x300jam` uses the same shared timing, PPS, UBX, and matched-code C renderer modules as
[`x300tx`](../x300tx/index.md), while keeping its CLI strictly scoped to live-UBX `rand50`
jamming:

- **Ephemeris & position source**: live UBX over TCP only (`--ublox-tcp`). No RINEX `-e`,
  no replay, no revive/clone `-S`, no legacy `-A`/`-J`/`-G`/`-P`.
- **Waveform**: `MATCHED_CODE_DATA_RAND_50BPS` (`rand50`) in
  `tools/matched_code_source.c`.
- **Live kinematics without clean IQ**: every 100 ms epoch at sample offset `pos`,
  `Rand50Producer` calls `computeRange()` at $t_0$ and $t_1 = t_0 + \Delta t$ directly
  from the live `RXM-SFRBX` ephemeris to compute:
  - Carrier Doppler: $f_{\text{carr}} = -(\rho_1 - \rho_0) / (\Delta t \cdot \lambda_{L1})$
  - Code rate: $f_{\text{code}} = 1.023 \times 10^6 + f_{\text{carr}} / 1540$
  - Code phase: fractional millisecond of $(t_{0,\text{sec}} - \rho_0 / c)$ mapped to
    $[0, 1023)$ chips in `long double` precision.
- **Unbounded streaming & ephemeris refresh**: because no clean IQ or 30-second subframe
  word buffer is rendered, `--stream` runs across arbitrarily long windows and GPS week
  rollovers, automatically updating each target PRN's `ephem_t` whenever the live
  receiver decodes a newer healthy `IODE`.

## CLI Reference

### Required

| Option | Description |
|---|---|
| `--prns <list>` | Comma-separated unique GPS PRNs in `1..32` (e.g. `10,25,28,32`). Required for TX and `--check-start`; optional for `--check-time` and `--check-pps`. |
| `--ublox-tcp <host:port>` | Live u-blox UBX TCP bridge endpoint (required). |
| `--duration <sec>` / `-d <sec>` | Finite total TX duration in seconds (`> 0`). Mutually exclusive with `--stream`. |
| `--stream` | Stream continuously until `SIGINT`/`SIGTERM`. Mutually exclusive with `--duration`. |

### Timing window

| Option | Default | Description |
|---|---|---|
| `--onset <sec>` | `0` | Time after `H_start` when `rand50` activates (`>= 0`). Exact digital zeros before onset. |
| `--offset <sec>` | `duration` (or unbounded in `--stream`) | Time after `H_start` when `rand50` deactivates (`> onset`, `<= duration`). Exact digital zeros after offset. |
| `--ramp <sec>` | `0.01` | Raised-cosine rise/fall edge duration (`>= 0`). Must satisfy `2 * ramp < offset - onset`. |

### Waveform and RF

| Option | Default | Description |
|---|---|---|
| `--addr <ip>` | `192.168.10.2` | USRP X300 IP address. |
| `--channel <N>` | `0` | X300 TX channel index (`0` = RF A, `1` = RF B). |
| `--antenna <name>` | `TX/RX` | X300 TX antenna port. |
| `--rate <Hz>` | `2500000` | Complex sample rate in Hz. Must yield an exact integer 100 ms epoch sample count (`rate * 0.1`). |
| `--lo-offset <Hz>` | `5000000` | Analog LO offset in Hz (FPGA DUC shifts baseband back to `1575.42 MHz`, moving UBX-160 LO leakage out of the L1 passband; set `0` to disable). |
| `--gain <dB>` | `0` | X300 TX RF gain in dB. |
| `--amplitude <0..1>` | `0.25` | Digital active-plateau RMS full-scale. Enforces `amplitude * sqrt(N) <= 0.99` so SC16 never clips. |
| `--phase-seed <N>` | `20261230` | Deterministic PRNG seed for per-PRN initial carrier phases. |
| `--data-seed <N>` | `20261230` | Deterministic PRNG seed for per-PRN 50 bps BPSK (`rand50`) bit streams. |
| `-l <lat,lon,alt>` | Live `NAV-PVT` | Optional static location override (degrees, degrees, ellipsoid height in metres). |

### Hardware clock, PPS, and live UBX

| Option | Default | Description |
|---|---|---|
| `--clock-source <src>` | `external` | X300 10 MHz reference source (`external` for PRS10C, or `gpsdo`). |
| `--time-source <src>` | `external` | X300 1 PPS source (`external` for F9P/F9K TIMEPULSE0, or `gpsdo`). |
| `--gps-pps` | off | Associate hardware PPS edges with `TIM-TP` / `NAV-TIMEGPS`. Requires `external` clock and time sources. |
| `--pps-host-utc-bound-sec <s>` | — | Operator-declared unsmeared host UTC error bound in `(0, 0.25]`. Required when `--gps-pps` is set. |
| `--pps-max-delivery-sec <s>` | `0.8` | Maximum allowed `TIM-TP` label delivery delay in `(0.02, 0.9]`. Requires `--gps-pps`. |
| `--start-lead-sec <sec>` | `0.5` | Minimum future margin before `H_start` in `[0.02, 60]`. |
| `--prebuffer <N>` | `10` | Bounded render queue depth in 100 ms epochs (`[1, 50]`). |
| `--ublox-warmup-sec <sec>` | `60` | Maximum wait for UBX time, position, PPS metadata, and target PRN ephemerides. |
| `--delivery-delay-sec <sec>` | `0` | Arrival-time delivery delay estimate in `[0, 10]`. Rejected when `--gps-pps` is set. |
| `--tx-path-delay-sec <sec>` | `0` | Optional calibrated TX-path delay in `[0, 1]` (advances model GPS epoch at `H_start`). |
| `--sky-path-delay-sec <sec>` | `0` | Optional calibrated sky-path delay in `[0, 1]` (subtracts from model GPS epoch at `H_start`). |

### No-RF preflight checks

| Option | Description |
|---|---|
| `--check-time` | Connects to `--ublox-tcp`, validates receiver time/position/target ephemerides, and exits without opening UHD. |
| `--check-pps` | Implies `--gps-pps`. Locks PRS10C + external PPS and verifies 3 consecutive labeled hardware PPS edges without opening a TX streamer. |
| `--check-start` | Runs full warmup, PPS/time start planning, and renders `--prebuffer` epochs of `rand50` IQ to verify render latency and deadline margin without transmitting RF. |

## Amplitude headroom and gain control

Each component in `matched_code_source.c` has weight $A / \sqrt{N}$. Because $N$ unit-modulus
phasors can constructively sum to amplitude $A \cdot \sqrt{N}$, `x300jam` rejects any
configuration where $A \cdot \sqrt{N} > 0.99$ up front (and aborts if any rendered sample
clips SC16):

| Target PRNs $N$ | Max safe `--amplitude` ($0.99 / \sqrt{N}$) | Suggested `--amplitude` |
|---:|---:|---:|
| 1 | 0.99 | `0.25–0.50` |
| 4 | 0.49 | `0.25–0.35` |
| 8 | 0.35 | `0.25` |
| 15 | 0.25 | `0.20–0.25` |

Keep `--amplitude` fixed across sweeps and adjust RF output power with `--gain` (and
external inline attenuation on low-loss box/conducted paths) so the digital crest factor
and DAC headroom stay constant.

## LO offset and clean digital-zero windows

By default, `x300jam` tunes the X300 with `--lo-offset 5000000` (+5 MHz analog LO offset,
with the FPGA DUC shifting baseband back to `1575.42 MHz`). This moves UBX-160 analog LO
leakage to `1580.42 MHz` — outside the GPS L1 C/A passband — so digital-zero pre-onset
and post-offset windows do not inject a CW carrier spike into the DUT (`MON-RF`
`cw_jam_ind` and L1 AGC stay at baseline during silent windows). Set `--lo-offset 0` only
if you explicitly want direct-conversion tuning.

## Warmup and startup progress

Each run connects to `--ublox-tcp` and waits for live `MON-VER`, three consecutive
`NAV-TIMEGPS` epochs, a fresh 3D `NAV-PVT` fix, PPS metadata (when `--gps-pps` is set),
and healthy GPS LNAV subframes SF1–SF3 (`RXM-SFRBX`, broadcast every 30 s) for every PRN
in `--prns`. Progress is printed to `stderr` whenever status changes (and at least every
5 s) so you can see immediately if a target PRN is not tracked:

```text
[UBX] Connecting to 127.0.0.1:5019 (warmup timeout 60 s, target PRNs=[1,3,7,30])...
[UBX] Warmup 0s/60s: waiting for MON-VER (ZED-F9P/ZED-F9K)
[UBX] Warmup 2s/60s: waiting for NAV-TIMEGPS (1/3 valid epochs)
[UBX] Warmup 6s/60s: eph 0/4 ready [G1:1-- G3:1-- G7:1-- G30:1--]
[UBX] Warmup 12s/60s: eph 0/4 ready [G1:12- G3:12- G7:12- G30:12-]
[UBX] Warmup 18s/60s: eph 3/4 ready [G1:OK G3:OK G7:OK G30:12-]
[UBX] Ready in 21.4s: ... | GPS ... | pos ... | target PRNs=4
[SYNC] Synchronizing X300 hardware time to external 1 PPS...
[GPS-PPS] Waiting for 3 consecutive labeled hardware PPS edges...
```

Per-PRN tags show which subframes have arrived (`1`, `2`, `3`, or `-`), `(sync)` when all
three subframes are present but awaiting matching `IODE`/`IODC`, `(hlth)` when a satellite
reports unhealthy, and `OK` once usable.

## Timing, PPS, and fault contracts

`x300jam` enforces the same fail-closed contracts as [`x300tx`](../x300tx/pps-alignment.md):

- **Reference freeze**: hardware-to-GPS epoch association is frozen before rendering starts;
  subsequent labels or host clock changes never retime queued IQ.
- **PPS association vs RF calibration**: `--gps-pps` verifies integer-second hardware PPS
  epoch association, not absolute RF arrival phase at the DUT. `tx-path-delay-sec` and
  `sky-path-delay-sec` stay `0` unless independently measured.
- **Required UBX messages**: live navigation readiness requires fresh
  `MON-VER` (ZED-F9P or ZED-F9K), `NAV-TIMEGPS`, 3D `NAV-PVT`, and healthy `RXM-SFRBX`
  (SF1–SF3) for every PRN in `--prns`. `RXM-RAWX` is **not** required (so ZED-F9K works
  out of the box). With `--gps-pps`, `TIM-TP`, `NAV-TIMELS`, and `CFG-TP5`/`CFG-VALGET`
  are also required via `tools/ubx_tcp_bridge.py --pps`.
- **Fatal stop conditions**: external 10 MHz unlock, TX LO unlock, PPS loss or drift
  $> 1\ \mu\text{s}$ from the frozen GPS mapping, `TIM-TP` / `NAV-TIMEGPS` timeout,
  receiver reset or leap-second event, UHD underflow (`U`), late packet (`L`), sequence
  error (`S`), or SC16 clipping immediately stop transmission.

## Troubleshooting

| Error | Cause & Fix |
|---|---|
| `waiting for CFG-TP5/CFG-VALGET and NAV-TIMELS (bridge --pps)` | Restart `tools/ubx_tcp_bridge.py` with `--pps`. |
| `PRN X missing SF1,SF2,SF3` | Target PRN is not tracked by the live-sky reference receiver, or warmup ended before its 30 s LNAV broadcast completed. Increase `--ublox-warmup-sec` or verify visible PRNs. |
| `TIM-TP epoch disagrees with independent host UTC bound` | Host UTC clock offset exceeds `--pps-host-utc-bound-sec`. Check `sntp -t 3 time.apple.com` and sync the host clock. |
| `external frequency reference is not locked` | Check PRS10C 10 MHz cable and output level into X300 `REF IN`. |
| `amplitude ... > 0.99 full-scale (would clip SC16)` | Reduce `--amplitude` below $0.99 / \sqrt{N}$ and raise `--gain` instead. |
| High `cw_jam_ind` or L1 AGC dip during digital-zero prefix/suffix | Keep the default `--lo-offset 5000000` (moves UBX-160 LO leakage out of L1) and add inline RF attenuation if the TX noise floor still reaches the DUT. |
