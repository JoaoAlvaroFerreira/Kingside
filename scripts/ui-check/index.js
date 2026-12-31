#!/usr/bin/env node
/**
 * Opens the main screens on an emulator in several layouts and reports what overlaps, is cut off or sits
 * under a system bar, with screenshots in ui-check-report/index.html.
 *
 *   npm run ui-check                         every layout and screen
 *   npm run ui-check -- --layout landscape   one layout: phone, small, large-text or landscape
 *   npm run ui-check -- --screen settings    only screens with this in their name
 *
 * Needs an emulator with the app installed, and `npm start` running for a debug build.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parseDump, findProblems } = require('./layout');
const SCREENS = require('./screens');

const APP = 'com.kingside.app';
const DEV_LINK = 'exp+kingside://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081';
const REPORT = path.join(__dirname, '../../ui-check-report');
const LAYOUTS = {
  phone: {},
  small: { size: '720x1280', density: 320 },
  'large-text': { fontScale: 1.3 },
  landscape: { rotation: 1 },
};

const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk');
const adbPath = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
let device = '';
const adb = (...args) => execFileSync(adbPath, [...(device ? ['-s', device] : []), ...args], {
  maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
});
const shell = command => adb('shell', command).toString();
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const option = name => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? '' : (process.argv[at + 1] ?? '').toLowerCase();
};

/** What was last read, kept until something is touched: reading takes two seconds. */
let current = null;
/** Runs something that changes the screen, and gives it time to. */
function touch(command, wait = 500) {
  shell(command);
  sleep(wait);
  current = null;
}

function readScreen() {
  if (current) return current;
  for (let attempt = 0; attempt < 4; attempt++) {
    // Removed first, or a failed dump would be answered with the previous screen
    const xml = shell('rm -f /data/local/tmp/ui.xml; uiautomator dump /data/local/tmp/ui.xml >/dev/null 2>&1; cat /data/local/tmp/ui.xml 2>/dev/null || true');
    if (xml.includes('<node')) return (current = parseDump(xml));
    sleep(500);
  }
  throw new Error('The screen could not be read. Another tool, such as mobile-mcp, may be using uiautomator.');
}

const matches = (node, wanted) => (wanted instanceof RegExp ? wanted.test(node.label) : node.label === wanted);

const center = node => `${Math.round((node.left + node.right) / 2)} ${Math.round((node.top + node.bottom) / 2)}`;
const tap = node => touch(`input tap ${center(node)}`);

function swipeUp() {
  const nodes = readScreen();
  const area = nodes.filter(n => n.scrollable && n.bottom - n.top > n.right - n.left || n.kind === 'ScrollView')
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top))[0];
  if (!area) return false;
  const height = area.bottom - area.top;
  // Along the edge, so it does not start on a field or a switch
  touch(`input swipe ${area.left + 12} ${Math.round(area.bottom - height * 0.15)} ${area.left + 12} ${Math.round(area.top + height * 0.15)} 400`);
  return true;
}

/** Taps a label, looking further down the page for it. */
function tapLabel(wanted) {
  let before = '';
  for (let page = 0; page < 5; page++) {
    const node = readScreen().filter(n => matches(n, wanted)).pop();
    if (node) return tap(node);
    const now = fingerprint();
    if (now === before || !swipeUp()) break;
    before = now;
  }
  throw new Error(`"${wanted}" is not on the screen`);
}

const fingerprint = () => JSON.stringify(readScreen().map(n => [n.label, n.top]));
const shows = label => readScreen().some(n => n.label === label);

