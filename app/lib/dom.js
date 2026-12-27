// Kleine Helfer zum Aufbau der Oberfläche.

const SVG = 'http://www.w3.org/2000/svg';

function build(el, props, children) {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) { if (v) el.style.setProperty(k, v); }
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(2).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const h = (tag, props = {}, ...children) => build(document.createElement(tag), props, children);
export const s = (tag, props = {}, ...children) => build(document.createElementNS(SVG, tag), props, children);

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  save: 'M7 4h10v16l-5-4-5 4z',
  locate: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 3v4M12 17v4M3 12h4M17 12h4',
  swap: 'M8 4v15M4 15l4 4 4-4M16 20V5M12 9l4-4 4 4',
  open: 'M6 9l6 6 6-6',
};
export const icon = (name) => s('svg', { class: `icon icon-${name}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
