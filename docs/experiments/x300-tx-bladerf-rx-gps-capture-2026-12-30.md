---
subtitle: "2026-12-30"
---

# X300 TX to bladeRF RX GPS capture (2026-12-30)

This page documents a two-SDR GPS L1 C/A transmit-and-capture test inside an in-house
shielded box: a USRP X300 (`RF B`, `TX/RX`) transmits simulated GPS L1 C/A baseband I/Q
and a Nuand bladeRF x40 (`RX1`) records raw `SC16_Q11` baseband I/Q to disk.

!!! warning "Controlled RF only"

    Transmit only inside verified shielding or over a qualified conducted path. Never
    transmit GPS signals in the open air. Start with conservative TX gain (`0 dB` on the
    X300 with `gps-sdr-sim -b 16` output at `-36.4 dBFS`) and check the RX baseline and
    peak ADC counts before raising gain, so the bladeRF RX front end is not overdriven.

!!! note "Dated bench status (2026-12-30)"

    This test used untethered internal oscillators (`--ref internal` on the X300 and a
    volatile VCTCXO trim on the bladeRF). `gps_alignment_verified` and
    `rf_alignment_verified` remain `false`. Re-enumerate devices before a new run.

## Bench hardware

| Role | Device | Identifiers | RF port and settings |
|---|---|---|---|
| TX | Ettus USRP X300 | `addr=192.168.10.2`, serial `32244B4`, FPGA `HG`, UBX-40 v2 slot B (`3225034`) | Channel 1 (`RF B`), `TX/RX`, `ref=internal`, `1575.42 MHz`, `2.5 Msps`, `gain=0 dB` |
| RX | Nuand bladeRF x40 (`bladerf1`) | USB Bus 2 Addr 8 (SuperSpeed), serial `270c4bef62ded4be1bd9c822a60306a5`, 40 KLE FPGA | `RX1`, `1575.42 MHz`, `2.5 Msps`, `BW=2.5 MHz`, `lna=6 dB`, `rxvga1=20 dB`, `rxvga2=6 dB`, volatile `trimdac=39880` (`0x9bc8`; flash stays `0xa091`) |

!!! info "Why X300 RF B (`--channel 1`)"

    Use `RF B` (`--channel 1 --ant TX/RX`). A/B swap testing in the
    [2026-12-07 dual-SDR split experiment](dual-sdr-split-gps-experiment-2026-12-07.md)
    showed that `RF A` did not deliver TX RF.

## Tool choices

### Transmit (USRP X300)

| Program | Build target | When to use |
|---|---|---|
| `./tx` (`./tx_samples_from_file`) | `make tx` | **Used here.** Replays a pre-generated `SC16` `.bin` file from `gps-sdr-sim`. Works with `--ref internal` (no 10 MHz or 1 PPS required) or `--ref external`. |
| `./x300tx` | `make x300tx` | Generates GPS I/Q live from RINEX or UBX without an intermediate `.bin` file, **but requires external 10 MHz and 1 PPS** (`--clock-source external/gpsdo`). See the [x300tx overview](../x300tx/index.md). |

### Receive (bladeRF)

| Method | When to use |
|---|---|
| `bladeRF-cli -s <script>` | **Used here.** Reproducible capture with LNA/VGA/trimdac setup, `cal lms`, `cal dc rx`, and large USB buffers (`samples=32768 buffers=128 xfers=32`). Writes raw interleaved `int16` `SC16_Q11` (`-2048..+2047`). |
| `bladeRF-cli -e "..."` | Short inline capture without a script file. |
| Custom `libbladeRF` (`bladerf_sync_rx`) | Needed only for `BLADERF_FORMAT_SC16_Q11_META` hardware sample timestamps or a single combined X300-TX + bladeRF-RX binary (similar to `player/tx_x300_bladerf.cpp`). |

See [Tools](../tools/index.md) for the full list of transmit and analysis programs.

## Runbook

### 1. Enumerate devices

```sh
uhd_find_devices
bladeRF-cli -p
```

### 2. Freeze navigation data and generate GPS I/Q

`2.5 Msps` divides the X300 200 MHz clock cleanly (`200e6 / 80`) and is natively supported
by the bladeRF with zero fractional PLL offset. See [Get started](../getting-started.md)
for `gps-sdr-sim` option details.

```sh
RUN_DIR="analysis-output/runs/x300-tx-bladerf-rx-20261230"
mkdir -p "$RUN_DIR"
cp hour3510.26n "$RUN_DIR/navigation.26n"

./gps-sdr-sim \
  -e "$RUN_DIR/navigation.26n" \
  -l 21.0046121,105.8464833,17.0 \
  -t 2026/12/17,00:00:00 \
  -s 2500000 -b 16 -d 60 \
  -o "$RUN_DIR/gps_tx_60s_2p5m.bin"
```

### 3. Record a bladeRF RX baseline (TX off)

Capture 2 s with the X300 idle to check the bladeRF noise floor and confirm zero clipping
before transmitting.

