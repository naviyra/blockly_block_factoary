// The blocks used inside the factory to describe another block.
// All types are prefixed "bf_" so they never clash with a user's block.
import {Blockly} from './blockly.js';

const COL = {base: 120, input: 210, field: 160, type: 260, colour: 20, mutator: 330};
const text = (value) => new Blockly.FieldTextInput(value);
const ALIGN = [['left', 'LEFT'], ['centre', 'CENTRE'], ['right', 'RIGHT']];
const num = (allowNone) => (v) => {
  const s = String(v).trim();
  if (allowNone && (s === '' || s.toLowerCase() === 'none')) return 'none';
  return s !== '' && Number.isFinite(Number(s)) ? String(Number(s)) : null;
};
const optNum = () => new Blockly.FieldTextInput('none', num(true));

const CONNECTIONS = {
  NONE: [], LEFT: ['OUTPUTTYPE'], BOTH: ['TOPTYPE', 'BOTTOMTYPE'],
  TOP: ['TOPTYPE'], BOTTOM: ['BOTTOMTYPE'],
};
const TYPE_LABEL = {OUTPUTTYPE: 'output type', TOPTYPE: 'top type', BOTTOMTYPE: 'bottom type'};

function stack(block, colour, kind) {
  block.setPreviousStatement(true, kind);
  block.setNextStatement(true, kind);
  block.setColour(colour);
}

