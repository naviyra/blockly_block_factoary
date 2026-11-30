// Generates the Blockly mutator for blocks with repeatable or optional sections.
import {fieldJs, METHOD, lit, q} from './code.js';
import {isPart} from './model.js';

export const partsOf = (m) => m.inputs.filter(isPart);
export const hasMutator = (m) => partsOf(m).length > 0;
export const mutatorName = (m) => `${m.type}_mutator`;

// Every input needs a name so that sections can be put in the right order.
export const nameOf = (input, row) => input.name ?? `_ROW${row}`;
const partInputName = (part, input, row) => input.name ?? `_${part.key}_ROW${row}`;

const PLUS = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><path d="M9 3v12M3 9h12" stroke="white" stroke-width="2.5"/></svg>';
const MINUS = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><path d="M3 9h12" stroke="white" stroke-width="2.5"/></svg>';

function partSource(part, buttons) {
  const repeat = part.type === 'repeat';
  const name = (n) => (repeat ? `${q(n)} + i` : q(n));
  const lines = part.inputs.map((input, row) => {
    const l = [`block.${METHOD[input.type]}(${name(partInputName(part, input, row))})`];
    if (input.check != null) l.push(`.setCheck(${lit(input.check)})`);
    if (input.align !== 'LEFT') l.push(`.setAlign(Blockly.inputs.Align.${input.align})`);
    if (buttons && row === 0) {
      l.push(`.appendField(new Blockly.FieldImage(MINUS, 18, 18, '-', () => block.removeInstance_(${q(part.key)}, i)), ${
        name(`_${part.key}_REMOVE`)})`);
    }
    l.push(...input.fields.map((f) => fieldJs(f, f.name === undefined ? undefined : name(f.name))));
    return `      ${l.join('\n          ')};`;
  });
  const fields = part.inputs.flatMap((i) => i.fields).filter((f) => f.name !== undefined && f.type !== 'field_label');
  return `  ${q(part.key)}: {
    label: ${q(part.label)}, repeat: ${repeat}, start: ${part.start}, min: ${part.min}, max: ${part.max ?? 'Infinity'},
    inputs: ${lit(part.inputs.map((input, row) => partInputName(part, input, row)))},
    fields: ${lit(fields.map((f) => f.name))},
    append: function(block, i) {
${lines.join('\n')}
    },
  },`;
}

// Methods shared by both editing styles. Uses PARTS and ORDER.
const COMMON = `  saveExtraState: function() {
    return {...this.counts_};
  },

  loadExtraState: function(state) {
    for (const key of Object.keys(PARTS)) {
      const count = Number(state?.[key] ?? PARTS[key].start);
      const whole = Number.isFinite(count) ? Math.floor(count) : PARTS[key].start;
      this.counts_[key] = Math.max(PARTS[key].min, Math.min(PARTS[key].max, whole));
    }
    this.updateShape_();
  },

  // Adds or removes inputs until they match this.counts_.
  updateShape_: function() {
    for (const [key, part] of Object.entries(PARTS)) {
      const id = (name, i) => part.repeat ? name + i : name;
      for (let i = 0; i < this.counts_[key]; i++) {
        if (!this.getInput(id(part.inputs[0], i))) part.append(this, i);
      }
      const isExtra = (i) => (part.repeat || i === 0) && this.getInput(id(part.inputs[0], i));
      for (let i = this.counts_[key]; isExtra(i); i++) {
        for (const name of part.inputs) this.removeInput(id(name, i));
      }
      this.updateButtons_?.(key, part);
    }
    // Put everything back in the designed order.
    for (const entry of ORDER) {
      const part = entry.part && PARTS[entry.part];
      if (!part) {
        this.moveInputBefore(entry.input, null);
        continue;
      }
      for (let i = 0; i < this.counts_[entry.part]; i++) {
        for (const name of part.inputs) this.moveInputBefore(part.repeat ? name + i : name, null);
      }
      const add = '_' + entry.part + '_ADD';
      if (this.getInput(add)) this.moveInputBefore(add, null);
    }
  },

  // Remembers what is plugged into, and typed into, one copy of a section.
  readInstance_: function(key, i) {
    const part = PARTS[key];
    const id = (name) => part.repeat ? name + i : name;
    const saved = {blocks: {}, shadows: {}, fields: {}};
    for (const name of part.inputs) {
      const connection = this.getInput(id(name))?.connection;
      if (!connection) continue;
      const target = connection.targetBlock();
      if (target && !target.isShadow()) saved.blocks[name] = connection.targetConnection;
      saved.shadows[name] = connection.getShadowState(true);
    }
    for (const name of part.fields) saved.fields[name] = this.getFieldValue(id(name));
    return saved;
  },

  // Rebuilds a section from remembered copies; undefined means a fresh copy.
  writeInstances_: function(key, list) {
    const part = PARTS[key];
    const instances = list.slice(0, part.max);
    while (instances.length < part.min) instances.push(undefined);
    this.counts_[key] = 0;
    this.updateShape_();
    this.counts_[key] = instances.length;
    this.updateShape_();
    instances.forEach((saved, i) => {
      if (!saved) return;
      const id = (name) => part.repeat ? name + i : name;
      for (const name of part.fields) {
        if (saved.fields[name] != null) this.setFieldValue(saved.fields[name], id(name));
      }
      for (const name of part.inputs) {
        if (saved.shadows[name]) this.getInput(id(name)).connection.setShadowState(saved.shadows[name]);
        saved.blocks[name]?.reconnect(this, id(name));
      }
    });
  },
`;

