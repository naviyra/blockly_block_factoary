// Browsers get Blockly as an ES module, Node (tests) as CommonJS under `default`.
import * as ns from 'blockly/core';
const key = 'default';
export const Blockly = ns[key] ?? ns;
