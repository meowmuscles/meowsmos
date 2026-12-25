const canvas = document.querySelector('#canvas');
const c = canvas.getContext('2d');
const sidebar = document.querySelector('#sidebardiv');
const showButton = document.querySelector('#showsidebar');
const hideButton = document.querySelector('#hidesidebar');
const list = document.querySelector('.expressions');
const button = (title) => document.querySelector(`button[title="${title}"]`);

const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c'];
let space = 50;
let panX = 0;   // how far the graph has been dragged
let panY = 0;

const inputs = () => [...list.querySelectorAll('input[type="text"]')];

function setupRow(row, i) {
  const num = row.querySelector('.num');
  const input = row.querySelector('input[type="text"]');
  num.textContent = i + 1;
  num.style.color = COLORS[i % COLORS.length];
  input.dataset.color = COLORS[i % COLORS.length];
  // typing changes the slider too
  input.oninput = () => {
    slider(row);
    draw();
  };
  slider(row);
  input.onchange = save;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') addRow();
  };
}

// stuff like a = 2 gets a slider
function slider(row) {
  const input = row.querySelector('input[type="text"]');
  const match = input.value.match(/^\s*([a-wz])\s*=\s*(-?\d*\.?\d+)\s*$/i);
  let range = row.querySelector('input[type="range"]');
  if (!match) return range?.remove();
  if (!range) {
    range = document.createElement('input');
    range.type = 'range';
    range.step = 0.1;
    row.append(range);
  }
  const value = Number(match[2]);
  range.min = Math.min(-10, value);
  range.max = Math.max(10, value);
  range.value = value;
  range.oninput = () => {
    input.value = `${match[1]} = ${range.value}`;
    draw();
  };
  range.onchange = save;
}

function createRow(value = '') {
  const row = document.createElement('li');
  row.className = 'row';
  row.innerHTML = '<span class="num"></span><input type="text">';
  row.querySelector('input[type="text"]').value = value;
  list.append(row);
  setupRow(row, list.children.length - 1);
  return row;
}

function addRow() {
  createRow().querySelector('input').focus();
  save();
}

const values = () => inputs().map((input) => input.value);
[...list.children].forEach(setupRow);
const history = [values()];
let step = 0;

function save() {
  if (JSON.stringify(values()) === JSON.stringify(history[step])) return;
  history.splice(step + 1);
  history.push(values());
  step++;
}

function restore(newStep) {
  if (newStep < 0 || newStep >= history.length) return;
  step = newStep;
  list.replaceChildren();
  history[step].forEach((value) => createRow(value));
  draw();
}

document.querySelector('#add').addEventListener('click', addRow);
button('Undo').addEventListener('click', () => restore(step - 1));
button('Redo').addEventListener('click', () => restore(step + 1));

const originX = () => canvas.width / 2 + panX;
const originY = () => canvas.height / 2 + panY;
const toX = (x) => originX() + x * space;
const toY = (y) => originY() - y * space;

function line(x1, y1, x2, y2, color, width) {
  c.beginPath();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function niceStep() {
  const raw = 60 / space;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((m) => m * power >= raw) * power;
}

function drawGrid() {
  // grid
  const step = niceStep();
  const label = (n) => String(Number(n.toPrecision(10)));
  c.font = '14px system-ui, sans-serif';
  c.fillStyle = '#334155';

  // lil lines in between
  const small = (step * space) / 5;
  for (let x = originX() % small; x <= canvas.width; x += small) line(x, 0, x, canvas.height, '#f1f5f9', 1);
  for (let y = originY() % small; y <= canvas.height; y += small) line(0, y, canvas.width, y, '#f1f5f9', 1);

  c.textAlign = 'center';
  c.textBaseline = 'top';
  const lastX = (canvas.width - originX()) / space;
  for (let i = Math.ceil(-originX() / space / step); i * step <= lastX; i++) {
    const x = toX(i * step);
    line(x, 0, x, canvas.height, '#cbd5e1', 1);
    if (i !== 0) c.fillText(label(i * step), x, originY() + 6);
  }

  c.textAlign = 'left';
  c.textBaseline = 'middle';
  const lastY = originY() / space;
  for (let i = Math.ceil((originY() - canvas.height) / space / step); i * step <= lastY; i++) {
    const y = toY(i * step);
    line(0, y, canvas.width, y, '#cbd5e1', 1);
    if (i !== 0) c.fillText(label(i * step), originX() + 8, y);
  }

  // axes
  line(originX(), 0, originX(), canvas.height, '#0f172a', 2);
  line(0, originY(), canvas.width, originY(), '#0f172a', 2);
}

let scope = {};   // sliders and f(x) live here
let curves = [];  // for hovering

function dot(x, y, color) {
  c.beginPath();
  c.fillStyle = color;
  c.arc(x, y, 6, 0, Math.PI * 2);
  c.fill();
}

// y = something
function curve(f, color, dashed) {
  c.beginPath();
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.setLineDash(dashed ? [10, 8] : []);
  let lastPy = null;
  for (let px = 0; px <= canvas.width; px++) {
    const y = f((px - originX()) / space);
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      lastPy = null;
      continue;
    }
    const py = toY(y);
    // dont connect the jumps (1/x)
    if (lastPy === null || Math.abs(py - lastPy) > canvas.height) c.moveTo(px, py);
    else c.lineTo(px, py);
    lastPy = py;
  }
  c.stroke();
  c.setLineDash([]);
  curves.push({ f, color });
}

