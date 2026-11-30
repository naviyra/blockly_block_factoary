import test from 'node:test';
import assert from 'node:assert/strict';
import {Blockly} from '../src/blockly.js';
import * as En from 'blockly/msg/en';
import {registerFactoryBlocks} from '../src/blocks.js';
import * as M from '../src/model.js';
import {SAMPLES} from '../src/samples.js';
import * as O from '../src/output.js';
import {mutatorJs, mutatorName} from '../src/mutator.js';

Blockly.setLocale(En);
registerFactoryBlocks();

const full = () => ({
  ...M.emptyModel("it's_full"),
  inputs: [
    {type: 'input_value', name: 'VAL', align: 'RIGHT', check: ['Number', 'String'], fields: [
      {type: 'field_label', text: '50%1 "q" it\'s \\ 100%'}, {type: 'field_label', text: 'second'},
      {type: 'field_number', name: 'N', value: 2, min: 0, precision: 1},
      {type: 'field_checkbox', name: 'C', checked: false}]},
    {type: 'input_dummy', align: 'CENTRE', fields: [
      {type: 'field_dropdown', name: 'D', options: [['a', 'A'],
        [{src: 'x.png', width: 10, height: 12, alt: 'x'}, 'B']]},
      {type: 'field_image', src: 'y.png', width: 5, height: 6, alt: 'y', flipRtl: true},
      {type: 'field_variable', name: 'V', variable: 'item'}]},
    {type: 'input_end_row', align: 'LEFT', fields: [{type: 'field_input', name: 'T', text: ''},
      {type: 'field_label_serializable', name: 'L', text: 'hi'}]},
    {type: 'input_statement', name: 'DO', align: 'LEFT', check: 'Custom', fields: []},
  ],
  inline: false, connections: 'BOTH', previous: null, next: 'Action',
  tooltip: 'tip\'s', helpUrl: 'https://e.com', colour: '#12ab34',
});
const clean = (o) => JSON.parse(JSON.stringify(o));
const viaWorkspace = (m) => {
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(clean(M.modelToState(m)), ws);
  // Save and load again, as autosave does.
  const saved = clean(Blockly.serialization.workspaces.save(ws));
  Blockly.serialization.workspaces.load(saved, ws);
  const r = M.workspaceToModel(ws);
  ws.dispose();
  return r;
};

test('model survives the workspace', () => assert.deepEqual(clean(viaWorkspace(full())), clean(full())));
test('model survives JSON export and import', () => {
  const r = M.jsonToModel(clean(M.modelToJson(full())));
  assert.deepEqual(clean(r.model), clean(full()));
  assert.deepEqual(r.ignored, []);
});
for (const c of ['NONE', 'LEFT', 'TOP', 'BOTTOM', 'BOTH']) {
  test(`connection ${c} survives both conversions`, () => {
    const m = {...M.emptyModel(), connections: c};
    if (c === 'LEFT') m.output = 'Number';
    if (c === 'TOP' || c === 'BOTH') m.previous = 'A';
    if (c === 'BOTTOM' || c === 'BOTH') m.next = ['A', 'B'];
    assert.deepEqual(clean(viaWorkspace(m)), clean(m));
    assert.deepEqual(clean(M.jsonToModel(M.modelToJson(m)).model), clean(m));
  });
}

const describe = (type) => {
  const ws = new Blockly.Workspace();
  const b = ws.newBlock(type);
  const r = {
    inputs: b.inputList.map((i) => [i.constructor.name, i.name, i.align, i.connection?.getCheck(),
      i.fieldRow.map((f) => [f.constructor.name, f.name,
        f instanceof Blockly.FieldVariable ? f.getText() : f.getValue(),
        f.getMin?.(), f.getMax?.(), f.getPrecision?.()])]),
    out: b.outputConnection?.getCheck(), prev: b.previousConnection?.getCheck(), next: b.nextConnection?.getCheck(),
    inline: b.inputsInline, colour: b.getColour(), tip: b.tooltip, help: b.helpUrl,
  };
  ws.dispose();
  return r;
};
test('JSON and JavaScript definitions build identical blocks', () => {
  const m = full();
  Blockly.common.defineBlocksWithJsonArray([clean(M.modelToJson(m))]);
  const a = describe(m.type);
  assert.equal(a.inputs.length, 4);
  delete Blockly.Blocks[m.type];
  new Function('Blockly', O.definitionJs(m))(Blockly);
  assert.deepEqual(describe(m.type), a);
  delete Blockly.Blocks[m.type];
});

