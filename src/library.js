// The saved blocks, kept in this browser's localStorage.
const KEY = 'block-factory';

/** onError is called when the browser refuses to store data. */
export function openLibrary(onError) {
  let data = {current: null, blocks: {}, settings: {}};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.blocks && typeof saved.blocks === 'object') data = {...data, ...saved};
  } catch {
    onError('Saved blocks could not be read');
  }
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch {
      onError('Not saved: browser storage is full or blocked');
      return false;
    }
  };
  return {
    get current() { return data.current; },
    set current(id) { data.current = id; write(); },
    get settings() { return data.settings; },
    setSetting(name, value) { data.settings = {...data.settings, [name]: value}; write(); },
    entries: () => Object.entries(data.blocks),
    get: (id) => data.blocks[id],
    put(id, entry) { data.blocks[id] = entry; return write(); },
    remove(id) { delete data.blocks[id]; write(); },
  };
}
