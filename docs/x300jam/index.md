---
icon: lucide/crosshair
---

# x300jam overview

`x300jam` (`player/x300jam.cpp`) is a dedicated USRP X300 transmitter for **PRN-selective
GPS L1 C/A matched-code jamming** using the **`rand50`** method. Give it a target PRN list
(`--prns`) and a live u-blox TCP bridge (`--ublox-tcp`); it pulls live ephemeris, position,
GPS time, and PPS labels from the reference receiver and transmits using the same PRS10C
external 10 MHz + GPS 1 PPS timing engine as [`x300tx`](../x300tx/index.md).

!!! warning "Controlled RF path only — no software interlock"

    `x300jam` intentionally omits `--confirm-controlled-rf`, `--calibration-id`, and
    `--manifest` flags to keep experiment commands minimal. **Containment is not enforced
    by software.** Transmit only over a qualified conducted path (with measured attenuation
    and appropriate DC isolation) or inside verified RF shielding. Never radiate GPS-band
    interference over the air.

## Wiring

Wiring is identical to [`x300tx`](../x300tx/index.md):

<div class="wiring">
<svg viewBox="0 0 780 282" role="img" aria-label="Wiring: PRS10C 10 MHz to X300 REF IN. Live-sky u-blox TIMEPULSE0 to X300 PPS/TRIG IN. The same u-blox over USB to ubx_tcp_bridge.py --pps, then x300jam, then I/Q to the X300. X300 TX/RX to a conducted or shielded DUT path.">
<defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0 8 4 0 8z" fill="context-stroke"/></marker></defs>
<rect x="1" y="1" width="176" height="56" rx="6"/>
<text x="89" y="34" class="t">PRS10C</text>
<rect x="1" y="98" width="176" height="64" rx="6"/>
<text x="89" y="126" class="t">u-blox F9K/F9P</text>
<text x="89" y="146">live sky only</text>
<rect x="392" y="1" width="186" height="161" rx="6"/>
<text x="404" y="34" class="l">REF IN</text>
<text x="485" y="86" class="t">USRP X300</text>
<text x="404" y="135" class="l">PPS/TRIG IN</text>
<rect x="654" y="38" width="125" height="88" rx="6"/>
<text x="716" y="66" class="t">DUT</text>
<text x="716" y="88">conducted or</text>
<text x="716" y="106">shielded path</text>
<rect x="250" y="222" width="328" height="58" rx="6"/>
<text x="414" y="246" class="t">x300jam on the host</text>
<text x="414" y="267" class="m">ubx_tcp_bridge.py --pps</text>
<path d="M178 29H390"/><text x="284" y="20">10 MHz</text>
<path d="M178 130H390"/><text x="284" y="121">TIMEPULSE0, 1 PPS</text>
<path class="d" d="M89 163V251H248"/><text x="168" y="242">USB, UBX</text>
<path class="d" d="M485 221V164"/><text x="497" y="197" class="l">I/Q</text>
<path class="r" d="M579 82H652"/><text x="615" y="72">TX/RX</text>
</svg>
</div>

The transmit port is TX/RX on channel 0 or 1. It connects only to an attenuated conducted
path or a shielded DUT.

Keep the live-sky reference receiver isolated from transmitted RF so `x300jam` never
couples back into its own reference antenna.

## The `rand50` method

- **`rand`** — independent pseudo-random BPSK data bits ($\pm 1$) instead of a valid GPS
  LNAV message or a constant $+1$.
- **`50`** — **50 bps** (1 bit every **20 ms** = 20 full 1 ms C/A code periods), matching
  the GPS L1 C/A navigation bit rate.

For a target PRN set $\mathcal{T}$ of size $N = |\mathcal{T}|$ at sample rate $F_s$:

$$
j[n] = A \cdot \text{env}[n] \cdot \frac{1}{\sqrt{N}} \sum_{k \in \mathcal{T}} d_k\!\left[\lfloor \text{epoch}_k[n] / 20 \rfloor\right] \cdot c_k(\tau_k[n]) \cdot e^{j \phi_k[n]}
$$

- $A$ is `--amplitude` in $(0, 1]$ (total active-plateau RMS full-scale; $1/\sqrt{N}$ keeps
  total power constant as $N$ varies).
- $\text{env}[n]$ is the timing window controlled by `--onset`, `--offset`, and
  raised-cosine `--ramp` (exact digital zeros outside `[onset, offset)`).
- $c_k(\tau_k[n]) \in \{-1, +1\}$ is PRN $k$'s C/A code at live code phase
  $\tau_k[n] \in [0, 1023)$, updated every 100 ms from live `RXM-SFRBX` ephemeris.
- $\phi_k[n]$ advances at PRN $k$'s live carrier Doppler $f_{d,k}$ from an independent
  deterministic initial phase (`--phase-seed`).
- $d_k[m] \in \{-1, +1\}$ flips randomly every 20 C/A wraps (`--data-seed`).

### Why `rand50` outperforms alternatives

| Property | Legacy `gpssim.c -A jam_noise` (per-sample noise × C/A) | `x300tx` / `matchedgen` (`constant_positive` $+1$ × C/A) | **`x300jam` (`rand50`)** |
|---|---|---|---|
| Offline 1 ms PRN selectivity | $-0.2\text{ dB}$ (flat white noise) | $+25.4\text{ dB}$ | **$+25.3\text{ dB}$** |
| Offline 20 ms PRN selectivity | $\approx 0\text{ dB}$ | $+44\text{ dB}$ | **$+42\text{ dB}$** |
| Receiver catches target PRNs? | No (authentic wins, 3D fix) | Yes (~54 dB-Hz, `used=false`) | **Yes (~50–52 dB-Hz, `used=false`, no ephemeris)** |
| Phantom cross-correlation ghosts | N/A | 8 phantom PRNs at 32–35 dB-Hz | **0 phantom PRNs** |
| L1 AGC compression at sweet-spot J/S | — | None (`21.4%`) | **None (`21.4%`)** |

See the full dual-SDR hardware proof in
[2026-12-29 rand50 selective PRN jamming](../experiments/rand50-selective-prn-jamming-2026-12-29.md).

## Run the checks in this order

None of these checks transmits RF:

| Step | Option | What it checks |
|---|---|---|
| 1 | `--check-time` | Live UBX receiver time, position, and target PRN ephemerides (does not open UHD) |
| 2 | `--check-pps` | PRS10C 10 MHz lock, external 1 PPS, and 3 consecutive `TIM-TP` edge associations |
| 3 | `--check-start` | Full warmup, PPS/time start plan, and `rand50` prebuffer render margin |

`--check-pps` latches the X300 time counter to zero on the next PPS edge, so run it only
when no other process is using the radio.

## Reference pages

- [Commands](commands.md): copy-pasteable preflight, finite-window, and `--stream` commands.
- [Usage](usage.md): complete CLI option tables, live kinematics, amplitude headroom, fault contracts, and troubleshooting.
- [`ubx_tcp_bridge.py`](../tools/ubx-tcp-bridge.md): the read-only USB-to-TCP bridge feeding `x300jam`.
- [PPS alignment](../x300tx/pps-alignment.md): shared hardware PPS association contract.
- [2026-12-29 rand50 experiment](../experiments/rand50-selective-prn-jamming-2026-12-29.md): dual-SDR ZED-F9P PVT-denial and recovery proof.
