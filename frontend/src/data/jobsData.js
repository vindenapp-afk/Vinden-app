// Mock/static data for the Jobs section. No network calls.

export const JOB_TABS = ['Discover', 'Saved', 'Applied']

export const JOB_TYPE_OPTIONS = ['Full Time', 'Contract', 'Internship', 'Co-Founder', 'Freelancer']
export const WORK_PREFERENCE_OPTIONS = ['On Site', 'Hybrid', 'Remote']
export const SKILL_OPTIONS = [
  'UI/UX Design',
  'Interaction Design',
  'Visual Communication',
  'Prototyping',
  'Information Architecture',
  'User Research',
  'Graphic Design',
  'Figma',
]
export const MARKET_OPTIONS = [
  'E-commerce Platforms',
  'FinTech Solutions',
  'Health & Wellness',
  'SaaS Platforms',
  'EdTech Platforms',
  'Consumer Goods',
]
export const EXPERIENCE_OPTIONS = ['Fresher', '1-2 Yrs', '3-5 Yrs', '6-10 Yrs', '10+ Yrs']
export const COMPANY_SIZE_OPTIONS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000-5000', '5000+']
export const INVESTMENT_STAGE_OPTIONS = ['Seed Stage', 'Series A', 'Series B', 'Growth', 'IPO', 'Acquired']

