import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  TbBarcode,
  TbCamera,
  TbCameraOff,
  TbChevronLeft,
  TbChevronRight,
  TbDownload,
  TbPhoto,
  TbPlus,
  TbTrash,
  TbUpload,
} from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveText } from '../../tools/files';
import { ACTIVITY, GOALS, LIMITS, invalidField, targets } from '../../tools/nutrition/calculator';
import {
  STORAGE_KEY,
  addEntry,
  dayKey,
  emptyDiary,
  exportJson,
  history,
  importJson,
  makeEntry,
  removeEntry,
  saveProduct,
  shiftDay,
  storeDiary,
  toCsv,
  totals,
} from '../../tools/nutrition/diary';
import { FOOD_BY_ID, FOOD_CATEGORIES, foodName, searchFoods } from '../../tools/nutrition/foods';
import { isFoodBarcode, lookupBarcode } from '../../tools/nutrition/openfoodfacts';
import { MEALS, RECIPE_BY_ID, recipeText, suggestRecipes } from '../../tools/nutrition/recipes';

const TOOL = tools.find((tool) => tool.id === 'calorie-tracker');
const TABS = ['diary', 'goals', 'recipes', 'data'];
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const reader = () => import('../../tools/scan/read');
/** Ms between camera decodes, and the widest frame decoded. */
const SCAN_INTERVAL = 150;
const FRAME_MAX = 1280;

const DEFAULT_PROFILE = { sex: 'female', age: 30, height: 165, weight: 65, activity: 'light', goal: 'maintain' };

let nextId = Date.now();
const newId = () => (nextId++).toString(36);

