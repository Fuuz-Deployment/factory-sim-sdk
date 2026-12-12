import React from 'react';

/* The Fuuz mark, as the web client draws it in its app bar (ink #201D2E on the amber bar). */
export function FuuzLogo({ height = 32 }) {
  return (
    <svg className="fuuz-logo" height={height} width={height * 136.88 / 105.84} viewBox="0 0 136.88 105.84" role="img" aria-label="Fuuz">
      <g fill="currentColor" transform="translate(-59.56 -75.08)">
        <polygon points="187.36,132.87 143.75,89.27 96.61,136.42 75.99,115.8 116.7,75.08 170.81,75.08 196.44,100.7 196.44,123.79" />
        <polygon points="85.19,180.92 59.56,155.3 59.56,132.22 68.65,123.13 112.25,166.73 159.39,119.58 180.01,140.2 139.3,180.92" />
        <path d="m136 141.1h-16c-2.82 0-5.1-2.28-5.1-5.1v-16c0-2.82 2.28-5.1 5.1-5.1h16c2.82 0 5.1 2.28 5.1 5.1v16c0 2.82-2.28 5.1-5.1 5.1z" />
      </g>
    </svg>
  );
}
