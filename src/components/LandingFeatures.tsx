import { useRef, useState, type KeyboardEvent } from 'react';
import marketplace from '../../assets/marketing-artwork/landing-feature-marketplace.webp';
import rooms from '../../assets/marketing-artwork/landing-feature-rooms.jpeg';
import management from '../../assets/marketing-artwork/landing-feature-management.jpeg';
import { useMotionActivity } from '../hooks/useMotionActivity';
import LandingTypewriter from './LandingTypewriter';
import '../landingFeatures.css';

const features = [
  {
    id: 'marketplace',
    title: 'Student market place',
    preview: 'Market',
    description: 'Showcase your goods and services to the world and other students.',
    image: marketplace,
    alt: 'Everyday goods, shoes and accessories arranged for the student marketplace.',
    width: 1320,
    height: 880,
  },
  {
    id: 'rooms',
    title: 'Rooms & repairs',
    preview: 'Rooms & repairs',
    description: 'Activate your room, report maintenance and track repairs.',
    image: rooms,
    alt: 'A plumber with a wrench repairing the pipes beneath a kitchen sink.',
    width: 735,
    height: 490,
  },
  {
    id: 'management',
    title: 'Hostel management',
    preview: 'Hostel tools',
    description: 'Powerful dashboard to seamlessly manage your hostel.',
    image: management,
    alt: 'A manager working at his laptop over a cup of coffee.',
    width: 736,
    height: 771,
  },
];

export default function LandingFeatures() {
  const [selected, setSelected] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useMotionActivity(stage);

  function handleArrow(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const next = (selected + offset + features.length) % features.length;
    setSelected(next);
    buttons.current[next]?.focus({ preventScroll: true });
  }

  return (
    <section id="features-section" className="landing-features" aria-labelledby="landing-features-title" aria-roledescription="carousel">
      <h2 id="landing-features-title" tabIndex={-1}><LandingTypewriter text="Explore PineVela" /></h2>
      <div className="landing-feature-stage" ref={stage}>
        <div className="landing-feature-heartbeat" aria-hidden="true">
          <div className="landing-feature-heartbeat-track">
            {Array.from({ length: 9 }, (_, beat) => <span key={beat} />)}
          </div>
        </div>
        {features.map(({ id, title, preview, description, image, alt, width, height }, index) => {
          const active = index === selected;
          const position = active ? 'active' : index === (selected + 1) % features.length ? 'next' : 'previous';
          const detailsId = `landing-feature-${id}-details`;
          return (
            <article key={id} className="landing-feature-card" data-feature={id} data-position={position}>
              <div className="landing-feature-artwork" aria-hidden={!active}>
                <img src={image} width={width} height={height} loading="lazy" decoding="async" alt={alt} />
              </div>
              <div className="landing-feature-details" id={detailsId} aria-hidden={!active}>
                <h3>{title}</h3>
                <p id={`${detailsId}-copy`}>{description}</p>
              </div>
              <button type="button" className="landing-feature-select"
                ref={button => { buttons.current[index] = button; }}
                aria-label={title} aria-pressed={active} aria-controls={detailsId}
                aria-describedby={active ? `${detailsId}-copy` : undefined}
                onClick={() => setSelected(index)} onKeyDown={handleArrow}>
                <span className="landing-feature-preview" aria-hidden="true">
                  <span>{preview}</span>
                </span>
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
