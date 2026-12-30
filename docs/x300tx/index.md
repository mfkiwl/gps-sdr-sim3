---
icon: lucide/radio-tower
---

# x300tx overview (live revive PRN)

`x300tx` (`player/x300tx.cpp`) generates GPS L1 C/A baseband IQ on the host and streams it
to a USRP X300 locked to an external **10 MHz reference** (PRS10C) and **1 PPS** (live-sky
u-blox ZED-F9K / ZED-F9P).

Its primary workflow is **live revive PRN transmission**: taking satellites that are
currently **absent from the live sky**, reviving their own historical broadcast ephemerides
from a frozen RINEX archive (`-S PRN:revive`), and transmitting them on current GPS time
associated with hardware 1 PPS (`--ublox-time-tcp` + `--gps-pps`).

!!! warning "Controlled RF path only — no software interlock"

    Normal / revive `x300tx` mode has **no** `--confirm-controlled-rf` software interlock
    (and rejects matched-code-only flags). Transmit only over a qualified conducted path
    with measured attenuation and DC isolation, or inside verified RF shielding. Never
    radiate GPS signals over the air. Run the no-RF checks first.

## Wiring

<div class="wiring">
<svg viewBox="0 0 780 282" role="img" aria-label="Wiring: PRS10C 10 MHz to X300 REF IN. Live-sky u-blox TIMEPULSE0 to X300 PPS/TRIG IN. The same u-blox over USB to ubx_tcp_bridge.py --pps, then x300tx, then I/Q to the X300. X300 TX/RX B to a conducted or shielded DUT path.">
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
<text x="414" y="246" class="t">x300tx on the host</text>
<text x="414" y="267" class="m">ubx_tcp_bridge.py --pps</text>
<path d="M178 29H390"/><text x="284" y="20">10 MHz</text>
<path d="M178 130H390"/><text x="284" y="121">TIMEPULSE0, 1 PPS</text>
<path class="d" d="M89 163V251H248"/><text x="168" y="242">USB, UBX</text>
<path class="d" d="M485 221V164"/><text x="497" y="197" class="l">I/Q</text>
<path class="r" d="M579 82H652"/><text x="615" y="72">TX/RX B</text>
</svg>
</div>

- The transmit port is **RF B TX/RX** (`--channel 1`). It connects only to the conducted or
  shielded DUT path.
- Keep the reference F9K/F9P antenna seeing **authentic live sky only**; transmitted
  revive PRNs must never leak back into the reference receiver.
- USB time/pulse metadata (`ubx_tcp_bridge.py --pps`) must come from the **exact same
  receiver** whose `TIMEPULSE0` drives X300 `PPS/TRIG IN`.

## How live revive works

1. **Frozen historical RINEX (`-e`)**: supplies past broadcast ephemerides (up to 8 hours
   old; preferred 4-hour lookback, past elevation $\ge 20^\circ$).
2. **Revive transform (`-P` + `-S PRN:revive`)**: shifts each selected PRN's historical
   `toe`/`toc` to the current scenario epoch and rotates its orbital plane so its geometry
   matches its earlier visible pass. Only the PRNs listed in `-P` are rendered.
3. **Live hardware PPS timing (`--ublox-time-tcp` + `--gps-pps`)**: reads `NAV-TIMEGPS`,
   `TIM-TP`, `NAV-TIMELS`, and `CFG-TP5`/`CFG-VALGET` from the bridge, pairs 3 consecutive
   physical X300 PPS edges with GPS second labels, and freezes `(H_ref, G_ref)` before
   rendering begins.
4. **No live `RXM-RAWX` required on the reference receiver**: `--ublox-time-tcp` uses
   frozen RINEX for navigation and only needs time/pulse messages from the F9K/F9P.

## 5-step live revive workflow

Run these steps in order — steps 1 through 4 transmit **zero RF**:

| Step | Command / Tool | Purpose |
|---|---|---|
| **1** | [`tools/ubx_tcp_bridge.py --pps`](../tools/ubx-tcp-bridge.md) | Own the reference F9K/F9P USB port and fan out raw UBX + read-only PPS polls |
| **2** | [`revive_candidates --ublox-tcp`](../tools/revive-candidates.md) | Scan your frozen RINEX and pick `OK` PRNs absent from the live sky |
| **3** | `x300tx --check-time` and `--check-pps` | Verify live GPS time, PRS10C 10 MHz lock, and 3 hardware PPS edge associations |
| **4** | `x300tx --check-start` | Verify revive template scan, prebuffer latency, and hardware deadline (no TX streamer) |
| **5** | `x300tx --ublox-time-tcp ... --gps-pps` | Transmit finite (`-d`) or continuous (`--stream`) revive PRNs and inspect manifest |

## Pages in this section

- **[Revive commands](commands.md)** — straightforward, copy-pasteable commands for every step above.
- **[Options & troubleshooting](options.md)** — complete Markdown option reference, mode compatibility rules, timing equation, and troubleshooting (replaces having to dig through `guide.html`).
- **Reference** (deep dives & other modes): [PPS alignment contract](pps-alignment.md), [Revive math & scan policy](revive.md), [Clone](clone.md), [Synthetic satellites](synthetic-satellites.md), [Matched code (frozen)](matched-code.md), and the legacy [interactive HTML guide](guide.html).

!!! tip "Looking for selective PRN jamming instead?"

    For live-UBX `rand50` selective PRN jamming on the USRP X300, use the dedicated
    [`x300jam`](../x300jam/index.md) CLI.
