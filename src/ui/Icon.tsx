/* Line icons on a 24px grid, 1.7px stroke (the Brain's icon weight). Add new ones here, keep them quiet. */
import type { CSSProperties } from 'react';

const P: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  /* close a gap: two arrows meeting at a line */
  'tk-gaps': 'M12 5v14M3.5 12h5.5M6.5 9.5 9 12l-2.5 2.5M20.5 12H15M17.5 9.5 15 12l2.5 2.5',
  render: 'M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17.5zM10 9v6l5-3z',
  stack: 'M12 4 20 8l-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  alignLeft: 'M5 6.5h14M5 10.5h9M5 14.5h14M5 18.5h9',
  alignCenter: 'M5 6.5h14M7.5 10.5h9M5 14.5h14M7.5 18.5h9',
  alignRight: 'M5 6.5h14M10 10.5h9M5 14.5h14M10 18.5h9',
  underline: 'M7.5 5v6a4.5 4.5 0 0 0 9 0V5M6 19.5h12',
  strike: 'M5 12h14M16 7.5c-.6-1.5-2-2.5-4-2.5-2.4 0-4 1.3-4 3.2 0 .7.2 1.3.6 1.8M8 16c.5 1.8 2 3 4.2 3 2.4 0 4-1.3 4-3.2 0-.6-.1-1.2-.5-1.8',
  code: 'M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5',
  listBullet: 'M9 7h10.5M9 12h10.5M9 17h10.5M5 7h.01M5 12h.01M5 17h.01',
  listNumber: 'M10 7h9.5M10 12h9.5M10 17h9.5M4.5 5.5 5.5 5v4M4.5 15h2l-2 3h2',
  divider: 'M4 12h16M8 7.5h8M8 16.5h8',
  /* what a project knows: a notebook */
  context: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H19v13H6.5A1.5 1.5 0 0 0 5 18.5zM5 18.5A1.5 1.5 0 0 0 6.5 20H19M9 8h6M9 11h4',
  minus: 'M5 12h14',
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4.5 4.5',
  home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  projects: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM4 9h16M8 5v4M12 5v4M16 5v4',
  library: 'M5 4.5h3.5v15H5zM10.5 4.5H14v15h-3.5zM16 5.3l3.2-.8 3 14.4-3.2.8z',
  /* three bars: results, numbers */
  chart: 'M6 19v-6M12 19V5M18 19v-9',
  /* one of several: the mark of a chooser */
  selector: 'M8.5 9.5 12 6l3.5 3.5M8.5 14.5 12 18l3.5-3.5',
  chevronDown: 'M6.5 9.5 12 15l5.5-5.5',
  chevronUp: 'M6.5 14.5 12 9l5.5 5.5',
  chevronRight: 'M9.5 6.5 15 12l-5.5 5.5',
  chevronLeft: 'M14.5 6.5 9 12l5.5 5.5',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'M5 12.5 10 17l9-10',
  checkCircle: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.2 12.3l2.6 2.5 5-5.4',
  circle: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5.5v13M16 5.5v13',
  pin: 'M9 4h6l-1 5 3.5 3.5h-11L10 9zM12 12.5V20',
  star: 'M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  heart: 'M12 19.5s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.2c0 5.3-7.5 9.7-7.5 9.7z',
  share: 'M12 4v11M7.5 8.5 12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  draw: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 7l3 3',
  note: 'M5 5.5h14v10H11l-4 3.5v-3.5H5z',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  timeline: 'M4 6h9M4 12h16M4 18h6M15 4v4M17 10v4M12 16v4',
  assets: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  panel: 'M4 5h16v14H4zM14.5 5v14',
  chat: 'M4.5 6.5A1.5 1.5 0 0 1 6 5h12a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 16h-6.2L8 19.5V16H6a1.5 1.5 0 0 1-1.5-1.5zM8.5 9.3h7M8.5 12h4.5',
  mic: 'M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4zM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  external: 'M14 5h5v5M19 5l-8 8M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10',
  sparkle: 'M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4',
  moon: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.8 1l-.3 2h-4l-.3-2a7 7 0 0 1-1.8-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L3 9.3l2-3.4 1.9.7a7 7 0 0 1 1.8-1l.3-2h4l.3 2a7 7 0 0 1 1.8 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3 5.5',
  user: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.500a14.600 14.600 0 0 1-2.700 3.400M6.300 7.600A14.500 14.500 0 0 0 2.500 12S6 18.500 12 18.500a9.300 9.300 0 0 0 3.800-.800M9.900 9.900a3 3 0 0 0 4.200 4.200',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14',
  film: 'M5 4.5h14v15H5zM8 4.5v15M16 4.5v15M5 9h3M5 15h3M16 9h3M16 15h3',
  image: 'M4.5 5h15v14h-15zM4.5 15.5l4-4 4 4 2.5-2.5 4.5 4.5M15 9.5h.01',
  audio: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  wave: 'M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10M21 12h0',
  text: 'M5 6V4.5h14V6M12 4.5v15M9 19.5h6',
  frame: 'M7 3.5v17M17 3.5v17M3.5 7h17M3.5 17h17',
  hand: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11.5V5a1.5 1.5 0 0 1 3 0v6.5M14 11.5V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.6-2.2L4 15.5a1.5 1.5 0 0 1 2.3-2L8 15',
  cursor: 'M5 4l14 6-6 2-2 6z',
  layers: 'M12 4 3.5 8.5 12 13l8.5-4.5zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5',
  zoomIn: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5M10.5 8v5M8 10.5h5',
  zoomOut: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5M8 10.5h5',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  volume: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5',
  loop: 'M17 4l3 3-3 3M4 11V9.5A2.5 2.5 0 0 1 6.5 7H20M7 20l-3-3 3-3M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H4',
  /* the timeline's own marks: a magnet (snap), the cut before and the cut after, an open lock, the guides of a frame */
  magnet: 'M6 4.5v7.5a6 6 0 0 0 12 0V4.5h-4.2V12a1.8 1.8 0 0 1-3.6 0V4.5zM6 8.2h4.2M13.8 8.2H18',
  prevCut: 'M6.5 6v12M18 6.2 9.5 12l8.5 5.8z',
  nextCut: 'M17.5 6v12M6 6.2l8.5 5.8L6 17.8z',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.6-1.6',
  guides: 'M6.5 3.5h11a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5zM5 7.5h14M5 16h14M15.5 7.5V16',
  dup: 'M8.5 8.5h10v10h-10zM5.5 15.5v-10h10',
  scissors: 'M6.5 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.6 8.4 19 18M8.6 15.6 19 6',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13',
  filter: 'M4 6h16M7 12h10M10 18h4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8.5 6.5h11M8.5 12h11M8.5 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4',
  mail: 'M4.5 6.5h15v11h-15zM4.5 7.5l7.5 5.5 7.5-5.5',
  logout: 'M14 5h4.5v14H14M10 8l-4 4 4 4M6 12h10',
  palette: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.9 1.4-1.9-.5-1.2.2-2.6 1.6-2.6H17a3.5 3.5 0 0 0 3.5-3.5c0-5-3.8-9-8.5-9zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  voice: 'M4 12h1.5M7.5 8.5v7M11 5.5v13M14.5 8v8M18 10v4M20 12h.01',
  skill: 'M7 4.5h8l4 4v11H7zM15 4.5v4h4M10 12.5h6M10 15.5h6',
  product: 'M12 3.5 20 8v8l-8 4.5L4 16V8zM4 8l8 4.5L20 8M12 12.5v8',
  character: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  style: 'M14.5 4.5l5 5-8.5 8.5H6v-5zM12 7l5 5M6 18l-2 2.5',
  brand: 'M12 3.5 20.5 12 12 20.5 3.5 12z',
  present: 'M4 5h16v11H4zM12 16v3.5M8 20h8',
  compare: 'M12 4v16M5 7h4v10H5zM15 7h4v10h-4z',
  reply: 'M10 8 5 12.5l5 4.5M5 12.5h9a5 5 0 0 1 5 5V19',
  send: 'M5 12l14-7-5 14-2.5-5.5z',
  terminal: 'M4.5 5h15v14h-15zM8 9.5l2.5 2.5L8 14.5M12.5 15h3.5',
  folder: 'M4 7a1.5 1.5 0 0 1 1.5-1.5H10l2 2.5h6.5A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z',
  phone: 'M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5z',
  landscape: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5z',
  square: 'M5.5 5.5h13v13h-13z',
  inbox: 'M4 13.5 6.5 5h11l2.5 8.5V19H4zM4 13.5h4.5l1 2h5l1-2H20',
  history: 'M4 12a8 8 0 1 0 2.3-5.7M4 4.5v4h4M12 8v4.5l3 1.5',
  flag: 'M5.5 20.5V4.5M5.5 5h11l-2 4 2 4h-11',
  /* the organization: a frame that holds another */
  org: 'M4.5 7.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3zM9.5 9.5h5v5h-5z',
  attach: 'M19 11.5l-7 7a4.5 4.5 0 0 1-6.4-6.4l7.5-7.5a3 3 0 0 1 4.2 4.2l-7.4 7.4a1.5 1.5 0 0 1-2.1-2.1l6.7-6.7',
  bolt: 'M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z',
  key: 'M8.5 12.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM11 13.5 19.5 5M16 8.5l2.5 2.5M14 10.5l2 2',
  wand: 'M5 19l10-10M14 5.5V3.5M18.5 10H20.5M16.8 7.2l1.4-1.4M17.5 12.5l1 1M11.5 6.5l-1-1',
  doc: 'M7 3.5h7.5l3.5 3.5v13.5H7zM14.5 3.5V7H18M10 11.5h5M10 15h5',
  heading: 'M6.5 5.5v13M17.5 5.5v13M6.5 12h11',
  quote: 'M6 6.5v11M10.5 8.5h8M10.5 12h8M10.5 15.5h5',
  bold: 'M7.5 5.5h5.2a3.2 3.2 0 0 1 0 6.5H7.5zM7.5 12h6a3.2 3.2 0 0 1 0 6.5h-6z',
  italic: 'M10.5 5.5h6M7.5 18.5h6M14 5.5l-4 13',
  calendar: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4',
  edit: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 7l3 3',
  expand: 'M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6',
  board: 'M5 5.5h4v13H5zM10 5.5h4v8h-4zM15 5.5h4v10.5h-4z',
  task: 'M5.5 5.5h13v13h-13zM8.8 12.2l2.2 2.3 4.2-4.6',
  widget: 'M5 5h6v6H5zM13 5h6v6h-6zM5 13h14v6H5z',
  grip: 'M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01',
  learn: 'M4 8.5 12 5l8 3.5-8 3.5zM7.5 10.5v4.5c1.2 1.2 2.7 1.8 4.5 1.8s3.3-.6 4.5-1.8v-4.5',
};

