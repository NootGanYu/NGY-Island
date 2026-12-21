// Shared 24-unit rounded icons. The island illustration uses the same palette as the app.
const glyphs = {
  home: '<path d="M3 10 12 3l9 7v9.5a1.5 1.5 0 0 1-1.5 1.5H15v-7H9v7H4.5A1.5 1.5 0 0 1 3 19.5Z"/>',
  user: '<circle cx="12" cy="7.5" r="4.5"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  wallet: '<path d="M20 9V8a1 1 0 0 0-1-1H5a2 2 0 0 1-.5-3L17 2v5M3 5v14a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-2"/><path d="M21 11h-5a2.5 2.5 0 0 0 0 5h5Z"/><path d="M16.5 13.5h.1"/>',
  checkList: '<rect x="4" y="4.5" width="16" height="17" rx="3"/><rect x="8" y="2" width="8" height="5" rx="1.5" fill="var(--honey-top)"/><path d="m8 14 2.5 2.5L16 11"/>',
  folder: '<path d="M2.5 18.5V6A2 2 0 0 1 4.5 4H9l2.5 3H19a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H4.5a2 2 0 0 1-2-2Z"/><path d="M3 10.5h18"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  cloud: '<path d="M6 18a5 5 0 1 1 .4-10A6 6 0 0 1 18 9a4.5 4.5 0 1 1 .5 9H17"/><path d="m8 15 3 3 5-6"/>',
  offline: '<path d="M3 3 21 21M9 5a6 6 0 0 1 9 4 4.4 4.4 0 0 1 3.5 7M6 8a5 5 0 0 0 0 10h11"/>',
  sync: '<path d="M20 10A8.2 8.2 0 0 0 6 6L3 9m0-5v5h5m-4 5a8.2 8.2 0 0 0 14 4l3-3m0 5v-5h-5"/>',
  go: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  eye: '<path d="M2 12c5-9 15-9 20 0-5 9-15 9-20 0Z"/><circle cx="12" cy="12" r="3"/>',
  hide: '<path d="M3 3 21 21m-3-3C10 22 4 16 2 12q1-3 5-5m3-2c6-1 10 3 12 7l-2 3M10 10a3 3 0 0 0 4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h3"/>',
  edit: '<path d="m15 5 4 4M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1Z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1.5 15h11L19 6M10 10v7m4-7v7"/>',
  laptop: '<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M2 19h20"/>',
  shield: '<path d="M12 2q3 3 8 3v6q0 7-8 11-8-4-8-11V5q5 0 8-3Z"/><path d="m9 12 2 2 4-4"/>',
  sliders: '<path d="M4 7h5m4 0h7m-16 10h7m4 0h5"/><circle cx="11" cy="7" r="2"/><circle cx="13" cy="17" r="2"/>',
  food: '<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M19 21V3q-5 3-5 11h5"/>',
  car: '<rect x="4" y="3" width="16" height="16" rx="4"/><path d="M4 12h16M8 16h.01M16 16h.01M8 19l-2 2M16 19l2 2M8 7h8"/>',
  shop: '<path d="M5 7h14l2 14H3ZM9 10V6a3 3 0 0 1 6 0v4"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C1 8 6-3 12 8c6-11 11 0 0 0"/>',
  coffee: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Zm13 1h1a3 3 0 0 1 0 6h-1M7 3v1m4-1v1m4-1v1"/>',
  book: '<path d="M5 18V6a3 3 0 0 1 3-3h11v18H8a3 3 0 0 1 0-6h11M9 8h5"/>',
  logout: '<path d="M10 4H4v16h6M9 12h12m-4-4 4 4-4 4"/>',
};
function icon(name,size=20) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"
    stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]}</svg>`;
}

function coast() {
  const fir = (x,y,s,c) => `<path transform="translate(${x} ${y}) scale(${s})" fill="var(--${c})" d="M0 0v-5h-6l3-6h-2l3-6h-1l4-11 4 11H4l3 6H5l3 6H2v5Z"/>`;
  return `<svg class="coast" aria-hidden="true" viewBox="0 0 390 164" preserveAspectRatio="none">
    <defs>
      <linearGradient id="skyWash" x2=".13" y2="1"><stop stop-color="var(--sky)"/><stop offset=".58" stop-color="var(--haze)"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stop-color="var(--sea-far)"/><stop offset=".33" stop-color="var(--sea)"/><stop offset="1" stop-color="var(--paper)"/></linearGradient>
      <linearGradient id="sunset" x2="0" y2="1"><stop stop-color="var(--sun)"/><stop offset="1" stop-color="var(--light)"/></linearGradient>
      <linearGradient id="mist"><stop stop-color="var(--sky)"/><stop offset=".66" stop-color="var(--sky)" stop-opacity="0"/></linearGradient>
    </defs>
    <path d="M0 0h390v99H0z" fill="url(#skyWash)"/>
    <circle cx="268" cy="48" r="24" fill="url(#sunset)"/>
    <g fill="var(--card)" opacity=".75">
      <path d="M173 36q3-3 15-3c4-7 8-4 11-5q8-14 20-1 10-1 11 5l28 4Z"/>
      <path d="M330 20q5-5 15-4 12-13 19-3 15-5 18 2l8 1v4Z"/>
      <path d="M237 45h48l-19 2h-37Z"/>
    </g>
    <path d="M0 57Q40 66 74 60T160 68Q210 42 235 65Q247 59 256 67Q278 64 325 55L390 40V90H0Z" fill="var(--ridge)" opacity=".62"/>
    <path d="M0 67q52-12 110 8 60 7 102-9 13-4 32 5l67 8 79-6v22H0Z" fill="var(--cape)" opacity=".52"/>
    <path d="M0 79h390v85H0Z" fill="url(#water)"/>
    <path d="M0 0h390v79H0Z" fill="url(#mist)"/>
    <g fill="none" stroke="var(--surf)" stroke-linecap="round" stroke-width="1.4">
      <path d="M0 90h87m18 0h83m-53 14h39m-117-5h50m-86 9h42m10 6h14m22-31h29m40 4h64m-12 17h90m26 8h35m-251 5h67"/>
    </g>
    <path fill="var(--light)" opacity=".75" d="M246 81h51l-16 3h-31l-11 5h38l-31 3h-11l46 4h-31l-10 4h34l-24-3h14l10-9h-20Z"/>
    <path d="m390 50-13 5-18 2-34 21-14 3-18 5 97 1Z" fill="var(--teal-cliff)"/>
    ${[[369,75,1.5],[380,70,1.8],[355,69,1.2],[362,71,1.5],[343,71,1.05],[350,69,1.5],[388,65,2.15],[272,83,.6],[280,78,1],[287,77,.76],[294,75,1.15]].map(([x,y,s],i)=>fir(x,y,s,i%2?'teal-cliff':'pine')).join('')}
    <g transform="translate(309 13)">
      <path d="M-11 58-6 21H6l5 37Z" fill="var(--light)"/>
      <path d="M2 21h4l5 37H4Z" fill="var(--shade)"/>
      <path d="M-10 50l1-9H9l1 9ZM-7 30l1-7H6l1 7Z" fill="var(--bricks)"/>
      <path d="M-6 10h12v9H-6Z" fill="var(--wood)"/>
      <path d="M-4 11h8v7h-8Z" fill="var(--sun)"/>
      <path d="M-10 10 0 2l10 8Z" fill="var(--bricks)"/>
      <path d="M0 3V0m-9 21H9m-17 0v-5H8v5m-8 13v3m0 17v4" stroke="var(--wood)" stroke-width="1.6" fill="none"/>
      <path d="M-11 20h22v3h-22Z" fill="var(--wood)"/>
    </g>
    <path d="M322 59h17v14h-17Z" fill="var(--light)"/>
    <path d="m319 60 5-7h13l5 7Z" fill="var(--bricks)"/>
    <path d="M326 63h3v5h-3zm7 0h3v3h-3Z" fill="var(--wood)"/>
    <path d="m254 90 20-12 18-7 27-5 25-3 24 3 22-6v34Z" fill="var(--grass)"/>
    <path d="m249 90 12-5 8-2 18-3 14-7 12 2 15-4 31-4 27 14-6 9-48 2Z" fill="var(--teal-cliff)"/>
    <path d="m267 90 8-5 9 1 6-5 11-1 10-5 20 1 23-6 36 5v18h-77Z" fill="var(--cliff)"/>
    <path d="m305 91 9-7 12-1 6-7 12-1 12-9 34-8v35l-31-4Z" fill="var(--stone)"/>
    <path d="M330 81q-1-10 10-10 2-10 13-6 5-12 17-8 7-12 20-8v37Z" fill="var(--bush)"/>
    <path d="M302 93q10-7 20-4l8-6 27-4 9-8 24-3v29l-26-3Z" fill="var(--pine)"/>
    <path fill="var(--teal-cliff)" opacity=".42" d="M277 95h86l-25 3h-21l31 4-56 1 15-4h-17Zm62 11h51v5Z"/>
    <g transform="translate(204 81)"><path d="M-8 12 2-6v18ZM4 12V1l6 11Z" fill="var(--light)"/><path d="M-10 14h22l-4 3H-7Z" fill="var(--wood)"/></g>
    <path d="M190 101h33m-21 4h15m54-16h49m-23 19h38m-94-10h22m72-3h16" stroke="var(--card)" stroke-width="1.1" opacity=".73"/>
    <path d="M232 17q5-1 8 3 2-5 7-6m-36 8q4-.6 6 2 1-4 5-4m41-13q4-1 6 2 2-3 5-3" fill="none" stroke="var(--wood)" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`;
}