for (const language of Object.keys(O.LANGUAGES)) {
  test(`${language} generator stub runs`, async () => {
    const mod = await import(`blockly/${language}`);
    const lib = mod.default ?? mod;
    for (const imports of ['esm', 'script']) {
      for (const m of [full(), {...M.emptyModel('out'), connections: 'LEFT', output: null}]) {
        Blockly.common.defineBlocksWithJsonArray([clean(M.modelToJson(m))]);
        const src = O.generatorStub(m, {imports, language});
        if (imports === 'esm') new Function(`${language}Generator`, 'Order', src)(lib[`${language}Generator`], lib.Order);
        else new Function(language, src)(lib);
        const ws = new Blockly.Workspace();
        ws.newBlock(m.type);
        assert.match(lib[`${language}Generator`].workspaceToCode(ws), /\.\.\./);
        ws.dispose();
        delete Blockly.Blocks[m.type];
      }
    }
  });
}
test('bundle is valid source in both formats', () => {
  for (const format of ['json', 'js']) {
    const src = O.bundle([full(), M.emptyModel('b')], {format, imports: 'script', language: 'javascript'});
    assert.doesNotThrow(() => new Function(src));
  }
});
test('import reports what it drops and rejects what it cannot build', () => {
  assert.deepEqual(M.jsonToModel({type: 'a', mutator: 'x', style: 's'}).ignored, ['mutator', 'style']);
  assert.throws(() => M.jsonToModel({type: 'a', message0: '%1', args0: [{type: 'field_angle'}]}), /field_angle/);
  assert.throws(() => M.jsonToModel({type: 'a', message0: '%1'}), /args0/);
  assert.throws(() => M.jsonToModel({type: 'a', output: null, nextStatement: null}), /both/);
  assert.throws(() => M.jsonToModel([]), /type/);
});
test('issues are found', () => {
  const m = full();
  m.inputs[0].fields.push({type: 'field_number', name: 'N', value: 1, min: 5, max: 2});
  m.inputs[1].fields[0].options = [];
  const s = M.findIssues(m, ["it's_full"]).join('\n');
  for (const r of [/should start/, /Another block/, /Two fields/, /at least one option/, /above its maximum/]) assert.match(s, r);
  assert.deepEqual(M.findIssues(M.emptyModel()), []);
});

// ---- mutators ----
const inp = (type, name, fields = []) => ({type, ...(name && {name}), align: 'LEFT', ...(name && {check: null}), fields});
const ifModel = (ui) => ({...M.emptyModel(`if_${ui}`), ui, connections: 'BOTH', previous: null, next: null, inputs: [
  inp('input_value', 'IF', [{type: 'field_label', text: 'if'}]),
  {type: 'repeat', key: 'ELIF', label: 'else if', min: 0, start: 1, max: 4, inputs: [
    inp('input_value', 'COND', [{type: 'field_input', name: 'NOTE', text: 'note'}]), inp('input_statement', 'THEN')]},
  inp('input_dummy', null, [{type: 'field_label', text: 'middle'}]),
  {type: 'optional', key: 'ELSE', label: 'else', min: 0, start: 0, max: 1, inputs: [inp('input_statement', 'OTHERWISE')]},
]});
const define = (m, format = 'js') => {
  if (Blockly.Extensions.isRegistered(mutatorName(m))) Blockly.Extensions.unregister(mutatorName(m));
  delete Blockly.Blocks[m.type];
  new Function('Blockly', mutatorJs(m))(Blockly);
  if (format === 'js') new Function('Blockly', O.definitionJs(m))(Blockly);
  else Blockly.common.defineBlocksWithJsonArray([clean(M.modelToJson(m))]);
};
Blockly.Blocks.leaf = {init() { this.appendDummyInput().appendField(new Blockly.FieldTextInput('x'), 'X'); this.setOutput(true); }};
const names = (b) => b.inputList.map((i) => i.name);
const plug = (b, name, label) => {
  const l = b.workspace.newBlock('leaf');
  l.setFieldValue(label, 'X');
  b.getInput(name).connection.connect(l.outputConnection);
};
const at = (b, name) => b.getInputTargetBlock(name)?.getFieldValue('X');
const flush = () => new Promise((r) => setTimeout(r, 20));

