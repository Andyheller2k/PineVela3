import { memo, type CSSProperties } from 'react';

export default memo(function LandingTypewriter({ text, delay = 0, decorative = false }: {
  text: string;
  delay?: number;
  decorative?: boolean;
}) {
  const letters = Array.from(text);
  const step = Math.min(46, 1350 / Math.max(1, letters.length));

  return (
    <span className="landing-typewriter">
      {!decorative && <span className="sr-only">{text}</span>}
      <span aria-hidden="true">{letters.map((letter, index) => letter === ' ' ? letter : (
        <span key={index} className="landing-typewriter-letter"
          style={{ '--landing-type-delay': `${Math.round(delay + index * step)}ms` } as CSSProperties}>
          {letter}
        </span>
      ))}</span>
    </span>
  );
});
