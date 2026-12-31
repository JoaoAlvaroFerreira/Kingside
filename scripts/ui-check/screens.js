/**
 * The screens to look at. `menu` is the side menu entry, `steps` the labels tapped after it, `back` how many
 * times Back returns to it. `scroll` also looks further down the page.
 *
 * Steps must never delete, import or save anything: this runs on whatever data the emulator has.
 */
const settings = tab => ({ name: `Settings, ${tab}`, menu: 'Settings', steps: [tab], scroll: true });

module.exports = [
  { name: 'Analysis Board', menu: 'Analysis Board' },
  { name: 'Board settings', menu: 'Analysis Board', steps: ['Board options'], back: 1 },
  { name: 'Find Position', menu: 'Analysis Board', steps: [/^Find Position/] },
  { name: 'Quick Train', menu: 'Quick Train' },
  { name: 'Repertoire', menu: 'Repertoire' },
  { name: 'Import Repertoire', menu: 'Repertoire', steps: ['+ Import'], back: 1, scroll: true },
  { name: 'Study Repertoire', menu: 'Repertoire', steps: [/^Starter Repertoire/, /^Queen's Gambit Accepted/], back: 1 },
  { name: 'Training', menu: 'Training', steps: [/^White \(/], scroll: true },
  { name: 'Prepare Against', menu: 'Prepare Against' },
  { name: 'Play Computer', menu: 'Play Computer' },
  { name: 'Play blindfold', menu: 'Play Computer', steps: ['Blindfold'] },
  { name: 'Game List', menu: 'Game List', steps: ['My Games'] },
  { name: 'Master games', menu: 'Game List', steps: ['Master Games'] },
  { name: 'Import games', menu: 'Game List', steps: ['+ Import'], back: 1, scroll: true },
  { name: 'Recent games', menu: 'Game Review', steps: ['Recent games'], scroll: true },
  { name: 'All games', menu: 'Game Review', steps: ['All games'] },
  ...['Board', 'Engine', 'Training', 'Voice', 'Data', 'About'].map(settings),
];
