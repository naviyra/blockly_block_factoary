// Small helpers for writing JavaScript source.
export const q = (s) => `'${JSON.stringify(String(s)).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
export const lit = (v) => (Array.isArray(v) ? `[${v.map(lit).join(', ')}]` :
  v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${k}: ${lit(x)}`).join(', ')}}` :
  typeof v === 'string' ? q(v) : String(v));

/** nameExpr overrides the field name with a source expression. */
export function fieldJs(f, nameExpr = q(f.name)) {
  const named = (ctor) => `.appendField(${ctor}, ${nameExpr})`;
  switch (f.type) {
    case 'field_label': return `.appendField(${q(f.text)})`;
    case 'field_label_serializable': return named(`new Blockly.FieldLabelSerializable(${q(f.text)})`);
    case 'field_input': return named(`new Blockly.FieldTextInput(${q(f.text)})`);
    case 'field_number': return named(`new Blockly.FieldNumber(${
      [f.value, f.min ?? '-Infinity', f.max ?? 'Infinity', f.precision ?? 0].join(', ')})`);
    case 'field_checkbox': return named(`new Blockly.FieldCheckbox(${q(f.checked ? 'TRUE' : 'FALSE')})`);
    case 'field_variable': return named(`new Blockly.FieldVariable(${q(f.variable)})`);
    case 'field_dropdown': return named(`new Blockly.FieldDropdown(${lit(f.options)})`);
    case 'field_image': return `.appendField(new Blockly.FieldImage(${q(f.src)}, ${f.width}, ${f.height}, ${
      lit({alt: f.alt, flipRtl: f.flipRtl})}))`;
  }
}
export const METHOD = {input_value: 'appendValueInput', input_statement: 'appendStatementInput',
  input_dummy: 'appendDummyInput', input_end_row: 'appendEndRowInput'};
