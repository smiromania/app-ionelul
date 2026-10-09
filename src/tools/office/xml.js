/** Small helpers for reading Office Open XML parts out of an unzipped file. */
import { strFromU8 } from 'fflate';

export function parseXml(files, path) {
  const bytes = files[path];
  if (!bytes) return null;
  const root = new DOMParser().parseFromString(strFromU8(bytes), 'application/xml').documentElement;
  return root.localName === 'parsererror' ? null : root;
}

/** Direct children called `name`, ignoring the namespace prefix. */
export const kids = (node, name) => (node ? [...node.children].filter((child) => child.localName === name) : []);
export const kid = (node, name) => kids(node, name)[0] ?? null;
export const walk = (node, ...names) => names.reduce((current, name) => (current ? kid(current, name) : null), node);
export const attr = (node, name) => node?.getAttribute(name) ?? node?.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', name) ?? null;
export const num = (node, name) => {
  const value = attr(node, name);
  return value === null || value === '' || Number.isNaN(Number(value)) ? null : Number(value);
};

export function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

/** Relationships of a part: Map(id -> { type, target, external }). */
export function readRels(files, partPath) {
  const dir = partPath.split('/').slice(0, -1).join('/');
  const name = partPath.split('/').pop();
  const root = parseXml(files, `${dir ? `${dir}/` : ''}_rels/${name}.rels`);
  const rels = new Map();
  for (const rel of kids(root, 'Relationship')) {
    const external = attr(rel, 'TargetMode') === 'External';
    rels.set(attr(rel, 'Id'), { type: attr(rel, 'Type')?.split('/').pop(), target: external ? attr(rel, 'Target') : resolvePath(partPath, attr(rel, 'Target')), external });
  }
  return rels;
}

/** Six-digit hex colour from an OOXML value, or null for "auto". */
export const hexColor = (value) => (value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : null);