```text title="bladerf_rx_baseline.script"
set trimdac 39880
set frequency rx1 1575420000
set samplerate rx1 2500000
set bandwidth rx1 2500000
set lnagain 6
set rxvga1 20
set rxvga2 6
cal lms
cal dc rx
rx config file=analysis-output/runs/x300-tx-bladerf-rx-20261230/bladerf_rx_baseline.sc16 format=bin n=5000000
rx start
rx wait
```

```sh
bladeRF-cli -s "$RUN_DIR/bladerf_rx_baseline.script"
```

### 4. Transmit on X300 and record on bladeRF

Save the 45 s bladeRF RX script (`n=112500000` samples = `45 s × 2.5 Msps`; use `n=0` to
record until `Ctrl-C`):

```text title="bladerf_rx_x300_45s.script"
set trimdac 39880
set frequency rx1 1575420000
set samplerate rx1 2500000
set bandwidth rx1 2500000
set lnagain 6
set rxvga1 20
set rxvga2 6
cal lms
cal dc rx
rx config file=analysis-output/runs/x300-tx-bladerf-rx-20261230/bladerf_rx_x300_45s.sc16 format=bin n=112500000 samples=32768 buffers=128 xfers=32
rx start
rx wait
```

Run both radios in parallel. Start TX first, wait about 4 s until
`Checking TX: TXLO: locked ...` appears, then start RX so the capture falls inside the TX
window.

=== "Terminal 1: USRP X300 TX (60 s)"

    ```sh
    ./tx --args addr=192.168.10.2 --channel 1 --ant TX/RX --ref internal \
      --rate 2500000 --freq 1575420000 --gain 0 --type short \
      --file "$RUN_DIR/gps_tx_60s_2p5m.bin"
    ```

=== "Terminal 2: bladeRF RX (45 s)"

    ```sh
    bladeRF-cli -s "$RUN_DIR/bladerf_rx_x300_45s.script"
    ```

### 5. Verify the captured I/Q

=== "Quick stats & PCPS acquisition"

    ```sh
    processing/.venv/bin/python "$RUN_DIR/verify_bladerf_iq.py" \
      "$RUN_DIR/bladerf_rx_x300_g0.sc16" \
      "$RUN_DIR/bladerf_rx_baseline.sc16" \
      analysis-output/runs/usrp-rx-check-20261229/gps_tx_2p5m.bin 2.0
    ```

=== "Full tracking, LNAV parity & 3D PVT"

    ```sh
    processing/.venv/bin/python "$RUN_DIR/track_and_decode_gps.py" \
      "$RUN_DIR/bladerf_rx_x300_45s.sc16" \
      "$RUN_DIR/navigation.26n" 26.0
    ```

## Measured results (2026-12-30)

### Baseline vs. 6.0 s TX/RX acquisition

TX input was `gps_tx_2p5m.bin` (`19.90 s`, `2.5 Msps`, 11 PRNs, Complex RMS `496.1` =
`-36.40 dBFS` in 16-bit scale) sent on X300 `RF B` at `gain = 0 dB`.

| Metric | Baseline (`bladerf_rx_baseline.sc16`, 2.0 s) | Capture (`bladerf_rx_x300_g0.sc16`, 6.0 s) |
|---|---:|---:|
| Samples / size | `5,000,000` (`20.0 MB`) | `15,000,000` (`60.0 MB`) |
| Complex RMS (`12-bit dBFS`, FS `2048`) | `90.59` (`-27.08 dBFS`) | `378.18` (`-14.67 dBFS`, **+12.41 dB**) |
| I / Q min..max | `-330..350` / `-350..334` | `-1363..1342` / `-1300..1308` |
| 12-bit clips (`\|I\|,\|Q\| >= 2040`) | `0` | **0** |
| I/Q std ratio / correlation | `1.0112` / `-0.0325` | `1.0083` / `-0.0322` |
| 0.5 s RMS timeline | `90.2 – 90.9` | `374.6 – 382.6` |
| Acquired TX PRNs (`10 ms` PCPS, `±12 kHz`) | — | **11 / 11** (`1, 2, 10, 12, 13, 23, 25, 26, 28, 31, 32`) |
| TX PRN peak/noise & Z-score | — | `22.2 – 178.3` (`Z = 51.5 – 388.7`, est. `43.3 – 52.5 dB-Hz`) |
| Control PRNs (`3, 4, 5, 6`) | — | `0 / 4` (noise floor `3.6 – 5.2`) |
| Median RX − TX Doppler offset | — | **0 Hz** (spread `250 Hz`, 1 FFT bin) |

### 45.0 s tracking, IS-GPS-200 LNAV parity and 3D PVT fix

`bladerf_rx_x300_45s.sc16` (`112,500,000` samples, `450 MB`, **0 clips**) held RMS
`395 – 399` across `t = 0..29 s`, tapered at `t = 30 s` (`291`) when the 60 s TX ended,
and dropped cleanly to idle noise (`80 – 106`).

Tracking the 7 highest-elevation PRNs over 26.0 s with `track_and_decode_gps.py`:

