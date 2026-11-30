// Turns block models into the source code shown to the developer.
import {isPart, layoutOf, modelToJson} from './model.js';
import {METHOD, fieldJs, lit, q} from './code.js';
import {hasMutator, mutatorJs, mutatorName, nameOf} from './mutator.js';
import {Blockly} from './blockly.js';

export const LANGUAGES = {javascript: 'JavaScript', python: 'Python', php: 'PHP', lua: 'Lua', dart: 'Dart'};
export function definitionJs(m) {
  const mutates = hasMutator(m);
  const out = m.inputs.flatMap((i, row) => {
    if (isPart(i)) return [];
    const name = mutates ? nameOf(i, row) : i.name;
    const l = [`this.${METHOD[i.type]}(${name === undefined ? '' : q(name)})`];
    if (i.check != null) l.push(`.setCheck(${lit(i.check)})`);
    if (i.align !== 'LEFT') l.push(`.setAlign(Blockly.inputs.Align.${i.align})`);
    return [...l, ...i.fields.map((f) => fieldJs(f))].join('\n        ') + ';';
  });
  const inline = layoutOf(m);
  if (inline !== undefined) out.push(`this.setInputsInline(${inline});`);
  if (m.output !== undefined) out.push(`this.setOutput(true, ${lit(m.output)});`);
  if (m.previous !== undefined) out.push(`this.setPreviousStatement(true, ${lit(m.previous)});`);
  if (m.next !== undefined) out.push(`this.setNextStatement(true, ${lit(m.next)});`);
  if (m.colour !== undefined) out.push(`this.setColour(${lit(m.colour)});`);
  out.push(`this.setTooltip(${q(m.tooltip)});`, `this.setHelpUrl(${q(m.helpUrl)});`);
  if (mutates) out.push(`Blockly.Extensions.apply(${q(mutatorName(m))}, this, true);`);
  return `Blockly.Blocks[${q(m.type)}] = {\n  init: function() {\n    ${out.join('\n    ')}\n  }\n};`;
}

export const definitionJson = (m) => JSON.stringify(modelToJson(m), null, 2);

export function headers({imports, language}) {
  const cdn = `https://unpkg.com/blockly@${Blockly.VERSION}`;
  return imports === 'esm' ?
    `import * as Blockly from 'blockly/core';\nimport {${language}Generator, Order} from 'blockly/${language}';` :
    ['blockly_compressed', `${language}_compressed`, 'msg/en']
        .map((f) => `<script src="${cdn}/${f}.js"></script>`).join('\n');
}

export function generatorStub(m, {imports, language}) {
  const ns = imports === 'esm' ? '' : `${language}.`;
  const used = new Set();
  const ident = (prefix, name) => {
    const stem = `${prefix}_${name.toLowerCase().replace(/\W/g, '_')}`;
    let id = stem;
    for (let n = 2; used.has(id); n++) id = `${stem}_${n}`;
    used.add(id);
    return id;
  };
  let hinted = false;
  // Returns lines reading the given inputs, and the variables they declare.
  const read = (inputs, name) => {
    const lines = [];
    const ids = [];
    const add = (id, value) => { ids.push(id); lines.push(`const ${id} = ${value};`); };
    for (const i of inputs) {
      for (const f of i.fields) {
        if (f.name === undefined || f.type === 'field_label_serializable') continue;
        const get = `block.getFieldValue(${name(f.name)})`;
        add(ident(f.type.replace('field_', '').replace('input', 'text'), f.name),
            f.type === 'field_checkbox' ? `${get} === 'TRUE'` :
            f.type === 'field_variable' ? `generator.getVariableName(${get})` : get);
      }
      if (i.type === 'input_value') {
        if (!hinted) lines.push('// Change Order.ATOMIC to your operator\'s precedence to avoid extra parentheses.');
        hinted = true;
        add(ident('value', i.name), `generator.valueToCode(block, ${name(i.name)}, ${ns}Order.ATOMIC)`);
      }
      if (i.type === 'input_statement') {
        add(ident('statement', i.name), `generator.statementToCode(block, ${name(i.name)})`);
      }
    }
    return {lines, ids};
  };
  const lines = [];
  for (const i of m.inputs) {
    if (!isPart(i)) {
      lines.push(...read([i], q).lines);
      continue;
    }
    const repeat = i.type === 'repeat';
    const list = ident(repeat ? 'list' : 'section', i.key);
    const body = read(i.inputs, (n) => (repeat ? `${q(n)} + i` : q(n)));
    const object = `{${body.ids.join(', ')}}`;
    const count = `block.counts_[${q(i.key)}]`;
    lines.push(repeat ? `const ${list} = [];` : `let ${list} = null;`,
        repeat ? `for (let i = 0; i < ${count}; i++) {` : `if (${count}) {`,
        ...body.lines.map((l) => `  ${l}`),
        repeat ? `  ${list}.push(${object});` : `  ${list} = ${object};`, '}');
  }
  if (lines.length) lines.push('');
  lines.push(`// TODO: assemble the ${LANGUAGES[language]} code from the values above.`);
  if (m.output !== undefined) {
    lines.push(`const code = '...';`, '// TODO: set the precedence of the returned code.',
        `return [code, ${ns}Order.NONE];`);
  } else lines.push(`const code = '...\\n';`, 'return code;');
  return `${ns}${language}Generator.forBlock[${q(m.type)}] = function(block, generator) {\n${
    lines.map((l) => (l ? `  ${l}` : '')).join('\n')}\n};`;
}

/** One JavaScript source file holding every block in the library. */
export function bundle(models, options) {
  const defs = options.format === 'json' ?
    `Blockly.common.defineBlocksWithJsonArray(${JSON.stringify(models.map(modelToJson), null, 2)});` :
    models.map(definitionJs).join('\n\n');
  const head = options.imports === 'esm' ? headers(options) :
    `/* Load these before this file:\n${headers(options)}\n*/`;
  return [head, ...models.map(mutatorJs).filter(Boolean), defs, ...models.map((m) => generatorStub(m, options))].join('\n\n') + '\n';
}
