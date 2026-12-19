import React, { useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Single-line text that automatically activates smooth GPU ping-pong marquee
 * scrolling + touch horizontal scroll whenever the text overflows its container.
 */
export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  className = '',
  style,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const checkOverflow = () => {
      const box = containerRef.current;
      const span = measureRef.current;
      if (!box || !span || box.clientWidth <= 12) {
        setOverflowPx(0);
        return;
      }
      const diff = Math.ceil(span.scrollWidth - box.clientWidth);
      setOverflowPx(diff > 3 ? diff + 4 : 0);
    };

    checkOverflow();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => checkOverflow())
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    return () => ro?.disconnect();
  }, [text]);

  const durationSec = overflowPx > 0 ? Math.max(5.5, Math.min(14, 4.5 + overflowPx / 24)) : 0;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-x-auto no-scrollbar min-w-0 max-w-full ${
        overflowPx > 0 ? 'marquee-mask' : ''
      } ${className}`}
      style={style}
      title={text}
    >
      <span
        ref={measureRef}
        className={overflowPx > 0 ? 'marquee-track' : 'inline-block whitespace-nowrap'}
        style={
          overflowPx > 0
            ? ({
                '--marquee-shift': `-${overflowPx}px`,
                '--marquee-duration': `${durationSec.toFixed(1)}s`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {text}
      </span>
    </div>
  );
};
