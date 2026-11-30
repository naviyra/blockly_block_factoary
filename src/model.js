// A plain-object description of a block, plus conversions to and from the
// factory workspace and Blockly's JSON definition format.
import {Blockly} from './blockly.js';

const targets = (block, name) => {
  const out = [];
  for (let b = block.getInputTargetBlock(name); b; b = b.getNextBlock()) out.push(b);
  return out;
};
const optional = (v) => (v === 'none' ? undefined : Number(v));
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** Parts are the sections a mutator adds and removes. */
export const isPart = (i) => i.type === 'repeat' || i.type === 'optional';
const isNamed = (type) => type === 'input_value' || type === 'input_statement';

// ---- workspace -> model ----
function readType(block) {
  if (!block) return null;
  switch (block.type) {
    case 'bf_type_single': case 'bf_type_custom': return block.getFieldValue('TYPE').trim() || null;
    case 'bf_type_list': {
      const l = block.getFieldValue('TYPES').split(',').map((s) => s.trim()).filter(Boolean);
      return l.length > 1 ? l : l[0] ?? null;
    }
    default: return null;
  }
}
const readImage = (f) => ({src: f('SRC'), width: Number(f('WIDTH')), height: Number(f('HEIGHT')), alt: f('ALT')});
function readField(block) {
  const f = (n) => block.getFieldValue(n);
  const type = block.type.slice(3);
  const name = f('NAME') ?? undefined;
  switch (type) {
    case 'field_label': return {type, text: f('TEXT')};
    case 'field_label_serializable': case 'field_input': return {type, name, text: f('TEXT')};
    case 'field_number': return compact({type, name, value: Number(f('VALUE')), min: optional(f('MIN')),
      max: optional(f('MAX')), precision: optional(f('PRECISION'))});
    case 'field_checkbox': return {type, name, checked: f('CHECKED') === 'TRUE'};
    case 'field_variable': return {type, name, variable: f('VARIABLE')};
    case 'field_dropdown': return {type, name, options: targets(block, 'OPTIONS').map((o) => {
      const of = (n) => o.getFieldValue(n);
      return [o.type === 'bf_option_image' ? readImage(of) : of('TEXT'), of('VALUE')];
    })};
    case 'field_image': return {type, ...readImage(f), flipRtl: f('FLIP') === 'TRUE'};
  }
}
const readInput = (b) => compact({
  type: b.type.slice(3), name: b.getFieldValue('NAME') ?? undefined,
  align: b.getFieldValue('ALIGN'),
  check: b.getInput('TYPE') ? readType(b.getInputTargetBlock('TYPE')) : undefined,
  fields: targets(b, 'FIELDS').map(readField)});
function readPart(b) {
  const f = (n) => b.getFieldValue(n);
  const inner = targets(b, 'INPUTS');
  const part = {key: f('KEY').trim(), label: f('LABEL'),
    inputs: inner.filter((c) => c.type.startsWith('bf_input_')).map(readInput),
    nested: inner.some((c) => c.type.startsWith('bf_mutator_')) || undefined};
  return compact(b.type === 'bf_mutator_repeat' ?
    {type: 'repeat', ...part, min: Number(f('MIN')), start: Number(f('START')), max: optional(f('MAX'))} :
    {type: 'optional', ...part, min: 0, start: f('START') === 'TRUE' ? 1 : 0, max: 1});
}
export const findBase = (workspace) => workspace.getTopBlocks(false).find((b) => b.type === 'bf_base');

export function workspaceToModel(workspace) {
  const base = findBase(workspace);
  const type = (n) => (base.getInput(n) ? readType(base.getInputTargetBlock(n)) : undefined);
  const c = base.getInputTargetBlock('COLOUR');
  return {
    type: base.getFieldValue('NAME').trim(),
    inputs: targets(base, 'INPUTS').map((b) => (b.type.startsWith('bf_mutator_') ? readPart(b) : readInput(b))),
    ui: base.getFieldValue('UI'), dialog: base.getFieldValue('DIALOG'),
    inline: {AUTO: undefined, INT: true, EXT: false}[base.getFieldValue('INLINE')],
    connections: base.getFieldValue('CONNECTIONS'),
    output: type('OUTPUTTYPE'), previous: type('TOPTYPE'), next: type('BOTTOMTYPE'),
    tooltip: base.getFieldValue('TOOLTIP'), helpUrl: base.getFieldValue('HELPURL'),
    colour: !c ? undefined : c.type === 'bf_colour_hex' ? c.getFieldValue('HEX') : Number(c.getFieldValue('HUE')),
  };
}