// circles n stuff, check lil squares for where it crosses 0
function implicit(f, color) {
  const size = 4;
  c.beginPath();
  c.strokeStyle = color;
  c.lineWidth = 3;
  const at = (px, py) => f((px - originX()) / space, (originY() - py) / space);
  for (let px = 0; px < canvas.width; px += size) {
    for (let py = 0; py < canvas.height; py += size) {
      const corners = [[px, py], [px + size, py], [px + size, py + size], [px, py + size]];
      const v = corners.map(([a, b]) => at(a, b));
      const hits = [];
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        if ((v[k] < 0) !== (v[n] < 0)) {
          const t = v[k] / (v[k] - v[n]);
          hits.push(corners[k].map((p, d) => p + (corners[n][d] - p) * t));
        }
      }
      if (hits.length >= 2) {
        c.moveTo(...hits[0]);
        c.lineTo(...hits[1]);
      }
    }
  }
  c.stroke();
}

// makes a function out of the text
function make(text) {
  const code = math.compile(text);
  const vars = { ...scope };
  return (x, y) => {
    vars.x = x;
    vars.y = y;
    return code.evaluate(vars);
  };
}

const usesY = (text) => math.parse(text).filter((n) => n.isSymbolNode && n.name === 'y').length > 0;

function plot(text, color) {
  text = text.trim();
  if (!text) return;

  // your own functions, f(x) = x^2
  const own = text.match(/^([a-z]\w*)\(x\)\s*=/i);
  if (own) {
    math.evaluate(text, scope);
    return curve(scope[own[1]], color);
  }

  // variables
  const variable = text.match(/^([a-wz]\w*)\s*=([^=]+)$/i);
  if (variable) {
    scope[variable[1]] = math.evaluate(variable[2], { ...scope });
    return;
  }

  // points
  const point = text.match(/^\((.+),(.+)\)$/);
  if (point) {
    const x = math.evaluate(point[1], { ...scope });
    const y = math.evaluate(point[2], { ...scope });
    return dot(toX(x), toY(y), color);
  }

  // shading, y > x
  const shade = text.match(/^y\s*(<=|>=|<|>)(.+)$/);
  if (shade) {
    const f = make(shade[2]);
    const edge = shade[1][0] === '>' ? 0 : canvas.height;
    c.globalAlpha = 0.2;
    for (let px = 0; px <= canvas.width; px += 2) {
      const y = f((px - originX()) / space);
      if (Number.isFinite(y)) line(px, edge, px, Math.max(0, Math.min(canvas.height, toY(y))), color, 2);
    }
    c.globalAlpha = 1;
    return curve(f, color, shade[1].length === 1);
  }

  // x = 3
  const vertical = text.match(/^x\s*=([^=]+)$/);
  if (vertical && !usesY(vertical[1])) {
    const x = toX(math.evaluate(vertical[1], { ...scope }));
    return line(x, 0, x, canvas.height, color, 3);
  }

  // anything else with = in it
  const sides = text.split('=');
  const yOnly = sides.length === 2 && sides[0].trim() === 'y' && !usesY(sides[1]);
  if (sides.length === 2 && !yOnly) {
    const f = make(`(${sides[0]}) - (${sides[1]})`);
    f(0, 0); // turns the box red if broken
    return implicit(f, color);
  }

  curve(make(yOnly ? sides[1] : text), color);
}

function draw() {
  c.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  scope = {};
  curves = [];
  for (const input of inputs()) {
    try {
      plot(input.value, input.dataset.color);
      input.style.background = '';
    } catch {
      input.style.background = '#fee2e2';
    }
  }
}

// show coords when ur near a line
function hover(mx, my) {
  draw();
  const x = (mx - originX()) / space;
  for (const { f, color } of curves) {
    const y = f(x);
    if (Math.abs(toY(y) - my) < 15) {
      dot(mx, toY(y), color);
      c.fillStyle = '#0f172a';
      c.fillText(`(${x.toFixed(2)}, ${y.toFixed(2)})`, mx + 10, toY(y) - 14);
      return;
    }
  }
}

const fingers = new Map(); // 2 = pinch

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
});
canvas.addEventListener('pointermove', (e) => {
  const last = fingers.get(e.pointerId);
  if (!last) return hover(e.offsetX, e.offsetY);
  const now = { x: e.offsetX, y: e.offsetY };
  const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
  fingers.set(e.pointerId, now);
  if (other) {
    const before = Math.hypot(last.x - other.x, last.y - other.y);
    const after = Math.hypot(now.x - other.x, now.y - other.y);
    if (before) zoom(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
    return;
  }
  panX += now.x - last.x;   // yum
  panY += now.y - last.y;
  draw();
});
const lift = (e) => fingers.delete(e.pointerId);
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.style.touchAction = 'none';

// double click = go home
canvas.addEventListener('dblclick', () => {
  panX = 0;
  panY = 0;
  space = 50;
  draw();
});

function zoom(amount, x, y) {
  const newSpace = Math.min(5000, Math.max(2, space * amount));
  const factor = newSpace / space;
  panX += (x - originX()) * (1 - factor);
  panY += (y - originY()) * (1 - factor);
  space = newSpace;
  draw();
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.offsetX, e.offsetY);
}, { passive: false });
button('Zoom in').addEventListener('click', () => zoom(1.25, canvas.width / 2, canvas.height / 2));
button('Zoom out').addEventListener('click', () => zoom(0.8, canvas.width / 2, canvas.height / 2));

// show/hide sidebar
showButton.style.display = 'none';
hideButton.addEventListener('click', () => {
  sidebar.style.display = 'none';
  showButton.style.display = '';
});
showButton.addEventListener('click', () => {
  sidebar.style.display = '';
  showButton.style.display = 'none';
});

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  draw();
}
window.addEventListener('resize', resize);

resize();