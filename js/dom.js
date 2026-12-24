// Small helpers that build the page.

/** Makes an element. Texts are always added as text, so a team name can't become HTML. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'style') element.style.cssText = value;
    else if (name in element && typeof value !== 'string') element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

/** Trusted drawings only: never pass anything a player typed. */
export function svg(viewBox, content, className = '') {
  const template = document.createElement('template');
  template.innerHTML = `<svg viewBox="${viewBox}" class="${className}" aria-hidden="true">${content}</svg>`;
  return template.content.firstChild;
}

const stroke = (path, width = 3.4) =>
  `<path d="${path}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (path) => `<path d="${path}" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`;

const ICONS = {
  play: fill('M8 5.2v13.6L19 12z'),
  pause: stroke('M8.5 6v12M15.5 6v12', 4.4),
  check: stroke('M4.5 12.8l5 5L19.5 6.8'),
  cross: stroke('M6 6l12 12M18 6L6 18'),
  plus: stroke('M12 5v14M5 12h14'),
  right: stroke('M4.5 12h14M13 6l6 6-6 6'),
  back: stroke('M15 5l-7 7 7 7'),
  forward: stroke('M9 5l7 7-7 7'),
  again: stroke('M18.6 9A7.4 7.4 0 1 0 19.4 13M19.4 4v5.2h-5.2', 3),
  grid: ['4 4', '13.5 4', '4 13.5', '13.5 13.5'].map((at) => {
    const [x, y] = at.split(' ');
    return `<rect x="${x}" y="${y}" width="6.8" height="6.8" rx="1.8" fill="currentColor"/>`;
  }).join(''),
  question: `${stroke('M8 8.4a4 4 0 1 1 6 3.6c-1.4.8-2 1.5-2 2.9', 3)}<circle cx="12" cy="19.2" r="1.9" fill="currentColor"/>`,
  home: fill('M12 4l8.5 7.4H18V19h-4.2v-4.6h-3.6V19H6v-7.6H3.5z'),
  trophy: `${fill('M7.5 4.5h9v5a4.5 4.5 0 0 1-9 0z')}${stroke('M7 6H4.4c0 3 1.2 4.6 3.4 4.8M17 6h2.6c0 3-1.2 4.6-3.4 4.8M12 14.5v4M8.4 19.4h7.2', 2)}`,
  gear: `<circle cx="12" cy="12" r="5.6" fill="none" stroke="currentColor" stroke-width="3"/>${
    [0, 45, 90, 135, 180, 225, 270, 315].map((angle) =>
      `<path d="M12 4.6V2.6" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" transform="rotate(${angle} 12 12)"/>`).join('')}`,
};

export const icon = (name) => svg('0 0 24 24', ICONS[name], 'icon');

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays a CSS animation class again, even while it is still running. */
export function replay(element, className) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

/** One burst of falling paper. */
export function confetti() {
  if (reduceMotion()) return;
  document.querySelector('.confetti')?.remove();
  const canvas = h('canvas', { class: 'confetti' });
  document.body.append(canvas);
  const scale = Math.min(devicePixelRatio, 2);
  const width = innerWidth;
  const height = innerHeight;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d');
  const colors = ['#F0592A', '#1C62C4', '#1C8A4A', '#E5533D', '#FFC928'];
  const random = (from, to) => from + Math.random() * (to - from);
  const pieces = Array.from({ length: 70 }, (_, index) => ({
    x: Math.random(), delay: random(0, 0.9), speed: random(0.35, 0.6), spin: random(-3, 3),
    phase: random(0, Math.PI * 2), color: colors[index % colors.length],
  }));
  const duration = 4;
  const start = performance.now();
  requestAnimationFrame(function draw(now) {
    const time = (now - start) / 1000;
    if (time > duration || !canvas.isConnected) return canvas.remove();
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.globalAlpha = Math.min(1, (duration - time) / 0.6);
    for (const piece of pieces) {
      const age = time - piece.delay;
      if (age <= 0) continue;
      context.save();
      context.translate(piece.x * width + Math.sin(age * 3 + piece.phase) * 14, -20 + age * piece.speed * height);
      context.rotate(piece.phase + age * piece.spin);
      // Squeezing the width looks like paper turning over.
      context.scale(Math.cos(age * 5 + piece.phase), 1);
      context.fillStyle = piece.color;
      context.fillRect(-5, -7, 10, 14);
      context.restore();
    }
    requestAnimationFrame(draw);
  });
}