// ---- model -> workspace ----
const chain = (states) => states.reduceRight((next, s) => (next ? {...s, next: {block: next}} : s), null);
const slot = (name, block) => (block ? {[name]: {block}} : {});
function typeState(check) {
  if (check == null) return null;
  if (Array.isArray(check)) return {type: 'bf_type_list', fields: {TYPES: check.join(', ')}};
  return {type: ['Boolean', 'Number', 'String', 'Array'].includes(check) ? 'bf_type_single' : 'bf_type_custom',
    fields: {TYPE: check}};
}
const imageState = (i) => ({SRC: i.src, WIDTH: i.width, HEIGHT: i.height, ALT: i.alt ?? ''});
function fieldState(f) {
  const s = {type: `bf_${f.type}`, fields: f.name === undefined ? {} : {NAME: f.name}};
  switch (f.type) {
    case 'field_number': Object.assign(s.fields, {VALUE: String(f.value), MIN: String(f.min ?? 'none'),
      MAX: String(f.max ?? 'none'), PRECISION: String(f.precision ?? 'none')}); break;
    case 'field_checkbox': s.fields.CHECKED = f.checked; break;
    case 'field_variable': s.fields.VARIABLE = f.variable; break;
    case 'field_image': Object.assign(s.fields, imageState(f), {FLIP: f.flipRtl}); break;
    case 'field_dropdown': s.inputs = slot('OPTIONS', chain(f.options.map(([label, VALUE]) =>
      typeof label === 'string' ? {type: 'bf_option_text', fields: {TEXT: label, VALUE}} :
        {type: 'bf_option_image', fields: {...imageState(label), VALUE}}))); break;
    default: s.fields.TEXT = f.text;
  }
  return s;
}
const inputState = (i) => ({
  type: `bf_${i.type}`, fields: {ALIGN: i.align, ...(i.name !== undefined && {NAME: i.name})},
  inputs: {...slot('FIELDS', chain(i.fields.map(fieldState))), ...slot('TYPE', typeState(i.check))},
});
const partState = (p) => ({
  type: `bf_mutator_${p.type}`,
  fields: {KEY: p.key, LABEL: p.label, ...(p.type === 'repeat' ?
    {MIN: p.min, START: p.start, MAX: String(p.max ?? 'none')} : {START: p.start > 0})},
  inputs: slot('INPUTS', chain(p.inputs.map(inputState))),
});
export function modelToState(m) {
  const colour = typeof m.colour === 'string' ? {type: 'bf_colour_hex', fields: {HEX: m.colour}} :
    m.colour === undefined ? null : {type: 'bf_colour_hue', fields: {HUE: m.colour}};
  return {blocks: {languageVersion: 0, blocks: [{
    type: 'bf_base', x: 40, y: 40, deletable: false, extraState: {connections: m.connections},
    fields: {NAME: m.type, INLINE: m.inline === undefined ? 'AUTO' : m.inline ? 'INT' : 'EXT',
      UI: m.ui, DIALOG: m.dialog, CONNECTIONS: m.connections, TOOLTIP: m.tooltip, HELPURL: m.helpUrl},
    inputs: {
      ...slot('INPUTS', chain(m.inputs.map((i) => (isPart(i) ? partState(i) : inputState(i))))),
      ...slot('OUTPUTTYPE', typeState(m.output)), ...slot('TOPTYPE', typeState(m.previous)),
      ...slot('BOTTOMTYPE', typeState(m.next)), ...slot('COLOUR', colour),
    },
  }]}};
}
export const emptyModel = (type = 'my_block') =>
  ({type, inputs: [], inline: undefined, ui: 'gear', dialog: 'block', connections: 'NONE', tooltip: '', helpUrl: '', colour: 225});

/** A small working mutator block to start from. */
export const starterModel = () => ({...emptyModel('my_mutator_block'), inputs: [
  {type: 'input_dummy', align: 'LEFT', fields: [{type: 'field_label', text: 'create list with'}]},
  {type: 'repeat', key: 'ITEM', label: 'item', min: 0, start: 2, inputs: [
    {type: 'input_value', name: 'ADD', align: 'RIGHT', check: null, fields: [{type: 'field_label', text: 'item'}]}]},
], connections: 'LEFT', output: 'Array'});

/**
 * Blockly re-guesses an automatic layout whenever inputs change, so a mutator
 * block would jump between inline and external. Those settle on external.
 */
export const layoutOf = (m) => m.inline ?? (m.inputs.some(isPart) ? false : undefined);

