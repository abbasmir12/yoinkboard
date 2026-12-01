// One consistent 24px line-icon set (1.75 stroke, round caps). Usage:
//   <i data-icon="mic"></i>  (replaced on load)   or   icon('mic', 16) in JS.
(() => {
  const P = {
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    volume: '<path d="M11 5 6.5 9H3.5v6h3L11 19z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    volumeOff: '<path d="M11 5 6.5 9H3.5v6h3L11 19z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    sparkle: '<path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z"/><path d="M18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>',
    send: '<path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.25"/><path d="M15.5 8.5V6.25A2.25 2.25 0 0 0 13.25 4h-7A2.25 2.25 0 0 0 4 6.25v7a2.25 2.25 0 0 0 2.25 2.25H8.5"/>',
    check: '<path d="M5 12.5 9.8 17 19 7.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.25"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    shield: '<path d="M12 3.5 5 6v5.5c0 4.2 3 7.8 7 9 4-1.2 7-4.8 7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    phone: '<rect x="7" y="2.75" width="10" height="18.5" rx="2.5"/><path d="M11 18h2"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="m20.5 15.5-4.5-4.5-8.5 8.5"/>',
    text: '<path d="M5 6.5h14M5 11h14M5 15.5h9"/>',
    wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.75 12.5a9.5 9.5 0 0 1 12.5 0M9 16a4.6 4.6 0 0 1 6 0"/><path d="M12 19.5h.01"/>',
    wifiOff: '<path d="M2.5 9a14 14 0 0 1 4.6-2.9M10.6 5.1A14 14 0 0 1 21.5 9M5.75 12.5a9.5 9.5 0 0 1 4-2.1M16 11a9.5 9.5 0 0 1 2.25 1.5M9 16a4.6 4.6 0 0 1 6 0"/><path d="M12 19.5h.01M3.5 3.5l17 17"/>',
    qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.25"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.25"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.25"/><path d="M14 14h2.75v2.75H14zM20.5 14v.01M14 20.5h.01M17.5 20.5h3v-3"/>',
    sliders: '<path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9"/><circle cx="15" cy="7.5" r="2"/><circle cx="9" cy="16.5" r="2"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.75h5V7M6.5 7l.9 12.25a1.5 1.5 0 0 0 1.5 1.25h6.2a1.5 1.5 0 0 0 1.5-1.25L17.5 7"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    alert: '<path d="M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5V8h-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.25"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14.5h8"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 10 3 2.5L7 15M12.5 15h4.5"/>',
    play: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9.25v5.5L14.75 12z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M17 13.5v4a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    square: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  };

  function icon(name, size = 18) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('ic');
    svg.innerHTML = P[name] ?? P.square;
    return svg;
  }

  /** Brand mark (same geometry as assets/brand/brand.mjs): phone outline, clipboard card in front. */
  function logo(size = 28) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '262 228 532 532');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('logo-mark');
    const ink = '#0B0B0F'; // cut-outs use the app background colour
    svg.innerHTML =
      '<rect x="296" y="255" width="329" height="480" rx="72" fill="none" stroke="currentColor" stroke-width="36"/>' +
      '<rect x="410" y="294" width="102" height="35" rx="17.5" fill="currentColor"/>' +
      `<rect x="440" y="353" width="329" height="304" rx="62" fill="${ink}"/>` +
      `<rect x="544" y="321" width="129" height="96" rx="46" fill="${ink}"/>` +
      '<rect x="456" y="369" width="297" height="272" rx="46" fill="currentColor"/>' +
      '<rect x="560" y="337" width="97" height="64" rx="30" fill="currentColor"/>' +
      `<rect x="510" y="449" width="190" height="36" rx="18" fill="${ink}"/>` +
      `<rect x="510" y="521" width="190" height="36" rx="18" fill="${ink}"/>`;
    return svg;
  }

  function hydrate(root = document) {
    for (const el of root.querySelectorAll('[data-icon]')) {
      el.replaceWith(icon(el.dataset.icon, Number(el.dataset.size) || 18));
    }
    for (const el of root.querySelectorAll('[data-logo]')) el.replaceWith(logo(Number(el.dataset.size) || 28));
  }

  window.icon = icon;
  window.logo = logo;
  window.hydrateIcons = hydrate;
  if (document.readyState !== 'loading') hydrate();
  else document.addEventListener('DOMContentLoaded', () => hydrate());
})();
