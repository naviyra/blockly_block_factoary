import * as En from 'blockly/msg/en';
import {Blockly} from './blockly.js';
import {registerFactoryBlocks, toolbox} from './blocks.js';
import {starterModel, findBase, findIssues, jsonToModel, modelToState, workspaceToModel} from './model.js';
import {LANGUAGES, bundle, definitionJs, definitionJson, generatorStub, headers} from './output.js';
import {mutatorJs, mutatorName} from './mutator.js';
import {SAMPLES} from './samples.js';
import {openLibrary} from './library.js';

const $ = (id) => document.getElementById(id);
let statusTimer;
function say(text) {
  $('status').textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('status').textContent = ''; }, 5000);
}

Blockly.setLocale(En);
registerFactoryBlocks();
const library = openLibrary(say);
const media = new URL('media/', document.baseURI).href;

const makeTheme = (name, dark) => Blockly.Theme.defineTheme(name, {
  name, base: Blockly.Themes.Classic,
  componentStyles: dark ? {
    workspaceBackgroundColour: '#14242d', toolboxBackgroundColour: '#1b303b', toolboxForegroundColour: '#dce8ee',
    flyoutBackgroundColour: '#243d4a', flyoutForegroundColour: '#dce8ee', flyoutOpacity: 0.97, scrollbarColour: '#51697a',
  } : {
    workspaceBackgroundColour: '#f6f9fb', toolboxBackgroundColour: '#dbe5eb', toolboxForegroundColour: '#17313e',
    flyoutBackgroundColour: '#cbd8e0', flyoutOpacity: 0.97, scrollbarColour: '#9db3c0',
  },
  fontStyle: {family: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"},
});
const themes = {light: makeTheme('bf_light', false), dark: makeTheme('bf_dark', true)};
const clearBackground = (name) => Blockly.Theme.defineTheme(name, {
  name, base: Blockly.Themes.Classic, componentStyles: {workspaceBackgroundColour: 'transparent'},
});
const previewTheme = clearBackground('bf_preview');

const workspace = Blockly.inject('editor', {
  toolbox, media, theme: themes.light, trashcan: true,
  grid: {spacing: 24, length: 2, colour: '#9db3c0'},
  zoom: {controls: true, wheel: true, startScale: 0.95}, move: {wheel: true, drag: true, scrollbars: true},
});
workspace.addChangeListener(Blockly.Events.disableOrphans);

// ---- preview ----
// A private type name lets people define blocks named like built-in ones.
const PREVIEW = 'bf__preview';
let preview;
let shown;
function makePreview() {
  preview?.dispose();
  shown = null;
  preview = Blockly.inject('preview', {
    media, renderer: $('renderer').value, theme: previewTheme, scrollbars: true, trashcan: false,
    move: {drag: true, wheel: false, scrollbars: true},
  });
}
function centre() {
  const [block] = preview.getTopBlocks(false);
  if (!block) return;
  Blockly.svgResize(preview);
  // Wait until the queued render has given the block its final size.
  Blockly.renderManagement.finishQueuedRenders().then(() => {
    if (block.isDisposed()) return;
    preview.centerOnBlock(block.id);
    // The gear dialog opens above the block, so leave it room.
    if (block.mutator) preview.scroll(preview.scrollX, 230 - block.getRelativeToSurfaceXY().y);
  });
}
function showPreview(model) {
  const own = {...model, type: PREVIEW};
  // Run the very code the developer will copy.
  const source = `${mutatorJs(own)}\n${definitionJs(own)}`;
  if (source === shown) return null;
  shown = source;
  preview.clear();
  try {
    const name = mutatorName(own);
    if (Blockly.Extensions.isRegistered(name)) Blockly.Extensions.unregister(name);
    new Function('Blockly', source)(Blockly);
    const block = preview.newBlock(PREVIEW);
    block.setDeletable(false);
    block.initSvg();
    block.render();
    centre();
    $('preview').ariaLabel = `Preview of ${model.type}`;
    document.documentElement.style.setProperty('--block', block.getColour());
    return null;
  } catch (e) {
    preview.clear();
    shown = null;
    return `Preview unavailable: ${e.message}`;
  }
}

// ---- output ----
const options = $('options');
for (const [value, label] of Object.entries(LANGUAGES)) options.language.add(new Option(label, value));
const readOptions = () => Object.fromEntries(new FormData(options));

let model;
const otherNames = () => library.entries().filter(([id]) => id !== library.current).map(([, e]) => e.name);
function refresh() {
  if (!findBase(workspace)) return;
  model = workspaceToModel(workspace);
  const o = readOptions();
  $('headers').textContent = headers(o);
  $('definition').textContent = o.format === 'json' ? definitionJson(model) : definitionJs(model);
  $('mutator').textContent = mutatorJs(model);
  $('mutatorSection').hidden = !$('mutator').textContent;
  $('stub').textContent = generatorStub(model, o);
  const issues = findIssues(model, otherNames());
  const failed = issues.some((i) => /at least one|Section|section|clashes/.test(i)) ? (preview.clear(), shown = null) : showPreview(model);
  if (failed) issues.push(failed);
  $('issues').replaceChildren(...issues.map((t) => Object.assign(document.createElement('li'), {textContent: t})));
}

// ---- saving and loading ----
function save() {
  if (!library.current || !model) return;
  library.put(library.current, {name: model.type, state: Blockly.serialization.workspaces.save(workspace)});
}
function home() {
  Blockly.renderManagement.finishQueuedRenders().then(() => {
    Blockly.svgResize(workspace);
    const at = findBase(workspace).getRelativeToSurfaceXY();
    workspace.scroll(40 - at.x * workspace.scale, 40 - at.y * workspace.scale);
  });
}
function load(id) {
  const entry = library.get(id);
  Blockly.Events.disable();
  try {
    Blockly.serialization.workspaces.load(entry.state, workspace);
    if (!findBase(workspace)) throw new Error('no base block');
  } catch {
    say(`"${entry.name}" is damaged and could not be opened`);
    return false;
  } finally {
    Blockly.Events.enable();
  }
  workspace.clearUndo();
  library.current = id;
  refresh();
  home();
  return true;
}
function uniqueName(name) {
  const taken = new Set(library.entries().map(([, e]) => e.name));
  let result = name;
  for (let n = 2; taken.has(result); n++) result = `${name}_${n}`;
  return result;
}
function add(m) {
  const named = {...m, type: uniqueName(m.type)};
  const id = Blockly.utils.idGenerator.genUid();
  library.put(id, {name: named.type, state: modelToState(named)});
  return id;
}
const startNew = () => load(add(starterModel()));

// Give blocks dragged from the toolbox a name no other input or field uses.
function nameNewBlocks(event) {
  if (event.type !== Blockly.Events.BLOCK_CREATE || !event.recordUndo) return;
  Blockly.Events.setGroup(event.group || true);
  for (const id of event.ids) {
    const block = workspace.getBlockById(id);
    if (!block || !/^bf_(input|field|mutator)_/.test(block.type)) continue;
    const prop = block.type.startsWith('bf_mutator_') ? 'KEY' : 'NAME';
    if (!block.getField(prop)) continue;
    const family = block.type.split('_')[1];
    const taken = new Set(workspace.getAllBlocks(false)
        .filter((b) => b !== block && b.type.split('_')[1] === family).map((b) => b.getFieldValue(prop)));
    const first = block.getFieldValue(prop);
    const stem = first.replace(/_[B-Z]$/, '');
    let name = first;
    // Letters, because mutators already number the copies they make.
    for (let n = 66; taken.has(name) && n <= 90; n++) name = `${stem}_${String.fromCharCode(n)}`;
    block.setFieldValue(name, prop);
  }
  Blockly.Events.setGroup(false);
}
workspace.addChangeListener((e) => {
  if (e.isUiEvent || workspace.isDragging()) return;
  nameNewBlocks(e);
  refresh();
  save();
});

// ---- toolbar ----
$('new').onclick = () => { if (startNew()) say(`Created ${model.type}`); };
$('copyBlock').onclick = () => { if (load(add(model))) say(`Duplicated as ${model.type}`); };
$('samples').onclick = () => {
  $('sampleList').replaceChildren(...SAMPLES.map((sample) => {
    const button = document.createElement('button');
    const about = document.createElement('small');
    about.textContent = sample.about;
    button.append(sample.title, about);
    button.style.setProperty('--swatch', Blockly.utils.colour.hueToHex(sample.model.colour));
    button.onclick = () => {
      $('samplesDialog').close();
      if (load(add(sample.model))) say(`Added ${model.type} to your library`);
    };
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
  $('samplesDialog').showModal();
};
$('load').onclick = () => {
  $('library').replaceChildren(...library.entries().map(([id, entry]) => {
    const button = document.createElement('button');
    button.textContent = entry.name || '(unnamed)';
    const c = entry.state?.blocks?.blocks?.find((b) => b.type === 'bf_base')?.inputs?.COLOUR?.block?.fields;
    button.style.setProperty('--swatch', c?.HEX ?? Blockly.utils.colour.hueToHex(c?.HUE ?? 0));
    if (id === library.current) button.setAttribute('aria-current', 'true');
    button.onclick = () => { $('loadDialog').close(); load(id); };
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
  $('loadDialog').showModal();
};
$('delete').onclick = () => {
  $('deleteText').textContent = `Delete "${model.type}" from your library? This cannot be undone.`;
  $('deleteDialog').returnValue = '';
  $('deleteDialog').showModal();
};
$('deleteDialog').onclose = () => {
  if ($('deleteDialog').returnValue !== 'yes') return;
  const name = model.type;
  library.remove(library.current);
  if (!library.entries().some(([id]) => load(id))) startNew();
  say(`Deleted ${name}`);
};

$('import').onclick = () => {
  $('importText').value = $('importError').textContent = '';
  $('importDialog').showModal();
};
$('importCancel').onclick = () => $('importDialog').close();
$('importFile').onchange = async (e) => {
  const [file] = e.target.files;
  if (file) $('importText').value = await file.text();
  e.target.value = '';
};
$('importGo').onclick = () => {
  let results;
  try {
    let json;
    try {
      json = JSON.parse($('importText').value);
    } catch (e) {
      throw new Error(`This is not valid JSON. ${e.message}`);
    }
    const list = Array.isArray(json) ? json : [json];
    if (!list.length) throw new Error('The array holds no block definitions.');
    // Convert everything first, so a bad definition adds nothing.
    results = list.map(jsonToModel);
  } catch (e) {
    $('importError').textContent = e.message;
    return;
  }
  const ids = results.map((r) => add(r.model));
  $('importDialog').close();
  load(ids[0]);
  const dropped = [...new Set(results.flatMap((r) => r.ignored))];
  say(`Imported ${ids.length} block${ids.length > 1 ? 's' : ''}` +
      (dropped.length ? `. Not supported, left out: ${dropped.join(', ')}` : ''));
};

$('export').onclick = () => {
  save();
  const scratch = new Blockly.Workspace();
  const models = [];
  let skipped = 0;
  Blockly.Events.disable();
  for (const [, entry] of library.entries()) {
    try {
      Blockly.serialization.workspaces.load(entry.state, scratch);
      models.push(workspaceToModel(scratch));
    } catch {
      skipped++;
    }
  }
  scratch.dispose();
  Blockly.Events.enable();
  const url = URL.createObjectURL(new Blob([bundle(models, readOptions())], {type: 'text/javascript'}));
  Object.assign(document.createElement('a'), {href: url, download: 'blocks.js'}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(`Exported ${models.length} to blocks.js${skipped ? `, ${skipped} damaged left out` : ''}`);
};

for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText($(button.dataset.copy).textContent);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren($(button.dataset.copy));
      button.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  };
}

// ---- settings ----
function setTheme(name) {
  document.documentElement.dataset.theme = name;
  workspace.setTheme(themes[name]);
  $('theme').textContent = name === 'dark' ? 'Light theme' : 'Dark theme';
}
$('theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  library.setSetting('theme', next);
};
const choose = (select, value) => {
  if ([...select.options].some((o) => o.value === value)) select.value = value;
};
for (const name of ['format', 'imports', 'language']) choose(options[name], library.settings[name]);
choose($('renderer'), library.settings.renderer);
options.onchange = (e) => { library.setSetting(e.target.name, e.target.value); refresh(); };
$('renderer').onchange = () => {
  library.setSetting('renderer', $('renderer').value);
  makePreview();
  refresh();
};

// ---- installing as an app ----
// Chrome and Samsung Internet offer this prompt once the page qualifies.
let installPrompt;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('install').hidden = false;
});
$('install').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const {outcome} = await installPrompt.userChoice;
  installPrompt = null;
  $('install').hidden = true;
  if (outcome === 'accepted') say('Installing Block Factory');
};
addEventListener('appinstalled', () => { $('install').hidden = true; });
// Only the built site registers it: in development it would serve stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => say('Offline use is not available in this browser'));
}

setTheme(library.settings.theme === 'dark' ? 'dark' : 'light');
makePreview();
if (!(library.get(library.current) && load(library.current)) && !library.entries().some(([id]) => load(id))) startNew();

// Pane sizes change with the window and the issue list, not only with window resizes.
let settled = false;
new ResizeObserver(() => {
  Blockly.svgResize(workspace);
  if (!settled) home();
  settled = true;
}).observe($('editor'));
new ResizeObserver(centre).observe($('preview'));
