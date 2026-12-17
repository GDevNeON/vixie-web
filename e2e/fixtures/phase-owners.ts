import { boardOwners } from './phase-board-owners.ts';
import { tutorialOwners } from './phase-tutorial-owners.ts';

export type PhaseOwnerId = `A${'01'|'02'|'03'|'04'|'05'|'06'|'07'|'08'|'09'|'10'|'11'|'12'|'13'|'14'|'15'|'16'|'17'|'18'|'19'|'20'|'21'|'22'}`;
export type PhaseRoute = 'root'|'home'|'download'|'docs'|'reading'|'explore'|'demo'|'waiting'|'error'|'board'|'tutorial';
export type PhaseState = 'rest'|'no-js'|'early'|'desktop'|'docked'|'sheet'|'inline-sheet'|'forced-colors'|'reduced'
  |'android'|'windows'|'pending'|'ready'|'missing'|'setup'|'setup-waiting'|'review'
  |'loading'|'progress'|'preparing'|'response'|'restore'|'failed'|'unsupported'|'retry'
  |'news'|'news-error'|'disclosure'|'paragraph'|'topic'|'board-home'|'board-group'|'tutorial-app'|'tutorial-player';
export type PhasePseudo = '::before'|'::after'|'::backdrop'|'::marker';

export interface PhaseOwner {
  readonly id: string;
  readonly property: string;
  readonly cue?: string;
  readonly mode?: 'review'|'safe';
  readonly exclusion?: string;
  readonly owner: PhaseOwnerId;
  readonly selector: string;
  readonly routes: readonly PhaseRoute[];
  readonly states?: readonly PhaseState[];
  readonly pseudo?: PhasePseudo;
  readonly passive?: true;
  readonly animation: string;
  readonly event: string;
  readonly micro: string;
  readonly reduced: string;
  readonly expected: string;
}

const site = ['home','download','docs','reading','explore','demo','waiting','error'] as const;
const home = ['home'] as const;
const scenes = ['home','download','demo'] as const;
const utility = ['download','docs','reading','explore','demo','waiting','error'] as const;
const root = ['root'] as const;
const board = ['board'] as const;

// Record actual responses, including instant/static responses. An entry
// applies to matching elements only, not unlisted descendants. Pseudos own
// painted boxes separately; the same DOM element needs its element entry.
function owner(owner: PhaseOwnerId, routes: readonly PhaseRoute[], selector: string,
  animation: string, event: string, micro: string, reduced: string, expected: string,
  extra: Pick<PhaseOwner,'states'|'pseudo'|'passive'|'exclusion'|'cue'|'mode'> & {property?: string} = {}): PhaseOwner[] {
  const property = cueProperty[owner];
  return splitSelectors(selector).map(part => ({
    id: owner + ':' + routes[0] + ':' + part + (extra.pseudo ?? ''), owner, routes, selector: part, mode: extra.mode ?? modeFor(part),
    animation, event, micro, reduced, expected, property, ...extra,
  }));
}

// Mode gates reflect fixture build contracts, not whichever elements happen
// to be visible at an individual checkpoint.
function modeFor(selector: string): PhaseOwner['mode'] {
  if (/\.setup-waiting/.test(selector) && !selector.includes(':is(')) return 'safe';
  if (/\.reading|\.playback|img\.reaction|\[data-response-caption\]|\.scene (?:\.(?:art|outgoing|match-seam|launcher|pointer|chat-shape)|> \.art)|\.opening \.(?:art|cmyk)|\.wallpaper_contact \.art|\[data-image-status="loading"\]|\.setup-(layout|notice|steps|title|recovery|result)/.test(selector)) {
    if (!selector.includes('.setup-waiting') && !selector.includes('.help')) return 'review';
  }
  return undefined;
}

const cueProperty = {
  A01:'transform', A02:'outline-color', A03:'transform', A04:'text-decoration-color',
  A05:'transform', A06:'transform', A07:'background-color', A08:'background-color',
  A09:'transform', A10:'border-color', A11:'transform', A12:'outline-color',
  A13:'background-color', A14:'opacity', A15:'border-color', A16:'transform',
  A17:'color', A18:'background-color', A19:'border-block-start-color',
  A20:'transform', A21:'text-decoration-color', A22:'outline-color',
} as const satisfies Record<PhaseOwnerId,string>;

