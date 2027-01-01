import {addCollection} from '@iconify/vue'

// Small local icon set: these controls must remain visible without an icon CDN.
const stroke = (body: string) => ({
  body: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + body + '</g>',
})

addCollection({
  prefix: 'mail-ui',
  width: 24,
  height: 24,
  icons: {
    'envelope-simple-bold': stroke('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>'),
    'envelope-simple': stroke('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>'),
    'envelope-simple-open': stroke('<path d="M3 10 12 3l9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="m3 10 9 6 9-6M3 20l6-6m12 6-6-6"/>'),
    star: stroke('<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4L2.8 9.7l6.4-.9z"/>'),
    'sliders-horizontal': stroke('<path d="M3 7h7m4 0h7M3 17h3m4 0h11"/><circle cx="12" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
    'arrow-left': stroke('<path d="M20 12H4m6-6-6 6 6 6"/>'),
    plus: stroke('<path d="M12 5v14M5 12h14"/>'),
    'magnifying-glass': stroke('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'),
    'sort-descending': stroke('<path d="M4 6h15M4 11h10M4 16h5m9-6v10m-3-3 3 3 3-3"/>'),
    'sort-ascending': stroke('<path d="M4 6h5M4 11h10M4 16h15m-1-6V2m-3 3 3-3 3 3"/>'),
    'arrow-clockwise': stroke('<path d="M20 6v5h-5M20 11a8 8 0 1 0-1 6"/>'),
    trash: stroke('<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>'),
    broom: stroke('<path d="m19 3-8 9m-4-2 7 6-4 5H3v-6zM8 14l-3 5m5-3-3 5"/>'),
    'dots-three-bold': {
      body: '<g fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></g>',
    },
  },
})
