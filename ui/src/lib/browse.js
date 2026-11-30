/*
 * browse.js: a tag's place in a semantic tree, the way a client browsing this protocol would see it.
 *   OPC UA        address.path   AREA-RECEIVING/LINE-RCV/RCV01/MilkTemp
 *   MQTT / Spb    address.topic, or device + metric   IMM-01 / MachineStatus / Running
 *   AMR fleet     robot + field  PM-01 / Battery
 *   Logix         address.tagPath (members and array indexes)   Line / Speed, Motor / [3] / Amps
 *   i3X           parentId + attribute   cbus-l3 / state
 *   MTConnect     component + category + name   cont1 / CONDITION / MachineCondition
 *   S7 / Modbus   the tag name ("Line".Running, SITE.PUE, Cooker.State); else the register table
 * The last segment is the tag itself; everything before it is a folder.
 */
const clean = s => String(s).replace(/^"+|"+$/g, '').trim();
const splitDots = s => String(s).split(/\.|(?=\[)/).map(clean).filter(Boolean);
const TABLES = { coil: 'Coils', coils: 'Coils', discreteInput: 'Discrete inputs', input: 'Input registers', inputRegister: 'Input registers', holdingRegister: 'Holding registers', holding: 'Holding registers' };

export function browsePath(t) {
  const a = t.address || {};
  if (typeof a.path === 'string' && a.path.includes('/')) { return a.path.split('/').filter(Boolean); }
  if (typeof a.topic === 'string' && a.topic.includes('/')) { return a.topic.split('/').filter(Boolean); }
  if (a.device && a.metric) { return [String(a.device), ...String(a.metric).split('/').filter(Boolean)]; }
  if (a.robot && a.field) { return [String(a.robot), ...String(a.field).split('/').filter(Boolean)]; }
  if (typeof a.tagPath === 'string' && a.tagPath) { return splitDots(a.tagPath); }
  if (a.parentId && a.attribute) { return [String(a.parentId), String(a.attribute)]; }
  if (a.component && (a.name || a.dataItemId)) { return [String(a.component), ...(a.category ? [String(a.category)] : []), String(a.name || a.dataItemId)]; }
  const name = String(t.name || t.id);
  if (name.includes('/')) { return name.split('/').map(clean).filter(Boolean); }
  if (/^[^\s]+\.[^\s]/.test(name)) { return splitDots(name); }
  if (a.table) { return [[a.unit !== undefined ? 'Unit ' + a.unit : null, TABLES[a.table] || a.table].filter(Boolean).join(' · '), name]; }
  return [name];
}

/* nodes: { id, name, path, children: Map, tag } ; folders sorted before tags, both by name (numbers naturally) */
export function buildTree(tags) {
  const root = { id: '', name: '', children: new Map(), tag: null, count: 0 };
  for (const t of tags) {
    const segs = browsePath(t);
    let node = root;
    segs.forEach((seg, i) => {
      const leaf = i === segs.length - 1;
      const key = leaf ? '\u0000' + t.id : seg;
      if (!node.children.has(key)) {
        node.children.set(key, { id: leaf ? 'tag:' + t.id : (node.id ? node.id + '/' : 'f:') + seg, name: seg, children: new Map(), tag: leaf ? t : null, count: 0 });
      }
      node = node.children.get(key);
      node.count++;
    });
  }
  return root;
}

const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function sortedChildren(node) {
  return [...node.children.values()].sort((a, b) => (!!a.tag - !!b.tag) || coll.compare(a.name, b.name));
}

/* every node, depth first, with its parents' ids (for search and for "reveal") */
export function walk(node, fn, parents = []) {
  for (const c of sortedChildren(node)) { fn(c, parents); if (c.children.size) { walk(c, fn, [...parents, c.id]); } }
}