export type IconName = keyof typeof P | string;

export function Icon({ name, size, className, style, title }: { name: IconName; size?: number; className?: string; style?: CSSProperties; title?: string }) {
  if (name === 'claude') return <ClaudeGlyph size={size} className={className} style={style} title={title} />;
  const d = P[name as string] ?? P.circle;
  const filled = name === 'play';
  return (
    <svg
      className={`ic${filled ? ' fill' : ''}${className ? ' ' + className : ''}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={size ? { width: size, height: size, ...style } : style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <path d={d} />
    </svg>
  );
}

/* Claude's mark in AIVideo: a soft eight-point asterisk, drawn in --claude. */
export function ClaudeGlyph({ size, className, style, title }: { size?: number; className?: string; style?: CSSProperties; title?: string }) {
  const rays = Array.from({ length: 8 }, (_, i) => i * 22.5 * 2);
  return (
    <svg
      className={`ic fill${className ? ' ' + className : ''}`}
      viewBox="0 0 24 24"
      style={size ? { width: size, height: size, ...style } : style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {rays.map((deg) => (
        <rect key={deg} x="11" y="3" width="2" height="9" rx="1" transform={`rotate(${deg} 12 12)`} fill="currentColor" />
      ))}
    </svg>
  );
}

export function Logo({ height = 18, className }: { height?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 674 127.2" style={{ height, width: (height * 674) / 127.2, color: 'var(--ink)' }} role="img" aria-label="aivideo.com">
      <use href="/logo.svg#logo" />
    </svg>
  );
}
