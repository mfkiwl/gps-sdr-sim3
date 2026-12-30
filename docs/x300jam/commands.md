---
icon: lucide/terminal
---

# x300jam commands

Copy-pasteable bench workflow for PRS10C 10 MHz + live-sky ZED-F9P/F9K 1 PPS. Re-enumerate
the serial port and verify physical RF containment before transmitting.

!!! warning "Controlled RF path only"

    Run the no-RF checks first. Transmit only over a qualified conducted path or inside
    verified shielding.

## 1. Build and unit tests

```bash
make x300jam
make test-x300jam
```

`make test-x300jam` runs hardware-independent checks (CLI parsing including `--check-time`
and `--lo-offset`, warmup progress formatting, fake-F9K/F9P 3-edge PPS association without
`RXM-RAWX`, clean -> `rand50` -> recovery IQ envelope, and zero-RF verification for
`--check-pps` / `--check-start`).

## 2. Check host UTC clock and start the UBX bridge

`--gps-pps` requires an unsmeared host UTC clock within `--pps-host-utc-bound-sec`
(in `(0, 0.25]`). Host UTC only disambiguates the integer second of each `TIM-TP` label;
the physical 1 PPS edge sets the fractional hardware reference.

```bash
# Read-only UTC clock check (verify |offset| + uncertainty < 0.2 s)
sntp -t 3 time.apple.com

# Enumerate serial ports
/usr/bin/python3 -m serial.tools.list_ports -v

# Terminal 1: start read-only USB -> TCP UBX bridge with --pps
/usr/bin/python3 tools/ubx_tcp_bridge.py \
  --serial /dev/cu.usbmodem111301 --baud 115200 \
  --host 127.0.0.1 --port 5019 --pps
```

See [`ubx_tcp_bridge.py`](../tools/ubx-tcp-bridge.md) for bridge details and JSON status output.

## 3. No-RF preflight checks

Run in order in Terminal 2. None of these opens a TX streamer or emits RF. Both ZED-F9P
and ZED-F9K work directly (`RXM-RAWX` is not required); during warmup `x300jam` prints
live per-PRN subframe progress (`1`/`2`/`3`/`OK`) while collecting `RXM-SFRBX` SF1–SF3:

```bash
# Step 1: check live UBX time, position, and SF1-SF3 ephemerides for target PRNs (no UHD)
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --check-time

# Step 2: check PRS10C 10 MHz lock + F9P 1 PPS + 3 consecutive TIM-TP edge associations
./x300jam \
  --ublox-tcp 127.0.0.1:5019 \
  --addr 192.168.10.2 \
  --check-pps --pps-host-utc-bound-sec 0.2

# Step 3: check full warmup + PPS start plan + rand50 prebuffer render timing
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --addr 192.168.10.2 --channel 1 --rate 2500000 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  --amplitude 0.25 --check-start
```

## 4. Dataset transmission commands

By default, `x300jam` applies `--lo-offset 5000000` (5 MHz analog LO offset) so UBX-160
LO leakage stays outside the GPS L1 passband during digital-zero windows. Adjust `--gain`
(and external inline attenuation) to match your conducted/shielded path power budget so L1
AGC stays uncompressed at the DUT.

### Clean -> `rand50` jam -> clean recovery (single finite run)

Outputs digital zeros for `0–30 s`, activates `rand50` on `G10, G25, G28, G32` for
`30–90 s` with a 10 ms raised-cosine ramp, and outputs digital zeros for `90–120 s`:

```bash
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --rate 2500000 --gain 12 --amplitude 0.25 \
  --onset 30 --offset 90 --duration 120 --ramp 0.01
```

### Immediate finite jam burst (60 s)

```bash
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --rate 2500000 --gain 12 --amplitude 0.25 \
  --duration 60
```

### Continuous stream until `Ctrl-C` (`SIGINT`/`SIGTERM`)

```bash
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --rate 2500000 --gain 12 --amplitude 0.25 \
  --stream
```

You can also pair `--stream` with `--onset` and optionally `--offset`:

```bash
# 20 s clean prefix, then continuous rand50 until Ctrl-C
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --gps-pps --pps-host-utc-bound-sec 0.2 \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --rate 2500000 --gain 12 --amplitude 0.25 \
  --onset 20 --stream
```

### Arrival-estimated start (without `--gps-pps`)

Still locks X300 to external 10 MHz and external 1 PPS by default, but maps `H_start` to
GPS time using arrival-time estimation (`x300::planLiveStart`) instead of `TIM-TP` edge
association:

```bash
./x300jam \
  --prns 10,25,28,32 \
  --ublox-tcp 127.0.0.1:5019 \
  --addr 192.168.10.2 --channel 1 --antenna TX/RX \
  --rate 2500000 --gain 12 --amplitude 0.25 \
  --duration 90
```
