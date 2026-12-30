---
subtitle: "2026-12-07"
---

# Dual-SDR Split-Constellation GPS Experiment & 3-Receiver UBX Capture (2026-12-07)

## 1. Objective and RF Containment Boundary

Split a single simulated GPS L1 C/A constellation into two disjoint PRN groups and transmit both groups in parallel inside a **shielded box** (no over-the-air RF transmission), then record simultaneous raw UBX observables (`RXM-RAWX`, `RXM-SFRBX`, `NAV-PVT`, `NAV-SAT`, `NAV-SIG`, `NAV-CLOCK`, `NAV-TIMEGPS`) across three u-blox ZED-F9P receivers.

- **Containment**: Shielded box only; no open-air GPS transmission.
- **Timing/alignment caveat**: No shared external 10 MHz clock or 1 PPS cable was used (`x300-ref internal`, free-running bladeRF VCTCXO with volatile software trim). `gps_alignment_verified` and `rf_alignment_verified` remain `false`.

---

## 2. Bench Hardware Observed (2026-12-07)

Re-enumerate USB ports and UHD devices before any future run.

### Transmitters
- **USRP X300** (`addr=192.168.10.2`, serial `32244B4`, FPGA `HG`, 200 MHz master clock):
  - **RF A (`ch 0`, `TX/RX`)**: UBX-40 v2 (`Serial: 3225070`) — *did not deliver RF in A/B swap tests (see §3); `RX2` is receive-only on UBX-40 v2.*
  - **RF B (`ch 1`, `TX/RX`)**: UBX-40 v2 (`Serial: 3225034`) — **used for Group B**.
- **Nuand bladeRF** (USB `0:8`, serial `270c4bef62ded4be1bd9c822a60306a5`, stored VCTCXO trim `0xa091` / `41105`) — **used for Group A**.

### Receivers (3 × u-blox ZED-F9P, USB `VID:PID=1546:01A9`)
| Label | Serial Port | USB Location | Chip ID (`SEC-UNIQID`) | Observed Nav Rate |
|---|---|---|---|---|
| `rx1` | `/dev/cu.usbmodem1301` | `0-1.3` | `de4c8a0b99` | 1 Hz |
| `rx2` | `/dev/cu.usbmodem21301` | `2-1.3` | `a642d2909a` | 1 Hz |
| `rx3` | `/dev/cu.usbmodem21401` | `2-1.4` | `214242501b` | 5 Hz |

---

## 3. Why Custom Players Were Built (and X300 RF A Diagnostic)

1. **Stock `tx_samples_from_file` cannot send two different files**: `tx_samples_from_file.cpp` takes a single `--file` and passes the same buffer pointer to all channels.
2. **Synchronized dual-file X300 player**: Built `player/tx_dual_files.cpp` (`make tx_dual_files`), which opens a single 2-channel `uhd::tx_streamer` (`channels = {0, 1}`) with timed LO tune and a timed burst start (`md.has_time_spec = true`).
3. **X300 RF A A/B swap diagnostic**:
   - Run 1 (`RF A` = `10,13,23,31`, `RF B` = `2,12,25,28,32`, `gain=10 dB`): RF B locked 5/5 at `48–51 dB-Hz` (3D fix, ~8 m horiz error); RF A missing.
   - Run 2 (swapped: `RF A` = `2,12,25,28,32`, `RF B` = `10,13,23,31`): RF B locked 4/4 at `49–51 dB-Hz`; RF A missing.
   - Conclusion: issue is on the X300 RF A hardware path (cable/attenuator/antenna or UBX-40 slot A TX frontend).
4. **Unified X300 + bladeRF player**: Built `player/tx_x300_bladerf.cpp` (`make tx_x300_bladerf`), which initializes both SDRs first, brackets each hardware clock against host `std::chrono::steady_clock` (min-RTT of 5 probes), optionally applies a volatile bladeRF VCTCXO trim (`--blade-trimdac`), and schedules both bursts for the same host target instant plus `--blade-offset-us`.

---

## 4. Build and Run Procedure

### 4.1 Build
```bash
make gps-sdr-sim tx_dual_files tx_x300_bladerf
```

### 4.2 Enumerate Hardware
```bash
uhd_find_devices
bladeRF-cli -p
/usr/bin/python3 -m serial.tools.list_ports -v
```

