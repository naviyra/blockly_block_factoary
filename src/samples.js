// Ready-made blocks to open, study and change.
import {emptyModel} from './model.js';

const label = (text) => ({type: 'field_label', text});
const value = (name, fields = [], check = null, align = 'LEFT') => ({type: 'input_value', name, align, check, fields});
const statement = (name, ...fields) => ({type: 'input_statement', name, align: 'LEFT', check: null, fields});
const dummy = (...fields) => ({type: 'input_dummy', align: 'LEFT', fields});
const repeat = (key, text, inputs, limits) => ({type: 'repeat', key, label: text, min: 0, start: 1, inputs, ...limits});
const optional = (key, text, inputs, start = 0) => ({type: 'optional', key, label: text, min: 0, start, max: 1, inputs});
const STACKED = {connections: 'BOTH', previous: null, next: null};
const output = (type) => ({connections: 'LEFT', output: type});
const block = (type, extra) => ({...emptyModel(type), ...extra});

const ifInputs = (start) => [
  value('IF0', [label('if')], 'Boolean'),
  statement('DO0', label('do')),
  repeat('ELSEIF', 'else if', [value('ELSEIF', [label('else if')], 'Boolean'), statement('ELSEDO', label('do'))], {start}),
  optional('ELSE', 'else', [statement('ELSE', label('else'))], start),
];
const text = (name, value) => ({type: 'field_input', name, text: value});

export const SAMPLES = [
  {title: 'If / else if / else', about: 'Gear dialog with one stack', model: block('my_if', {
    ...STACKED, ui: 'stack', dialog: 'if', colour: 210, tooltip: 'Runs the first branch whose condition is true.',
    inputs: ifInputs(1)})},
  {title: 'If / else if / else with buttons', about: '+ / − buttons on the block', model: block('my_if_buttons', {
    ...STACKED, ui: 'buttons', dialog: 'if', colour: 210, inputs: ifInputs(0)})},
  {title: 'Create list', about: 'Gear dialog with one stack', model: block('my_list', {
    ...output('Array'), ui: 'stack', dialog: 'list', colour: 260, inputs: [
      dummy(label('create list with')),
      repeat('ITEM', 'item', [value('ADD', [], null, 'RIGHT')], {start: 3})]})},
  {title: 'Join text', about: '+ / − buttons, 2 to 8 items', model: block('my_join', {
    ...output('String'), ui: 'buttons', dialog: 'join', colour: 160, inputs: [
      dummy(label('create text with')),
      repeat('ITEM', 'text', [value('ADD', [], null, 'RIGHT')], {start: 2, min: 2, max: 8})]})},
  {title: 'Switch / case / default', about: 'Gear dialog with one stack', model: block('my_switch', {
    ...STACKED, ui: 'stack', dialog: 'switch', colour: 290, inputs: [
      value('VALUE', [label('switch')]),
      repeat('CASE', 'case', [value('CASE', [label('case')]), statement('CASE_DO', label('do'))], {start: 2, min: 1}),
      optional('DEFAULT', 'default', [statement('DEFAULT', label('default'))], 1)]})},
  {title: 'Try / catch / finally', about: 'Two optional sections', model: block('my_try', {
    ...STACKED, ui: 'stack', dialog: 'try', colour: 0, inputs: [
      statement('TRY', label('try')),
      optional('CATCH', 'catch', [
        dummy(label('catch'), {type: 'field_variable', name: 'ERROR', variable: 'error'}), statement('CATCH_DO')], 1),
      optional('FINALLY', 'finally', [statement('FINALLY', label('finally'))])]})},
  {title: 'Object with keys', about: 'A text field in every copy', model: block('my_object', {
    ...output('Object'), ui: 'buttons', dialog: 'object', colour: 45, inputs: [
      dummy(label('create object')),
      repeat('PAIR', 'key', [value('VALUE', [text('KEY', 'key'), label(':')])], {start: 2})]})},
  {title: 'Repeat loop', about: 'A plain block without a mutator', model: block('my_repeat', {
    ...STACKED, colour: 120, inline: true, inputs: [
      dummy(label('repeat'), {type: 'field_number', name: 'TIMES', value: 10, min: 0, precision: 1}, label('times')),
      statement('DO', label('do'))]})},
];