function imageDataOf(source, width, height) {
  const scale = Math.min(1, FRAME_MAX / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** The first food barcode among what zxing read. */
const foodCode = (codes) => codes.map((code) => code.text.trim()).find(isFoodBarcode) ?? null;

function Progress({ label, value, target, unit, format }) {
  const share = target ? value / target : 0;
  return (
    <div className="ct-progress">
      <div className="ct-progress__label">
        <span>{label}</span>
        <span>
          {format(value)}
          {target ? ` / ${format(target)}` : ''} {unit}
        </span>
      </div>
      <progress className={`tool-progress${share > 1.05 ? ' ct-over' : ''}`} max={1} value={Math.min(share, 1)} aria-label={label} />
    </div>
  );
}

/** The saved diary, read once per visit; null on the server so hydration matches. */
let cachedRaw;
function readStored() {
  if (cachedRaw === undefined) {
    try {
      cachedRaw = localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      cachedRaw = '';
    }
  }
  return cachedRaw;
}
const subscribe = () => () => {};

function parseStored(raw) {
  try {
    return raw ? importJson(raw) : emptyDiary();
  } catch {
    return emptyDiary();
  }
}

export default function CalorieTracker() {
  const raw = useSyncExternalStore(subscribe, readStored, () => null);
  useEffect(
    () => () => {
      cachedRaw = undefined;
    },
    [],
  );
  return <Tracker key={raw === null ? 'server' : 'client'} raw={raw} />;
}

function Tracker({ raw }) {
  const { locale, t } = useI18n();
  const s = t.calorieTracker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const number = useMemo(() => new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 0 }), [locale]);
  const fmt = (value) => number.format(Math.round(value));

  // The prerendered copy (raw null) never writes, or it would wipe the saved diary.
  const persist = raw !== null;
  const [diary, setDiary] = useState(() => parseStored(raw));
  const [stored, setStored] = useState(true);
  // The latest diary, also for changes made after an await (a barcode lookup).
  const diaryRef = useRef(diary);
  function update(change) {
    const next = change(diaryRef.current);
    diaryRef.current = next;
    setDiary(next);
    if (persist) setStored(storeDiary(next));
  }
  const [tab, setTab] = useState('diary');
  const [date, setDate] = useState(() => dayKey());
  const [notice, setNotice] = useState(null);

  const profile = diary.profile ?? DEFAULT_PROFILE;
  const profileError = invalidField(profile);
  const result = profileError ? null : targets(profile);
  const goal = diary.profile && !profileError ? targets(diary.profile) : null;
  const entries = diary.days[date] ?? [];
  const eaten = totals(entries);
  const remaining = goal ? { kcal: goal.kcal - eaten.kcal, protein: goal.protein - eaten.protein } : null;
  const today = dayKey();
  const unitOf = (key) => (key === 'kcal' ? s.units.kcal : s.units.g);

  function flash(text) {
    setNotice(text);
    setTimeout(() => setNotice(null), 2500);
  }

  // --- Adding food -----------------------------------------------------------
  const [meal, setMeal] = useState(() => {
    if (!persist) return 'breakfast';
    const hour = new Date().getHours();
    return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 21 ? 'dinner' : 'snack';
  });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [picked, setPicked] = useState(null); // { name, per100, portion, portionGrams, source }
  const [amount, setAmount] = useState('');
  const [byPortion, setByPortion] = useState(true);

  const results = useMemo(() => searchFoods(query, locale, { category: category || undefined, limit: 12 }), [query, locale, category]);
  const savedProducts = useMemo(() => {
    const words = query.trim().toLowerCase();
    return Object.values(diary.products).filter((product) => !words || `${product.name} ${product.brand}`.toLowerCase().includes(words));
  }, [diary.products, query]);

  function pickFood(food) {
    setPicked({
      name: foodName(food, locale),
      per100: food,
      portion: food.portion,
      portionGrams: food.portionGrams,
      source: { food: food.id },
    });
    setByPortion(true);
    setAmount('1');
  }

  function pickProduct(product) {
    const label = product.brand ? `${product.name} (${product.brand})` : product.name;
    setPicked({
      name: label,
      per100: product,
      portion: product.serving ? 'serving' : null,
      portionGrams: product.serving,
      source: { barcode: product.code },
    });
    setByPortion(Boolean(product.serving));
    setAmount(product.serving ? '1' : '100');
  }

  const amountValue = Number.parseFloat(amount.replace(',', '.'));
  const grams = picked && amountValue > 0 ? (byPortion && picked.portionGrams ? amountValue * picked.portionGrams : amountValue) : 0;

  function addPicked() {
    if (!picked || !(grams > 0)) return;
    update((old) =>
      addEntry(old, date, makeEntry({ id: newId(), meal, name: picked.name, grams, per100: picked.per100, source: picked.source })),
    );
    flash(s.add.added.replace('{name}', picked.name));
    setPicked(null);
    setQuery('');
  }

  // --- Manual entry ----------------------------------------------------------
  const [manual, setManual] = useState(null); // { code, name, kcal, protein, carbs, fat }

  function addManual(event) {
    event.preventDefault();
    const values = Object.fromEntries(
      ['kcal', 'protein', 'carbs', 'fat'].map((key) => [key, Number.parseFloat(String(manual[key]).replace(',', '.')) || 0]),
    );
    const product = { code: manual.code || `custom-${newId()}`, name: manual.name.trim(), brand: '', fiber: 0, serving: null, ...values };
    if (!product.name) return;
    update((old) => saveProduct(old, product));
    setManual(null);
    pickProduct(product);
  }

  // --- Barcodes --------------------------------------------------------------
  const [scan, setScan] = useState({ camera: false, status: null, code: '' }); // status: looking | notFound | failed | cameraError
  const videoRef = useRef(null);

  async function findProduct(code) {
    setScan((old) => ({ ...old, camera: false, status: 'looking', code }));
    const known = diaryRef.current.products[code];
    if (known) {
      setScan((old) => ({ ...old, status: null }));
      pickProduct(known);
      return;
    }
    try {
      const product = await lookupBarcode(code, locale);
      if (!product) {
        setScan((old) => ({ ...old, status: 'notFound' }));
        setManual({ code, name: '', kcal: '', protein: '', carbs: '', fat: '' });
        return;
      }
      update((old) => saveProduct(old, product));
      setScan((old) => ({ ...old, status: null }));
      pickProduct(product);
    } catch (error) {
      console.error(error);
      setScan((old) => ({ ...old, status: 'failed' }));
    }
  }

  useEffect(() => {
    if (!scan.camera) return undefined;
    let stopped = false;
    let timer = 0;
    let stream = null;
    const video = videoRef.current;

    async function loop() {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth) {
        try {
          const code = foodCode(await (await reader()).readFrame(imageDataOf(video, video.videoWidth, video.videoHeight)));
          if (stopped) return;
          if (code) {
            navigator.vibrate?.(80);
            findProduct(code);
            return;
          }
        } catch (error) {
          console.error(error);
        }
      }
      timer = setTimeout(loop, SCAN_INTERVAL);
    }

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (stopped) return;
      video.srcObject = stream;
      await video.play();
      loop();
    })().catch((error) => {
      if (stopped) return;
      console.error(error);
      setScan((old) => ({ ...old, camera: false, status: 'cameraError' }));
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
    // findProduct only reads state through setters and the latest diary at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.camera]);

  async function scanPhoto(file) {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const data = imageDataOf(bitmap, bitmap.width, bitmap.height);
      bitmap.close();
      const code = foodCode(await (await reader()).readImage(data));
      if (code) findProduct(code);
      else setScan((old) => ({ ...old, status: 'noCode' }));
    } catch (error) {
      console.error(error);
      setScan((old) => ({ ...old, status: 'noCode' }));
    }
  }

  // --- Recipes ---------------------------------------------------------------
  const [recipeMeal, setRecipeMeal] = useState('');
  const suggestions = useMemo(
    () => suggestRecipes(remaining ?? { kcal: 600, protein: 30 }, { meal: recipeMeal || undefined, limit: 6 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [remaining?.kcal, remaining?.protein, recipeMeal],
  );

  function addRecipe(recipe) {
    const [name] = recipeText(recipe, locale);
    const per100 = Object.fromEntries(NUTRIENTS.map((key) => [key, (recipe.perServing[key] / recipe.grams) * 100]));
    update((old) =>
      addEntry(old, date, makeEntry({ id: newId(), meal: recipe.meal, name, grams: recipe.grams, per100, source: { recipe: recipe.id } })),
    );
    flash(s.add.added.replace('{name}', name));
  }

  // --- Data ------------------------------------------------------------------
  const importRef = useRef(null);
  async function importFile(file) {
    if (!file) return;
    try {
      const imported = importJson(await file.text());
      update(() => imported);
      flash(s.data.imported);
    } catch (error) {
      console.error(error);
      flash(s.data.importFailed);
    }
  }

  function clearAll() {
    if (!window.confirm(s.data.clearConfirm)) return;
    update(() => emptyDiary());
  }

  const week = goal || Object.keys(diary.days).length ? history(diary, date, 7) : [];
  const weekMax = Math.max(goal?.kcal ?? 0, ...week.map((day) => day.kcal), 1);
  const dateLabel = new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(`${date}T12:00:00`),
  );
  const shortDay = (key) => new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'short' }).format(new Date(`${key}T12:00:00`));

  function saveProfile() {
    update((old) => ({ ...old, profile }));
  }

  function updateProfile(key, value) {
    update((old) => ({ ...old, profile: { ...(old.profile ?? DEFAULT_PROFILE), [key]: value } }));
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="cc-buttons ct-tabs" role="tablist" aria-label={s.tabsLabel}>
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`cc-btn${tab === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            {s.tabs[id]}
          </button>
        ))}
      </div>

      {notice && (
        <p className="field-hint ct-notice" role="status">
          {notice}
        </p>
      )}
      {!stored && <p className="field-hint">{s.data.notStored}</p>}

      <div className="qc">
        {tab === 'diary' && (
          <>
            <div className="panel-group">
              <div className="ct-day">
                <button type="button" className="icon-btn" title={s.day.previous} onClick={() => setDate((d) => shiftDay(d, -1))}>
                  <TbChevronLeft aria-hidden="true" />
                  <span className="visually-hidden">{s.day.previous}</span>
                </button>
                <h2 className="panel-group__title">{date === today ? s.day.today : dateLabel}</h2>
                <button
                  type="button"
                  className="icon-btn"
                  title={s.day.next}
                  disabled={date >= today}
                  onClick={() => setDate((d) => shiftDay(d, 1))}
                >
                  <TbChevronRight aria-hidden="true" />
                  <span className="visually-hidden">{s.day.next}</span>
                </button>
              </div>
              {goal ? (
                <p className="ct-remaining" aria-live="polite">
                  {remaining.kcal >= 0
                    ? s.day.left.replace('{kcal}', fmt(remaining.kcal))
                    : s.day.over.replace('{kcal}', fmt(-remaining.kcal))}
                </p>
              ) : (
                <p className="field-hint">
                  {s.day.noGoal}{' '}
                  <button type="button" className="ct-link" onClick={() => setTab('goals')}>
                    {s.day.setGoal}
                  </button>
                </p>
              )}
              {NUTRIENTS.map((key) => (
                <Progress key={key} label={s.nutrients[key]} value={eaten[key]} target={goal?.[key]} unit={unitOf(key)} format={fmt} />
              ))}
            </div>

            <div className="panel-group">
              <h2 className="panel-group__title">{s.add.title}</h2>
              <div className="ct-row">
                <div className="field">
                  <label htmlFor="ct-meal">{s.add.meal}</label>
                  <select id="ct-meal" value={meal} onChange={(e) => setMeal(e.target.value)}>
                    {MEALS.map((id) => (
                      <option key={id} value={id}>
                        {s.meals[id]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ct-category">{s.add.category}</label>
                  <select id="ct-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">{s.add.allFoods}</option>
                    {FOOD_CATEGORIES.map((id) => (
                      <option key={id} value={id}>
                        {s.categories[id]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ct-search">{s.add.search}</label>
                <input
                  id="ct-search"
                  type="search"
                  value={query}
                  placeholder={s.add.searchPlaceholder}
                  autoComplete="off"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              {!picked && (
                <ul className="ct-results" aria-label={s.add.results}>
                  {savedProducts.slice(0, 5).map((product) => (
                    <li key={product.code}>
                      <button type="button" className="ct-result" onClick={() => pickProduct(product)}>
                        <span>
                          <TbBarcode aria-hidden="true" /> {product.name}
                          {product.brand ? <small> · {product.brand}</small> : null}
                        </span>
                        <small>{s.per100.replace('{kcal}', fmt(product.kcal))}</small>
                      </button>
                    </li>
                  ))}
                  {results.map((food) => (
                    <li key={food.id}>
                      <button type="button" className="ct-result" onClick={() => pickFood(food)}>
                        <span>{foodName(food, locale)}</span>
                        <small>{s.per100.replace('{kcal}', fmt(food.kcal))}</small>
                      </button>
                    </li>
                  ))}
                  {!results.length && !savedProducts.length && <li className="field-hint">{s.add.noResults}</li>}
                </ul>
              )}

              {picked && (
                <div className="ct-picked">
                  <strong>{picked.name}</strong>
                  <div className="ct-row">
                    <div className="field">
                      <label htmlFor="ct-amount">{byPortion && picked.portionGrams ? s.add.portions : s.add.grams}</label>
                      <input
                        id="ct-amount"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        autoComplete="off"
                      />
                    </div>
                    {picked.portionGrams ? (
                      <div className="field">
                        <label htmlFor="ct-unit">{s.add.unit}</label>
                        <select
                          id="ct-unit"
                          value={byPortion ? 'portion' : 'g'}
                          onChange={(e) => {
                            const toPortion = e.target.value === 'portion';
                            setByPortion(toPortion);
                            setAmount(toPortion ? '1' : String(picked.portionGrams));
                          }}
                        >
                          <option value="portion">
                            {s.portions[picked.portion]} ({fmt(picked.portionGrams)} {s.units.g})
                          </option>
                          <option value="g">{s.units.g}</option>
                        </select>
                      </div>
                    ) : null}
                  </div>
                  {grams > 0 && (
                    <p className="field-hint" aria-live="polite">
                      {s.add.preview
                        .replace('{grams}', fmt(grams))
                        .replace('{kcal}', fmt((picked.per100.kcal * grams) / 100))
                        .replace('{protein}', fmt((picked.per100.protein * grams) / 100))}
                    </p>
                  )}
                  <div className="tool-actions">
                    <button type="button" className="contact-btn" onClick={addPicked} disabled={!(grams > 0)}>
                      <TbPlus aria-hidden="true" /> {s.add.addTo.replace('{meal}', s.meals[meal])}
                    </button>
                    <button type="button" className="social-btn" onClick={() => setPicked(null)}>
                      {s.add.cancel}
                    </button>
                  </div>
                </div>
              )}

              <div className="ct-scan">
                <h3>{s.scan.title}</h3>
                <div className="tool-actions">
                  {scan.camera ? (
                    <button type="button" className="social-btn" onClick={() => setScan((old) => ({ ...old, camera: false }))}>
                      <TbCameraOff aria-hidden="true" /> {s.scan.stop}
                    </button>
                  ) : (
                    <button type="button" className="social-btn" onClick={() => setScan((old) => ({ ...old, camera: true, status: null }))}>
                      <TbCamera aria-hidden="true" /> {s.scan.camera}
                    </button>
                  )}
                  <label className="social-btn">
                    <TbPhoto aria-hidden="true" /> {s.scan.photo}
                    <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => scanPhoto(e.target.files?.[0])} />
                  </label>
                </div>
                <div className={`scan-viewport ct-viewport${scan.camera ? ' scan-viewport--on' : ''}`} hidden={!scan.camera}>
                  <video ref={videoRef} muted playsInline aria-label={s.scan.video} />
                  <div className="scan-reticle" aria-hidden="true" />
                </div>
                <form
                  className="ct-row ct-code"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const code = scan.code.trim();
                    if (isFoodBarcode(code)) findProduct(code);
                    else setScan((old) => ({ ...old, status: 'badCode' }));
                  }}
                >
                  <div className="field">
                    <label htmlFor="ct-code">{s.scan.code}</label>
                    <input
                      id="ct-code"
                      inputMode="numeric"
                      value={scan.code}
                      onChange={(e) => setScan((old) => ({ ...old, code: e.target.value.replace(/\D/g, '') }))}
                      autoComplete="off"
                    />
                  </div>
                  <button type="submit" className="social-btn">
                    <TbBarcode aria-hidden="true" /> {s.scan.find}
                  </button>
                </form>
                {scan.status && (
                  <p className={scan.status === 'looking' ? 'field-hint' : 'form-status form-status--error'} role="status">
                    {s.scan.status[scan.status].replace('{code}', scan.code)}
                  </p>
                )}
                <small className="field-hint">{s.scan.privacy}</small>
              </div>

              {manual ? (
                <form className="ct-manual" onSubmit={addManual}>
                  <h3>{s.manual.title}</h3>
                  <div className="field">
                    <label htmlFor="ct-manual-name">{s.manual.name}</label>
                    <input
                      id="ct-manual-name"
                      required
                      value={manual.name}
                      onChange={(e) => setManual((old) => ({ ...old, name: e.target.value }))}
                    />
                  </div>
                  <div className="ct-grid">
                    {['kcal', 'protein', 'carbs', 'fat'].map((key) => (
                      <div className="field" key={key}>
                        <label htmlFor={`ct-manual-${key}`}>{s.manual.per100.replace('{nutrient}', s.nutrients[key])}</label>
                        <input
                          id={`ct-manual-${key}`}
                          inputMode="decimal"
                          required={key === 'kcal'}
                          value={manual[key]}
                          onChange={(e) => setManual((old) => ({ ...old, [key]: e.target.value }))}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="tool-actions">
                    <button type="submit" className="contact-btn">
                      {s.manual.save}
                    </button>
                    <button type="button" className="social-btn" onClick={() => setManual(null)}>
                      {s.add.cancel}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="ct-link"
                  onClick={() => setManual({ code: '', name: query, kcal: '', protein: '', carbs: '', fat: '' })}
                >
                  {s.manual.open}
                </button>
              )}
            </div>

            <div className="panel-group">
              <h2 className="panel-group__title">{s.day.entries}</h2>
              {!entries.length && <p className="field-hint">{s.day.empty}</p>}
              {MEALS.map((id) => {
                const list = entries.filter((entry) => entry.meal === id);
                if (!list.length) return null;
                return (
                  <div key={id} className="ct-meal">
                    <h3>
                      {s.meals[id]}{' '}
                      <small>
                        {fmt(totals(list).kcal)} {s.units.kcal}
                      </small>
                    </h3>
                    <ul className="ts-list">
                      {list.map((entry) => (
                        <li key={entry.id} className="ts-row ct-entry">
                          <span>
                            {entry.source?.food && FOOD_BY_ID.has(entry.source.food)
                              ? foodName(FOOD_BY_ID.get(entry.source.food), locale)
                              : entry.source?.recipe && RECIPE_BY_ID.has(entry.source.recipe)
                                ? recipeText(RECIPE_BY_ID.get(entry.source.recipe), locale)[0]
                                : entry.name}
                            <small>
                              {' '}
                              · {fmt(entry.grams)} {s.units.g}
                            </small>
                          </span>
                          <code>
                            {fmt(entry.kcal)} {s.units.kcal}
                          </code>
                          <button
                            type="button"
                            className="icon-btn"
                            title={s.day.remove}
                            onClick={() => update((old) => removeEntry(old, date, entry.id))}
                          >
                            <TbTrash aria-hidden="true" />
                            <span className="visually-hidden">{s.day.remove}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {week.length > 0 && (
              <div className="panel-group">
                <h2 className="panel-group__title">{s.week.title}</h2>
                <ul className="ct-week" aria-label={s.week.title}>
                  {week.map((day) => (
                    <li key={day.date} title={`${day.date}: ${fmt(day.kcal)} ${s.units.kcal}`}>
                      <span
                        className="ct-week__bar"
                        style={{ height: `${(day.kcal / weekMax) * 100}%` }}
                        data-over={goal && day.kcal > goal.kcal * 1.05 ? '' : undefined}
                      />
                      <small>{shortDay(day.date)}</small>
                      <small>{fmt(day.kcal)}</small>
                    </li>
                  ))}
                </ul>
                {goal && <small className="field-hint">{s.week.target.replace('{kcal}', fmt(goal.kcal))}</small>}
              </div>
            )}
          </>
        )}

        {tab === 'goals' && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.goals.title}</h2>
            <div className="ct-grid">
              <div className="field">
                <label htmlFor="ct-sex">{s.goals.sex}</label>
                <select id="ct-sex" value={profile.sex} onChange={(e) => updateProfile('sex', e.target.value)}>
                  <option value="female">{s.goals.female}</option>
                  <option value="male">{s.goals.male}</option>
                </select>
              </div>
              {['age', 'height', 'weight'].map((key) => (
                <div className="field" key={key}>
                  <label htmlFor={`ct-${key}`}>{s.goals[key]}</label>
                  <input
                    id={`ct-${key}`}
                    type="number"
                    inputMode="decimal"
                    min={LIMITS[key][0]}
                    max={LIMITS[key][1]}
                    step={key === 'weight' ? 0.1 : 1}
                    value={profile[key]}
                    onChange={(e) => updateProfile(key, e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
            <div className="field">
              <label htmlFor="ct-activity">{s.goals.activity}</label>
              <select id="ct-activity" value={profile.activity} onChange={(e) => updateProfile('activity', e.target.value)}>
                {Object.keys(ACTIVITY).map((id) => (
                  <option key={id} value={id}>
                    {s.activity[id]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ct-goal">{s.goals.goal}</label>
              <select id="ct-goal" value={profile.goal} onChange={(e) => updateProfile('goal', e.target.value)}>
                {Object.keys(GOALS).map((id) => (
                  <option key={id} value={id}>
                    {s.goalNames[id]}
                  </option>
                ))}
              </select>
            </div>

            {profileError ? (
              <p className="form-status form-status--error" role="alert">
                {(s.goals.invalid[profileError] ?? s.goals.invalid.other)
                  .replace('{min}', LIMITS[profileError]?.[0])
                  .replace('{max}', LIMITS[profileError]?.[1])}
              </p>
            ) : (
              <div className="ct-targets" aria-live="polite">
                <div className="uc-result">
                  <span>{s.goals.daily}</span>
                  <strong>
                    {fmt(result.kcal)} {s.units.kcal}
                  </strong>
                </div>
                <ul className="ts-list">
                  {['protein', 'carbs', 'fat', 'fiber'].map((key) => (
                    <li key={key} className="ts-row">
                      <span>{s.nutrients[key]}</span>
                      <code>
                        {fmt(result[key])} {s.units.g}
                      </code>
                    </li>
                  ))}
                  <li className="ts-row">
                    <span>{s.goals.bmr}</span>
                    <code>
                      {fmt(result.bmr)} {s.units.kcal}
                    </code>
                  </li>
                  <li className="ts-row">
                    <span>{s.goals.tdee}</span>
                    <code>
                      {fmt(result.tdee)} {s.units.kcal}
                    </code>
                  </li>
                  <li className="ts-row">
                    <span>{s.goals.bmi}</span>
                    <code>
                      {result.bmi.value.toFixed(1)} · {s.bmi[result.bmi.band]}
                    </code>
                  </li>
                  <li className="ts-row">
                    <span>{s.goals.water}</span>
                    <code>{(result.water / 1000).toLocaleString(intlLocale(locale), { maximumFractionDigits: 2 })} l</code>
                  </li>
                </ul>
                {result.weeklyChangeKg !== 0 && (
                  <small className="field-hint">
                    {s.goals.weekly.replace('{kg}', result.weeklyChangeKg.toLocaleString(intlLocale(locale), { signDisplay: 'always' }))}
                  </small>
                )}
                {result.clamped && <p className="field-hint">{s.goals.clamped}</p>}
                {diary.profile ? (
                  <small className="field-hint">{s.goals.saved}</small>
                ) : (
                  <div className="tool-actions">
                    <button type="button" className="contact-btn" onClick={saveProfile}>
                      {s.goals.use}
                    </button>
                  </div>
                )}
              </div>
            )}
            <small className="field-hint">{s.goals.disclaimer}</small>
          </div>
        )}

        {tab === 'recipes' && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.recipes.title}</h2>
            <p className="field-hint">
              {remaining
                ? s.recipes.forRemaining
                    .replace('{kcal}', fmt(Math.max(remaining.kcal, 0)))
                    .replace('{protein}', fmt(Math.max(remaining.protein, 0)))
                : s.recipes.noGoal}
            </p>
            <div className="field">
              <label htmlFor="ct-recipe-meal">{s.add.meal}</label>
              <select id="ct-recipe-meal" value={recipeMeal} onChange={(e) => setRecipeMeal(e.target.value)}>
                <option value="">{s.recipes.anyMeal}</option>
                {MEALS.map((id) => (
                  <option key={id} value={id}>
                    {s.meals[id]}
                  </option>
                ))}
              </select>
            </div>
            <ul className="ct-recipes">
              {suggestions.map((recipe) => {
                const [name, ...steps] = recipeText(recipe, locale);
                return (
                  <li key={recipe.id} className="ct-recipe">
                    <h3>{name}</h3>
                    <p className="field-hint">
                      {s.recipes.facts
                        .replace('{kcal}', fmt(recipe.perServing.kcal))
                        .replace('{protein}', fmt(recipe.perServing.protein))
                        .replace('{carbs}', fmt(recipe.perServing.carbs))
                        .replace('{fat}', fmt(recipe.perServing.fat))
                        .replace('{minutes}', recipe.minutes)
                        .replace('{servings}', recipe.servings)}
                    </p>
                    <details>
                      <summary>{s.recipes.how}</summary>
                      <ul>
                        {recipe.ingredients.map(([id, g]) => (
                          <li key={id}>
                            {foodName(FOOD_BY_ID.get(id), locale)}: {fmt(g)} {s.units.g}
                          </li>
                        ))}
                      </ul>
                      <ol>
                        {steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </details>
                    <button type="button" className="social-btn" onClick={() => addRecipe(recipe)}>
                      <TbPlus aria-hidden="true" /> {s.recipes.add}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {tab === 'data' && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.data.title}</h2>
            <p className="field-hint">{s.data.lead}</p>
            <div className="tool-actions">
              <button
                type="button"
                className="social-btn"
                onClick={() => saveText(exportJson(diary), `calorie-diary-${today}.json`, 'application/json')}
              >
                <TbDownload aria-hidden="true" /> {s.data.exportJson}
              </button>
              <button
                type="button"
                className="social-btn"
                onClick={() => saveText(toCsv(diary, s.meals), `calorie-diary-${today}.csv`, 'text/csv')}
              >
                <TbDownload aria-hidden="true" /> {s.data.exportCsv}
              </button>
              <button type="button" className="social-btn" onClick={() => importRef.current?.click()}>
                <TbUpload aria-hidden="true" /> {s.data.import}
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json,application/json"
                className="visually-hidden"
                aria-label={s.data.import}
                onChange={(e) => {
                  importFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button type="button" className="social-btn" onClick={clearAll}>
                <TbTrash aria-hidden="true" /> {s.data.clear}
              </button>
            </div>
            <small className="field-hint">
              {s.data.stats.replace('{days}', Object.keys(diary.days).length).replace('{products}', Object.keys(diary.products).length)}
            </small>
          </div>
        )}

        <p className="field-hint">{s.privacy}</p>
      </div>

      <ToolFooter tool={TOOL} credits="nutrition" how={s.how} faq={s.faq} />
    </section>
  );
}