function startApp() {
  shell(`am force-stop ${APP}`);
  const debuggable = shell(`dumpsys package ${APP}`).includes('DEBUGGABLE');
  if (debuggable) adb('reverse', 'tcp:8081', 'tcp:8081');
  shell(debuggable
    ? `am start -a android.intent.action.VIEW -d '${DEV_LINK}'`
    : `monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    current = null;
    sleep(500);
    if (shows('Discard')) tapLabel('Discard');
    else if (shows('Analysis Board')) return;
  }
  throw new Error('The app did not start. Is `npm start` running?');
}

const menuButton = () => readScreen().find(n => n.kind === 'Button' && n.clickable && !n.label && n.left < 150);
/** Where the menu and its entries were found, for one layout. */
let menu = {};

/** Leaves the app on the entry's own screen. */
function openFromMenu(entry) {
  const arrived = () => shows(entry) && !!menuButton();
  if (arrived()) return;
  if (menu[entry] && menuButton()) {
    touch(`input tap ${menu.button}; sleep 0.6; input tap ${menu[entry]}`, 600);
    if (shows('Got it')) tapLabel('Got it');
    if (arrived()) return;
  }
  for (let tries = 0; tries < 3 && !menuButton(); tries++) touch('input keyevent BACK');
  if (!menuButton() || !readScreen().some(n => n.app === APP)) startApp();
  if (arrived()) return;
  menu.button = center(menuButton());
  tap(menuButton());
  for (const node of readScreen().filter(n => n.kind === 'TextView' && n.clickable === false)) menu[node.label] ??= center(node);
  tapLabel(entry);
  // The introduction of a screen opened for the first time
  if (shows('Got it')) tapLabel('Got it');
}

function systemBars() {
  return [...shell('dumpsys window').matchAll(/type=statusBars frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\] visible=true/g)]
    .slice(0, 1).map(([, left, top, right, bottom]) => ({ left: +left, top: +top, right: +right, bottom: +bottom }));
}

function setLayout({ size, density, fontScale = 1, rotation = 0 }) {
  shell(size ? `wm size ${size}` : 'wm size reset');
  shell(density ? `wm density ${density}` : 'wm density reset');
  shell(`settings put system font_scale ${fontScale}`);
  shell('settings put system accelerometer_rotation 0');
  shell(`settings put system user_rotation ${rotation}`);
  sleep(1500);
}

const escape = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

function writeReport(results) {
  const card = ({ layout, name, image, width, height, problems, error }) => {
    const boxes = problems.map(({ box }) => `<i style="left:${box.left / width * 100}%;top:${box.top / height * 100}%;width:${(box.right - box.left) / width * 100}%;height:${(box.bottom - box.top) / height * 100}%"></i>`);
    return `<section class="${problems.length || error ? 'bad' : ''}"><h2>${escape(name)} <small>${layout}</small></h2>
      ${error ? `<p>Not checked: ${escape(error)}</p>` : ''}${problems.map(p => `<p>${escape(p.text)}</p>`).join('')}
      ${image ? `<div><img loading="lazy" src="${image}">${boxes.join('')}</div>` : ''}</section>`;
  };
  const order = [...results].sort((a, b) => (b.problems.length > 0) - (a.problems.length > 0));
  fs.writeFileSync(path.join(REPORT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>UI check</title><style>
    body{font:15px system-ui;margin:24px;background:#f5f2ea;color:#17191f;display:flex;flex-wrap:wrap;gap:24px;align-items:start}
    section{width:300px}h2{font-size:16px;margin:0 0 6px}small{font-weight:400;color:#666}p{margin:4px 0;color:#b3261e}
    div{position:relative}img{width:100%;display:block;border:1px solid #ccc}.bad img{border:2px solid #b3261e}
    i{position:absolute;box-sizing:border-box;border:2px solid red;background:#f003}</style>${order.map(card).join('')}`);
}

function checkScreen(screen, look) {
  const results = [];
  openFromMenu(screen.menu);
  for (const step of screen.steps ?? []) tapLabel(step);
  let before = '';
  for (let page = 1; page <= (screen.scroll ? 4 : 1) && fingerprint() !== before; page++) {
    before = fingerprint();
    results.push(look(readScreen(), page === 1 ? screen.name : `${screen.name}, page ${page}`));
    if (!screen.scroll || !swipeUp()) break;
  }
  for (let i = 0; i < (screen.back ?? 0); i++) touch('input keyevent BACK');
  return results;
}

function main() {
  device = adb('devices').toString().split('\n').map(line => line.split('\t'))
    .find(([id, state]) => id.startsWith('emulator-') && state?.trim() === 'device')?.[0] ?? '';
  if (!device) throw new Error('No emulator is running. A real phone is never used: the check changes its display settings.');

  const layouts = Object.entries(LAYOUTS).filter(([name]) => !option('layout') || name === option('layout'));
  const screens = SCREENS.filter(({ name }) => name.toLowerCase().includes(option('screen')));
  if (!layouts.length || !screens.length) throw new Error('No such layout or screen.');
  fs.rmSync(REPORT, { recursive: true, force: true });
  fs.mkdirSync(REPORT);

  const results = [];
  try {
    for (const [layout, setup] of layouts) {
      setLayout(setup);
      menu = {};
      shell('logcat -c');
      startApp();
      const density = Number(shell('wm density').trim().split(' ').pop()) / 160;
      const bars = systemBars();
      const look = (nodes, name) => {
        const image = `${layout}-${name.replace(/\W+/g, '-')}.png`;
        const png = adb('exec-out', 'screencap', '-p');
        fs.writeFileSync(path.join(REPORT, image), png);
        const problems = findProblems(nodes, { density, bars });
        console.log(`${problems.length ? '✗' : '✓'} ${layout}: ${name}${problems.map(p => `\n    ${p.text}`).join('')}`);
        return { layout, name, image, width: png.readUInt32BE(16), height: png.readUInt32BE(20), problems };
      };
      for (const screen of screens) {
        try {
          results.push(...checkScreen(screen, look));
        } catch (error) {
          console.log(`? ${layout}: ${screen.name} not checked, ${error.message}`);
          results.push({ layout, name: screen.name, problems: [], error: error.message });
        }
      }
      const errors = shell('logcat -d -s ReactNativeJS:E AndroidRuntime:E').split('\n').filter(line => / E /.test(line));
      if (errors.length) {
        console.log(`✗ ${layout}: errors in the app log\n    ${errors.slice(0, 5).join('\n    ')}`);
        results.push({ layout, name: 'App log', problems: errors.slice(0, 5).map(text => ({ text, box: {} })) });
      }
    }
  } finally {
    setLayout({});
    writeReport(results);
  }
  const bad = results.filter(r => r.problems.length).length;
  const unchecked = results.filter(r => r.error).length;
  console.log(`\n${results.length} screens, ${bad} with problems, ${unchecked} not checked. Report: ${path.join(REPORT, 'index.html')}`);
  process.exitCode = bad || unchecked ? 1 : 0;
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
