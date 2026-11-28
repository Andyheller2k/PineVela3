import React from 'react';
import { MARKET_DEFAULT_LOGO } from '../../marketBranding';

interface PineLogoProps {
  className?: string;
  size?: number;
  hideText?: boolean;
  renderLabel?: (label: string) => React.ReactNode;
  variant?: 'light' | 'dark';
}

export function PineWordmark({ className = '', surface, renderLabel }: {
  className?: string; surface?: 'inverse'; renderLabel?: (label: 'Pine' | 'Vela') => React.ReactNode;
}) {
  return <span className={`pinevela-wordmark ${className}`} data-brand-surface={surface}>
    <span className="pine-label">{renderLabel ? renderLabel('Pine') : 'Pine'}</span>
    <span className="vela-label">{renderLabel ? renderLabel('Vela') : 'Vela'}</span>
  </span>;
}

export default function PineLogo({ className = '', size = 32, hideText = false, renderLabel }: PineLogoProps) {
  return (
    <div role="img" aria-label="PineVela" className={`pinevela-brand flex items-center gap-2.5 font-sans ${className}`}>
      <img
        src={MARKET_DEFAULT_LOGO}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className="pinevela-brand-mark shrink-0"
      />
      {!hideText && <PineWordmark className="text-xl" renderLabel={renderLabel} />}
    </div>
  );
}
