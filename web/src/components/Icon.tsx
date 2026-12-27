/** Line icons on a 24-unit grid. */
const PATHS = {
  home: "M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z",
  live: "M6 6.5h5a4 4 0 0 1 4 4v3a4 4 0 0 0 4 4M6 6.5v11h6M6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM19 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  usage: "M4 20h16M7 20v-7M12 20V5M17 20v-10",
  history: "M12 7v5l3.5 2M4.5 9A8 8 0 1 1 4 12M4 5v4.5h4.5",
  improve: "M4 12.5l5 5L20 6.5",
  toolbox: "M4 9h16v11H4zM9 9V5h6v4M4 14h16",
  learn: "M4 5.5C7 4.5 10 5 12 7c2-2 5-2.500 8-1.500V18c-3-1-6-.5-8 1.500-2-2-5-2.500-8-1.500zM12 7v12.500",
  settings: "M5 7h8M17 7h2M5 17h2M11 17h8M15 4.500v5M9 14.500v5",
  search: "M10.500 4.500a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  expand: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5",
  tab: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  close: "M6 6l12 12M18 6L6 18",
  user: "M12 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM5 20c.5-4 3-6 7-6s6.500 2 7 6",
  agent: "M5 9h14v10H5zM12 9V5M9.500 13v2M14.500 13v2M2.500 13v3M21.500 13v3",
  model: "M12 3.500l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500-6.500-2 6.500-2z",
  tool: "M5 7l5 5-5 5M12 18h7",
  plug: "M9 3.500V8M15 3.500V8M6.500 8h11v3a5.500 5.500 0 0 1-11 0zM12 16.500v4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  plus: "M12 6v12M6 12h12",
  minus: "M6 12h12",
  down: "M6 9l6 6 6-6",
  panel: "M4 5h16v14H4zM14.500 5v14",
  bulb: "M9.500 18h5M10 21h4M12 3.500a6 6 0 0 0-3.500 10.900V16h7v-1.600A6 6 0 0 0 12 3.500z",
  folder: "M3.500 6h6l2 2.500h9V19h-17z",
  file: "M6 3.500h8l4.500 4.500v12.500H6zM14 3.500V8h4.500",
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
