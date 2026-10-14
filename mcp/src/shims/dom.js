/** Browser globals the tool modules expect, in Node. Imported first. */
import { DOMParser as XmlDOMParser, XMLSerializer } from '@xmldom/xmldom';

class DOMParser {
  parseFromString(text, type) {
    try {
      const doc = new XmlDOMParser({ onError: () => {} }).parseFromString(text, type);
      doc.querySelector = () => null;
      return doc;
    } catch {
      // Same shape a browser returns for broken XML.
      const doc = new XmlDOMParser().parseFromString('<parsererror/>', 'application/xml');
      doc.querySelector = () => doc.documentElement;
      return doc;
    }
  }
}

globalThis.DOMParser ??= DOMParser;
globalThis.XMLSerializer ??= XMLSerializer;
