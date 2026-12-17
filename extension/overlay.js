// Flèche SVG superposée à l'échiquier.
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SQ = 12.5; // viewBox 100 x 100 => 8 cases de 12.5

  let svg = null;

  function ensure(board) {
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('data-nicecheck', 'arrow');
      svg.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:100;overflow:visible;';
    }
    if (svg.parentNode !== board) board.appendChild(svg);
    return svg;
  }

  // Centre d'une case ('e2') dans le repère du SVG.
  function center(name, flipped) {
    const f = name.charCodeAt(0) - 97;
    const r = name.charCodeAt(1) - 49;
    return {
      x: (flipped ? 7 - f : f) * SQ + SQ / 2,
      y: (flipped ? r : 7 - r) * SQ + SQ / 2,
    };
  }

  function arrowPoints(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len;
    const px = -uy, py = ux;
    const shaft = 1.1, head = 3.2, headLen = 4.8;
    const bx = b.x - ux * headLen, by = b.y - uy * headLen;
    return [
      [a.x + px * shaft, a.y + py * shaft],
      [bx + px * shaft, by + py * shaft],
      [bx + px * head, by + py * head],
      [b.x, b.y],
      [bx - px * head, by - py * head],
      [bx - px * shaft, by - py * shaft],
      [a.x - px * shaft, a.y - py * shaft],
    ]
      .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
      .join(' ');
  }

  // uci : 'e2e4' ; opts.color, opts.opacity
  NC.drawArrow = function drawArrow(board, uci, flipped, opts = {}) {
    if (!board || !/^[a-h][1-8][a-h][1-8]/.test(uci || '')) return NC.clearArrow();
    const s = ensure(board);
    const a = center(uci.slice(0, 2), flipped);
    const b = center(uci.slice(2, 4), flipped);
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute('points', arrowPoints(a, b));
    poly.setAttribute('fill', opts.color || '#2f9e5b');
    poly.setAttribute('fill-opacity', String(opts.opacity ?? 0.85));
    poly.setAttribute('stroke', '#0b3d20');
    poly.setAttribute('stroke-opacity', '0.5');
    poly.setAttribute('stroke-width', '0.3');
    s.replaceChildren(poly);
  };

  NC.clearArrow = function clearArrow() {
    if (svg) svg.replaceChildren();
  };

  NC.removeArrow = function removeArrow() {
    if (svg) svg.remove();
    svg = null;
  };

  // Pour que le MutationObserver ignore nos propres modifications.
  NC.isOwnNode = (n) => !!svg && (n === svg || svg.contains(n));
})();
