---
subtitle: "2026-12-29"
---

# Selective-PRN `rand50` Jamming & ZED-F9P PVT-Denial Proof (2026-12-29)

!!! note "Dated bench record"

    This page records the 29 December 2026 dual-SDR bench experiments inside the shielded
    enclosure that validated the **`rand50`** matched-code waveform and motivated the
    dedicated [`x300jam`](../x300jam/index.md) CLI. Do not treat bench gain settings from
    this run as calibrated RF power budgets for other setups.

## 1. Objective and Bench Setup

Test whether transmitting a PRN-selective signal consisting of **random data multiplied by
chosen PRNs' C/A code phase and Doppler** can force a commercial GNSS receiver (u-blox
ZED-F9P) to acquire and track the targeted PRNs at high $C/N_0$ while remaining unable to
decode their navigation messages or solve PVT — and compare that against the repository's
existing implementations (`gpssim.c -A jam_noise` and `matchedgen`'s `constant_positive`).

### Hardware observed (2026-12-29)

- **Source-of-truth SDR (authentic GPS L1 C/A)**: USRP X300 (`addr=192.168.10.2`, serial `32244B4`, RF B `ch 1`, `TX/RX`, `2.5 Msps`, `1575.42 MHz`, internal clock).
- **Jammer SDR (selective PRN interference)**: Nuand bladeRF (`serial=270c4bef62ded4be1bd9c822a60306a5`, `2.5 Msps`, `trimdac=39880`, `blade-offset-us=-45`, untethered host-bracketed TX via `./tx_x300_bladerf`).
- **DUT Receiver**: u-blox ZED-F9P (HPG 1.51, `/dev/cu.usbmodem211301`), isolated from live sky (`0` satellites tracked when idle, `MON-RF` L1 AGC `21.4%`, noise `78`), monitored live at 1 Hz via Eldir (`NAV-PVT`, `NAV-SAT`, `NAV-SIG`, `MON-RF`, `NAV-STATUS`, `RXM-RAWX`).
- **Q11 scaling boundary**: `tx_x300_bladerf` sends `--file-blade` raw to `BLADERF_FORMAT_SC16_Q11_META` (`[-2048..+2047]`). All experimental jammer files were scaled to complex RMS `600` counts (`peak <= 1467`, `0` clipped samples) so the bladeRF DAC stayed strictly linear.

## 2. Offline Correlator Selectivity (Target PRN 10 vs Clean PRN 26)

Four data-symbol policies were generated at identical digital complex RMS (`600` counts across 4 target PRNs `10, 25, 28, 32`) and correlated offline against Target PRN 10 and Clean non-target PRN 26:

| Waveform Mode | Data Multiplier $D_k(t)$ | Target PRN 10 (1 ms) | Target PRN 10 (20 ms) | Clean PRN 26 (1 ms) | Clean PRN 26 (20 ms) | 1 ms Selectivity |
|---|---|---:|---:|---:|---:|---:|
| `constant` (`matchedgen`) | Constant $+1$ (0 bps) | 300.1 | 300.0 | 16.1 | 1.9 | **+25.4 dB** |
| **`rand50`** | Random $\pm 1$ every 20 ms (50 bps) | 297.6 | 297.6 | 16.2 | 2.3 | **+25.3 dB** |
| `rand1ms` | Random $\pm 1$ every 1 ms (1000 bps) | 169.9 | 31.7 | 14.5 | 3.1 | **+21.4 dB** |
| `legacy_noise` (`jam_noise`) | Per-sample Gaussian noise (2.5 MHz) | 10.1 | 1.7 | 10.4 | 2.8 | **-0.2 dB** |

Multiplying per-sample white noise by a $\pm 1$ C/A sequence yields flat wideband noise with **no PRN selectivity** (`-0.2 dB`). Keeping each random $\pm 1$ bit constant for 20 ms (`rand50`) preserves the full 1 ms and 20 ms C/A correlation gain on the targeted PRNs.

## 3. Waveform Comparison Suite (Runs 0–6)

Every run completed with zero UHD underruns, late packets, or sequence errors (`U=0 L=0 S=0, blade_err=0`) on fresh forward GPS epochs (no cached ephemeris on targeted PRNs):

| Run | Mode | Gains (X300 / bladeRF) | Target PRNs | Target Result on ZED-F9P | Clean Non-Target PRNs | PVT Fix | L1 AGC / Spoof |
|---|---|---|---|---|---|---|---|
| **0** | Clean baseline | `3 dB` / muted | none | — | 9 tracked, 7 used (`29–35 dB-Hz`) | **3D** (7 SVs, `6.9 m`) | `25.7%` / `not detected` |
| **1** | `constant` (overdriven) | `8 dB` / `vga1=-4, vga2=6` | `16,26,27,31` | Caught **49–51 dB-Hz**, `used=false` | Drowned by 29–33 dB-Hz cross-corr ghosts | **no fix** | `12.9%` / `unknown` |
| **1b** | `constant` (`matchedgen`) | `12 dB` / `vga1=-12, vga2=0` | `4,16` | Caught **54 dB-Hz**, `unusable`, `used=false`, no eph | **4/4 clean used** (`32–39 dB-Hz`), plus 8 phantom ghosts (`32–35 dB-Hz`) | **3D** (4 SVs) | `21.4%` / `indicated` |
| **2** | **`rand50`** | `12 dB` / `vga1=-10, vga2=0` | `1,2,7,30` | **All 4 caught 52 dB-Hz**, `unusable`, `used=false`, no eph | `G8,9,14,16,17` at `30–34 dB-Hz`, `carrier lock`; **0 ghosts** | `no fix` (at t=53 s) | `21.4%` / **`not detected`** |
| **2b** | `rand50` (lower J/S) | `12 dB` / `vga1=-16, vga2=0` | `1,2,7,30` | `G1,7,30`: **49 dB-Hz**, `used=false`; `G2` escaped to auth peak (`43 dB-Hz`, `used=true`) | **4/4 clean used** (`38–40 dB-Hz`) | **3D** (5 SVs, `3.4 m`) | `21.4%` / `indicated` |
| **3** | `rand1ms` | `12 dB` / `vga1=-12, vga2=0` | `1,22,30` | Caught **33–40 dB-Hz**, `unusable`, `used=false`, no eph | `G2,14,17,19` at **35–43 dB-Hz**, `carrier lock` | `no fix` (at t=40 s) | `21.4%` / `indicated` |
| **4** | `legacy_noise` (neg. ctrl) | `12 dB` / `vga1=-12, vga2=0` | `1,22,30` | **NOT jammed**: `G1=40, G22=41, G30=43 dB-Hz`, **`used=true`, eph decoded** | `G14,17,19` used (`40–44 dB-Hz`) | **3D** (6 SVs, `2.7 m`) | `21.4%` / `indicated` |
| **5** | **`rand50` PVT denial** | `12 dB` / `vga1=-8, vga2=0` | `10,23,25,26,28,31,32` | **All 7 caught at 50 dB-Hz**, `unusable`, **`used=false`, no eph** | Only `G12,13` clean (`30 dB-Hz`, `<4` SVs), **0 ghosts** | **no fix** (`0` SVs) | `21.4%` / **`not detected`** |
| **6** | **`rand50` mid-run onset** | `12 dB` / mute 48 s -> `vga1=-10` | `4,8,16,27` | 3/4 knocked out of active 3D fix (`G4=46`, `G16=45 res=-745 m`, `G27=52 res=-3277 m`, `used=false`); zenith `G8` (`81°`) held auth lock | `G2,7,9` stayed `used=true` (`37–40 dB-Hz`) | **3D** (4 SVs) | `21.4%` / `critical` -> `indicated` |

## 4. Recorded `.ubx` PVT-Denial and Automatic-Recovery Proof

Two continuous raw UBX binary recordings were captured under `analysis-output/runs/rand50-proof-20261229/` (git-ignored) and independently verified frame-by-frame (sync bytes + UBX Fletcher-8 checksums):

| Recording | Frames / Bad Checksums | SHA-256 |
|---|---|---|
| `exp1_selective_4of8.ubx` (69,012 B) | 583 / 0 | `ab565c897c1973ba11417ed644bf3308274f961afcecf1b36960075cdd05629e` |
| `exp2_pvt_denial_and_recovery.ubx` (113,444 B) | 815 / 0 | `163bdf14a2f11f85959ca4c072218659eef5e0b0d23833ecba5e32eb06c4c04f` |

### Primary proof: Exp 2 — 135 s continuous run (`rand50` ON `0–66 s`, OFF `67–130 s`)

- **X300 RF B (`gain = 12 dB`)**: continuous clean 8-SV constellation (`2026-12-19 06:00:00`, Hanoi `21.0046121°N, 105.8464833°E`, SVs above 5°: `G2, G4, G7, G8, G9, G16, G27, G31`) for all 135 s without interruption.
- **bladeRF (`vga1 = -9, vga2 = 0`)**: `rand50` active on **6 target PRNs (`G4, G8, G9, G16, G27, G31`)** for the first 75 s of the file (`t_rel = 0..66 s` from first receiver lock), then digital zeros for the remaining 60 s (`t_rel = 67..130 s`). Clean non-target PRNs **`G2` and `G7`** were left unjammed throughout.

| Observable (Decoded Directly from Binary `.ubx`) | Phase 1: `rand50` ON (`t_rel = 0..66 s`) | Phase 2: `rand50` OFF (`t_rel = 67..130 s`, X300 Unchanged) |
|---|---|---|
| **PVT Fix (`NAV-PVT`)** | **`0 / 67` epochs** (`fixType = 0`, `numSV = 0`) | **`31` epochs of 3D Fix** starting at `t_rel = 100 s` (`numSV = 7`, `min hAcc = 3.78 m`, median `21.0045933°N, 105.8464957°E`, **2.4 m** from true coords) |
| **6 Targeted PRNs (`G4, G8, G9, G16, G27, G31`)** | Caught at **`48–52 dB-Hz`**, **0/6 decoded fresh ephemeris**, **0/6 used** | Drop to authentic `35–47 dB-Hz` at `t_rel = 67 s`; **all 6 decode ephemeris at `t_rel = 100 s`** (34 s = one 30 s LNAV frame + sync); `G4, G8, G9, G16, G27` enter 3D PVT |
| **2 Clean Non-Target PRNs (`G2, G7`)** | `G2` (`34 dB-Hz`) decoded valid ephemeris at `t_rel = 39 s` while `rand50` was active; `G7` tracked at `34 dB-Hz` | Both enter the 7-SV 3D fix (`used = true`) |
| **RF Front-End (`MON-RF` L1 AGC)** | Flat **`21.4%`** | Flat **`21.4%`** (zero change at shutoff) |

## 5. Key Engineering Takeaways

1. **`rand50` is strictly cleaner than `constant_positive`**: random 50 bps BPSK flips preserve the full 20 ms target correlation peak (~50–52 dB-Hz) while breaking multi-bit coherent integration of Gold-code cross-correlation sidelobes — eliminating the 8 phantom PRN ghosts seen with `constant_positive` in Run 1b.
2. **Legacy `gpssim.c -A jam_noise` is non-selective**: confirmed live in Run 4, where all 3 "targeted" PRNs decoded ephemeris normally and entered a 6-SV 3D fix (`hAcc = 2.7 m`).
3. **J/S operating window**:
   - Below ~`+6 dB` per PRN (Run 2b), ZED-F9P can reject the undecodable jammer peak and fall back to the secondary authentic peak.
   - Between ~`+10 dB` and `+16 dB` per PRN (`vga1 = -12` to `-8`), targeted PRNs are 100% captured (`used = false`, no ephemeris), L1 AGC stays uncompressed (`21.4%`), and unjammed PRNs decode normally.
   - Above ~`+20 dB` per PRN (Run 1), L1 AGC compresses (`12.9%`) and Gold-code cross-correlation sidelobes (~`-24 dB` per PRN) degrade the rest of the constellation.