for (const ui of ['gear', 'stack', 'buttons']) {
  test(`${ui}: model with sections survives the workspace`, () =>
    assert.deepEqual(clean(viaWorkspace(ifModel(ui))), clean(ifModel(ui))));
  for (const format of ['js', 'json']) {
    test(`${ui}/${format}: shape, order and saved state`, () => {
      const m = ifModel(ui);
      define(m, format);
      const ws = new Blockly.Workspace();
      const b = ws.newBlock(m.type);
      const add = (k) => (ui === 'buttons' ? [k] : []);
      assert.deepEqual(names(b), ['IF', 'COND0', 'THEN0', ...add('_ELIF_ADD'), '_ROW2', ...add('_ELSE_ADD')]);
      b.loadExtraState({ELIF: 2, ELSE: 1});
      assert.deepEqual(names(b), ['IF', 'COND0', 'THEN0', 'COND1', 'THEN1', ...add('_ELIF_ADD'), '_ROW2', 'OTHERWISE']);
      plug(b, 'COND1', 'kept');
      const saved = clean(Blockly.serialization.workspaces.save(ws));
      Blockly.serialization.workspaces.load(saved, ws);
      const [r] = ws.getBlocksByType(m.type);
      assert.equal(at(r, 'COND1'), 'kept');
      r.loadExtraState({ELIF: 99});
      assert.equal(r.counts_.ELIF, 4);
      ws.dispose();
    });
  }
}
test('gear: reordering, inserting and removing in the dialog moves contents', () => {
  const m = ifModel('gear');
  define(m);
  const ws = new Blockly.Workspace();
  const b = ws.newBlock(m.type);
  b.loadExtraState({ELIF: 2});
  plug(b, 'COND0', 'first');
  plug(b, 'COND1', 'second');
  b.setFieldValue('n1', 'NOTE1');
  const dlg = new Blockly.Workspace();
  const c = b.decompose(dlg);
  b.saveConnections(c);
  // Move the first item after the second.
  const one = c.getInputTargetBlock('ELIF');
  const two = one.getNextBlock();
  one.unplug(true);
  two.nextConnection.connect(one.previousConnection);
  b.compose(c);
  b.saveConnections(c);
  assert.deepEqual([at(b, 'COND0'), at(b, 'COND1'), b.getFieldValue('NOTE0'), b.getFieldValue('NOTE1')],
      ['second', 'first', 'n1', 'note']);
  // Insert a new item at the top: it must start fresh.
  const fresh = dlg.newBlock(`${mutatorName(m)}_ELIF`);
  c.getInput('ELIF').connection.connect(fresh.previousConnection);
  c.setFieldValue('TRUE', 'ELSE');
  b.compose(c);
  b.saveConnections(c);
  assert.deepEqual([at(b, 'COND0'), at(b, 'COND1'), at(b, 'COND2'), b.getFieldValue('NOTE0')],
      [undefined, 'second', 'first', 'note']);
  assert.ok(b.getInput('OTHERWISE'));
  two.dispose(true);
  b.compose(c);
  assert.deepEqual([b.counts_.ELIF, at(b, 'COND1')], [2, 'first']);
  dlg.dispose();
  ws.dispose();
});
test('buttons: add, remove from the middle, undo and redo', async () => {
  const m = ifModel('buttons');
  define(m);
  const ws = new Blockly.Workspace();
  const b = ws.newBlock(m.type);
  b.addInstance_('ELIF');
  b.addInstance_('ELIF');
  ['a', 'b', 'c'].forEach((l, i) => plug(b, `COND${i}`, l));
  await flush();
  ws.clearUndo();
  const conds = () => [0, 1, 2].map((i) => b.getInput(`COND${i}`) && at(b, `COND${i}`));
  b.removeInstance_('ELIF', 1);
  await flush();
  assert.deepEqual(conds(), ['a', 'c', null]);
  ws.undo(false);
  await flush();
  assert.deepEqual(conds(), ['a', 'b', 'c']);
  ws.undo(true);
  await flush();
  assert.deepEqual(conds(), ['a', 'c', null]);
  b.addInstance_('ELIF'); b.addInstance_('ELIF');
  assert.equal(b.getInput('_ELIF_ADD'), null);
  assert.equal(b.counts_.ELIF, 4);
  ws.dispose();
});
for (const language of Object.keys(O.LANGUAGES)) {
  test(`${language}: generator stub reads sections`, async () => {
    const mod = await import(`blockly/${language}`);
    const lib = mod.default ?? mod;
    const m = ifModel('gear');
    define(m);
    const src = O.generatorStub(m, {imports: 'esm', language}).replace("const code = '...\\n';",
        'const code = `N${list_elif.length} ${section_else !== null}\\n`;');
    new Function(`${language}Generator`, 'Order', src)(lib[`${language}Generator`], lib.Order);
    const ws = new Blockly.Workspace();
    ws.newBlock(m.type).loadExtraState({ELIF: 3, ELSE: 1});
    assert.match(lib[`${language}Generator`].workspaceToCode(ws), /N3 true/);
    ws.dispose();
  });
}
test('two mutators share one exported file', () => {
  for (const imports of ['esm', 'script']) {
    const src = O.bundle([{...ifModel('gear'), type: 'x1'}, {...ifModel('buttons'), type: 'x2'}],
        {format: 'json', imports, language: 'javascript'}).replace(/^import .*$/gm, '');
    const order = imports === 'esm' ? ['Blockly', 'javascriptGenerator', 'Order'] : ['Blockly', 'javascript'];
    for (const n of ['x1_mutator', 'x2_mutator']) if (Blockly.Extensions.isRegistered(n)) Blockly.Extensions.unregister(n);
    const gen = {forBlock: {}};
    new Function(...order, src)(Blockly, ...(imports === 'esm' ? [gen, {}] : [{javascriptGenerator: gen}]));
    const ws = new Blockly.Workspace();
    ws.newBlock('x1'); ws.newBlock('x2');
    ws.dispose();
  }
});
test('section issues are found, starter has none', () => {
  assert.deepEqual(M.findIssues(M.starterModel()), []);
  assert.deepEqual(M.findIssues(ifModel('gear')), []);
  const m = ifModel('gear');
  m.inputs[0].name = 'COND1';
  Object.assign(m.inputs[1], {min: 3, nested: true});
  m.inputs[3].inputs = [];
  m.inputs[3].key = 'ELIF';
  const s = M.findIssues(m).join('\n');
  for (const r of [/clashes/, /starts outside/, /nested/, /at least one input/, /Two sections/]) assert.match(s, r);
});
test('automatic layout stays external when sections change', () => {
  for (const format of ['js', 'json']) {
    const m = ifModel('buttons');
    define(m, format);
    const ws = new Blockly.Workspace();
    const b = ws.newBlock(m.type);
    for (const ELIF of [0, 1, 3]) for (const ELSE of [0, 1]) {
      b.loadExtraState({ELIF, ELSE});
      assert.equal(b.getInputsInline(), false);
    }
    ws.dispose();
  }
});