// The source groups selectors that share a cue; the exported records track
// each branch independently, so one live selector cannot mask a dead sibling.
function splitSelectors(input: string) {
  const result: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === '(' || input[i] === '[') depth++;
    else if (input[i] === ')' || input[i] === ']') depth--;
    else if (input[i] === ',' && !depth) {
      result.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  result.push(input.slice(start).trim());
  return result;
}

export const phaseOwners: readonly PhaseOwner[] = [
  ...owner('A01', [...site,...root], 'html, body, main#main', 'Static paper',
    'Theme change or Skip', 'Paper repaints immediately; the named main keeps focus on Skip',
    'Same paper and focus', 'Root data-theme and main focus agree; no smooth scroll'),
  ...owner('A01', home, '#wallpaper_intro, .hero-copy, .hero-art, #companion_response, #device_comparison, #wallpaper_setup, #cost_and_download',
    'Static layout', 'Input, resize or section entry', 'Lead and art retain natural flow', 'Same flow',
    'Resting boxes move at most 1px during a decorative effect'),
  ...owner('A01', home, '#companion_response, #device_comparison, #wallpaper_setup, #cost_and_download',
    'vixie:edge-<section-id> opening rule', 'First heading enters view or anchor/focus',
    'Local rule scales from left; target/focus supplies accent', 'Final scale, no WAAPI',
    'One 180ms scaleX draw at most, focus/fast jump cancels', {pseudo:'::before'}),
  ...owner('A02', site, 'a.skip, body[data-page] > noscript:has(> .plain-nav), .plain-nav, .plain-nav > a', 'Skip appears at focus',
    'Tab then Enter, or no-JS path activation', 'Skip outline; native alternatives retain real href',
    'Same keyboard ring, instant', 'Tab first reaches Skip; Enter focuses main'),
  ...owner('A02', site, 'a.skip', 'Local rule', 'Tab onto Skip', 'Rule reaches its full length',
    'Instant rule + outline', 'scaleX(1) on focus', {pseudo:'::after'}),
  ...owner('A02', root, '.locale-links, .locale-links > p, .locale-links > p > a',
    'Static no-script fallback', 'Native focus/activation', 'Localized links receive focus ring', 'Same paths',
    'Both locale and Download routes visible with JavaScript disabled', {states:['no-js']}),
  ...owner('A03', site, '.site-nav, .site-nav > .mast, .mast > a.logo, .mast > a.logo svg',
    'Persistent mast with original wordmark', 'Scroll, keyboard focus or Home activation', 'Same mast remains reachable above the compact breakpoint; mouse press changes ink without a focus box',
    'Same sticky geometry, genuine keyboard ring and link', 'One mast; keyboard outline and native localized Home href survive'),
  ...owner('A03', site, '.mast > a.logo', 'Local rule draw', 'Hover, focus or press',
    'Shorter rule on hover, full on focus/press', 'Rule changes instantly',
    'Wordmark box unchanged; pseudo scale responds', {pseudo:'::after'}),
  ...owner('A03', root, '.locale-chooser h1, .locale-chooser .brand, .locale-chooser .brand svg',
    'Static signature', 'No-JS fallback paint', 'Name available before document enhancement', 'Same signature',
    'VixieAI heading is named; brand mark has no tab stop', {states:['no-js'],passive:true}),
  ...owner('A04', site, '.mast nav.nav-links, .mast nav.nav-links > a, .mast .utilities, #mast-language, #mast-menu, #actions-language, #actions-menu, #sheet-language, #footer-language',
    'Local underline/focus', 'Hover, Tab, press, activate locale', 'Destination text complete; outline appears before locale route change',
    'Instant outline, unchanged name', 'Dock locale label, visible ring and href use the same active node'),
  ...owner('A04', site, '#mast-language > .glyph, #mast-menu > .glyph, #actions-language > .glyph, #actions-menu > .glyph, #sheet-language > .glyph, #footer-language > .glyph',
    'Short glyph cue where styled', 'Fine-pointer hover or keyboard focus', 'Glyph color or transform responds on its own element',
    'No hover travel; focus still visible', 'Mast globe shifts 2px on hover; focus never moves text',
    {passive:true}),
  ...owner('A05', site, '.action-slot, .action-slot > .action-bar, .action-bar > a.primary[data-download], .action-bar > a.primary > .glyph, .action-bar > a.comparison-link, .comparison-link > .glyph, #sheet-download, #sheet-download > .glyph',
    'vixie:dock, translateY(6px) to rest', 'Slot crosses top or visible action receives focus',
    'Same action nodes acquire fixed inset; ring and native href remain', 'No dock WAAPI, same measured inset',
    'Dock enters 180ms, slot height is reserved; focus or jump cancels'),
  ...owner('A06', site, '#sheet, #sheet > .sheet-body, #sheet .sheet-top, #menu-title, #sheet-close, #sheet-close > .glyph, #sheet .sheet-body > nav, #sheet nav > .sheet-task-group, #sheet .sheet-task-title, #sheet .sheet-task-list, #sheet .sheet-task-list > li, #sheet nav a, #sheet nav a > .glyph, #sheet .sheet-actions',
    'vixie:sheet, translateY(12px)', 'Open, focus-in, Escape, close or navigate',
    'Named sheet opens, Close receives focus before travel; dismissal returns to actual opener',
    'Native modal and focus with no animation', 'Sheet name, first focus and dismissal path remain valid', {}),
  ...owner('A06', site, '#sheet', 'Backdrop color transition', 'showModal or dismissal', 'Reading context stays visible through backdrop',
    'Backdrop colors settle immediately', 'Backdrop only appears for native modal, not inline fallback', {pseudo:'::backdrop',property:'background-color'}),
  ...owner('A06', site, '#menu-title', 'Side register notch', 'Focus inside sheet', 'A short vertical mark opens beside the title without underlining or moving it',
    'Complete side mark instantly', 'Title notch rests at scaleY(1)', {pseudo:'::after'}),
  ...owner('A07', site, '#sheet .appearance, #sheet .appearance > legend, #sheet .appearance > label, #sheet input[name=theme], #sheet label > .glyph, #reduce-motion, #motion-hint',
    'Theme selection edge, native motion checkbox', 'Space, theme radio Arrow keys or pointer',
    'Checked rail, color and system-or-site reduction update on same focused target',
    'Rail and preference instant; system reduction cannot be overridden', 'Saved bool, effective data-motion and checked state independently agree',
    {}),
  ...owner('A07', site, '#sheet .appearance > label:not(.motion-choice)', 'Check mark rotation/scale',
    'Theme choice', 'Checked row reveals check', 'Instant visible mark',
    'Check transforms only on selected theme radio row', {pseudo:'::after',property:'transform'}),
  ...owner('A08', home, '.hero h1 > span[data-for], .hero p.lead, #device_comparison > p.lead',
    'Complete selected words and fixed reading copy', 'Platform selection or anchor',
    'Whole localized phrase swaps with platform; static lead stays readable', 'Same complete phrases',
    'Only the actual heading can travel; selected words and paragraph layout are unchanged', {passive:true,property:'color'}),
  ...owner('A08', home, '#wallpaper_intro.hero-wallpaper > .hero-copy > h1[data-entrance="title"]',
    'vixie:bold-home-title 620ms after 40ms', 'Fresh no-hash Home arrival',
    'Fully opaque heading registers as a whole from scaleX(.92) with bounded vertical travel',
    'Full-width title at its final position from first paint', 'Real H1 moves, never its line breaks, selection, or neighboring controls',
    {property:'transform',passive:true}),
  ...owner('A08', home, '#device_comparison > p.lead',
    'Local paragraph margin cue', 'Focus in comparison or direct section anchor',
    'The short side mark changes ink while the paragraph stays readable', 'Immediate margin color',
    'Heading stays unadorned; this cue belongs to its separate lead paragraph',
    {pseudo:'::after',property:'background-color'}),
  ...owner('A08', root, '.locale-chooser .prompt, .locale-chooser .prompt > span[lang]', 'Static bilingual text',
    'No-script root fallback paint', 'Each full phrase carries its language', 'Same phrases',
    'Both strings visible and nonfocusable', {states:['no-js'],passive:true}),
  ...owner('A08', home, '#wallpaper_intro > .hero-copy > p.opening-context.label, #wallpaper_intro > .hero-copy > p.opening-context > span[data-for], #wallpaper_intro > .hero-copy > p.opening-context > span[data-for] > span[data-opening-context="app"]',
    'Static, unanimated opening context', 'Native platform choice and pending or failed opening image',
    'In-app context remains accurate before a registered frame decodes and whenever it cannot be displayed',
    'Same explicit in-app wording, with no travel',
    'Only the active platform phrase appears, immediately above the title; no extra control', {property:'color',passive:true}),
  ...owner('A08', home, '#wallpaper_intro > .hero-copy > p.opening-context > span[data-for] > span[data-opening-context="illustration"]',
    'Static, unanimated opening context', 'Successful decode of the chosen opening image',
    'One factual preview label replaces the app-only variant without implying that the webpage runs the interaction',
    'Same single localized statement, with no travel',
    'Only visible alongside the ready selected illustration', {property:'visibility',passive:true,mode:'review'}),
  ...owner('A11', home, '#wallpaper_intro figure.opening[data-home-opening] > figcaption > span[data-for]',
    'Static preview caption', 'Native platform choice or eligible decode',
    'Names the corresponding wallpaper preview and device, not a live workspace',
    'Immediate accurate caption', 'Selected Android or Windows caption remains accurately named', {property:'color',passive:true}),
  ...owner('A11', home, '#wallpaper_intro figure.opening[data-home-opening] .opening-default-reason, #wallpaper_intro figure.opening[data-home-opening] .opening-started-reason, #wallpaper_intro figure.opening[data-home-opening] .opening-started-reason > span[data-for]',
    'Static retained text in a withheld or failed opening', 'No scripting, no registered source, or failed selected decode',
    'Distinguish withheld illustration from a real image failure without losing the accessible description',
    'Immediate localized reason', 'Exactly the current localized reason is readable with the single Guides exit', {property:'color',passive:true}),
  ...owner('A11', home, '#wallpaper_intro figure.opening[data-home-opening] .fallback-actions > a.secondary[href*="#guides"]',
    'Standard native link feedback', 'Keyboard focus or pointer activation',
    'Expose only Guides for the unavailable opening artwork; preserve the separate primary Download',
    'Immediate visible focus', 'Use the localized real Guides destination', {property:'outline-color'}),
  ...owner('A13', home, '#companion_response > h2',
    'vixie:bold-title-response 600ms / zero delay', 'First eligible crossing of the actual response heading',
    'The full-opacity heading eases from scaleX(.94) without moving the adjacent pair, quiet art, or controls',
    'Heading immediately in its natural layout; no authored movement',
    'Real heading only, no gap plate, replay, article motion, or media transfer',
    {property:'transform',passive:true}),
  ...owner('A09', ['home','download'], 'fieldset.platforms, .platforms > label, .platforms input[type=radio], .platforms .choice-copy, .platforms .choice-name, .platforms .choice-name > .glyph, .platforms .hint, .platforms .check, .platforms .check > .glyph, .platforms .check > .label',
    'Selected edge + check transition', 'Platform label activation or native radio keys',
    'Marker, hint and sprite indicate the one choice without row motion',
    'Same checked state; marker instantaneous', 'Only selected radio checked; labels and hints intact; no width change'),
  ...owner('A09', ['home','download'], '.platforms > label', 'Selected row scaleX',
    'Input change', 'Edge moves only inside label', 'Instant selected rule', 'scaleX(1) on selected row',
    {pseudo:'::after'}),
  ...owner('A10', home, '#availability, #availability > span[data-for], #cost-status, #cost-status > h3, #cost-status span[data-for], #cost-status > .label',
    'Replace status in place', 'Status feed or platform change', 'Only affected status line changes',
    'Same status and polite announcement', 'Selected device and status are consistent; no verified release inferred'),
  ...owner('A10', ['download','explore'], '[data-news], [data-news-message], [data-news-list], [data-news-list] > li, [data-news-list] .release-meta, .release-meta > time, .release-meta > span, [data-news-list] .release-title, [data-news-retry], [data-news-retry] > .glyph',
    'Local border emphasis and verified replacement text', 'Feed settles, Retry, platform choice or section focus',
    'Retain order, drop undated entries and paint independent date/title',
    'No motion delay; known/unknown states still distinct', 'Real retry, ISO datetime and selected feed ordering'),
  ...owner('A11', scenes, '.scene, .scene > figcaption, .scene figcaption > span[data-for], .scene > .art, .scene .art > img.wallpaper:not(.reaction), .scene .outgoing, .scene .match-seam, .opening .cmyk, .opening .cmyk > i',
    'vixie:match-cut/seam with static print edges', 'Fresh opening, decoded deliberate platform choice or cancellation',
    'Pictorial plane and caption pair update atomically; corners and strips stay in paper',
    'No outgoing, seam or strip travel', 'One active frame at rest; alt, data-picture and visible caption agree', {passive:true}),
  ...owner('A11', home, '#wallpaper_intro.hero-wallpaper', 'vixie:bold-opening-field 880ms / zero delay',
    'Fresh no-hash Home arrival with supported clip-path',
    'A clipped geometric field crosses its own layer, independently of the still, launcher, scrim, and title',
    'No generated opening field; content and current artwork stay readable',
    'Only the opening section ::before clip-path moves; at rest the polygon covers no area',
    {pseudo:'::before',property:'clip-path',passive:true}),
  ...owner('A11', home, '#wallpaper_intro.hero-wallpaper', 'Stable foreground contrast', 'Initial field, selected scene or disabled art',
    'Wallpaper can fill the opening without placing copy directly against unpredictable pixels', 'Same complete paper and text contrast',
    'The artwork scrim is not a focus target and exposes no media URL', {pseudo:'::after',property:'background-color',passive:true}),
  ...owner('A11', scenes, '.scene > .image-fallback, .scene .fallback-actions, .scene .fallback-actions > a',
    'Instant fallback reveal', 'Missing derivative or image failure', 'Hide failed art, expose recovery links',
    'Same immediate fallback', 'Working setup/guide href stays accessible', {states:['missing','failed']}),
  ...owner('A11', ['home','download'], '.opening .art', 'Fixed upper paper edge',
    'Selected illustration is rendered', 'Paper edge stays outside the subject; no entrance motion for the art',
    'Same edge at rest', '::before belongs to the art plane, not the moving opening field', {pseudo:'::before',property:'background-color'}),
  ...owner('A11', ['home','download'], '.opening .art', 'Fixed lower paper edge',
    'Selected illustration is rendered', 'Paper edge stays outside the subject; no entrance motion for the art',
    'Same edge at rest', '::after belongs to the art plane, not the moving opening field', {pseudo:'::after',property:'background-color'}),
  ...owner('A12', scenes, '.scene .launcher, .scene .launcher > span, .scene .launcher > span > img, .scene .pointer, .scene .pointer > .glyph, .scene .chat-shape, .scene .chat-shape > .glyph',
    'Passive cue on selected image plane', 'Decoded platform choice or related fieldset focus', 'Outline contrast registers cue; geometry static within same OS',
    'Same scene marker, no cue travel', 'Launcher, cursor and chat have no focus target; cursor tip registers contact', {passive:true}),
  ...owner('A12', scenes, '.scene .pointer > .glyph', 'Static cursor outline', 'Windows scene ready or focus within',
    'Outline stays on cue behind tip', 'Same outline', 'Masked outline and no pointer events', {pseudo:'::after',passive:true}),
  ...owner('A13', home, '#companion_response .moments, #companion_response .moment, .moment > .caption, .moment > .caption > h3, .moment > .caption > p, .moment .caption span[data-for], .moment .caption span[data-response-caption]',
    'Matched edge and selection copy', 'Focus response controls, decode or Play/Stop',
    'Caption marks follow current rendered plane, quiet edge acknowledges focus',
    'Correct caption and edge without cues playing', 'Caption state follows media; quiet scene remains visible', {passive:true}),
  ...owner('A13', home, '#companion_response .moments, #companion_response .moment', 'Static shared rail / local color',
    'Playback focus', 'Focused and quiet rails acknowledge related control', 'Immediate ink',
    'Article borders do not alter section width', {pseudo:'::before'}),
  ...owner('A13', home, '#companion_response .caption > p', 'Local caption paragraph cue',
    'Focus within article', 'The caption paragraph acknowledges focus; the caption group keeps its own outline',
    'Immediate caption edge', 'No caption heading pseudo and no caption motion', {pseudo:'::after',property:'background-color'}),
  ...owner('A14', home, '.playback[data-item], .playback .play-actions, .playback [data-play], .playback [data-reset], .playback [data-symbol], .playback .glyph, .playback [data-size], .playback [data-item-name], .art img.reaction',
    'vixie:response 300ms explicit registered fade; local control replacement', 'Load, Play, Stop, Retry, Reset or live reduction',
    'One chosen frame and corresponding button; Stop restores still and focus',
    'Static still/cut with same actions; never autoplay', 'Cancel leaves zero active effects and original plane', {states:['review']}),
  ...owner('A15', scenes, '.scene .image-fallback > p, .scene .image-fallback [data-image-status="unavailable"], .scene .image-fallback [data-image-status="loading"], .scene .image-fallback [data-description]',
    'Static equivalent description', 'Image missing or loading while geometry is reserved', 'Current alt text and real loading/failure reason exposed alongside recovery links', 'Immediate text',
    'Readable described scene with image absent', {passive:true}),
  ...owner('A15', home, ':is(#companion_response, #device_comparison) .image-fallback > p', 'Local fallback caption rule',
    'Related section focus or comparison target', 'Rule acknowledges the retained description without moving it', 'Instant ink',
    'A visible fallback remains useful before scripting or artwork', {pseudo:'::after',property:'background-color',passive:true}),
  ...owner('A15', home, '.playback [data-stage], .playback [data-message], .playback progress, .playback output',
    'Measured fill or stage change', 'Selected transfer and decode progress', 'Percentage only for measured bytes; reason before Retry',
    'Same state without fill animation', 'Visible output and native progress value track measured bytes only', {states:['review']}),
  ...owner('A16', home, '#device_comparison .comparison, #device_comparison > a.secondary, #device_comparison > a.secondary > .glyph',
    'Comparison edge follows rendered selection', 'Label choice or focus setup link', 'Local art outline follows link focus',
    'Immediate edge', 'Setup anchor reachable; scene outline responds without shifting layout'),
  ...owner('A16', home, '#device_comparison > h2', 'vixie:bold-title-comparison 560ms',
    'First eligible crossing of the comparison heading', 'Full-opacity heading eases from scaleX(.92) within available spacing',
    'Fully readable in its natural position', 'No movement on artwork, device choices, or action targets', {property:'transform',passive:true}),
  ...owner('A16', home, '#device_comparison .wallpaper_contact .art', 'Short 180ms comparison rule',
    'Decode selected OS or focus', 'Rule anchors left Android/right Windows; focus extends', 'Instant rule',
    'Transform origin follows picture, not pending choice', {pseudo:'::after'}),
  ...owner('A17', home, '#wallpaper_setup .setup-layout, #wallpaper_setup :is(.setup-title,.setup-waiting,.setup-result,.setup-recovery,.setup-steps), #setup-heading, #wallpaper_setup .setup-notice, .setup-steps > li, .setup-steps > li > h3, .setup-steps > li > p, #wallpaper_setup .setup-recovery > p, #wallpaper_setup .setup-waiting > p, #wallpaper_setup :is(.setup-steps,.setup-recovery) span[data-for], #wallpaper_setup :is(.setup-title,.setup-waiting,.setup-recovery) > a, #wallpaper_setup :is(.setup-title,.setup-waiting,.setup-recovery) > a > .glyph',
    'Step keyline follows reading target', 'Step anchor/focus, first visible step or guide link',
    'Current marker and result rail register; waiting does not invent steps',
    'Stable ordered steps, instant rail', 'Step 1-3 order in review, no incomplete public sequence'),
  ...owner('A17', home, '#wallpaper_setup #setup-heading', 'vixie:bold-title-setup 510ms',
    'First eligible crossing of the actual setup heading', 'The full-opacity setup or waiting title eases from scaleX(.94)',
    'Immediate full-size text', 'Existing steps, waiting explanation, result, and guide keep their geometry', {property:'transform',passive:true}),
  ...owner('A17', home, '.setup-steps > li', 'Local marker ink', 'Current step or guide focus', 'Number color only', 'Instant color',
    'Ordered native list numbering remains intact', {states:['setup'],pseudo:'::marker'}),
  ...owner('A17', home, '.setup-steps > li, .setup-result', 'Thin step/result rail', 'Reading intersection, step target or guide focus',
    'Local rail ink or scale changes, no card swoop', 'Rail final without travel', 'Highlighted target corresponds to visible step',
    {states:['setup'],pseudo:'::before',property:'transform'}),
  ...owner('A18', home, '#cost_and_download > .label, #cost-heading, #cost_and_download > p, #cost_and_download .cost-row, [data-closing-download], [data-closing-download] > span[data-for], [data-closing-download] > .glyph',
    'Final divider and action inset', 'Section entry, OS selection or Download focus', 'Cost remains earlier than the correct device CTA',
    'Same text and focus; no entry travel', 'Closing CTA href/label agree and remain clear of dock'),
  ...owner('A18', home, '#cost_and_download > #cost-heading', 'vixie:bold-title-closing 470ms',
    'First eligible crossing of the closing heading', 'Local fully opaque title eases from scaleX(.94)',
    'Immediate full-size title', 'Cost and Download remain in order; neither the CTA nor status moves', {property:'transform',passive:true}),
  ...owner('A18', home, '#cost_and_download .cost-row', 'Local cost divider', 'Focus CTA or OS selection', 'Neutral paper rule acknowledges group',
    'Instant ink', 'Last action stays independent of hero', {pseudo:'::before'}),
  ...owner('A19', utility, '.utility, .utility > h1, .utility.downloads > div > h1, .utility.downloads > div > p.lead, .utility.downloads > div > a.secondary, .utility.downloads > div > a > .glyph, .release-copy, .release-note, .release-note > h2, .release-actions, .release-actions > a, .release-actions > a > .glyph, .utility.help > section:not(.release-note) > h2, .utility.help > section:not(.release-note) > a, .utility.help > section:not(.release-note) > a > .glyph',
    'Local release or recovery contrast; title has a separate owner entry', 'Focus or release target', 'Reason and paths visible before enhancement',
    'Same immediate reason and focus', 'Related border/underline responds; separate paths remain visible'),
  ...owner('A19', ['explore'], '.utility.help > section:has(> a[href*="#companion_response"]):has(> a[href*="#device_comparison"])',
    'Static product task group', 'Focus or activate an actual product link', 'Link retains its underline; the task group stays in place', 'Same links without travel',
    'The product example and comparison stay independent of release news', {property:'display'}),
  ...owner('A19', utility, 'main#main > .utility > h1, main#main > .utility.downloads > div > h1',
    'vixie:bold-utility-title 520ms', 'Fresh eligible entrance of the real utility title',
    'The fully opaque heading eases from scaleX(.93); no effect on recovery links',
    'Same full-size real heading with no move', 'Reason and controls immediately available; direct target stays still',
    {property:'transform'}),
  ...owner('A19', ['docs','explore','download'], '#guides > h2, #troubleshooting > h2, #explore-release-title, body[data-page="explore"] main#main > .utility.help > section:last-of-type > h2, .utility.downloads #releases',
    'vixie:bold-utility-* 480ms per named title', 'First eligible crossing of its own real heading',
    'ScaleX(.94) to natural width with full opacity and no decorative heading rule',
    'Immediate full-size heading', 'Ready-to-use links and disclosure controls remain in place',
    {property:'transform'}),
  ...owner('A19', ['demo'], 'body[data-page=demo] .utility.downloads > div:has(> h1)',
    'Static demo explanation', 'Arrival or focus Example', 'Native Example opens the written response', 'Immediate reason and link',
    'A waiting demo is not an unavailable installer', {property:'display'}),
  ...owner('A19', ['waiting','error'], '.waiting-reason, .waiting-reason > noscript:has(> .waiting-topics), [data-topic-copy], .waiting-topics, .waiting-topics > li, .error-reason, .error-reason > h2, [data-error-reason]',
    'Local border contrast', 'Recovery link focus, topic arrival or language change', 'Localized reason and linked paths switch only at named branch',
    'No motion needed', 'Native and JS fallback reasons both work; never echo missing URL'),
  ...owner('A19', ['waiting'], '.waiting-topics > li', 'Static list bullet', 'No-script arrival',
    'Topic descriptions are individually marked', 'Same bullets',
    'All public policy and creator waiting descriptions remain readable', {states:['no-js'],pseudo:'::marker',property:'color',passive:true}),
  ...owner('A20', ['reading'], '.reading > #reading-back, #reading-back > span:not(.glyph), #reading-back > .glyph',
    'Directional glyph and direct native focus feedback', 'Real Back activation or enter localized Help fallback',
    'Same visible link preserves a useful return operation after the final article line', 'Instant link and focus; same fallback',
    'No ordinary public route, no duplicate footer shortcut', {mode:'review'}),
  ...owner('A20', ['docs','reading','explore'], '.help, #guides, #troubleshooting, .help details, .help summary, .help summary > .glyph, .help details > div, .help details p, .help details a, .reading, .reading > h1, .reading > .label, .reading > section[aria-labelledby], .reading h2[id], .reading section > p[id]',
    'Chevron rotates or local paragraph rule changes', 'Native details toggle or resume equivalent paragraph',
    'Keep article readable, disclosure has actual open state and target', 'No travel delay',
    'Enter/Space toggles disclosure; translated paragraph appears above dock'),
  ...owner('A20', ['reading'], 'main#main > .reading > section[id] > h2[id]',
    'vixie:bold-reading-{headingId} 480ms', 'First eligible crossing of an actual reading section heading',
    'The whole heading eases from scaleX(.94); paragraphs and existing reading marks stay local',
    'Immediate full-size heading; reading checkpoint retained',
    'Deep/resumed reading has no entrance movement or heading pseudo', {property:'transform',mode:'review'}),
  ...owner('A20', ['docs','reading'], '.help details p, .reading p', 'Paragraph rule scaleY',
    'Open disclosure, anchor or reading focus', 'Marker indicates active line', 'Instant paragraph cue',
    'Matched target or retained focused paragraph; lines do not move', {pseudo:'::before'}),
  ...owner('A21', site, '#site_footer, #site_footer > .support, #site_footer > .footer-links, #site_footer .footer-links > div, #site_footer .legal, #site_footer .signature, #site_footer .wordmark, #site_footer h2, #site_footer h3, #footer-creator-pending, #footer-policies-pending, #site_footer a, #site_footer a > .glyph',
    'Local footer underline and signature border', 'Tab or pointer activation', 'Link, own heading and signature answer group focus',
    'Instant underline and border; no timeline', 'Native href remains localized; initial footer always visible in flow'),
  ...owner('A01', ['board','tutorial'], 'html, body',
    'Static private review canvas', 'Harness theme/settings choice or storyboard arrival',
    'Only the canvas surface is mapped here; child visuals require their own entries',
    'Same canvas', 'No page motion used as a substitute for a local cue', {property:'background-color'}),
  ...owner('A22', board, '#review, #review > .tools, #review .tools > h1, #review .tools > h1 > span, #controls, #controls > label, #controls select, #controls input[type=checkbox], #controls > button, #review > .scope, #readout',
    'Static board with local proposal feedback', 'Study, width, locale, theme, OS, Still or Reset',
    'Controls retain focus; readout and proposal reflect explicit choice',
    'Still mode leaves content and controls', 'No captured reference is relabeled as proof'),

  ...owner('A22', board, '#studies, #studies > article[data-key], #studies article[data-key] > h2, #studies .pan[role=region], #studies .pan > iframe',
    'Static comparison figures', 'Choose comparison and scroll named panel',
    'Selected figure keeps its source and width label; panel is focusable',
    'Same panels and titles', 'Viewport label corresponds to captured or proposed reference'),
  ...owner('A22', board, 'html.cell .fixture, html.cell .fixture-header, html.cell .fixture-header > h1, html.cell .fixture-header > p, html.cell .fixture-reference, html.cell [data-test=fixture]',
    'Local private fixture states', 'Fixture state change', 'Replace only the named example and refocus its selector',
    'Still example, same controls', 'fixture data-state updates without relabeling the historical comparison', {states:['board-group']}),
  ...owner('A22', board, 'html.cell #wallpaper_intro, html.cell #wallpaper_intro h1, html.cell #wallpaper_intro .message, html.cell #wallpaper_intro .actions, html.cell #wallpaper_intro .actions > a, html.cell #wallpaper_intro .art, html.cell #wallpaper_intro .wallpaper, html.cell .still-surface, html.cell .launcher > img, html.cell .register, html.cell .bounds, html.cell .bounds [data-zone], html.cell #wallpaper_intro .absent, html.cell .switch-language, html.cell #menu-label, html.cell #release',
    'Private crop, still and safe-zone variants', 'Choose device, locale, Still, safe zones or missing image',
    'Cell labels, crop guides and error copy follow board inputs; intrinsic wallpaper stays passive',
    'No implicit movement in Still mode', 'Device choice updates only proposed cell; missing art produces equivalent fallback',
    {states:['board-home']}),
  ...boardOwners,
  ...tutorialOwners,
];

export const phaseOwnerExclusions = [
  { selector:'head, script, style, template', reason:'Not rendered metadata or inert source.' },
  { selector:'.sr-only, .sr', reason:'Exclude only when clipped to the actual screen-reader-only box; accessible names still tested.' },
  { selector:'details:not([open])', reason:'Exclude non-summary content only when the native ::details-content computed value is hidden; audit the same disclosure when open.' },
  { selector:'svg path, svg g, svg defs, svg rect, svg circle, svg polygon, svg line, svg use', reason:'Ownership belongs to the rendered SVG graphic; authored paint/markup inside it is not a separate tab stop.' },
  { selector:'input, select, progress', reason:'Native control internals are not separate DOM objects; host control and author CSS stay in the registry.' },
  { selector:'img', reason:'Individual intrinsic pixels are not DOM descendants; the image/alt/rendered fallback owner is required.' },
] as const;

export function ownersForMode(review: boolean): readonly PhaseOwner[] {
  const mode = review ? 'review' : 'safe';
  return phaseOwners.filter(entry => !entry.mode || entry.mode === mode);
}