export function registerFactoryBlocks() {
  const B = Blockly.Blocks;

  B.bf_base = {
    init() {
      this.appendDummyInput().appendField('name').appendField(text('my_block'), 'NAME');
      this.appendStatementInput('INPUTS').setCheck(['Input', 'Part']).appendField('inputs');
      this.appendDummyInput().appendField(new Blockly.FieldDropdown([
        ['automatic', 'AUTO'], ['external', 'EXT'], ['inline', 'INT']]), 'INLINE').appendField('inputs');
      this.appendDummyInput().appendField('edit sections with').appendField(new Blockly.FieldDropdown([
        ['gear dialog: separate slots', 'gear'], ['gear dialog: one stack', 'stack'],
        ['+ / − buttons', 'buttons']]), 'UI');
      this.appendDummyInput().appendField('gear dialog title').appendField(text('block'), 'DIALOG');
      this.appendDummyInput('CONN').appendField(new Blockly.FieldDropdown([
        ['no connections', 'NONE'], ['← left output', 'LEFT'], ['↕ top + bottom connections', 'BOTH'],
        ['↑ top connection', 'TOP'], ['↓ bottom connection', 'BOTTOM']],
      (v) => { this.shape_(v); return v; }), 'CONNECTIONS');
      this.appendDummyInput('AFTER').appendField('tooltip').appendField(text(''), 'TOOLTIP');
      this.appendDummyInput().appendField('help url').appendField(text(''), 'HELPURL');
      this.appendValueInput('COLOUR').setCheck('Colour').appendField('colour');
      this.setColour(COL.base);
      this.setDeletable(false);
      this.setTooltip('Describe your block here: add inputs, fields, types and a colour.');
    },
    shape_(value) {
      const wanted = CONNECTIONS[value] || [];
      for (const name of Object.keys(TYPE_LABEL)) {
        const has = !!this.getInput(name);
        if (has && !wanted.includes(name)) this.removeInput(name);
        if (!has && wanted.includes(name)) {
          this.appendValueInput(name).setCheck('Type').appendField(TYPE_LABEL[name]);
          this.moveInputBefore(name, 'AFTER');
        }
      }
    },
    // Extra state loads before child blocks, so the type sockets exist in time.
    saveExtraState() { return {connections: this.getFieldValue('CONNECTIONS')}; },
    loadExtraState(s) { this.setFieldValue(s.connections, 'CONNECTIONS'); },
  };

  const input = (type, label, {named, check}) => {
    B[type] = {
      init() {
        const head = this.appendDummyInput().appendField(label);
        if (named) head.appendField(text('NAME'), 'NAME');
        this.appendStatementInput('FIELDS').setCheck('Field').appendField('fields')
            .appendField(new Blockly.FieldDropdown(ALIGN), 'ALIGN');
        if (check) this.appendValueInput('TYPE').setCheck('Type').appendField('type');
        stack(this, COL.input, ['Input', 'Part']);
        this.setPreviousStatement(true, 'Input');
      },
    };
  };
  input('bf_input_value', 'value input', {named: true, check: true});
  input('bf_input_statement', 'statement input', {named: true, check: true});
  input('bf_input_dummy', 'dummy input', {});
  input('bf_input_end_row', 'end-row input', {});

  const part = (type, build) => {
    B[type] = {init() {
      build.call(this);
      this.setPreviousStatement(true, 'Part');
      this.setNextStatement(true, ['Input', 'Part']);
      this.setColour(COL.mutator);
    }};
  };
  const count = (v) => new Blockly.FieldNumber(v, 0, 100, 1);
  part('bf_mutator_repeat', function() {
    this.appendDummyInput().appendField('repeatable section').appendField(text('ITEM'), 'KEY')
        .appendField('label').appendField(text('item'), 'LABEL');
    this.appendDummyInput().appendField('start with').appendField(count(1), 'START')
        .appendField('min').appendField(count(0), 'MIN').appendField('max')
        .appendField(new Blockly.FieldTextInput('none', (v) => {
          const s = num(true)(v);
          return s === null || s === 'none' ? s : String(Math.min(100, Math.max(1, Math.round(Number(s)))));
        }), 'MAX');
    this.appendStatementInput('INPUTS').setCheck('Input').appendField('inputs');
    this.setTooltip('Inputs the user can add many times. Each copy gets a number: ADD0, ADD1, ...');
  });
  part('bf_mutator_optional', function() {
    this.appendDummyInput().appendField('optional section').appendField(text('ELSE'), 'KEY')
        .appendField('label').appendField(text('else'), 'LABEL');
    this.appendDummyInput().appendField('on at start').appendField(new Blockly.FieldCheckbox('FALSE'), 'START');
    this.appendStatementInput('INPUTS').setCheck('Input').appendField('inputs');
    this.setTooltip('Inputs the user can switch on or off.');
  });

  const field = (type, build) => {
    B[type] = {init() { build.call(this); stack(this, COL.field, 'Field'); }};
  };
  const named = (inp, name = 'NAME') => inp.appendField(',').appendField(text(name), 'NAME');
  field('bf_field_label', function() {
    this.appendDummyInput().appendField('label').appendField(text('text'), 'TEXT');
  });
  field('bf_field_label_serializable', function() {
    named(this.appendDummyInput().appendField('serializable label').appendField(text('text'), 'TEXT'));
  });
  field('bf_field_input', function() {
    named(this.appendDummyInput().appendField('text input').appendField(text('default'), 'TEXT'));
  });
  field('bf_field_number', function() {
    named(this.appendDummyInput().appendField('number')
        .appendField(new Blockly.FieldTextInput('0', num(false)), 'VALUE'));
    this.appendDummyInput().appendField('min').appendField(optNum(), 'MIN')
        .appendField('max').appendField(optNum(), 'MAX')
        .appendField('step').appendField(optNum(), 'PRECISION');
  });
  field('bf_field_checkbox', function() {
    named(this.appendDummyInput().appendField('checkbox')
        .appendField(new Blockly.FieldCheckbox('TRUE'), 'CHECKED'));
  });
  field('bf_field_variable', function() {
    named(this.appendDummyInput().appendField('variable').appendField(text('item'), 'VARIABLE'));
  });
  field('bf_field_dropdown', function() {
    named(this.appendDummyInput().appendField('dropdown'));
    this.appendStatementInput('OPTIONS').setCheck('Option').appendField('options');
  });
  const imageFields = (block) => {
    block.appendDummyInput().appendField('width').appendField(new Blockly.FieldNumber(24, 1), 'WIDTH')
        .appendField('height').appendField(new Blockly.FieldNumber(24, 1), 'HEIGHT')
        .appendField('alt').appendField(text(''), 'ALT');
  };
  field('bf_field_image', function() {
    this.appendDummyInput().appendField('image').appendField(text(''), 'SRC');
    imageFields(this);
    this.appendDummyInput().appendField('flip in RTL').appendField(new Blockly.FieldCheckbox('FALSE'), 'FLIP');
  });
  B.bf_option_text = {init() {
    this.appendDummyInput().appendField('option').appendField(text('option'), 'TEXT')
        .appendField('value').appendField(text('OPTION'), 'VALUE');
    stack(this, COL.field, 'Option');
  }};
  B.bf_option_image = {init() {
    this.appendDummyInput().appendField('image option').appendField(text(''), 'SRC')
        .appendField('value').appendField(text('OPTION'), 'VALUE');
    imageFields(this);
    stack(this, COL.field, 'Option');
  }};

  const value = (type, kind, colour, build) => {
    B[type] = {init() { this.setOutput(true, kind); this.setColour(colour); build.call(this); }};
  };
  value('bf_type_any', 'Type', COL.type, function() { this.appendDummyInput().appendField('any'); });
  value('bf_type_single', 'Type', COL.type, function() {
    this.appendDummyInput().appendField(new Blockly.FieldDropdown(
        ['Boolean', 'Number', 'String', 'Array'].map((t) => [t, t])), 'TYPE');
  });
  value('bf_type_custom', 'Type', COL.type, function() {
    this.appendDummyInput().appendField('custom type').appendField(text('MyType'), 'TYPE');
  });
  value('bf_type_list', 'Type', COL.type, function() {
    this.appendDummyInput().appendField('any of').appendField(text('Number, String'), 'TYPES');
    this.setTooltip('Separate types with commas.');
  });
  value('bf_colour_hue', 'Colour', COL.colour, function() {
    this.appendDummyInput().appendField('hue').appendField(
        new Blockly.FieldNumber(225, 0, 360, 1, (v) => { this.setColour(v); return v; }), 'HUE')
        .appendField('°');
    this.setColour(225);
  });
  value('bf_colour_hex', 'Colour', COL.colour, function() {
    this.appendDummyInput().appendField('hex').appendField(new Blockly.FieldTextInput('#5b67a5', (v) => {
      const hex = v.trim().toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) return null;
      this.setColour(hex);
      return hex;
    }), 'HEX');
    this.setColour('#5b67a5');
  });
}