### 4.3 Generate Split-Constellation IQ Files (320 s at 2.5 Msps)
`2.5 Msps` is an exact divisor of the X300's 200 MHz clock (`200e6 / 80`) and is natively supported by bladeRF. `gps-sdr-sim -P` keeps identical per-PRN gain scaling and sample timing across runs.

```bash
RUN_DIR="analysis-output/runs/dual-sdr-3rx-20261207"
mkdir -p "$RUN_DIR"
cp hour3410.26n "$RUN_DIR/navigation.26n"
shasum -a 256 "$RUN_DIR/navigation.26n"

# Group A (bladeRF): 4 PRNs
./gps-sdr-sim -e "$RUN_DIR/navigation.26n" \
  -l 21.0046121,105.8464833,17.0 -t 2026/12/07,00:00:00 \
  -s 2500000 -b 16 -d 320 -P 10,13,23,31 \
  -o "$RUN_DIR/group_a_blade_320s.bin"

# Group B (USRP X300 RF B): 5 PRNs
./gps-sdr-sim -e "$RUN_DIR/navigation.26n" \
  -l 21.0046121,105.8464833,17.0 -t 2026/12/07,00:00:00 \
  -s 2500000 -b 16 -d 320 -P 28,25,32,12,2 \
  -o "$RUN_DIR/group_b_x300_320s.bin"
```

### 4.4 How We Receive and Record All 3 ZED-F9Ps
`analysis-output/runs/dual-sdr-3rx-20261207/capture_3rx.py` opens all three serial ports in parallel threads (`115200` baud):
1. With `--cold-start`, clears flash SOS backup (`UBX-UPD-SOS`, `0x09 0x14`, `cmd=1`) and sends a cold software reset (`UBX-CFG-RST`, `0x06 0x04`, `navBbrMask=0xFFFF`, `resetMode=0x01`), then waits `2.0 s` for reboot.
2. Enables the full UBX logging set on the **USB** port (`UBX-CFG-MSG`, `0x06 0x01`, rate=1):
   - `UBX-RXM-RAWX` (`0x02 0x15`) — raw pseudoranges, carrier phase, Doppler, C/N0
   - `UBX-RXM-SFRBX` (`0x02 0x13`) — broadcast navigation subframes
   - `UBX-NAV-PVT` (`0x01 0x07`) — position/velocity/time solution
   - `UBX-NAV-SAT` (`0x01 0x35`) — satellite tracking status & C/N0
   - `UBX-NAV-SIG` (`0x01 0x43`) — per-signal tracking quality
   - `UBX-NAV-CLOCK` (`0x01 0x22`) — receiver clock bias & drift
   - `UBX-NAV-TIMEGPS` (`0x01 0x20`) — GPS week/TOW
3. Polls `UBX-SEC-UNIQID` (`0x27 0x03`) to record each receiver's hardware chip ID.
4. Writes raw binary UBX streams to `rx1_usbmodem1301.ubx`, `rx2_usbmodem21301.ubx`, and `rx3_usbmodem21401.ubx`.

### 4.5 Launch Capture and Dual-SDR TX Together (Full 5-Minute Run)
Start capture and TX together (two terminals or parallel background jobs) so the 340 s capture covers the ~15 s SDR initialization plus the entire 320 s transmission:

```bash
OUT_DIR="analysis-output/runs/dual-sdr-3rx-20261207-run2"
mkdir -p "$OUT_DIR"
cp analysis-output/runs/dual-sdr-3rx-20261207/navigation.26n "$OUT_DIR/navigation.26n"

# Terminal 1: cold-start and record all 3 ZED-F9Ps for 340 s
/usr/bin/python3 analysis-output/runs/dual-sdr-3rx-20261207/capture_3rx.py \
  --cold-start --out-dir "$OUT_DIR" --duration 340 \
  --summary-json "$OUT_DIR/rx_summary.json"

# Terminal 2: transmit Group A (bladeRF) + Group B (X300 RF B) for 320 s
./tx_x300_bladerf \
  --x300-args addr=192.168.10.2 --x300-channel 1 --x300-ant TX/RX \
  --x300-ref internal --x300-gain 3 \
  --blade-vga1 -12 --blade-vga2 0 --blade-trimdac 39880 --blade-offset-us -45 \
  --file-x300 analysis-output/runs/dual-sdr-3rx-20261207/group_b_x300_320s.bin \
  --file-blade analysis-output/runs/dual-sdr-3rx-20261207/group_a_blade_320s.bin \
  --rate 2500000 --freq 1575420000 --start-lead-sec 1.0 --duration 320
```

