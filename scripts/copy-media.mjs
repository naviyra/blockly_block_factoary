// Serve Blockly's icons and sounds locally so the factory works offline.
import {cpSync} from 'node:fs';
cpSync('node_modules/blockly/media', 'public/media', {recursive: true});
