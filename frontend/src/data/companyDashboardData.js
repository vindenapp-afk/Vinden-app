// Mock/static data for the Company employer-side surface: Job Dashboard
// (Job Panel / Job View / Applicants / Applicant Detail / Interviews) and
// the New Job + Create a Company forms. No network calls — everything
// here is local session state, scoped to the one company (Netskope) that
// Settings > Company already treats as "your own" affiliated company.

export const JOB_STATUS_TABS = ['All Jobs', 'Active', 'In Draft', 'Closed']
export const POSTED_TIME_FILTERS = ['7 Days', '30 Days', '90 Days', 'All Time']

// Figma reuses the same five applicant names across every employer screen
// (Job View's applicant preview, the full Applicants list, and — already
// reused earlier this project as the Privacy settings' blocked-accounts
// mock — the same cast). Kept here as the canonical shape so every
// employer screen references one list.
export const APPLICANTS = [
  {
    id: 'arjun-verma',
    name: 'Arjun Verma',
    role: 'Founder at Terra Solutions',
    avatarColor: '#0A75A6',
    matchPercent: 94,
    scoreBreakdown: [
      { label: 'Skill Match', percent: 90 },
      { label: 'Portfolio Relevance', percent: 85 },
      { label: 'Experience Level', percent: 75 },
      { label: 'Profile Completeness', percent: 95 },
    ],
    skills: ['Growth', 'SEO', 'Analytics', 'Content Marketing', 'Paid Ads', 'Copywriting'],
    portfolio: [
      { title: 'Redesigning the College Website', type: 'UX Case Study', date: 'Jan 2024' },
      { title: 'Growth Loop Teardown: Duolingo', type: 'Case Study', date: 'Nov 2023' },
    ],
    experience: [{ role: 'Founder', company: 'Terra Solutions', duration: 'Jan 2023 - Present' }],
    education: [{ school: 'Global Business School', degree: 'Bachelor of Product Innovation' }],
    bio: "Passionate product designer with a knack for creating user-centric solutions. With over 5 years of experience in the tech industry, I specialize in crafting intuitive interfaces that enhance user experience.",
  },
  {
    id: 'priya-sharma',
    name: 'Priya Sharma',
    role: 'Freelance Web Developer',
    avatarColor: '#D21673',
    matchPercent: 88,
    scoreBreakdown: [
      { label: 'Skill Match', percent: 85 },
      { label: 'Portfolio Relevance', percent: 80 },
      { label: 'Experience Level', percent: 70 },
      { label: 'Profile Completeness', percent: 90 },
    ],
    skills: ['Frontend Development', 'React', 'UI/UX Design', 'Figma'],
    portfolio: [{ title: 'Freelance Portfolio Site Revamp', type: 'Web Project', date: 'Aug 2024' }],
    experience: [{ role: 'Freelance Web Developer', company: 'Self-employed', duration: '2022 - Present' }],
    education: [{ school: 'Tech Innovators Institute', degree: 'Diploma · Computer Science Engineering' }],
    bio: 'Driven web developer with a broad set of front-end skills, focused on building fast, accessible interfaces for small businesses and startups.',
  },
  {
    id: 'kiran-kumar',
    name: 'Kiran Kumar',
    role: 'Student at Crestwood High',
    avatarColor: '#996206',
    matchPercent: 72,
    scoreBreakdown: [
      { label: 'Skill Match', percent: 65 },
      { label: 'Portfolio Relevance', percent: 60 },
      { label: 'Experience Level', percent: 40 },
      { label: 'Profile Completeness', percent: 80 },
    ],
    skills: ['Public Speaking', 'Leadership', 'Community Building'],
    portfolio: [],
    experience: [],
    education: [{ school: 'Crestwood High', degree: 'High School Diploma (in progress)' }],
    bio: "Early-career student exploring growth and marketing roles, active in campus clubs and community organizing.",
  },
  {
    id: 'rohan-singh',
    name: 'Rohan Singh',
    role: 'Student at NYU',
    avatarColor: '#167F3D',
    matchPercent: 81,
    scoreBreakdown: [
      { label: 'Skill Match', percent: 78 },
      { label: 'Portfolio Relevance', percent: 82 },
      { label: 'Experience Level', percent: 55 },
      { label: 'Profile Completeness', percent: 88 },
    ],
    skills: ['Data Analysis', 'Growth Marketing', 'No-code Tools'],
    portfolio: [{ title: 'Campus Growth Experiment Log', type: 'Case Study', date: 'Mar 2024' }],
    experience: [{ role: 'Growth Intern', company: 'Campus Ventures', duration: 'Jun 2023 - Aug 2023' }],
    education: [{ school: 'New York University', degree: "Bachelor's · Marketing" }],
    bio: 'NYU student with a summer internship in growth marketing, comfortable running experiments end to end.',
  },
  {
    id: 'diya-patel',
    name: 'Diya Patel',
    role: 'Content Creator',
    avatarColor: '#7D49F5',
    matchPercent: 76,
    scoreBreakdown: [
      { label: 'Skill Match', percent: 70 },
      { label: 'Portfolio Relevance', percent: 88 },
      { label: 'Experience Level', percent: 60 },
      { label: 'Profile Completeness', percent: 85 },
    ],
    skills: ['Copywriting', 'Brand Design', 'Motion Design'],
    portfolio: [{ title: 'Brand Refresh: Local Coffee Co.', type: 'Case Study', date: 'May 2024' }],
    experience: [{ role: 'Content Creator', company: 'Self-employed', duration: '2021 - Present' }],
    education: [{ school: 'Creative Arts Academy', degree: "Bachelor's · Communication Design" }],
    bio: 'Independent content creator and copywriter who has grown three brand social accounts from scratch.',
  },
]

