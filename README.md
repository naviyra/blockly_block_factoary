# Block Factory

Design custom Blockly blocks, including mutator blocks, and copy out the code.

    npm install
    npm run dev      # http://localhost:5180
    npm test
    npm run build    # static site in dist/

## Publishing on GitHub Pages

The source `index.html` cannot run on its own; the site must be the built `dist/` folder.
`.github/workflows/pages.yml` tests, builds and publishes it on every push to `main`.
In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once.

## Installing on a phone

Open the published site in Chrome or Samsung Internet and tap **Install app** in the header,
or use the browser menu: **Add page to → Home screen** (Samsung Internet) or **Add to home screen** (Chrome).
The app then opens full screen and works offline. Blocks saved in the browser and in the app are kept separately.

## Making a mutator

1. Drag a **repeatable section** (copied many times) or **optional section** (on/off) from the Mutator category into the block's inputs.
2. Put inputs and fields inside it. Copies in a repeatable section are numbered: `ADD` becomes `ADD0`, `ADD1`, ...
3. Choose **gear dialog: separate slots**, **gear dialog: one stack** (like Blockly's if/else) or **+ / − buttons** on the base block.
4. Try it in the preview, which runs the same code you copy.

In your app, load the code in this order: headers, mutator, block definition, generator stub.
**Export all** writes everything in that order to `blocks.js`.

**Samples** holds finished blocks to start from, including if / else if / else.

## Limits

- Sections cannot be nested.
- Importing a JSON definition restores its fixed inputs, not its mutator, which lives in JavaScript.
- Blocks are saved in this browser only. Clearing site data removes them.
- The preview evaluates generated code. If you host this, serve it with a policy that allows `unsafe-eval`.
