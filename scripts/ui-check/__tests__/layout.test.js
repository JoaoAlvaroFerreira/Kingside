const { findProblems, parseDump } = require('../layout');

const node = (kind, label, [left, top, right, bottom], { clickable = false, inside = '' } = {}) =>
  `<node text="${label}" class="android.${kind}" package="app" clickable="${clickable}" scrollable="false" bounds="[${left},${top}][${right},${bottom}]"${inside ? `>${inside}</node>` : ' />'}`;
const button = (label, box, inside = '') => node('ViewGroup', label, box, { clickable: true, inside });
const text = (label, box) => node('TextView', label, box);
const problems = (...nodes) => findProblems(parseDump(`<hierarchy>${nodes.join('')}</hierarchy>`), {
  density: 1, bars: [{ left: 0, top: 0, right: 400, bottom: 24 }],
}).map(p => p.text);

it('reports two buttons on top of each other once, not again for their texts', () => {
  expect(problems(
    button('Next', [0, 100, 100, 150], text('Next', [10, 110, 90, 140])),
    button('Options', [80, 100, 180, 150], text('Options', [85, 110, 170, 140])),
  )).toEqual(['"Next" and "Options" overlap']);
});

it('reports texts that run into each other inside one button', () => {
  expect(problems(button('', [0, 100, 300, 150], text('A long name', [0, 100, 200, 130]) + text('12 due', [150, 100, 250, 130]))))
    .toEqual(['"A long name" and "12 due" overlap']);
});

it('accepts a text in its button, neighbours that touch, and labels on the board', () => {
  expect(problems(
    button('Save', [0, 100, 100, 150], text('Save', [10, 110, 90, 140])),
    button('Cancel', [100, 100, 200, 150]),
    button('e4', [0, 200, 50, 250]), text('4', [0, 200, 10, 215]),
  )).toEqual([]);
});

it('reports a text squeezed to a sliver, and one under the status bar', () => {
  expect(problems(text('Squeezed', [0, 100, 200, 104]), text('Title', [0, 5, 100, 40])))
    .toEqual(['"Squeezed" is cut off', '"Title" is under a system bar']);
});

it('reads escaped labels', () => {
  expect(parseDump(node('TextView', 'Queen&#39;s &amp; King', [0, 0, 1, 1]))[0].label).toBe("Queen's & King");
});