const item = (type, extra) => ({kind: 'block', type, ...extra});
const opt = (n, next) => ({type: 'bf_option_text', fields: {TEXT: `option ${n}`, VALUE: `OPTION${n}`},
  ...(next && {next: {block: next}})});
export const toolbox = {
  kind: 'categoryToolbox',
  contents: [
    {kind: 'category', name: 'Mutator', colour: COL.mutator, contents: [
      item('bf_mutator_repeat', {inputs: {INPUTS: {block: {type: 'bf_input_value', fields: {NAME: 'ADD'}}}}}),
      item('bf_mutator_optional', {inputs: {INPUTS: {block: {type: 'bf_input_statement', fields: {NAME: 'ELSE'}}}}})]},
    {kind: 'category', name: 'Inputs', colour: COL.input, contents:
      ['value', 'statement', 'dummy', 'end_row'].map((t) => item(`bf_input_${t}`))},
    {kind: 'category', name: 'Fields', colour: COL.field, contents: [
      ...['label', 'label_serializable', 'input', 'number', 'checkbox', 'variable']
          .map((t) => item(`bf_field_${t}`)),
      item('bf_field_dropdown', {inputs: {OPTIONS: {block: opt(1, opt(2))}}}),
      item('bf_option_text'), item('bf_option_image'), item('bf_field_image')]},
    {kind: 'category', name: 'Types', colour: COL.type, contents:
      ['any', 'single', 'custom', 'list'].map((t) => item(`bf_type_${t}`))},
    {kind: 'category', name: 'Colour', colour: COL.colour, contents: [
      ...[0, 45, 120, 160, 210, 225, 290].map((HUE) => item('bf_colour_hue', {fields: {HUE}})),
      item('bf_colour_hex')]},
  ],
};
