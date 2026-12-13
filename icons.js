const paths={
 nodes:'<rect x="2.5" y="8" width="6" height="7" rx="1.5"/><rect x="15" y="2.5" width="6" height="6" rx="1.4"/><rect x="15" y="15" width="6" height="6" rx="1.4"/><path d="M8.5 11.5H11q1 0 1-1v-4q0-1 1-1h2M12 10.5V17q0 1 1 1h2"/>',
 sliders:'<path d="M4 6h6m4 0h6M4 12h11m4 0h1M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
 stack:'<path d="M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a3 3 0 0 1 5.7 1c0 2-3 2.2-3 4m0 3h.1"/>',
 plug:'<path d="M8 3v5m8-5v5M5 8h14v2a7 7 0 0 1-14 0zm7 9v5"/>',
 chevron:'<path d="m7 9 5 5 5-5"/>',more:'<circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19.5" cy="12" r="1" fill="currentColor"/>',
 layout:'<rect x="2.5" y="6" width="5.5" height="8" rx="1"/><rect x="15.5" y="10" width="5.5" height="8" rx="1"/><path d="M8 10h3q1 0 1 1v2q0 1 1 1h2.5"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',pointer:'<path d="m5 3 14 10-7 1-3 7z"/>',
 hand:'<path d="M7 12V7a1.6 1.6 0 0 1 3.2 0v4-6a1.6 1.6 0 0 1 3.2 0v6-5a1.6 1.6 0 0 1 3.2 0v6-3a1.6 1.6 0 0 1 3.2 0v6c0 4-2.5 7-7 7C9 22 7.7 20 6 17l-2.5-4.5c-.8-2 1.2-3 2.5-1.7L8 13"/>',
 fit:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/>',
 film:'<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M8 5v4m8-4v4"/>',
 play:'<path d="M7 4.5 19 12 7 19.5z" fill="currentColor" stroke="none"/>',grip:'<path d="M9 5h.1m5.9 0h.1M9 12h.1m5.9 0h.1M9 19h.1m5.9 0h.1" stroke-width="3"/>',
 tune:'<path d="M4 5h16M4 12h16M4 19h16"/><rect x="7" y="3" width="4" height="4" rx="1" fill="var(--panel)"/><rect x="14" y="10" width="4" height="4" rx="1" fill="var(--panel)"/><rect x="8" y="17" width="4" height="4" rx="1" fill="var(--panel)"/>',
 spark:'<path d="m11 3 2.2 6.7L20 12l-6.8 2.3L11 21l-2.3-6.7L2 12l6.7-2.3zM19 2v4m-2-2h4"/>',
 arrowup:'<path d="M6 18 18 6M7 6h11v11"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
 chain:'<path d="m10 14 4-4m-5.5 1-2 2a3.2 3.2 0 0 0 4.5 4.5l3-3m1.5-1.5 2-2A3.2 3.2 0 0 0 13 6.5l-3 3"/>',
 clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.3"/><path d="m4 18 6-6 3 3 3-4 5 5"/>',
 frame:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
 check:'<path d="m4.5 12 5 5 10-11"/>',trash:'<path d="M3 6h18M8 6V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
 arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',edit:'<path d="m5 15 11-11 4 4L9 19l-5 1zM13 7l4 4"/>',
 folder:'<path d="M3 7V5h6l2 2h10v12H3z"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H4v13h4"/>',pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',warn:'<path d="m12 3 10 18H2zM12 9v5m0 3v.2"/>',box:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 7 9 6 9-6"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>'
};
function icon(key){return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[key]||'')+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
