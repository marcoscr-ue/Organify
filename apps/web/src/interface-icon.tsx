const paths = {
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c5.5 5.5 5.5 14.5 0 20-5.5-5.5-5.5-14.5 0-20Z",
  cloud:
    "M6.5 19a5 5 0 0 1-.86-9.92 6.5 6.5 0 0 1 12.73 1.32A4.35 4.35 0 0 1 18 19Z",
  tag: "M3 3h8l10 10-8 8L3 11Z M7 7h.1",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  eyeOff:
    "M3 3l18 18M10 5.2a10 10 0 0 1 2-.2c6.5 0 10 7 10 7a18 18 0 0 1-3.2 4.1M6.3 6.8A18 18 0 0 0 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M10 10a3 3 0 0 0 4 4",
  grip: "M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2",
  move: "M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-6h-4v6H4a1 1 0 0 1-1-1V10Z",
  settings:
    "m9 3-.5 2.1-1.8 1-2.1-.6-2 3.5 1.6 1.5v2l-1.6 1.5 2 3.5 2.1-.6 1.8 1L9 20h6l.5-2.1 1.8-1 2.1.6 2-3.5-1.6-1.5v-2l1.6-1.5-2-3.5-2.1.6-1.8-1L15 3H9Zm6 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  inbox: "M4 4h16l2 10v5H2v-5L4 4Zm-2 10h6l2 3h4l2-3h6",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  snowflake:
    "M12 2v20M9 4l3 3 3-3M9 20l3-3 3 3M3.3 7l17.4 10M3.3 17 20.7 7M3.5 10.5l4.2-1.2-1.1-4M17.4 18.7l-1.1-4 4.2-1.2M3.5 13.5l4.2 1.2-1.1 4M17.4 5.3l-1.1 4 4.2 1.2",
  calendar:
    "M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  terminal: "M4 5h16v14H4zM7 9l3 3-3 3m5 0h5",
  board: "M3 4h8v16H3zM15 4h6v9h-6z",
  search: "m16 16 4 4m-2-9a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  plus: "M12 5v14M5 12h14",
  chevron: "m6 9 6 6 6-6",
  up: "m6 11 6-6 6 6m-6-6v14",
  down: "m6 13 6 6 6-6m-6 6V5",
  reorder: "M8 20V4m-4 4 4-4 4 4M16 4v16m-4-4 4 4 4-4",
  flame:
    "M10 3c1 4-4 5-4 10a6 6 0 0 0 12 0c0-3-2-5-4-7 0 3-1 4-2 4 1-3 0-5-2-7Z",
  check: "m5 12 4 4L19 6",
  edit: "m14 5 5 5M4 20l4-.8L20 7l-3-3L5 16l-1 4Z",
  save: "M5 3h12l4 4v14H3V3h2Zm2 0v6h10V3M7 21v-8h10v8",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7",
  reset: "M3 10a9 9 0 1 1 2 8M3 4v6h6",
  popout: "M13 4h7v7m0-7-9 9m6 0v7H4V7h7",
  expand: "M12 3v18m-4-14 4-4 4 4m-8 10 4 4 4-4",
  collapse: "M12 3v6m0 6v6M8 5l4 4 4-4m-8 14 4-4 4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  brush:
    "m14 6 4 4M9 15 20 4a2.1 2.1 0 0 0-3-3L6 12m3 3c0 4-3 6-7 6 2-2 0-4 2-6a3.5 3.5 0 0 1 5 0Z",
  filter: "M4 7h16M4 17h16M8 4v6m8 4v6",
  bell: "M9 20a3 3 0 0 0 6 0M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6Z",
  sparkles:
    "M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z",
};

export function InterfaceIcon({
  name,
  className = "size-4",
}: {
  name: keyof typeof paths;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
