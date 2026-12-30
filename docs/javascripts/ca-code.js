// Draws the 1,023-chip GPS C/A code of one PRN on the home page.
(function () {
  // G2 output taps for PRN 1 to 32, from IS-GPS-200.
  const TAPS = [
    [2, 6], [3, 7], [4, 8], [5, 9], [1, 9], [2, 10], [1, 8], [2, 9],
    [3, 10], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10],
    [1, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9], [1, 3], [4, 6],
    [5, 7], [6, 8], [7, 9], [8, 10], [1, 6], [2, 7], [3, 8], [4, 9],
  ];
  const COLUMNS = 33; // 33 x 31 = 1,023
  const ROWS = 31;

  function caCode(prn) {
    const [a, b] = TAPS[prn - 1];
    const g1 = Array(10).fill(1);
    const g2 = Array(10).fill(1);
    const chips = [];
    for (let i = 0; i < 1023; i++) {
      chips.push(g1[9] ^ g2[a - 1] ^ g2[b - 1]);
      const next1 = g1[2] ^ g1[9];
      const next2 = g2[1] ^ g2[2] ^ g2[5] ^ g2[7] ^ g2[8] ^ g2[9];
      g1.pop();
      g1.unshift(next1);
      g2.pop();
      g2.unshift(next2);
    }
    return chips;
  }

  function setup() {
    const root = document.querySelector(".ca-code");
    if (!root || root.dataset.ready) return;
    root.dataset.ready = "true";
    const label = root.querySelector("[data-prn]");
    const svg = root.querySelector("svg");
    let prn = Number(label.dataset.prn);

    function draw() {
      const path = caCode(prn)
        .map((chip, i) =>
          chip ? `M${i % COLUMNS} ${Math.floor(i / COLUMNS)}h.86v.86h-.86z` : "")
        .join("");
      const name = `PRN ${String(prn).padStart(2, "0")}`;
      label.textContent = name;
      svg.setAttribute("viewBox", `0 0 ${COLUMNS - 0.14} ${ROWS - 0.14}`);
      svg.setAttribute("aria-label", `C/A code chips for ${name}`);
      svg.innerHTML = `<path fill="currentColor" d="${path}"/>`;
    }
    root.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        prn = ((prn - 1 + Number(button.dataset.step) + 32) % 32) + 1;
        draw();
      });
    });
    draw();
  }

  // document$ fires on each page change when instant navigation is on.
  if (window.document$) window.document$.subscribe(setup);
  else document.addEventListener("DOMContentLoaded", setup);
})();
