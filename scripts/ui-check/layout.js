/** Reads an Android screen dump and finds what is laid out wrong in it. Knows nothing about the device. */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = text => text.replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) =>
  code ? String.fromCodePoint(Number(code)) : ENTITIES[name] ?? all);

/** The dump's nodes in drawing order, each knowing its parent. */
function parseDump(xml) {
  const nodes = [];
  let parent = null;
  for (const [tag, closing, body, selfClosing] of xml.matchAll(/<(\/?)node\b((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
    if (closing) {
      parent = parent && parent.parent;
      continue;
    }
    const attribute = name => decode((new RegExp(` ${name}="([^"]*)"`).exec(body) ?? [tag, ''])[1]);
    const [left, top, right, bottom] = (attribute('bounds').match(/-?\d+/g) ?? [0, 0, 0, 0]).map(Number);
    const node = {
      parent, left, top, right, bottom,
      kind: attribute('class').split('.').pop(),
      label: attribute('text') || attribute('content-desc'),
      app: attribute('package'),
      clickable: attribute('clickable') === 'true',
      scrollable: attribute('scrollable') === 'true',
    };
    nodes.push(node);
    if (!selfClosing) parent = node;
  }
  return nodes;
}

const isInside = (node, ancestor) => {
  for (let up = node.parent; up; up = up.parent) if (up === ancestor) return true;
  return false;
};
const closest = (node, wanted) => {
  let up = node.parent;
  while (up && !wanted(up)) up = up.parent;
  return up;
};

const isText = node => node.kind === 'TextView' && node.label !== '';
// Squares, and the letters and numbers printed on them, belong on top of the board
const isBoard = node => /^([a-h]|[1-8]|[a-h][1-8])$/.test(node.label);
// A disabled button is not clickable, but still takes its place
const isControl = node => node.clickable || (node.kind === 'ViewGroup' && node.label !== '');
const isVisible = node => node.right > node.left && node.bottom > node.top;

const overlap = (a, b) => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});

function nameOf(node, nodes) {
  if (node.label) return `"${node.label.slice(0, 40)}"`;
  const inner = nodes.find(other => other.label && isInside(other, node));
  return inner ? `"${inner.label.slice(0, 40)}"` : `unnamed ${node.kind}`;
}

/** `density` is pixels per dp, `bars` the areas Android draws over the app. */
function findProblems(nodes, { density, bars }) {
  const problems = [];
  const items = nodes.filter(node => isVisible(node) && (isText(node) || isControl(node))
    && !isBoard(node) && node.label !== 'Close drawer');
  const itemSet = new Set(items);
  // Touching or a rounded-off pixel is not an overlap
  const slack = 2 * density;
  const covers = (a, b) => {
    const box = overlap(a, b);
    return box.right - box.left > slack && box.bottom - box.top > slack;
  };
  const collide = (a, b) => a !== b && !isInside(a, b) && !isInside(b, a) && covers(a, b);

  items.forEach((a, i) => items.slice(i + 1).forEach(b => {
    if (!collide(a, b)) return;
    // Two buttons that overlap are one problem, not one more for each text in them
    const outerA = closest(a, up => itemSet.has(up));
    const outerB = closest(b, up => itemSet.has(up));
    if ((outerA && collide(outerA, b)) || (outerB && collide(a, outerB))) return;
    problems.push({ kind: 'overlap', text: `${nameOf(a, nodes)} and ${nameOf(b, nodes)} overlap`, box: overlap(a, b) });
  }));

  for (const node of items) {
    const scrolls = closest(node, up => up.scrollable || up.kind.endsWith('ScrollView'));
    if (isText(node) && !scrolls && (node.bottom - node.top < 9 * density || node.right - node.left < 3 * density)) {
      problems.push({ kind: 'cut off', text: `${nameOf(node, nodes)} is cut off`, box: node });
    }
    const bar = bars.find(area => covers(node, area));
    if (bar && !scrolls) {
      problems.push({ kind: 'system bar', text: `${nameOf(node, nodes)} is under a system bar`, box: node });
    }
  }
  return problems;
}

module.exports = { parseDump, findProblems };
