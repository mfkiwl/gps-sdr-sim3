---
icon: lucide/terminal
---

# x300tx revive commands

Straightforward, step-by-step commands for **live revive PRN transmission** on a USRP X300
with PRS10C 10 MHz (`REF IN`) and live-sky ZED-F9K/F9P 1 PPS (`PPS/TRIG IN`).

!!! warning "Controlled RF path only"

    Steps 0–4 do **not** transmit RF. Run them first and verify your conducted or shielded
    RF path before running Step 5.

## Step 0 — Build and verify host clock & serial port

`--gps-pps` uses your host UTC clock solely to disambiguate the integer second of each
`TIM-TP` label against `--pps-host-utc-bound-sec 0.2`.

```bash
make x300tx revive_candidates

# Check host UTC offset (must be unsmeared and |offset| + uncertainty < 0.2 s)
sntp -t 3 time.apple.com

# Find the live-sky reference F9K/F9P serial port
/usr/bin/python3 -m serial.tools.list_ports -v
```

!!! tip "If `NAV-TIMEGPS` is disabled on the reference receiver"

    Stop any bridge or reader first, then enable `NAV-TIMEGPS` (`0x01 0x20`) at 1 Hz in RAM:

    ```bash
    uvx --from pyubxutils==1.0.6 ubxsetrate \
      --port /dev/cu.usbmodem11301 --baudrate 115200 \
      --msgClass 0x01 --msgID 0x20 --rate 1
    ```

    After a fresh F9K power-up, wait until its time pulse locks (valid leap seconds and
    `TIM-TP` flowing) before running `--check-pps`.

## Step 1 — Start the UBX TCP bridge (Terminal 1)

Keep this running for the whole session. `--pps` adds read-only `TIM-TP`, `CFG-TP5`,
`CFG-VALGET` (`CFG-TP-*` fallback for F9K), and `NAV-TIMELS` polls without modifying
receiver configuration:

```bash
/usr/bin/python3 tools/ubx_tcp_bridge.py \
  --serial /dev/cu.usbmodem11301 --baud 115200 \
  --host 127.0.0.1 --port 5019 --pps
```

## Step 2 — Freeze RINEX and pick absent PRNs (Terminal 2)

Freeze a copy of a RINEX navigation file covering the past 4–8 hours in an ignored run
directory, then run [`revive_candidates`](../tools/revive-candidates.md):

```bash
mkdir -p analysis-output/runs
RUN_DIR="$(mktemp -d "$PWD/analysis-output/runs/revive-XXXXXX")"
cp hour3510.26n "$RUN_DIR/navigation.26n"
shasum -a 256 "$RUN_DIR/navigation.26n"

# Scan for revivable PRNs that are absent from the live sky (36 s warmup)
./revive_candidates \
  -e "$RUN_DIR/navigation.26n" \
  -l 21.0046121,105.8464833,17.0 \
  --ublox-tcp 127.0.0.1:5019 \
  --ublox-record "$RUN_DIR/candidates.ubx"
```

Pick PRNs with status **`OK`** (never `LIVE_OBS` or `LIVE_WEAK`). Set your variables for
the rest of the commands below (replace the example PRNs `10,23,24,25` with your `OK` rows):

```bash
NAV_FILE="$RUN_DIR/navigation.26n"
LOC="21.0046121,105.8464833,17.0"
PRNS="10,23,24,25"
SYNTH="10:revive,23:revive,24:revive,25:revive"
```

## Step 3 — Check UBX time and hardware PPS (no RF)

```bash
# 3a. Verify live GPS time and receiver identity (does not open UHD)
./x300tx --check-time \
  --ublox-tcp 127.0.0.1:5019 \
  --ublox-warmup-sec 15

# 3b. Verify PRS10C 10 MHz lock + 3 consecutive hardware PPS / TIM-TP pairs (no TX)
./x300tx --check-pps \
  --ublox-tcp 127.0.0.1:5019 \
  --addr 192.168.10.2 \
  --clock-source external --time-source external \
  --pps-host-utc-bound-sec 0.2 \
  --ublox-warmup-sec 15 \
  --manifest "$RUN_DIR/check-pps.json"
```

!!! note "`--check-pps` resets the X300 local time counter"

    Run `--check-pps` only when no other program is using the X300.

## Step 4 — Check revive rendering and start deadline (no RF)

Exercises the exact RINEX revive scan, PPS epoch association, prebuffer rendering, and
timed start margin without opening a TX streamer:

```bash
./x300tx \
  --ublox-time-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  -e "$NAV_FILE" -l "$LOC" \
  -P "$PRNS" -S "$SYNTH" \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --clock-source external --time-source external \
  --rate 2500000 --gain 0 -d 180 \
  --start-lead-sec 2 --prebuffer 50 \
  --check-start \
  --manifest "$RUN_DIR/check-start.json"
```

*(Optional offline check without UHD/PPS: replace `--gps-pps --pps-host-utc-bound-sec 0.2 --check-start` with `--dry-run -d 1`.)*

## Step 5 — Live revive transmission

Inspect `$RUN_DIR/check-start.json` first, confirm your DUT recorder is running, then transmit.
**Do not pass `-t`, `--gps-week`, `--gps-tow`, `--delivery-delay-sec`, or `--model-time-offset-sec`**
in `--gps-pps` mode.

### Finite run (recommended first — e.g. 180 s)

```bash
./x300tx \
  --ublox-time-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  -e "$NAV_FILE" -l "$LOC" \
  -P "$PRNS" -S "$SYNTH" \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --clock-source external --time-source external \
  --rate 2500000 --gain 0 -d 180 \
  --start-lead-sec 2 --prebuffer 50 \
  --manifest "$RUN_DIR/revive-tx.json"
```

### Continuous stream until `Ctrl-C`

Use `--stream` only after finite runs complete with zero `U`/`L`/`S` continuity errors:

```bash
./x300tx \
  --ublox-time-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  -e "$NAV_FILE" -l "$LOC" \
  -P "$PRNS" -S "$SYNTH" \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --clock-source external --time-source external \
  --rate 2500000 --gain 0 --stream \
  --start-lead-sec 2 --prebuffer 50 \
  --manifest "$RUN_DIR/revive-stream.json"
```

!!! tip "Optional RF-path delay compensation"

    Start with default `--tx-path-delay-sec 0 --sky-path-delay-sec 0` (baseline). If you
    have a measured TX-chain or sky-branch delay to test, pass `--tx-path-delay-sec <sec>`
    (advances model epoch) or `--sky-path-delay-sec <sec>` (subtracts from model epoch)
    into a fresh `$RUN_DIR` and manifest. Keep baseline and delay trials separate.

## Step 6 — Verify the run manifest

Check these fields in `$RUN_DIR/revive-tx.json`:

| Manifest field | Expected value | Meaning |
|---|---|---|
| `epoch_association` | `"ublox_tim_tp_hardware_pps"` | Sample zero came from verified hardware PPS + `TIM-TP` |
| `pps_latch_verified` | `true` | Local X300 PPS latch verified |
| `pps_epoch_association_verified` | `true` | 3 consecutive hardware edges paired with GPS labels |
| `live_start_plan.pps_epoch_association` | Frozen `(H_ref, GPS week/TOW)` | Immutable reference + host UTC bound + `pulse_config_source` |
| `transport.failure_reason` | `""` (empty) | Zero underflow (`U`), late (`L`), or sequence (`S`) errors |
| `gps_alignment_verified`, `rf_alignment_verified` | `false` | Expected: end-to-end RF arrival delay is uncalibrated unless separately measured |