// ---- model -> JSON definition ----
// Doubling % keeps label text such as "50%1" from being read as a placeholder.
const escapeMessage = (s) => s.replace(/%/g, '%%');
export function modelToJson(m) {
  const json = {type: m.type};
  const mutates = m.inputs.some(isPart);
  let i = 0;
  m.inputs.forEach((input, row) => {
    if (isPart(input)) return;
    const args = [];
    const parts = [];
    let afterLabel = false;
    for (const f of input.fields) {
      // Neighbouring labels would merge into one, so the second is explicit.
      // %{ is also explicit: Blockly would treat it as a message reference.
      if (f.type === 'field_label' && !afterLabel && f.text && f.text.trim() === f.text && !f.text.includes('%{')) {
        parts.push(escapeMessage(f.text));
        afterLabel = true;
      } else {
        parts.push(`%${args.push(f)}`);
        afterLabel = false;
      }
    }
    parts.push(`%${args.push(compact({type: input.type, name: input.name ?? (mutates ? `_ROW${row}` : undefined),
      align: input.align === 'LEFT' ? undefined : input.align, check: input.check ?? undefined}))}`);
    json[`message${i}`] = parts.join(' ');
    json[`args${i}`] = args;
    i++;
  });
  return Object.assign(json, compact({inputsInline: layoutOf(m), output: m.output,
    previousStatement: m.previous, nextStatement: m.next, colour: m.colour, mutator: mutates ? `${m.type}_mutator` : undefined}),
  {tooltip: m.tooltip, helpUrl: m.helpUrl});
}

// ---- JSON definition -> model ----
const KNOWN = /^(type|message\d+|args\d+|lastDummyAlign\d+|implicitAlign\d+|inputsInline|output|previousStatement|nextStatement|colour|tooltip|helpUrl)$/;
const INPUTS = ['input_value', 'input_statement', 'input_dummy', 'input_end_row'];
const normAlign = (a) => ({RIGHT: 'RIGHT', CENTRE: 'CENTRE', CENTER: 'CENTRE'}[String(a ?? '').toUpperCase()] ?? 'LEFT');
const normCheck = (c) => (Array.isArray(c) ? (c.length > 1 ? c : c[0] ?? null) : c ?? null);
const msg = (s) => Blockly.utils.parsing.replaceMessageReferences(String(s ?? ''));
const image = (i) => ({src: String(i.src ?? ''), width: Number(i.width) || 24, height: Number(i.height) || 24, alt: msg(i.alt)});
const finite = (v) => (v == null || !Number.isFinite(Number(v)) ? undefined : Number(v));

function importField(a) {
  const {type} = a;
  const name = String(a.name ?? '');
  switch (type) {
    case 'field_label': return {type, text: msg(a.text)};
    case 'field_label_serializable': case 'field_input': return {type, name, text: msg(a.text)};
    case 'field_number': return compact({type, name, value: finite(a.value) ?? 0,
      min: finite(a.min), max: finite(a.max), precision: finite(a.precision)});
    case 'field_checkbox': return {type, name, checked: String(a.checked).toUpperCase() === 'TRUE'};
    case 'field_variable': return {type, name, variable: msg(a.variable ?? 'item')};
    case 'field_dropdown':
      if (!Array.isArray(a.options) || !a.options.every((o) => Array.isArray(o) && o.length > 1)) {
        throw new Error(`Dropdown "${name}" needs options written as [label, value] pairs.`);
      }
      return {type, name, options: a.options.map(([l, v]) =>
        [l && typeof l === 'object' ? image(l) : msg(l), String(v)])};
    case 'field_image': return {type, ...image(a), flipRtl: !!a.flipRtl};
    default: throw new Error(`"${type}" is not supported. Remove it from the definition and import again.`);
  }
}

