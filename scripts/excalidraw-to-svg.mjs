function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getBounds(el) {
  if (Array.isArray(el.points) && el.points.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of el.points) {
      const x = el.x + px;
      const y = el.y + py;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return { minX, minY, maxX, maxY };
  }
  const x1 = el.x ?? 0;
  const y1 = el.y ?? 0;
  const x2 = x1 + (el.width ?? 0);
  const y2 = y1 + (el.height ?? 0);
  return {
    minX: Math.min(x1, x2),
    minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2),
    maxY: Math.max(y1, y2),
  };
}

function dashAttr(style) {
  if (style === "dashed") return ' stroke-dasharray="8 6"';
  if (style === "dotted") return ' stroke-dasharray="2 5"';
  return "";
}

function fontFamily(id) {
  if (id === 3) return "'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace";
  if (id === 2) return "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', sans-serif";
  return "'Virgil', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', sans-serif";
}

function rotateTransform(el) {
  if (!el.angle) return "";
  const deg = (el.angle * 180) / Math.PI;
  const cx = (el.x ?? 0) + (el.width ?? 0) / 2;
  const cy = (el.y ?? 0) + (el.height ?? 0) / 2;
  return ` transform="rotate(${deg.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})"`;
}

export function excalidrawToSvg(jsonText) {
  const data = JSON.parse(jsonText);
  const elements = (data.elements || []).filter((el) => !el.isDeleted);
  if (elements.length === 0) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"></svg>';
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    const b = getBounds(el);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  const pad = 20;
  const vx = minX - pad;
  const vy = minY - pad;
  const vw = Math.max(10, maxX - minX + pad * 2);
  const vh = Math.max(10, maxY - minY + pad * 2);

  const defs = [];
  const body = [];
  let markerIdx = 0;

  for (const el of elements) {
    const stroke = el.strokeColor && el.strokeColor !== "transparent" ? el.strokeColor : "none";
    const fill = el.backgroundColor && el.backgroundColor !== "transparent" ? el.backgroundColor : "none";
    const sw = el.strokeWidth ?? 1.5;
    const opacity = el.opacity != null && el.opacity < 100 ? ` opacity="${(el.opacity / 100).toFixed(2)}"` : "";
    const rot = rotateTransform(el);
    const dash = dashAttr(el.strokeStyle);

    if (el.type === "rectangle") {
      const rx = el.roundness ? Math.min(12, Math.min(Math.abs(el.width), Math.abs(el.height)) * 0.2) : 0;
      const rxAttr = rx > 0 ? ` rx="${rx.toFixed(1)}" ry="${rx.toFixed(1)}"` : "";
      body.push(
        `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}"${rxAttr} fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"${dash}${opacity}${rot} />`
      );
    } else if (el.type === "ellipse") {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      body.push(
        `<ellipse cx="${cx}" cy="${cy}" rx="${Math.abs(el.width / 2)}" ry="${Math.abs(el.height / 2)}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"${dash}${opacity}${rot} />`
      );
    } else if (el.type === "diamond") {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
      body.push(
        `<polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"${dash}${opacity}${rot} />`
      );
    } else if (el.type === "line" || el.type === "arrow") {
      const pts = (el.points || []).map(([px, py]) => `${(el.x + px).toFixed(2)},${(el.y + py).toFixed(2)}`).join(" ");
      let markerEnd = "";
      let markerStart = "";
      if (el.type === "arrow") {
        if (el.endArrowhead !== null) {
          const id = `arr-end-${markerIdx++}`;
          defs.push(
            `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${esc(stroke)}" /></marker>`
          );
          markerEnd = ` marker-end="url(#${id})"`;
        }
        if (el.startArrowhead) {
          const id = `arr-start-${markerIdx++}`;
          defs.push(
            `<marker id="${id}" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 10 1 L 0 5 L 10 9 z" fill="${esc(stroke)}" /></marker>`
          );
          markerStart = ` marker-start="url(#${id})"`;
        }
      }
      body.push(
        `<polyline points="${pts}" fill="${el.type === "line" ? esc(fill) : "none"}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash}${markerStart}${markerEnd}${opacity}${rot} />`
      );
    } else if (el.type === "text") {
      const lines = String(el.text || "").split("\n");
      const fs = el.fontSize ?? 16;
      const lh = fs * (el.lineHeight ?? 1.25);
      const anchor = el.textAlign === "center" ? "middle" : el.textAlign === "right" ? "end" : "start";
      const tx = el.textAlign === "center" ? el.x + (el.width ?? 0) / 2 : el.textAlign === "right" ? el.x + (el.width ?? 0) : el.x;
      const startY = el.y + fs * 0.88;
      const tspans = lines
        .map((line, idx) => `<tspan x="${tx.toFixed(2)}" y="${(startY + idx * lh).toFixed(2)}">${esc(line)}</tspan>`)
        .join("");
      body.push(
        `<text font-family="${esc(fontFamily(el.fontFamily))}" font-size="${fs}" fill="${esc(stroke === "none" ? "#1e1e1e" : stroke)}" text-anchor="${anchor}"${opacity}${rot}>${tspans}</text>`
      );
    }
  }

  const defsXml = defs.length > 0 ? `<defs>${defs.join("")}</defs>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}" width="${Math.round(vw)}" height="${Math.round(vh)}">${defsXml}${body.join("")}</svg>`;
}