const gearMethods = (m) => `
  // Fills the gear dialog with blocks that show the current shape.
  decompose: function(workspace) {
    const container = workspace.newBlock(${q(`${mutatorName(m)}_container`)});
    container.initSvg?.();
    for (const [key, part] of Object.entries(PARTS)) {
      if (!part.repeat) {
        container.setFieldValue(this.counts_[key] ? 'TRUE' : 'FALSE', key);
        continue;
      }
      let connection = container.getInput(key).connection;
      for (let i = 0; i < this.counts_[key]; i++) {
        const item = workspace.newBlock(${q(`${mutatorName(m)}_`)} + key);
        item.initSvg?.();
        connection.connect(item.previousConnection);
        connection = item.nextConnection;
      }
    }
    return container;
  },

  // Rebuilds this block from the gear dialog.
  compose: function(container) {
    for (const [key, part] of Object.entries(PARTS)) {
      const list = [];
      if (part.repeat) {
        let item = container.getInputTargetBlock(key);
        for (; item; item = item.getNextBlock()) {
          if (!item.isInsertionMarker()) list.push(item.saved_);
        }
      } else if (container.getFieldValue(key) === 'TRUE') {
        list.push(container.saved_?.[key]);
      }
      this.writeInstances_(key, list);
    }
  },

  // Keeps contents attached to their dialog block, so reordering moves them.
  saveConnections: function(container) {
    for (const [key, part] of Object.entries(PARTS)) {
      if (!part.repeat) {
        container.saved_ = {...container.saved_, [key]: this.counts_[key] ? this.readInstance_(key, 0) : undefined};
        continue;
      }
      let i = 0;
      let item = container.getInputTargetBlock(key);
      for (; item; item = item.getNextBlock()) {
        if (item.isInsertionMarker()) continue;
        if (i < this.counts_[key]) item.saved_ = this.readInstance_(key, i);
        i++;
      }
    }
  },
`;

const stackMethods = (m) => `
  // Fills the gear dialog with one stack that shows the current shape.
  decompose: function(workspace) {
    const container = workspace.newBlock(${q(`${mutatorName(m)}_container`)});
    container.initSvg?.();
    let connection = container.nextConnection;
    for (const key of Object.keys(PARTS)) {
      for (let i = 0; i < this.counts_[key]; i++) {
        const item = workspace.newBlock(${q(`${mutatorName(m)}_`)} + key);
        item.initSvg?.();
        connection.connect(item.previousConnection);
        connection = item.nextConnection;
      }
    }
    return container;
  },

  // Sorts the dialog blocks by section, keeping their order.
  itemsBySection_: function(container) {
    const items = Object.fromEntries(Object.keys(PARTS).map((key) => [key, []]));
    let item = container.getNextBlock();
    for (; item; item = item.getNextBlock()) {
      if (!item.isInsertionMarker()) items[item.type.slice(${mutatorName(m).length + 1})]?.push(item);
    }
    return items;
  },

  // Rebuilds this block from the gear dialog.
  compose: function(container) {
    for (const [key, items] of Object.entries(this.itemsBySection_(container))) {
      this.writeInstances_(key, items.map((item) => item.saved_));
    }
  },

  // Keeps contents attached to their dialog block, so reordering moves them.
  saveConnections: function(container) {
    for (const [key, items] of Object.entries(this.itemsBySection_(container))) {
      items.forEach((item, i) => {
        if (i < this.counts_[key]) item.saved_ = this.readInstance_(key, i);
      });
    }
  },
`;

// Connection types only allow sections in their designed order, so "else"
// can never come before "else if" or appear twice.
function stackBlocks(m) {
  const colour = m.colour === undefined ? '' : `\n    this.setColour(${lit(m.colour)});`;
  const base = mutatorName(m);
  const keys = partsOf(m).map((p) => p.key);
  const container = `Blockly.Blocks[${q(`${base}_container`)}] = {
  init: function() {
    this.appendDummyInput().appendField(${q(m.dialog)});
    this.setNextStatement(true, ${lit(keys)});${colour}
    this.contextMenu = false;
  },
};`;
  const items = partsOf(m).map((p, i) => {
    const after = keys.slice(p.type === 'repeat' ? i : i + 1);
    return `Blockly.Blocks[${q(`${base}_${p.key}`)}] = {
  init: function() {
    this.appendDummyInput().appendField(${q(p.label)});
    this.setPreviousStatement(true, ${q(p.key)});${after.length ? `\n    this.setNextStatement(true, ${lit(after)});` : ''}${colour}
    this.contextMenu = false;
  },
};`;
  });
  return ['// Blocks shown in the gear dialog.', container, ...items].join('\n\n');
}