/** Returns {model, ignored}: ignored lists properties the factory cannot represent. */
export function jsonToModel(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json) || typeof json.type !== 'string' || !json.type.trim()) {
    throw new Error('Each definition must be an object with a "type" name.');
  }
  const ignored = new Set(Object.keys(json).filter((k) => !KNOWN.test(k)));
  const m = emptyModel(json.type.trim());
  for (let i = 0; json[`message${i}`] !== undefined; i++) {
    const args = json[`args${i}`] ?? [];
    let fields = [];
    const push = (type, a = {}) => {
      m.inputs.push(compact({type, name: isNamed(type) ? String(a.name ?? '') : undefined,
        align: normAlign(a.align), check: isNamed(type) ? normCheck(a.check) : undefined, fields}));
      fields = [];
    };
    for (const token of Blockly.utils.parsing.tokenizeInterpolation(json[`message${i}`])) {
      if (typeof token === 'number') {
        const a = args[token - 1];
        if (!a) throw new Error(`message${i} uses %${token}, but args${i} has no matching entry.`);
        if (a.alt && typeof a.alt === 'object') ignored.add('alt');
        if (a.variableTypes || a.defaultType) ignored.add('variable types');
        if (INPUTS.includes(a.type)) push(a.type, a); else fields.push(importField(a));
      } else if (token === '\n') push('input_end_row');
      else if (token.trim()) fields.push({type: 'field_label', text: token.trim()});
    }
    if (fields.length) push('input_dummy', {align: json[`implicitAlign${i}`] ?? json[`lastDummyAlign${i}`]});
  }
  const has = (k) => json[k] !== undefined;
  if (has('output') && (has('previousStatement') || has('nextStatement'))) {
    throw new Error(`"${json.type}" has both an output and statement connections. Keep one kind.`);
  }
  m.connections = has('output') ? 'LEFT' : has('previousStatement') ? (has('nextStatement') ? 'BOTH' : 'TOP') :
    has('nextStatement') ? 'BOTTOM' : 'NONE';
  if (has('output')) m.output = normCheck(json.output);
  if (has('previousStatement')) m.previous = normCheck(json.previousStatement);
  if (has('nextStatement')) m.next = normCheck(json.nextStatement);
  if (typeof json.inputsInline === 'boolean') m.inline = json.inputsInline;
  m.tooltip = msg(json.tooltip);
  m.helpUrl = msg(json.helpUrl);
  m.colour = undefined;
  if (has('colour')) {
    const c = msg(json.colour).trim();
    if (c !== '' && Number.isFinite(Number(c))) m.colour = Math.round(((Number(c) % 360) + 360) % 360);
    else if (/^#[0-9a-f]{6}$/i.test(c)) m.colour = c.toLowerCase();
    else ignored.add('colour');
  }
  return {model: m, ignored: [...ignored]};
}

// ---- checks ----
export function findIssues(m, otherNames = []) {
  const issues = [];
  if (!m.type) issues.push('Give the block a name.');
  else if (!/^[A-Za-z_][\w.-]*$/.test(m.type)) {
    issues.push(`Block name "${m.type}" should start with a letter and use only letters, numbers, _, - or .`);
  }
  if (otherNames.includes(m.type)) issues.push(`Another block in your library is also named "${m.type}".`);
  // Blockly keeps field names and input names in separate lookups.
  const parts = m.inputs.filter(isPart);
  const all = m.inputs.flatMap((i) => (isPart(i) ? i.inputs : [i]));
  const fields = all.flatMap((i) => i.fields);
  for (const p of parts) {
    if (!/^[A-Za-z_]\w*$/.test(p.key)) issues.push(`Section ID "${p.key}" should start with a letter and use only letters, numbers and _.`);
    if (!p.inputs.length) issues.push(`Section "${p.key}" needs at least one input.`);
    if (p.nested) issues.push(`Section "${p.key}" contains another section. Move it out: sections cannot be nested.`);
    if (p.max !== undefined && p.min > p.max) issues.push(`Section "${p.key}" has a minimum above its maximum.`);
    else if (p.start < p.min || p.start > p.max) issues.push(`Section "${p.key}" starts outside its minimum and maximum.`);
    if (parts.find((o) => o.key === p.key) !== p) issues.push(`Two sections have the ID "${p.key}". Rename one.`);
    // Copies are named by adding a number, which must not hit another name.
    if (p.type !== 'repeat') continue;
    for (const kind of [(i) => [i], (i) => i.fields]) {
      const mine = p.inputs.flatMap(kind).map((x) => x.name).filter(Boolean);
      for (const other of all.flatMap(kind).map((x) => x.name).filter(Boolean)) {
        const hit = mine.find((n) => other !== n && other.startsWith(n) && /^\d+$/.test(other.slice(n.length)));
        if (hit) issues.push(`The name "${other}" clashes with numbered copies of "${hit}". Rename one.`);
      }
    }
  }
  for (const [kind, list] of [['input', all], ['field', fields]]) {
    const names = list.filter((x) => x.name !== undefined).map((x) => x.name);
    if (names.some((n) => !n.trim())) issues.push(`Every ${kind} needs a name.`);
    for (const n of new Set(names.filter((v, i) => v.trim() && names.indexOf(v) !== i))) {
      issues.push(`Two ${kind}s are named "${n}". Rename one.`);
    }
  }
  for (const f of fields) {
    if (f.type === 'field_dropdown') {
      const values = f.options.map((o) => o[1]);
      if (!values.length) issues.push(`Dropdown "${f.name}" needs at least one option.`);
      if (new Set(values).size < values.length) issues.push(`Dropdown "${f.name}" has two options with the same value.`);
    }
    if (f.type === 'field_number' && f.min > f.max) issues.push(`Number "${f.name}" has a minimum above its maximum.`);
    if (f.type === 'field_image' && !f.src) issues.push('An image field has no URL.');
  }
  return issues;
}