| PRN | Acq freq (Hz) | Acq p/n | Tracked `f0 -> f1` (Hz) | VSM C/N0 (dB-Hz) | Subframes decoded | IS-GPS-200 parity |
|---:|---:|---:|---:|---:|---|---|
| 10 | `-1150.0` | `160.9` | `-1151.9 -> -1179.9` | `42.8` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 28 | `-380.0` | `132.7` | `-394.4 -> -414.5` | `42.7` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 32 | `+750.0` | `126.6` | `+756.2 -> +741.8` | `42.5` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 31 | `+1310.0` | `118.2` | `+1315.0 -> +1292.4` | `42.5` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 25 | `-1630.0` | `68.1` | `-1630.1 -> -1657.3` | `42.2` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 26 | `+3560.0` | `60.7` | `+3567.4 -> +3548.4` | `42.0` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| 23 | `-3100.0` | `43.9` | `-3110.7 -> -3131.5` | `41.4` | `SF2@345636s, SF3@345642s, SF4@345648s` | `30 / 30` |
| **Total** | | | | | **21 complete subframes** | **210 / 210 (100%)** |

3D PVT position solution vs. simulated truth (`21.0046121° N, 105.8464833° E, 17.0 m`):

| Capture time | SVs | Decoded GPS TOW | Solved LLH | Horiz error | Vert error* | 3D error | PR RMS |
|---:|---:|---:|---|---:|---:|---:|---:|
| `10.0 s` | 7 | `345639.378 s` | `21.004619, 105.846478, 19.3 m` | `0.94 m` | `+2.29 m` | `2.47 m` | `0.39 m` |
| `14.0 s` | 7 | `345643.378 s` | `21.004608, 105.846485, 19.8 m` | `0.48 m` | `+2.80 m` | `2.84 m` | `0.38 m` |
| `18.0 s` | 7 | `345647.378 s` | `21.004620, 105.846480, 18.8 m` | `0.91 m` | `+1.80 m` | `2.02 m` | `0.43 m` |
| `22.0 s` | 7 | `345651.378 s` | `21.004616, 105.846479, 20.5 m` | `0.69 m` | `+3.45 m` | `3.52 m` | `0.29 m` |

*\*The ~2–3 m vertical offset is expected because `track_and_decode_gps.py` does not apply
the Klobuchar ionospheric model that `gps-sdr-sim` includes by default.*

## Caveats and troubleshooting

!!! tip "bladeRF 12-bit `SC16_Q11` scaling and buffer flags"

    - `bladeRF-cli` writes 12-bit ADC counts (`-2048..+2047`) inside `int16_t` containers.
      Check clipping against `±2040`, not `±32760`. At X300 `gain = 0 dB` with
      `lna=6, rxvga1=20, rxvga2=6`, peak counts were `±1363` (~3.5 dB headroom). Lower
      `rxvga1` or `rxvga2` if you raise X300 TX gain.
    - Use `samples=32768 buffers=128 xfers=32` in `rx config` (not `buflen=` or
      `transfers=`).

- **Untethered oscillator drift:** With volatile `set trimdac 39880`, initial RX − TX
  offset was within `±250 Hz`, and combined orbital plus free-running oscillator drift was
  `~20–28 Hz` over 24 s (tracked cleanly by a 20 Hz PLL). Use a shared 10 MHz reference
  for phase-coherent or long-duration timing runs.
- **Local `gnss-sdr` binary (2026-12-30):** `/usr/local/bin/gnss-sdr` failed to launch due
  to a stale Homebrew `abseil` dylib link (`libabsl_flags_parse.2508.0.0.dylib` missing
  after an upgrade to `abseil/20260107.1`). After rebuilding or relinking `gnss-sdr`,
  `analysis-output/runs/x300-tx-bladerf-rx-20261230/gnss-sdr-bladerf-rx.conf` is ready to
  decode `bladerf_rx_x300_45s.sc16` at `2.5 Msps` `ishort`.

## Run artifacts

Stored under `analysis-output/runs/x300-tx-bladerf-rx-20261230/` (git-ignored):

| File | Description |
|---|---|
| `navigation.26n` | Frozen copy of `hour3510.26n` (`2026-12-17`) |
| `gps_tx_60s_2p5m.bin` | 60 s simulated GPS L1 C/A TX I/Q (`2.5 Msps`, `SC16`) |
| `bladerf_rx_baseline.script`, `bladerf_rx_baseline.sc16` | 2.0 s idle bladeRF RX baseline |
| `bladerf_rx_x300_g0.script`, `bladerf_rx_x300_g0.sc16` | 6.0 s RX capture during X300 `0 dB` TX |
| `bladerf_rx_x300_45s.script`, `bladerf_rx_x300_45s.sc16` | 45.0 s RX capture (30 s active TX) |
| `verify_bladerf_iq.py` | 12-bit I/Q health and PCPS PRN acquisition verifier |
| `track_and_decode_gps.py` | DLL/PLL tracker, IS-GPS-200 LNAV parity checker and 3D PVT solver |
| `gnss-sdr-bladerf-rx.conf` | Ready-to-use `gnss-sdr` config for `2.5 Msps` `ishort` bladeRF I/Q |