export const JOBS = [
  {
    id: 'lumina-senior-frontend-engineer',
    company: {
      id: 'lumina-ai',
      name: 'Lumina AI',
      tagline: 'AI-powered Sales Automation',
      sizeLabel: '51-200 Employees',
      logo: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
      tags: ['AI', 'SaaS', 'Series A'],
    },
    title: 'Senior Frontend Engineer',
    location: 'Global',
    workMode: 'Remote',
    salary: '60LPA - 75LPA',
    visaSponsorship: 'Not Available',
    statusLabel: 'RECRUITER RECENTLY ACTIVE',
    statusColor: 'green',
    postedLabel: 'POSTED 1 WEEK AGO',
    skills: ['Graphic Design', 'User Experience Design', 'User Research', 'Visual Design', 'UI/UX Design', 'Figma'],
    hiringContact: { name: 'Ananya Mehta', role: 'HR @ Lumina AI', avatarColor: '#D21673' },
    aboutSections: [
      {
        heading: 'About Lumina AI and you!',
        body: "As a Senior Frontend Engineer at Lumina AI, you will be an integral part of our dynamic team of leaders in tech from Udaan, KreditBee, Amazon, Uber and Microsoft, contributing to the development and optimization of our innovative platform. Your role will involve working on a variety of exciting and impactful projects, including:",
      },
      {
        heading: 'Lumina AI Sales Copilot',
        body: "With over 30k users since POC launch, we have validated the market, and now we are building the next generation of AI Sales Copilot. From scratch and you'll get a chance to work on the cutting edge techologies.",
        link: 'https://link.lumina.ai/try-copilot',
      },
      {
        heading: 'Multichannel Development',
        body: "Lumina AI will not just be an app, but an ecosystem, present everywhere, be it Instagram DM, WhatsApp bot and obscure a web/native app!",
      },
      {
        heading: 'Knowledge embedded by Sales Experts from SF and NY!',
        body: "We are training our AI Sales Copilot with the help of Sales experts from PE Firms and exisitve top sales orgs! Think how exciting it is going to be to see Lumina AI in action! And you get to be a part of that!",
      },
    ],
    responsibilities: [
      'Collaborate with the product team to design the UX of the Lumina AI app.',
      'Build high-performance, accessible interfaces in React for the entire ecosystem.',
      'Conduct user research and usability testing to gather feedback and iterate on designs.',
      'Work closely with founders and head of design.',
      'Assist in creating and maintaining design documentation and style guides.',
      'Contribute to brainstorming sessions and design reviews.',
    ],
    requirements: [
      'Recently completed a degree in Computer Science, Human-Computer Interaction, or a related field.',
      '3-5 years of experience in Product Engineering.',
      'Strong portfolio showcasing UI/UX design skills and process.',
      'Proficiency in design tools such as Figma, ProtoPie (optional).',
      'Good knowledge of visual design.',
      'Ability to translate thoughts to beautiful designs.',
      'Excellent communication and collaboration skills.',
      'Ability to work independently and take initiative in a fast-paced startup environment.',
    ],
    requirementsNote: 'We believe form follows function but good looking products create proper impact.',
    whatWeOffer: [
      'Mentorship from an experienced engineering team with a wealth of industry knowledge.',
      'Hands-on experience in building a cutting-edge app in the fashion tech industry.',
      'Exposure to the latest trends and technologies in AI x Fashion.',
    ],
  },
  {
    id: 'growthhive-growth-marketing-manager',
    company: {
      id: 'growthhive',
      name: 'GrowthHive',
      tagline: 'Growth Marketing Platform for Startups',
      sizeLabel: '11-50 Employees',
      logo: 'linear-gradient(135deg,#F59E0B,#F97316)',
      tags: ['B2B', 'Early Stage', 'YC Backed'],
    },
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'Remote',
    salary: '30LPA - 45LPA',
    visaSponsorship: 'Not Available',
    statusLabel: 'HIRING URGENTLY',
    statusColor: 'green',
    postedLabel: 'POSTED 3 DAYS AGO',
    skills: ['Growth Marketing', 'Content Strategy', 'SEO', 'Performance Marketing'],
    hiringContact: { name: 'Marcus Oduya', role: 'Founder @ GrowthHive', avatarColor: '#996206' },
    aboutSections: [
      {
        heading: 'About GrowthHive and you!',
        body: 'GrowthHive helps early-stage startups find product-market fit through data-driven growth marketing. As Growth Marketing Manager you will own acquisition end to end — channel strategy, experimentation, and reporting.',
      },
    ],
    responsibilities: [
      'Own the growth marketing roadmap across paid and organic channels.',
      'Run weekly experimentation cycles and report on results.',
      'Partner with design and product on landing pages and funnels.',
      'Manage a growing budget across performance channels.',
    ],
    requirements: [
      '3+ years in growth or performance marketing, ideally at a startup.',
      'Comfortable with SQL and analytics tooling.',
      'Strong written communication for positioning and copy.',
    ],
    requirementsNote: 'We move fast and iterate in public — comfort with ambiguity matters more than a polished resume.',
    whatWeOffer: ['Equity in an early-stage, YC-backed company.', 'Full autonomy over the growth budget.', 'A tight, fast-moving founding team.'],
  },
  {
    id: 'instabase-backend-engineer-payments',
    company: {
      id: 'instabase',
      name: 'Instabase',
      tagline: 'Instabase is a horizontal application platform',
      sizeLabel: '201-500 Employees',
      logo: 'linear-gradient(135deg,#EF4444,#F59E0B)',
      tags: ['Fintech', 'Series B', 'Top Investors'],
    },
    title: 'Backend Engineer, Payments',
    location: 'Bengaluru',
    workMode: 'Hybrid',
    salary: '50LPA - 65LPA',
    visaSponsorship: 'Not Available',
    statusLabel: 'CANDIDATE SCREENING HAS STARTED',
    statusColor: 'amber',
    postedLabel: 'POSTED 5 DAYS AGO',
    skills: ['Java', 'Distributed Systems', 'Payments', 'PostgreSQL'],
    hiringContact: { name: 'Priya Sharma', role: 'Eng Manager @ Instabase', avatarColor: '#D21673' },
    aboutSections: [
      {
        heading: 'About the Payments team',
        body: "You'll be building the ledger and reconciliation systems that move money reliably at scale, working closely with compliance and risk.",
      },
    ],
    responsibilities: [
      'Design and build high-throughput payment processing services.',
      'Own reconciliation and ledger correctness.',
      'Partner with compliance on audit-ready systems.',
    ],
    requirements: ['4+ years backend experience, ideally in fintech.', 'Experience with distributed transactions.', 'Strong SQL fundamentals.'],
    requirementsNote: 'Correctness and auditability come before cleverness on this team.',
    whatWeOffer: ['Competitive comp with meaningful equity.', 'Hybrid schedule, 3 days in the Bengaluru office.', 'A team that has shipped payments at scale before.'],
  },
  {
    id: 'fictiv-product-designer',
    company: {
      id: 'fictiv',
      name: 'Fictiv',
      tagline: 'A leading tech company building the future',
      sizeLabel: '51-200 Employees',
      logo: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
      tags: ['B2B', 'Scale Stage', 'Top Investors'],
    },
    title: 'Product Designer',
    location: 'India',
    workMode: 'Remote',
    salary: '40LPA - 55LPA',
    visaSponsorship: 'Not Available',
    statusLabel: 'RECRUITER RECENTLY ACTIVE',
    statusColor: 'green',
    postedLabel: 'POSTED 2 WEEKS AGO',
    skills: ['UI/UX Design', 'Prototyping', 'Design Systems'],
    hiringContact: { name: 'Rajeev Kumar', role: 'Design Lead @ Fictiv', avatarColor: '#0A75A6' },
    aboutSections: [
      {
        heading: 'About the role',
        body: 'Fictiv is looking for a Product Designer to own end-to-end flows across our manufacturing marketplace, from quoting to order tracking.',
      },
    ],
    responsibilities: ['Design end-to-end flows for the manufacturing marketplace.', 'Maintain and extend the design system.', 'Run usability sessions with manufacturing partners.'],
    requirements: ['3+ years of product design experience.', 'A portfolio with shipped, complex B2B flows.', 'Comfort designing for both web and native.'],
    requirementsNote: 'We care more about how you think through a hard flow than how polished the final pixels are.',
    whatWeOffer: ['Remote-first culture with quarterly offsites.', 'A mature, well-documented design system to build on.', 'Direct access to manufacturing customers.'],
  },
]

export function getJobById(id) {
  return JOBS.find((j) => j.id === id)
}
