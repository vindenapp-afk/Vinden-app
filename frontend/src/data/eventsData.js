// Mock/static data for the Events section. No network calls.

export const EVENT_FILTERS = ['All', 'Live', 'Upcoming', 'Past', 'Saved']

export const EVENT_GUIDELINES_INTRO =
  'To ensure a positive experience for everyone, please adhere to the following guidelines: maintain a safe and respectful environment, engage constructively, and foster meaningful interactions.'

export const EVENT_GUIDELINES = [
  'Treat every participant with kindness and consideration.',
  'Avoid posting spam, self-promotional content, or unrelated links.',
  'Ensure conversations remain relevant to the topic at hand.',
  'Provide feedback that is helpful and aimed at improvement.',
  'Refrain from using hate speech or any form of offensive language.',
  'Notify administrators about any content that is inappropriate.',
  'Respect the privacy of others by not sharing their personal information.',
  'Utilize community resources in a thoughtful and responsible manner.',
]

export const EVENTS = [
  {
    id: 'smartest-teammate',
    section: 'hatch',
    poster: 'linear-gradient(135deg,#312E81,#DB2777)',
    posterKicker: "The Designer's Blueprint",
    posterHeadline: 'Become a Graphic Designer in 2026.',
    host: { name: 'Simon Sarkar', role: '', avatarColor: '#996206' },
    posterDateBadge: '8 Nov',
    posterTimeBadge: '7-9 PM',
    title: 'What if Ai was your Smartest Teammate?',
    dateLine: 'Wed, 8 Nov | 7-8 PM',
    fullDateTime: 'Wed, 8 Oct, 6:30 PM - 7:20 PM',
    location: 'Google Meet',
    attendeesLabel: '+1.2K',
    attendance: { going: 24, capacity: 40, seatsLeftLabel: '16 seats left' },
    isAttending: true,
    postedBy: { name: 'Josephina Johnson', community: 'FounderClub' },
    about:
      "Exciting News! We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we work, learn and collaborate together.",
    details: [
      { label: 'Language', value: 'English' },
      { label: 'Duration', value: '60 Mins' },
      { label: 'Format', value: 'Live Q&A' },
      { label: 'Level', value: 'All levels' },
    ],
    guestSpeaker: { name: 'Priya Sharma', role: 'Producer @ Rise Podcast', tag: 'Speaker' },
  },
  {
    id: 'ai-smartest-teammate-2',
    section: 'hatch',
    poster: 'linear-gradient(135deg,#4C1D95,#7C3AED)',
    host: { name: 'Karthik K', role: 'Associate Vice President @ JP Morgan Chase & Co.', avatarColor: '#0A75A6' },
    communityId: 'design-circle',
    posterDateBadge: '16 Aug',
    posterTimeBadge: '7 PM',
    title: 'What if Ai was your Smartest Teammate?',
    dateLine: '16 August | 7 PM',
    fullDateTime: 'Sun, 16 Aug, 7:00 PM - 8:00 PM',
    location: 'Google Meet',
    attendeesLabel: '+1.2K',
    attendance: { going: 32, capacity: 50, seatsLeftLabel: '18 seats left' },
    isAttending: true,
    postedBy: { name: 'Karthik K', community: 'JP Morgan Chase & Co.' },
    about:
      'A candid conversation on where AI genuinely helps knowledge workers today, and where the hype outruns the reality.',
    details: [
      { label: 'Language', value: 'English' },
      { label: 'Duration', value: '60 Mins' },
      { label: 'Format', value: 'Panel' },
      { label: 'Level', value: 'All levels' },
    ],
    guestSpeaker: { name: 'Karthik K', role: 'Associate VP @ JP Morgan Chase & Co.', tag: 'Speaker' },
  },
  {
    id: 'ai-runs-on-data',
    section: 'hatch',
    poster: 'linear-gradient(135deg,#581C87,#DB2777)',
    host: { name: 'Alia Khan', role: 'Data Analyst @ American Express', avatarColor: '#D21673' },
    communityId: 'design-circle',
    posterDateBadge: '5 Sep',
    posterTimeBadge: '7 PM',
    title: 'Ai runs on data. Data Analysts run the Future.',
    dateLine: '5th September | 7 PM',
    fullDateTime: 'Sat, 5 Sep, 7:00 PM - 8:00 PM',
    location: 'Google Meet',
    attendeesLabel: '+860',
    attendance: { going: 19, capacity: 40, seatsLeftLabel: '21 seats left' },
    isAttending: false,
    postedBy: { name: 'Alia Khan', community: 'American Express' },
    about:
      'How data analysts are becoming the connective tissue between raw numbers and AI-driven decisions.',
    details: [
      { label: 'Language', value: 'English' },
      { label: 'Duration', value: '45 Mins' },
      { label: 'Format', value: 'Talk' },
      { label: 'Level', value: 'Intermediate' },
    ],
    guestSpeaker: { name: 'Alia Khan', role: 'Data Analyst @ American Express', tag: 'Speaker' },
  },
  {
    id: 'llms-unlocked',
    section: 'community',
    poster: 'linear-gradient(135deg,#7C3AED,#DB2777)',
    host: { name: 'Sachin Awasthi', role: 'ML Engineer @ Hevo', avatarColor: '#167F3D' },
    communityId: 'tech-builders',
    posterDateBadge: 'Mar 28',
    posterTimeBadge: '7 PM',
    title: 'LLMs Unlocked: Learn and Automate Like a Pro',
    dateLine: 'Sat, 28 Mar | 7 PM',
    fullDateTime: 'Sat, 28 Mar, 7:00 PM - 8:15 PM',
    location: 'Google Meet',
    attendeesLabel: '+640',
    attendance: { going: 21, capacity: 40, seatsLeftLabel: '19 seats left' },
    isAttending: false,
    postedBy: { name: 'Sachin Awasthi', community: 'Tech Builders' },
    about:
      'A hands-on walkthrough of building automations on top of LLMs, from prompt design to production guardrails.',
    details: [
      { label: 'Language', value: 'English' },
      { label: 'Duration', value: '75 Mins' },
      { label: 'Format', value: 'Workshop' },
      { label: 'Level', value: 'Intermediate' },
    ],
    guestSpeaker: { name: 'Sachin Awasthi', role: 'ML Engineer @ Hevo', tag: 'Speaker' },
  },
  {
    id: 'mega-meetup',
    section: 'community',
    poster: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
    host: { name: 'Founders Club', role: 'Community meetup', avatarColor: '#0A75A6' },
    communityId: 'founders-club',
    posterDateBadge: '12 Oct',
    posterTimeBadge: '6 PM',
    title: 'Mega Meetup: Founders x Investors',
    dateLine: 'Sun, 12 Oct | 6 PM',
    fullDateTime: 'Sun, 12 Oct, 6:00 PM - 9:00 PM',
    location: 'Google Meet',
    attendeesLabel: '+2.4K',
    attendance: { going: 38, capacity: 40, seatsLeftLabel: '2 seats left' },
    isAttending: false,
    postedBy: { name: 'Marcus Oduya', community: 'Founders Club' },
    about:
      'Our biggest meetup of the quarter — pitch practice rounds, investor office hours, and open networking.',
    details: [
      { label: 'Language', value: 'English' },
      { label: 'Duration', value: '3 Hrs' },
      { label: 'Format', value: 'Networking' },
      { label: 'Level', value: 'All levels' },
    ],
    guestSpeaker: { name: 'Marcus Oduya', role: 'Organizer @ Founders Club', tag: 'Host' },
  },
]

export const HATCH_EVENTS = EVENTS.filter((e) => e.section === 'hatch')
export const COMMUNITY_EVENTS = EVENTS.filter((e) => e.section === 'community')

export function getEventById(id) {
  return EVENTS.find((e) => e.id === id)
}

// Used by the Events "Filter" sheet to narrow the list down to events tied
// to one or more communities (only a few seed events carry a communityId —
// events posted by a company rather than a community simply won't match).
export function getEventsByCommunityIds(communityIds) {
  if (!communityIds || communityIds.length === 0) return []
  return EVENTS.filter((e) => e.communityId && communityIds.includes(e.communityId))
}
