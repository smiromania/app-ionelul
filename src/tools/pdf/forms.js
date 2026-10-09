/**
 * PDF forms (AcroForm): read the fields and where their widgets sit, and
 * write filled values back. XFA-only forms have no AcroForm fields and show
 * up as "no fields" (use Add text instead).
 */
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';

export { userRectToVisual } from './coords';

const load = (bytes, password) =>
  PDFDocument.load(bytes, { ...(password != null ? { password } : {}), updateMetadata: false });

function fieldType(field) {
  if (field instanceof PDFTextField) return 'text';
  if (field instanceof PDFCheckBox) return 'checkbox';
  if (field instanceof PDFRadioGroup) return 'radio';
  if (field instanceof PDFDropdown) return 'dropdown';
  if (field instanceof PDFOptionList) return 'list';
  return null; // buttons and signature fields can't be filled here
}

/**
 * @returns {Promise<{ fields: Array, widgets: Array }>}
 *   fields:  { name, type, value, options?, multiline?, maxLength? }
 *   widgets: { name, type, option?, pageIndex, rect, box, rotate }  (rect/box in user space)
 */
export async function readForm(bytes, password) {
  const doc = await load(bytes, password);
  const form = doc.getForm();
  const pages = doc.getPages();

  // Widget annotation dict -> page index, via each page's /Annots.
  const pageOf = new Map();
  pages.forEach((page, index) => {
    const annots = page.node.Annots();
    if (!annots) return;
    for (let i = 0; i < annots.size(); i++) {
      const dict = annots.lookup(i);
      if (dict) pageOf.set(dict, index);
    }
  });

  const fields = [];
  const widgets = [];
  for (const field of form.getFields()) {
    const type = fieldType(field);
    if (!type || field.isReadOnly()) continue;
    const name = field.getName();
    let value;
    let options;
    if (type === 'text') value = field.getText() ?? '';
    else if (type === 'checkbox') value = field.isChecked();
    else if (type === 'radio') {
      value = field.getSelected() ?? '';
      options = field.getOptions();
    } else {
      value = field.getSelected()?.[0] ?? '';
      options = field.getOptions();
    }
    fields.push({
      name,
      type,
      value,
      options,
      multiline: type === 'text' ? field.isMultiline() : undefined,
      maxLength: type === 'text' ? field.getMaxLength() : undefined,
    });

    field.acroField.getWidgets().forEach((widget, i) => {
      let pageIndex = pageOf.get(widget.dict);
      if (pageIndex == null) {
        const ref = widget.P();
        pageIndex = pages.findIndex((page) => page.ref === ref);
      }
      if (pageIndex == null || pageIndex < 0) return;
      const page = pages[pageIndex];
      widgets.push({
        name,
        type,
        // Radio widgets map, in order, to the group's options.
        option: type === 'radio' ? options[i] : undefined,
        pageIndex,
        rect: widget.getRectangle(),
        box: page.getCropBox(),
        rotate: page.getRotation().angle,
      });
    });
  }
  return { fields, widgets };
}

let fontPromise = null;
const loadFont = () => (fontPromise ??= fetch(fontUrl).then((response) => response.arrayBuffer()));

/**
 * Writes `values` (field name -> value) into the form and flattens it, so
 * the filled values become part of the page and survive merging with other
 * files. Appearances are regenerated with IBM Plex Sans so diacritics work.
 */
export async function fillForm(bytes, password, values, { flatten = true } = {}) {
  const doc = await load(bytes, password);
  const form = doc.getForm();
  for (const [name, value] of Object.entries(values)) {
    let field;
    try {
      field = form.getField(name);
    } catch {
      continue;
    }
    if (field instanceof PDFTextField) field.setText(String(value ?? ''));
    else if (field instanceof PDFCheckBox) (value ? field.check() : field.uncheck());
    else if (field instanceof PDFRadioGroup) (value ? field.select(value) : field.clear());
    else if (field instanceof PDFDropdown || field instanceof PDFOptionList) (value ? field.select(value) : field.clear());
  }
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await loadFont(), { subset: false });
  form.updateFieldAppearances(font);
  if (flatten) form.flatten();
  return doc.save({ useObjectStreams: true });
}
