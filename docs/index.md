---
icon: lucide/house
hide:
  - navigation
  - toc
  - path
---

<div class="home-hero" markdown>
<div markdown>

# GNSS Research Toolbench

This is a research fork of GPS-SDR-SIM. It generates clean GPS L1 C/A signals and
separate, well-characterized interference and spoofing test signals. The signals are
used to build and check detectors, such as the angle-of-arrival detector in the
companion `angle` repository.

[:lucide-rocket: Get started](getting-started.md){ .md-button .md-button--primary }
[:lucide-terminal: x300tx commands](x300tx/commands.md){ .md-button }

</div>
<figure class="ca-code">
  <div class="ca-code__bar">
    <button type="button" data-step="-1" aria-label="Previous PRN">&larr;</button>
    <span data-prn="1" aria-live="polite">PRN 01</span>
    <button type="button" data-step="1" aria-label="Next PRN">&rarr;</button>
  </div>
  <svg role="img" viewBox="0 0 33 31"></svg>
  <figcaption>The C/A code of one satellite: 1,023 chips, repeated every millisecond. Filled squares are 1.</figcaption>
</figure>
</div>

!!! warning "Controlled RF only"

    Transmit only over a conducted path with measured attenuation, or inside verified
    shielding. Never transmit GPS signals in the open air. A software flag or a low
    gain setting does not prove that the RF path is safe.

## Where to go

<div class="grid cards" markdown>

-   :lucide-radio-tower: **[x300tx](x300tx/index.md)**

    Transmit GPS scenarios and revived satellites with the USRP X300.

-   :lucide-crosshair: **[x300jam](x300jam/index.md)**

    Jam selected PRNs with the `rand50` method on the USRP X300.

-   :lucide-wrench: **[Tools](tools/index.md)**

    Find the right program or script.

-   :lucide-layers: **[Concepts](concepts/index.md)**

    Understand how the signals and the simulator work.

-   :lucide-flask-conical: **[Experiments](experiments/index.md)**

    Look up a past measurement.

-   :lucide-library: **[Research](research/index.md)**

    Read the literature notes and paper draft.

</div>

## What is not verified yet

- Absolute RF timing at the receiver under test. Manifests keep `gps_alignment_verified`
  and `rf_alignment_verified` as `false`.
- Calibrated TX-path and sky-path delays.
- Long-run agreement between the 10 MHz reference and GPS PPS.

## Edit this site

The pages are the Markdown files in `docs/`. The sidebar is the `nav` list in
`zensical.toml`.

```sh
make docs         # preview at http://localhost:8000, reloads when you save
make docs-build   # write the static site to site/
make docs-web     # write the published version to site/
```

- Put a dated report in `docs/experiments/` and add it to that section's index.
- Save figures under `docs/`. Git ignores `analysis-output/runs/`, so figures linked
  from there get lost.
- When behaviour changes, edit the existing page. Do not add a second version of it.
- Write shell examples in Bash, in a `bash` or `sh` block. The site makes the Nushell
  version. Run `make docs-check` to compare the two. It uses stand-in programs, so
  nothing real runs.
- To give a page an icon, add `icon: lucide/<name>` at the top of the file. Names are
  at [lucide.dev/icons](https://lucide.dev/icons/).
- A push to `master` that changes the docs publishes the site at
  [betty2310.github.io/gps-sdr-sim](https://betty2310.github.io/gps-sdr-sim/). Broken links
  stop the deploy.
- The published site uses Literata for text and Google Sans Code for code. Both are open
  fonts, stored in `docs/webfonts/`.
- The local preview uses Bookerly and Berkeley Mono Medium. Neither font may be shared, so
  `docs/fonts/` is not in Git. `make docs` and `make docs-build` copy them from
  `~/Library/Fonts`. Set `FONT_DIR` if yours are elsewhere.