for (const {title, model} of SAMPLES) {
  test(`sample "${title}" works`, async () => {
    assert.deepEqual(M.findIssues(model), []);
    assert.deepEqual(clean(viaWorkspace(model)), clean(model));
    const mod = await import('blockly/javascript');
    const lib = mod.default ?? mod;
    for (const format of ['js', 'json']) {
      define(model, format);
      new Function('javascriptGenerator', 'Order', O.generatorStub(model, {imports: 'esm', language: 'javascript'}))(
          lib.javascriptGenerator, lib.Order);
      const ws = new Blockly.Workspace();
      const b = ws.newBlock(model.type);
      assert.match(lib.javascriptGenerator.workspaceToCode(ws), /\.\.\./);
      if (b.decompose) {
        const dlg = new Blockly.Workspace();
        const before = names(b);
        const c = b.decompose(dlg);
        b.saveConnections(c);
        b.compose(c);
        assert.deepEqual(names(b), before);
        dlg.dispose();
      }
      ws.dispose();
    }
  });
}
test('stack: the if sample matches the familiar dialog', () => {
  const m = SAMPLES[0].model;
  define(m);
  const ws = new Blockly.Workspace();
  const b = ws.newBlock(m.type);
  assert.deepEqual(names(b), ['IF0', 'DO0', 'ELSEIF0', 'ELSEDO0', 'ELSE']);
  plug(b, 'ELSEIF0', 'old');
  const dlg = new Blockly.Workspace();
  const c = b.decompose(dlg);
  b.saveConnections(c);
  const elseif = c.getNextBlock();
  const els = elseif.getNextBlock();
  assert.equal(elseif.toString(), 'else if');
  assert.equal(els.toString(), 'else');
  assert.equal(els.nextConnection, null);
  // A new "else if" on top moves the old contents down.
  const extra = dlg.newBlock(elseif.type);
  c.nextConnection.connect(extra.previousConnection);
  b.compose(c);
  b.saveConnections(c);
  assert.deepEqual([b.counts_.ELSEIF, at(b, 'ELSEIF0'), at(b, 'ELSEIF1')], [2, undefined, 'old']);
  els.dispose();
  b.compose(c);
  assert.equal(b.getInput('ELSE'), null);
  // "else" may follow "else if"; nothing may follow "else" (checked above).
  const checker = dlg.connectionChecker;
  const e1 = dlg.newBlock(els.type);
  assert.ok(checker.canConnect(elseif.nextConnection, e1.previousConnection, false));
  dlg.dispose();
  ws.dispose();
});