const BUTTON_METHODS = `
  // Shows + and - only where they can be used.
  updateButtons_: function(key, part) {
    for (let i = 0; i < this.counts_[key]; i++) {
      this.getField('_' + key + '_REMOVE' + (part.repeat ? i : ''))?.setVisible(this.counts_[key] > part.min);
    }
    const name = '_' + key + '_ADD';
    if (this.counts_[key] >= part.max) {
      this.removeInput(name, true);
    } else if (!this.getInput(name)) {
      this.appendDummyInput(name)
          .appendField(new Blockly.FieldImage(PLUS, 18, 18, '+', () => this.addInstance_(key)))
          .appendField(part.label);
    }
  },

  addInstance_: function(key) {
    this.mutate_(() => {
      this.counts_[key]++;
      this.updateShape_();
    });
  },

  removeInstance_: function(key, i) {
    this.mutate_(() => {
      const list = Array.from({length: this.counts_[key]}, (_, n) => this.readInstance_(key, n));
      list.splice(i, 1);
      this.writeInstances_(key, list);
    });
  },

  // Runs a change as one undoable step.
  mutate_: function(change) {
    if (this.isInFlyout || this.workspace.isReadOnly()) return;
    const oldGroup = Blockly.Events.getGroup();
    if (!oldGroup) Blockly.Events.setGroup(true);
    const before = JSON.stringify(this.saveExtraState());
    change();
    const after = JSON.stringify(this.saveExtraState());
    if (before !== after) {
      Blockly.Events.fire(new Blockly.Events.BlockChange(this, 'mutation', null, before, after));
    }
    Blockly.Events.setGroup(oldGroup);
  },
`;

function dialogBlocks(m) {
  const colour = m.colour === undefined ? '' : `\n    this.setColour(${lit(m.colour)});`;
  const base = mutatorName(m);
  const rows = partsOf(m).map((p) => (p.type === 'repeat' ?
    `    this.appendStatementInput(${q(p.key)}).setCheck(${q(p.key)}).appendField(${q(p.label)});` :
    `    this.appendDummyInput().appendField(${q(p.label)}).appendField(new Blockly.FieldCheckbox('FALSE'), ${q(p.key)});`));
  const container = `Blockly.Blocks[${q(`${base}_container`)}] = {
  init: function() {
${rows.join('\n')}${colour}
    this.contextMenu = false;
  },
};`;
  const items = partsOf(m).filter((p) => p.type === 'repeat').map((p) =>
    `Blockly.Blocks[${q(`${base}_${p.key}`)}] = {
  init: function() {
    this.appendDummyInput().appendField(${q(p.label)});
    this.setPreviousStatement(true, ${q(p.key)});
    this.setNextStatement(true, ${q(p.key)});${colour}
    this.contextMenu = false;
  },
};`);
  return ['// Blocks shown in the gear dialog.', container, ...items].join('\n\n');
}

/** Source code that registers the mutator, or '' when the block has none. */
export function mutatorJs(m) {
  if (!hasMutator(m)) return '';
  const buttons = m.ui === 'buttons';
  const order = m.inputs.map((i, row) => (isPart(i) ? {part: i.key} : {input: nameOf(i, row)}));
  const quarks = partsOf(m).filter((p) => m.ui === 'stack' || p.type === 'repeat').map((p) => `${mutatorName(m)}_${p.key}`);
  // A block scope keeps PARTS and ORDER private, so many mutators can share a file.
  return `${buttons ? '' : `${(m.ui === 'stack' ? stackBlocks : dialogBlocks)(m)}\n\n`}{
// The sections that can be added to or removed from the block.
const PARTS = {
${partsOf(m).map((p) => partSource(p, buttons)).join('\n')}
};

// Top-to-bottom order of fixed inputs and sections.
const ORDER = ${lit(order)};
${buttons ? `const PLUS = ${q(PLUS)};\nconst MINUS = ${q(MINUS)};\n` : ''}
const MIXIN = {
${COMMON}${buttons ? BUTTON_METHODS : (m.ui === 'stack' ? stackMethods : gearMethods)(m)}};

Blockly.Extensions.registerMutator(${q(mutatorName(m))}, MIXIN, function() {
  this.counts_ = {};
  this.loadExtraState({});
}${buttons ? '' : `, ${lit(quarks)}`});
}`;
}
