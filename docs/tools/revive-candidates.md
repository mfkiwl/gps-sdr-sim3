---
icon: lucide/scan-search
---

# `revive_candidates` — Revive PRN Candidate Scanner

`revive_candidates` (`tools/revive_candidates.cpp`) scans a historical RINEX GPS
navigation archive for satellites that were previously above the minimum revive elevation
(`>= 20°` within the revive lookback window) and excludes PRNs that the reference receiver
currently observes in the live sky. It prints a ranked table so you can choose absent PRNs
for [`x300tx`](../x300tx/revive.md) `-S PRN:revive` runs.

!!! warning "Selection tool only — not RF safety or future-absence proof"

    `revive_candidates` is an offline/receive-only diagnostic. A status of `OK` reflects
    only the sampled window against the supplied RINEX file; it does **not** establish RF
    containment or guarantee that a PRN will remain absent from the sky later in a run.
    Re-run before every new experiment.

## Build

```bash
make revive_candidates
```

`revive_candidates` has no SDR library dependency (no UHD or libbladeRF needed).

## Supported Live-Sky Inputs

You can exclude currently visible satellites using any one of three mutually exclusive
sources (optionally combined with `--obs-prns`):

1. **Live ZED-F9K / ZED-F9P UBX (recommended)** via [`tools/ubx_tcp_bridge.py`](ubx-tcp-bridge.md):
   - Pass `--ublox-tcp <host:port>` (or `--ublox-replay <file>` to inspect a saved capture).
   - Reads `NAV-SIG` GPS L1 C/A (`NAV-SAT` fallback when `NAV-SIG` is not output), `RXM-SFRBX`
     for live ephemeris, and `NAV-TIMEGPS` for current GPS week and TOW.
   - Works on **ZED-F9K** as well as **ZED-F9P** because it does **not** require `RXM-RAWX`.
   - Default warmup is **36 s** (`--ublox-warmup-sec 36`) so complete 30-second LNAV
     subframes 1–3 arrive.
2. **Legacy Trimble RTCM3** via `--rtcm-host` / `--rtcm-port` (with optional NTRIP
   `--rtcm-mount` and `--rtcm-user`):
   - Reads RTCM 1004 observations and RTCM 1019 GPS ephemerides (default warmup `5 s`).
3. **Manual exclusion list** via `--obs-prns <list>` (e.g. `--obs-prns 5,6,11`):
   - Useful when working offline from a known sky list or combining extra manual
     exclusions with a live stream.

## Quick Examples

### Live ZED-F9K / ZED-F9P over `ubx_tcp_bridge.py`

```bash
# Terminal 1: start read-only USB -> TCP bridge
/usr/bin/python3 tools/ubx_tcp_bridge.py \
  --serial /dev/cu.usbmodem11301 --baud 115200 \
  --host 127.0.0.1 --port 5019

# Terminal 2: scan RINEX against live sky (36 s warmup) and archive raw UBX
./revive_candidates \
  -e hour3410.26n \
  -l 21.0046121,105.8464833,17.0 \
  --ublox-tcp 127.0.0.1:5019 \
  --ublox-record analysis-output/runs/candidates.ubx
```

### Offline replay of a saved `--ublox-record` capture

`--ublox-record <file>` writes both `<file>` (raw UBX bytes) and `<file>.rx.csv`
(host monotonic arrival timestamps). Replay them later with zero hardware:

```bash
./revive_candidates \
  -e hour3410.26n \
  -l 21.0046121,105.8464833,17.0 \
  --ublox-replay analysis-output/runs/candidates.ubx \
  --all
```

### Offline RINEX scan with explicit time and manual exclusions

```bash
./revive_candidates \
  -e hour3410.26n \
  -l 21.0046121,105.8464833,17.0 \
  -t 2026/12/07,00:00:00 \
  --obs-prns 2,10,12,23,25,28,31,32 \
  --top 16
```

### Legacy RTCM3 / NTRIP source

Do not commit real NTRIP credentials into checked-in scripts or docs:

```bash
./revive_candidates \
  -e frozen_nav.26n \
  -l 21.0046121,105.8464833,17.0 \
  --rtcm-host RTCM_HOST --rtcm-port 5018 \
  --rtcm-mount MOUNT_NAME --rtcm-user USER:PASS
```

## CLI Reference

### Required

| Option | Description |
|---|---|
| `-e <rinex_nav>` | Historical RINEX GPS navigation file containing past ephemerides covering the revive lookback (up to 8 hours). |
| `-l <lat,lon,h>` | Receiver static position in degrees and ellipsoid height (metres). Mutually exclusive with `-c`. |
| `-c <x,y,z>` | Receiver static ECEF position in metres. Mutually exclusive with `-l`. |

### Time and display

