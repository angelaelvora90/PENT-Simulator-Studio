// Tests du Studio de flyers : cohérence des 6 thèmes (structure identique),
// génération des motifs SVG et rendu de la maquette.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { THEMES, getTheme, patternColors } = await import('../public/js/themes.js');
const { PATTERNS, friezeTile, svgUrl } = await import('../public/js/patterns.js');
const { DEFAULT_CONTENT, ICONS, ICON_KEYS, iconSvg } = await import('../public/js/content.js');

// ── Les 6 thèmes ─────────────────────────────────────────────────────────────
test('6 maquettes sont proposées, dont le Ndop comme référence', () => {
  assert.equal(THEMES.length, 6);
  assert.equal(THEMES[0].id, 'ndop');
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 6);
});

test('chaque thème expose exactement le même jeu de variables CSS', () => {
  const reference = Object.keys(THEMES[0].vars).sort();
  for (const theme of THEMES) {
    assert.deepEqual(Object.keys(theme.vars).sort(), reference, `${theme.id} : variables manquantes`);
    assert.match(theme.vars['--bg'], /^#[0-9a-f]{6}$/i);
    assert.match(theme.vars['--ink'], /^#[0-9a-f]{6}$/i);
    assert.ok(theme.fontDisplay && theme.fontBody, `${theme.id} : typographies définies`);
    assert.ok(PATTERNS[theme.pattern], `${theme.id} : motif « ${theme.pattern} » inconnu`);
  }
});

test('les 6 thèmes ont des palettes et des typographies vraiment distinctes', () => {
  assert.equal(new Set(THEMES.map((t) => t.vars['--bg'])).size, 6);
  assert.equal(new Set(THEMES.map((t) => t.fontDisplay)).size, 6);
  assert.equal(new Set(THEMES.map((t) => t.pattern)).size, 6);
});

test('getTheme retombe sur le Ndop pour un identifiant inconnu', () => {
  assert.equal(getTheme('inexistant').id, 'ndop');
});

// ── Motifs SVG ───────────────────────────────────────────────────────────────
test('chaque motif produit un SVG valide et encodable', () => {
  for (const theme of THEMES) {
    for (const [name, gen] of Object.entries(PATTERNS)) {
      const svg = gen(patternColors(theme));
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, `${name} : entête SVG`);
      assert.match(svg, /<\/svg>$/);
      const url = svgUrl(svg);
      assert.match(url, /^url\("data:image\/svg\+xml,/);
      assert.ok(!url.includes('<'), `${name} : chevrons non encodés`);
      assert.ok(!url.includes('"', 6) || url.endsWith('")'), `${name} : guillemets non encodés`);
    }
  }
});

test('le motif Ndop peut être appliqué à n’importe quel thème', () => {
  for (const theme of THEMES) {
    const svg = PATTERNS.ndop(patternColors(theme));
    assert.ok(svg.includes(theme.vars['--pattern-motif']), `${theme.id} : couleur de motif injectée`);
    assert.ok(svg.includes(`fill="${theme.vars['--bg']}"`), `${theme.id} : aplat de fond`);
  }
});

test('les frises se génèrent pour tous les styles demandés', () => {
  for (const kind of ['dots', 'chevron', 'line', 'none']) {
    const svg = friezeTile(patternColors(THEMES[0]), kind);
    assert.match(svg, /^<svg /);
  }
});

// ── Contenu ──────────────────────────────────────────────────────────────────
test('les 4 prestations attendues sont présentes par défaut', () => {
  assert.equal(DEFAULT_CONTENT.services.length, 4);
  const titles = DEFAULT_CONTENT.services.map((s) => s.title.toLowerCase());
  assert.ok(titles.some((t) => t.includes('développement personnel')));
  assert.ok(titles.some((t) => t.includes('thérapeutique')));
  assert.ok(titles.some((t) => t.includes('boutique')));
  assert.ok(titles.some((t) => t.includes('groupe')));
});

test('chaque prestation utilise un pictogramme connu', () => {
  for (const s of DEFAULT_CONTENT.services) assert.ok(ICON_KEYS.includes(s.icon), s.icon);
  assert.match(iconSvg('spark'), /^<svg /);
  assert.match(iconSvg('inconnu'), /^<svg /); // repli automatique
  assert.equal(Object.keys(ICONS).length, ICON_KEYS.length);
});

// ── Rendu DOM (jsdom) ────────────────────────────────────────────────────────
let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  test('rendu DOM (ignoré : jsdom absent, lancer `npm install`)', { skip: true }, () => {});
}

if (JSDOM) {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost:3002/', pretendToBeVisual: true });
  const { window } = dom;
  after(() => { try { window.close(); } catch { /* déjà fermée */ } });

  for (const key of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element',
    'Node', 'Event', 'MouseEvent', 'Image', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame', 'Blob', 'FileReader']) {
    if (window[key] === undefined) continue;
    try {
      globalThis[key] = window[key];
    } catch {
      Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true });
    }
  }

  await import('../public/js/app.js');

  const $ = (sel) => window.document.querySelector(sel);
  const $$ = (sel) => [...window.document.querySelectorAll(sel)];

  test('la maquette est rendue avec la structure complète', () => {
    assert.ok($('#flyer .fy-head'), 'en-tête');
    assert.ok($('#flyer .fy-hero .fy-title'), 'bandeau héros');
    assert.equal($$('#flyer .fy-card').length, 4, '4 prestations');
    assert.ok($('#flyer .fy-cta'), 'appel à l’action');
    assert.ok($('#flyer .fy-foot'), 'pied de page');
    assert.equal($$('#flyer .fy-contact > div').length, 4, '4 coordonnées');
    assert.match($('#flyer').style.getPropertyValue('--pattern'), /^url\("data:image\/svg\+xml,/);
  });

  test('les 6 thèmes gardent exactement la même structure', () => {
    const snap = () => ({
      head: $$('#flyer .fy-head').length,
      hero: $$('#flyer .fy-hero').length,
      cards: $$('#flyer .fy-card').length,
      cta: $$('#flyer .fy-cta').length,
      foot: $$('#flyer .fy-foot').length,
      contact: $$('#flyer .fy-contact > div').length,
    });
    const reference = JSON.stringify(snap());
    for (const btn of $$('.theme-btn')) {
      btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      assert.equal($('#flyer').dataset.theme, btn.dataset.theme);
      assert.equal(JSON.stringify(snap()), reference, `${btn.dataset.theme} : structure modifiée`);
    }
  });

  test('le contenu édité est répercuté dans la maquette', () => {
    const input = $('#f-title');
    input.value = 'Titre de test & <b>balises</b>';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal($('#flyer .fy-title').textContent, 'Titre de test & <b>balises</b>');
    assert.ok(!$('#flyer .fy-title').innerHTML.includes('<b>'), 'le HTML est échappé');
  });

  test('la case « fond Ndop » remplace le motif du thème actif', () => {
    const btn = $$('.theme-btn').find((b) => b.dataset.theme === 'horizon');
    btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const before = $('#flyer').style.getPropertyValue('--pattern');
    const checkbox = $('#opt-ndop');
    checkbox.checked = true;
    checkbox.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.notEqual($('#flyer').style.getPropertyValue('--pattern'), before);
    assert.match($('#stage-theme').textContent, /fond Ndop/);
  });
}
