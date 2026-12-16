import type { PhaseOwner, PhaseRoute } from './phase-owners';

export type VisualSample = {
  entries: readonly PhaseOwner[];
  route: PhaseRoute;
  state: string;
};

export type VisualAudit = {
  route: PhaseRoute;
  state: string;
  issues: string[];
  seen: string[];
  nodes: {
    target: string;
    id: string;
    owner: string;
    property: string;
    value: string;
  }[];
};

// Browser-only closure. The production page, private board and study harnesses
// pass the same typed entries via page.evaluate, not a script injected at build.
export function auditVisualOwners({ entries, route, state }: VisualSample): VisualAudit {
  const seen = new Set<string>();
  const nodes: VisualAudit['nodes'] = [];
  const issues: string[] = [];
  const registry = new Map<Element, PhaseOwner[]>();
  for (const entry of entries) {
    if (!entry.routes.includes(route)) continue;
    for (const el of document.querySelectorAll(entry.selector)) {
      const list = registry.get(el) ?? [];
      list.push(entry);
      registry.set(el, list);
    }
  }

  function address(el: Element): string {
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1)
      return '#' + CSS.escape(el.id);
    const parent = el.parentElement;
    if (!parent) return el.localName;
    return address(parent) + ' > ' + el.localName + ':nth-child(' +
      (Array.prototype.indexOf.call(parent.children, el) + 1) + ')';
  }

  const painted = (rect: DOMRectReadOnly) => rect.width > 0 && rect.height > 0;
  const interactive = (el: Element) =>
    el.matches('a[href],button,input:not([type=hidden]),textarea,select,summary,[contenteditable=true],[tabindex]') ||
    el === document.activeElement && el !== document.body;

  function present(el: Element) {
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible') return false;
    for (let host: Element | null = el; host; host = host.parentElement) {
      const css = getComputedStyle(host);
      if (css.display === 'none' || css.contentVisibility === 'hidden') return false;
      // Chromium reports descendant rects even when the native details
      // content box is closed and not painted. Only the actual summary stays.
      if (host !== el && host.matches('details:not([open])') &&
          getComputedStyle(host, '::details-content').contentVisibility === 'hidden') {
        const summary: Element | undefined = Array.from(host.children).find(child => child.localName === 'summary');
        if (!summary?.contains(el)) return false;
      }
      if (css.opacity === '0' && !(host === el && interactive(el))) return false;
      // Only remove clipped helpers; aria-hidden glyphs and review artwork
      // remain visible. The skip link is examined again when Tab exposes it.
      if (css.clipPath === 'inset(50%)' || /^rect\(0px, 0px, 0px, 0px\)$/.test(css.getPropertyValue('clip'))) return false;
      if (css.position === 'fixed' && host.getBoundingClientRect().right <= 0) return false;
    }
    return true;
  }

  function generated(el: Element, pseudo: string) {
    if (pseudo === '::backdrop') return el.matches('dialog:modal');
    const style = getComputedStyle(el, pseudo);
    if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return false;
    if (pseudo === '::marker') {
      const item = getComputedStyle(el);
      return item.display.includes('list-item') && style.content !== 'none' &&
        (style.content !== 'normal' || item.listStyleType !== 'none' || item.listStyleImage !== 'none');
    }
    return style.content !== 'none' && style.content !== 'normal';
  }

  function record(el: Element, kind: string, pseudo?: string) {
    const target = address(el) + kind;
    const owners = registry.get(el)?.filter(e => e.pseudo === pseudo) ?? [];
    if (!owners.length) issues.push('unowned ' + target);
    for (const entry of owners) {
      if (entry.passive && interactive(el) && !pseudo)
        issues.push('passive control ' + target + ' (' + entry.id + ')');
      let source: Element | null = el;
      let part = pseudo;
      if (entry.cue) {
        part = entry.cue.match(/::(?:before|after|marker|backdrop)$/)?.[0];
        const selector = part ? entry.cue.slice(0, -part.length) : entry.cue;
        source = selector === ':scope' ? el :
          (selector.startsWith(':scope') ? el : document).querySelector(selector);
      }
      if (!source || (entry.cue && !present(source)) || (part && !generated(source, part))) {
        issues.push('missing local cue ' + entry.cue + ' for ' + target + ' (' + entry.id + ')');
        continue;
      }
      const value = getComputedStyle(source, part).getPropertyValue(entry.property);
      if (!value && !entry.exclusion)
        issues.push('unknown property ' + entry.property + ' for ' + target + ' (' + entry.id + ')');
      seen.add(entry.id);
      nodes.push({ target, id: entry.id, owner: entry.owner, property: entry.property, value });
    }
  }

  for (const el of [document.documentElement, document.body, ...document.body.querySelectorAll('*')]) {
    // Metadata doesn't paint. SVG component paths, native control internals
    // and intrinsic image pixels are represented by their visible host.
    if (el.matches('script,style,template,title,link,meta,source,track,br,wbr') ||
        el.parentElement?.closest('svg') || !present(el)) continue;
    const box = Array.from(el.getClientRects()).some(painted);
    if (box || interactive(el)) record(el, '');
    for (const [index, child] of el.childNodes.entries()) {
      if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      if (Array.from(range.getClientRects()).some(painted)) record(el, '::text(' + index + ')');
    }
    if (!box && getComputedStyle(el).display !== 'contents') continue;
    for (const pseudo of ['::before', '::after', '::marker', '::backdrop'])
      if (generated(el, pseudo)) record(el, pseudo, pseudo);
  }
  return { route, state, issues, seen: [...seen], nodes };
}

export function assertVisualOwners(report: VisualAudit) {
  const where = report.route + '/' + report.state;
  if (!report.nodes.length) throw new Error(where + ': empty visual audit');
  if (report.issues.length) throw new Error(where + ': ' + report.issues.join('\n'));
}

export function unseenVisualOwners(entries: readonly PhaseOwner[], reports: readonly VisualAudit[]) {
  const seen = new Set(reports.flatMap(report => report.seen));
  return entries.filter(entry => !seen.has(entry.id)).map(entry => entry.id);
}
