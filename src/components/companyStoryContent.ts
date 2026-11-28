export const companySections = [
  { id: 'about-us', title: 'About Us', image: 'about-us.jpg', alt: 'A team bringing their hands together around a table', paragraphs: [
    'PineVela is a hostel management platform and a student marketplace. We help hostel teams run their properties and give students a place to buy and sell goods and services.',
    'If your hostel uses PineVela, activate your assigned room with a key from your hostel manager. You can then see your manager’s updates, report maintenance issues, and track repairs.',
    'Hostel managers can see which rooms are occupied, assign repair requests to staff, and track what’s been fixed.',
    'Have something to sell or a service to offer? Apply to open a PineVela store and list what you offer so students can find it.',
  ] },
  { id: 'our-vision', title: 'Our Vision', image: 'our-vision.jpg', alt: 'Four students standing together on campus', paragraphs: [
    'We want hostel teams across Ghana to manage their properties more easily and give residents a clear way to get help with their rooms.',
    'A student selling textbooks or offering graphic design should be able to reach people beyond their WhatsApp contacts.',
    'Over time, we want students at different schools to be able to buy and sell goods and services across campuses.',
    'We’re starting with hostel management, room activation, and campus trade.',
  ] },
  { id: 'partner-with-us', title: 'Partner with Us', image: 'partner-with-us-enhanced.webp', alt: 'Two professionals shaking hands across a table', paragraphs: [
    'We’d like to work with hostel operators, universities, student associations, and businesses that serve students.',
    'A hostel could try PineVela to manage repairs. A student association could help members put their first items or services up for sale.',
    'Tell us what you’d like to do together and who it would help.',
  ] },
  { id: 'contact-us', title: 'Contact Us', eyebrow: '04 / Keep the conversation going', image: '', alt: '', paragraphs: ['Connect with PineVela through our social channels and reach us directly through the platforms where our community lives.'] },
] as const;

export type CompanySection = typeof companySections[number];

export const companyContactChannels = [
  { name: 'LinkedIn', field: 'linkedinUrl', icon: 'linkedin.jpg' },
  { name: 'WhatsApp', field: 'whatsappNumber', icon: 'whatsapp.jpg' },
  { name: 'Facebook', field: 'facebookUrl', icon: 'facebook.jpg' },
  { name: 'TikTok', field: 'tiktokUrl', icon: 'tiktok.jpg' },
] as const;