| Option | Default | Description |
|---|---|---|
| `-t YYYY/MM/DD,hh:mm:ss` | Live `NAV-TIMEGPS` / RTCM TOW / host clock | Explicit scenario GPS calendar time. Overrides live receiver time when supplied. |
| `--obs-prns <list>` | none | Comma-separated manual PRNs (`1..32`) to mark as live-observed. |
| `--top <n>` | `12` | Number of ranked rows to print (`1..32`). |
| `--all` | off | Print all 32 GPS PRNs regardless of `--top`. |

### Live UBX options (ZED-F9K / ZED-F9P)

| Option | Default | Description |
|---|---|---|
| `--ublox-tcp <host:port>` | — | Connect to `tools/ubx_tcp_bridge.py`. Mutually exclusive with `--rtcm-host` and `--ublox-replay`. |
| `--ublox-warmup-sec <sec>` | `36` | Sampling duration in `[1, 300]` seconds (36 s covers one full 30 s SF1–SF3 LNAV cycle). |
| `--ublox-min-quality <1-7>` | `4` | Minimum peak `NAV-SIG` (or `NAV-SAT`) `qualityInd` counted as `LIVE_OBS` (`4` = code locked and time synchronized). Peak qualities in `[2, min-1]` are flagged as `LIVE_WEAK`. |
| `--ublox-record <file>` | — | Save raw UBX bytes to `<file>` and arrival timestamps to `<file>.rx.csv`. Requires `--ublox-tcp`. |
| `--ublox-replay <file>` | — | Replay a capture saved by `--ublox-record` without connecting over TCP. |

### Legacy RTCM3 options

| Option | Default | Description |
|---|---|---|
| `--rtcm-host <host>` | — | RTCM3 TCP or NTRIP host. Mutually exclusive with `--ublox-tcp` / `--ublox-replay`. |
| `--rtcm-port <port>` | `5018` | RTCM3 TCP port (`1..65535`). |
| `--rtcm-mount <name>` | — | Optional NTRIP mount point. |
| `--rtcm-user <user[:pass]>` | — | Optional NTRIP credentials. |
| `--rtcm-warmup-sec <sec>` | `5` | RTCM3 sampling duration in `[0, 300]` seconds. |
| `--rtcm-timeout-ms <ms>` | `3000` | RTCM3 connect/read timeout in `[100, 30000]` ms. |

## Reading the Output Table

`revive_candidates` sorts PRNs into three priority buckets:

1. Revivable and absent from live sky (`scan_ok && !live_obs && !live_weak`), sorted by highest `Scan_EL`;
2. Revivable but currently seen (`scan_ok`), sorted by highest `Scan_EL`;
3. Not revivable (`!scan_ok`), sorted by highest `Best_EL`, then PRN.

### Status values

| Status | Meaning | Action |
|---|---|---|
| **`OK`** | Valid revive template found in RINEX and PRN is **not** seen in live observations | Safe candidate for `-P` / `-S PRN:revive` |
| `LIVE_OBS` | Currently observed (`NAV-SIG`/`NAV-SAT` peak `qualityInd >= --ublox-min-quality`, RTCM 1004, or `--obs-prns`) | **Exclude** — satellite is on sky |
| `LIVE_WEAK` | UBX receiver acquired/tracked PRN with `2 <= qualityInd < --ublox-min-quality` | **Exclude** — treat as on sky |
| `CUR_UP` | No live observations were provided, and RINEX predicts elevation `>= 0°` right now | Verify with a live receiver before using |
| `NO_REVIVE` | `scanEphemerisForRevive()` found no historical template `>= 20°` within the 8-hour lookback | Cannot be revived from this RINEX file |

### Table columns

| Column | Meaning |
|---|---|
| `Rank`, `Prn` | Priority rank and GPS PRN (`1..32`). |
| `Status` | `OK`, `LIVE_OBS`, `LIVE_WEAK`, `CUR_UP`, or `NO_REVIVE`. |
| `Obs` | `Y` (observed), `w` (weak UBX tracking below threshold), or `-` (absent). |
| `Eph` | `Y` if a complete live ephemeris (`SFRBX` or RTCM 1019) was decoded during warmup. |
| `Rinex_now` | Current elevation (deg) computed from the nearest RINEX ephemeris within 2 hours (`nan` if unavailable). |
| `UBX_now` / `RTCM_now` | Current elevation (deg) computed from the live decoded ephemeris. |
| `Scan_h`, `Scan_EL`, `Scan_TOE` | Lookback (hours), elevation (deg), and `week:tow` chosen by `scanEphemerisForRevive()` (matching `gpssim.c` / `x300tx`). |
| `Best_h`, `Best_EL`, `Best_TOE` | Highest-elevation historical RINEX ephemeris at any past `toe` in the file (even outside the 8-hour revive scan window). |

## Related Pages

- [Revive](../x300tx/revive.md) — how revive transforms a past ephemeris into the current epoch.
- [Commands](../x300tx/commands.md) — full Hanoi revive workflow using `revive_candidates` + `ubx_tcp_bridge.py` + `x300tx`.
- [`ubx_tcp_bridge.py`](ubx-tcp-bridge.md) — read-only USB-to-TCP UBX bridge.
