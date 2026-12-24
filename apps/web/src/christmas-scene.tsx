import { memo } from "react";

export const ChristmasScene = memo(function ChristmasScene({
  reduceMotion,
}: {
  reduceMotion: boolean;
}) {
  return (
    <div className="christmas-scene" data-reduce-motion={reduceMotion}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 336 60">
        <defs>
          <linearGradient id="christmas-hills">
            <stop stopColor="#aba9fb" stopOpacity="0" />
            <stop offset=".35" stopColor="#afbef7" />
            <stop offset=".65" stopColor="#afbef7" />
            <stop offset="1" stopColor="#aba9fb" stopOpacity="0" />
          </linearGradient>
          <path
            id="christmas-pine"
            d="M0 0l-7 14h3l-6 10h4l-7 11q13 4 26 0L6 24h4L4 14h3Z"
          />
          <path
            id="christmas-spark"
            d="M0-5Q.5-.5 4 0Q.5.5 0 5Q-.5.5-4 0Q-.5-.5 0-5"
            fill="#ffb632"
          />
          <g id="christmas-flakes" fill="none" strokeLinecap="round">
            <path d="M21 21h.1M44 38h.1M52 5h.1M76 29h.1M92 49h.1M103 10h.1M134 27h.1M153 14h.1M166 45h.1M185 6h.1M212 36h.1M236 17h.1M260 47h.1M274 23h.1M295 8h.1M310 41h.1" />
          </g>
          <g id="christmas-fall">
            <use href="#christmas-flakes" x="-28" y="-60" />
            <use href="#christmas-flakes" />
            <use href="#christmas-flakes" x="28" y="60" />
          </g>
        </defs>

        {/* Distant hills and a pair of passing gusts */}
        <g fill="#908ce4" opacity=".58">
          <use href="#christmas-pine" transform="translate(78 30) scale(.5)" />
          <use href="#christmas-pine" transform="translate(94 17) scale(.85)" />
          <use
            href="#christmas-pine"
            transform="translate(162 29) scale(.56)"
          />
          <use
            href="#christmas-pine"
            transform="translate(246 14) scale(.95)"
          />
          <use
            href="#christmas-pine"
            transform="translate(263 27) scale(.58)"
          />
        </g>
        <path
          d="M0 49Q57 35 116 44T230 42Q281 35 336 49Q174 61 0 49"
          fill="url(#christmas-hills)"
        />
        <path d="M36 50Q89 40 158 48T295 45Q208 66 36 50" fill="#e1edff" />
        <ellipse cx="169" cy="54" rx="74" ry="4" fill="url(#christmas-hills)" />
        <use
          className="snow"
          href="#christmas-fall"
          stroke="#969be7"
          strokeWidth="2.5"
        />
        <g
          fill="none"
          stroke="#99a9ea"
          strokeWidth="1.5"
          strokeDasharray="100"
          strokeLinecap="round"
        >
          <path
            className="gust"
            pathLength="100"
            d="M8 28Q33 34 58 22C79 12 60 6 59 16S84 25 103 20"
          />
          <path
            className="gust second"
            pathLength="100"
            d="M229 32Q258 33 279 17C294 5 302 22 286 22S284 10 324 17"
          />
        </g>
        <use href="#christmas-spark" x="71" y="10" />
        <use href="#christmas-spark" x="171" y="23" />
        <use href="#christmas-spark" x="268" y="12" />

        {/* Evergreen, lights and presents */}
        <path d="M136 42v11" stroke="#905340" strokeWidth="6" />
        <path d="M136 22l-21 25q20 6 42 0Z" fill="#126154" />
        <path d="M136 15l-17 21q17 6 34 0Z" fill="#168467" />
        <path d="M136 8l-12 17q12 4 24 0Z" fill="#28a777" />
        <path
          d="M128 21q7 4 14-4M124 32q12 5 22-4M122 39q14 10 30 3"
          fill="none"
          stroke="#ffdc72"
          strokeWidth="1.6"
        />
        <path
          d="M136 1l2.2 4.5 5 .6-3.6 3.5.8 5-4.4-2.4-4.4 2.4.8-5-3.6-3.5 5-.6Z"
          fill="#ffbc27"
        />
        <circle
          className="star"
          cx="136"
          cy="8"
          r="8"
          opacity=".4"
          fill="#ffe576"
        />
        <path
          d="M129 25h.1M140 31h.1M130 42h.1M147 40h.1"
          stroke="#ff535f"
          strokeWidth="4.3"
          strokeLinecap="round"
        />
        <rect x="106" y="44" width="13" height="11" rx="1.5" fill="#ed3c5a" />
        <path
          d="M112 55V44q-7-5-5-1l5 2q6-7 5-2l-5 2M105 47h15"
          stroke="#ffce59"
          strokeWidth="2"
          fill="none"
        />
        <rect x="117" y="48" width="10" height="8" rx="1" fill="#7857d9" />
        <path d="M122 48v8m-5-5h10" stroke="#fff1bc" strokeWidth="1.6" />

        {/* Snowman */}
        <path
          d="M186 43l-13-10m4 3v-6m33 12 14-8m-5 3 2-7"
          stroke="#8e5944"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <g fill="#fff" stroke="#a3b6ed" strokeWidth="1.3">
          <ellipse cx="198" cy="43" rx="15" ry="13" />
          <circle cx="197" cy="24" r="11" />
        </g>
        <path
          d="M202 33Q212 25 219 30L218 36Q209 32 204 38"
          className="scarf"
          fill="#d8264b"
        />
        <path
          d="M188 32Q197 36 206 32M202 35l4 9"
          stroke="#f44859"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
        <g fill="#302b53">
          <circle cx="192" cy="22" r="1.25" />
          <circle cx="200" cy="22" r="1.25" />
          <circle cx="196" cy="41" r="1.6" />
          <circle cx="196" cy="48" r="1.6" />
          <g transform="rotate(8 197 16)">
            <rect x="189" y="3" width="17" height="14" rx="2" />
            <path d="M189 12h17" stroke="#fa4b5c" strokeWidth="3" />
            <rect x="184" y="14" width="27" height="4" rx="2" />
          </g>
        </g>
        <path d="M196 23l-9 3 9 1q2-2 0-4" fill="#ff942f" />
        <circle cx="203" cy="26" r="2" fill="#ffbdba" />
        <path
          d="M194 29q3 2 6-1"
          stroke="#302b53"
          strokeLinecap="round"
          fill="none"
        />
        <use
          className="snow near"
          href="#christmas-fall"
          stroke="#b2d8ff"
          strokeWidth="3.3"
          opacity=".85"
        />
      </svg>
    </div>
  );
});
