import { ImageResponse } from 'next/og';

export const size = {
  width: 96,
  height: 96,
};

export const contentType = 'image/svg+xml';

export default function Icon() {
  return new ImageResponse(
    (
      <svg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96' fill='none'>
        <rect
          x='8'
          y='8'
          width='80'
          height='80'
          rx='20'
          fill='url(#g)'
          stroke='rgba(255,255,255,0.18)'
        />
        <path
          d='M24 62 L42 40 L54 52 L72 30'
          stroke='#22c55e'
          strokeWidth='6'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        <defs>
          <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
            <stop offset='0' stopColor='#0b0c0c' />
            <stop offset='1' stopColor='#1a1c1a' />
          </linearGradient>
        </defs>
      </svg>
    ),
    size,
  );
}
