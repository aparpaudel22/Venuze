import React, { useMemo } from 'react';

export function BarcodeSvg({ value, className = '' }) {
  const bars = useMemo(() => {
    const out = [];
    let x = 4;
    const clean = value || 'VENUZE-TICKET';
    out.push({ x, w: 2 }); x += 4;
    out.push({ x, w: 1 }); x += 3;

    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i);
      const w1 = (code % 3) + 1;
      const g1 = ((code >> 2) % 2) + 1;
      const w2 = ((code >> 3) % 2) + 1;
      const g2 = ((code >> 4) % 2) + 1.5;
      out.push({ x, w: w1 }); x += w1 + g1;
      out.push({ x, w: w2 }); x += w2 + g2;
    }

    out.push({ x, w: 2 }); x += 3.5;
    out.push({ x, w: 2 }); x += 6;
    return { out, totalWidth: x };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${bars.totalWidth} 48`}
      preserveAspectRatio="none"
      className={`block w-full h-11 bg-white rounded-sm ${className}`}
      aria-label={`Barcode for ${value}`}
    >
      {bars.out.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={4} width={bar.w} height={36} fill="#0a0714" />
      ))}
    </svg>
  );
}