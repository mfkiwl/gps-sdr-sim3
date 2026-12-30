---
icon: lucide/wrench
---

# Tools

Run any program with `--help` for its full options.

## Offline programs

These write files and never open a radio. `make all` builds the first four.

| Program | What it does | More |
|---|---|---|
| `gps-sdr-sim` | Generates clean GPS L1 C/A I/Q | [Get started](../getting-started.md) |
| `jammergen` | Generates jammer-only I/Q: CW, narrowband, wideband, chirp or pulsed | [Jamming datasets](jamming-dataset.md) |
| `matchedgen` | Generates matched-code interference for chosen PRNs | [Matched code](../x300tx/matched-code.md) |
| `iqmix` | Adds a jammer to a clean signal at a requested J/S | [Jamming datasets](jamming-dataset.md) |
| `revive_candidates` | Lists PRNs that can be revived and are not in the live sky. Build with `make revive_candidates` | [revive_candidates](revive-candidates.md) |

## Programs that can transmit

Use these only over a qualified conducted path or inside verified shielding.

| Program | Radio | What it does | More |
|---|---|---|---|
| `x300tx` | USRP X300 | GPS scenarios, revive, clone and matched code | [Overview](../x300tx/index.md) |
| `bladetx` | bladeRF | Revive and matched code | [bladeRF matched code](bladetx-matched-code.md) |
| `jammertx` | bladeRF | Jammer-only signals | [jammertx](jammertx.md) |
| `tx` | UHD devices | Plays a recorded I/Q file. Works with an internal clock | [30 December capture](../experiments/x300-tx-bladerf-rx-gps-capture-2026-12-30.md) |
| `tx_dual_files`, `tx_x300_bladerf` | Two radios | Play two I/Q files in parallel | [7 December experiment](../experiments/dual-sdr-split-gps-experiment-2026-12-07.md) |
| `x300jam` | USRP X300 | Live-UBX `rand50` selective-PRN matched-code jammer (PRS10C + PPS) | [x300jam](../x300jam/index.md) |

## u-blox and analysis scripts

| Script | What it does |
|---|---|
| `tools/ubx_tcp_bridge.py` | Shares one USB receiver over TCP without changing receiver settings (`--pps` for PPS metadata). See [ubx_tcp_bridge.py](ubx-tcp-bridge.md) |
| `tools/ubx_cold_start.py` | Forces a receiver cold start. **This changes receiver state** |
| `tools/ubx_check_prused.py` | Shows whether the receiver uses a given satellite |
| `tools/ubx_best_tuple.py` | Extracts transmit and receive times from a log. See [UBX best tuple](ubx-best-tuple.md) |
| `tools/analyze_mixed_gps_timing.py` | Measures the time offset between revived and real satellites in a recording |
| `tools/ubx_bladetx_cal.py` | Old Trimble and bladeRF calibration. Do not use it for the X300 |
| `processing/cw_dataset.py` | Creates and checks jamming datasets. See [Jamming datasets](jamming-dataset.md) |
| `processing/jamming_campaign_report.py` | Combines finished dataset runs into one report |