---

## 5. Inter-SDR Timing and Frequency Optimization Results

Using `RXM-RAWX` pseudoranges (corrected for each satellite's broadcast `af0` from `navigation.26n` and geometric range change from `gps-sdr-sim -z`) and `RXM-RAWX` carrier Doppler:

| Calibration Run | `--blade-offset-us` | `--blade-trimdac` | Tracked SVs (C/N0) | `TRUE(A − B)` Offset | Relative Freq `(A − B)` |
|---|---:|---:|---|---:|---:|
| Run 1 | `0` | `41105` (default) | 9/9 (`38–51 dB-Hz`) | `+50.2 µs` (at `t=0`) | `+423 Hz` (`+0.269 ppm`) |
| Run 2 | `+292` | `40225` | 9/9 (`44–51 dB-Hz`) | `+358.5 µs` | `+21.6 Hz` (`+0.014 ppm`) |
| Run 3 | `-58` | `40100` | 9/9 (`43–51 dB-Hz`) | `-21.8 µs` (`-6.5 km`) | `+105 Hz` (`+0.067 ppm`) |
| Run 4 | `-35` | `39880` | 9/9 (`43–50 dB-Hz`) | `+25.9 µs` (`+7.8 km`) | **`+4.6 Hz` (`+0.0029 ppm`)** |

- **Frequency match**: `--blade-trimdac 39880` (`0x9bc8`, volatile RAM write only; flash stays `0xa091`) matched bladeRF to X300 within **`+4.6 Hz` (`0.0029 ppm`)**, drifting only `0.055 µs` (~16 m) over 27 s.
- **Startup jitter floor**: Host USB/Ethernet clock bracketing (~200 µs RTT per bus) leaves a **~±20–25 µs** (`~6–7.5 km`) run-to-run startup offset between the two untethered SDRs, which prevents a single combined 9-SV 3D PVT (`fix=0`, since GPS RAIM/PVT requires `< ~0.1–0.3 µs` inter-group consistency) while still providing clean simultaneous dual-group `RXM-RAWX` / `NAV-SAT` tracking on all 9 satellites.
- **Paths to a combined 9-SV 3D PVT**: (a) closed-loop live VCTCXO slew using `RXM-RAWX` feedback to walk the ~25 µs offset smoothly through `0.000 µs`; (b) shared 10 MHz + 1 PPS hardware trigger; or (c) restoring X300 `RF A TX/RX` and using `tx_dual_files`.

---

## 6. Captured 3-Receiver Datasets

Both runs are stored under `analysis-output/runs/` (git-ignored) with full `metadata.json`:

1. **`analysis-output/runs/dual-sdr-3rx-20261207/`** (Run 1):
   - `rx1` (`de4c8a0b99`): 164 s `RAWX` overlap (9/9 SVs); `rx2` (`a642d2909a`): 164 s `RAWX` overlap (7/9 SVs); `rx3` (`214242501b`): 0 GPS SVs tracked.
2. **`analysis-output/runs/dual-sdr-3rx-20261207-run2/`** (Run 2 — full 5+ min capture):
   - `tx_x300_bladerf`: `799,750,000` samples (`319.90 s`), `U=0 L=0 S=0`, `blade_err=0`.
   - `rx1` (`de4c8a0b99`, 1 Hz): `NAV-SAT` both groups = **314 epochs** (9/9 SVs), `RAWX` both groups = 36 epochs, `SFRBX=693`, `PVT=342`.
   - `rx2` (`a642d2909a`, 1 Hz): `NAV-SAT` both groups = **316 epochs** (9/9 SVs), `RAWX` both groups = 112 epochs, `SFRBX=427`, `PVT=339`.
   - `rx3` (`214242501b`, 5 Hz): `NAV-SAT` both groups = **962 epochs** (9/9 SVs), `RAWX` both groups = 172 epochs, `SFRBX=850`, `PVT=1706`.
   - Full receiver IDs, message counts, C/N0 stats, and SHA-256 checksums are in `analysis-output/runs/dual-sdr-3rx-20261207-run2/metadata.json`.
