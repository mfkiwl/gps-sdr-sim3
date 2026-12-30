---
icon: lucide/rocket
---

# Get started

These steps need a C compiler and `make`. They use no radio and transmit nothing.

## 1. Build

```sh
make all     # gps-sdr-sim, jammergen, matchedgen, iqmix
make test    # unit tests
```

The programs that drive a radio are built separately, because they need extra libraries:

```sh
make x300tx     # needs UHD and Boost
make bladetx    # needs libbladeRF
make jammertx   # needs libbladeRF
```

## 2. Generate a clean GPS signal

The repository includes a small navigation file from 3 January 2025:

```sh
./gps-sdr-sim -e tests/fixtures/brdc0030.25n \
  -l 21.0047844,105.8460541,22 \
  -d 10 -b 16 -o gpssim.bin -v
```

This writes 10 seconds of 16-bit I/Q at 2.6 Msps, about 100 MB. Git ignores `*.bin`.

| Option | Meaning |
|---|---|
| `-e` | RINEX navigation file |
| `-l` | Latitude, longitude, height |
| `-d` | Duration in seconds |
| `-b` | I/Q bits: 1, 8 or 16 |
| `-s` | Sample rate in Hz, default 2600000 |
| `-t` | Start time, `YYYY/MM/DD,hh:mm:ss` |
| `-P` | Generate only these PRNs |

Run `./gps-sdr-sim --help` for the full list.

## 3. Next step

- To add interference offline, see [Jamming datasets](tools/jamming-dataset.md).
- To use the X300, see the [x300tx overview](x300tx/index.md).
- To learn what the program does inside, see the
  [signal generation pipeline](concepts/signal-generation-pipeline.md).