// The employer's posted jobs, shaped closely on Job Panel's own cards.
// Seeded from Netskope (the one company Settings > Company already links
// to as "your own"), reusing the Growth Marketing Manager role Figma's
// own Job Panel mock repeats across cards.
export const INITIAL_POSTED_JOBS = [
  {
    id: 'netskope-growth-marketing-manager-1',
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'Remote',
    salary: '30LPA - 45LPA',
    status: 'active',
    statusLabel: 'HIRING URGENTLY',
    postedLabel: 'POSTED 3 DAYS AGO',
    applicantIds: ['arjun-verma', 'priya-sharma', 'kiran-kumar', 'rohan-singh', 'diya-patel'],
    shortlistedIds: ['priya-sharma'],
    rejectedIds: [],
    interviewIds: [],
  },
  {
    id: 'netskope-growth-marketing-manager-2',
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'Hybrid',
    salary: '30LPA - 45LPA',
    status: 'active',
    statusLabel: 'HIRING URGENTLY',
    postedLabel: 'POSTED 3 DAYS AGO',
    applicantIds: ['arjun-verma', 'rohan-singh'],
    shortlistedIds: [],
    rejectedIds: [],
    interviewIds: [],
  },
  {
    id: 'netskope-growth-marketing-manager-draft',
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'Remote',
    salary: '30LPA - 45LPA',
    status: 'draft',
    statusLabel: 'IN DRAFT',
    postedLabel: 'LAST EDITED 3 DAYS AGO',
    applicantIds: [],
    shortlistedIds: [],
    rejectedIds: [],
    interviewIds: [],
  },
  {
    id: 'netskope-growth-marketing-manager-paused',
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'Remote',
    salary: '30LPA - 45LPA',
    status: 'draft',
    statusLabel: 'HIRING PAUSED TEMPORARILY',
    postedLabel: 'LAST EDITED 1 WEEK AGO',
    applicantIds: ['kiran-kumar'],
    shortlistedIds: [],
    rejectedIds: [],
    interviewIds: [],
  },
  {
    id: 'netskope-growth-marketing-manager-closed',
    title: 'Growth Marketing Manager',
    location: 'India',
    workMode: 'On-Site',
    salary: '30LPA - 45LPA',
    status: 'closed',
    statusLabel: 'CANDIDATE SCREENING HAS STARTED',
    postedLabel: 'POSTED 1 MONTH AGO',
    applicantIds: ['diya-patel'],
    shortlistedIds: ['diya-patel'],
    rejectedIds: [],
    interviewIds: [],
  },
]

export const INITIAL_INTERVIEWS = [
  { id: 'iv1', candidateId: 'arjun-verma', jobId: 'netskope-growth-marketing-manager-1', date: 'Mar 2024', time: '12:30 AM', status: 'upcoming' },
  { id: 'iv2', candidateId: 'priya-sharma', jobId: 'netskope-growth-marketing-manager-1', date: 'Mar 2024', time: '2:00 PM', status: 'upcoming' },
  { id: 'iv3', candidateId: 'diya-patel', jobId: 'netskope-growth-marketing-manager-closed', date: 'Feb 2024', time: '11:00 AM', status: 'completed' },
]

// New Job form options
export const VISA_SPONSORSHIP_OPTIONS = ['Available', 'Not Available']
export const LOCATION_OPTIONS = ['Bengaluru', 'Remote', 'Mumbai', 'Delhi', 'Hyderabad']

// Create a Company form options
export const INDUSTRY_OPTIONS = ['SaaS', 'Fintech', 'E-commerce', 'Healthtech', 'EdTech', 'AI/ML', 'Consumer', 'Deep Tech']
export const COMPANY_TYPE_OPTIONS = ['Startup', 'Enterprise', 'Non-Profit', 'Agency']
export const BENEFIT_OPTIONS = [
  'Health Insurance', 'Flexible Hours', 'Remote Work', 'Paid Leave', 'Equity', 'Learning Budget', 'Wellness Stipend', 'Parental Leave',
]

export function getApplicantById(id) {
  return APPLICANTS.find((a) => a.id === id) || null
}
