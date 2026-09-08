// Mock reaction options + per-post comment threads for the post detail /
// comments screens. No network calls — everything lives in memory for the
// session (see App.jsx, which lifts `commentsByPost` state).

export const REACTIONS = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'happy', emoji: '😊', label: 'Happy' },
  { key: 'excited', emoji: '🤩', label: 'Excited' },
  { key: 'funny', emoji: '😂', label: 'Funny' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'shocked', emoji: '😲', label: 'Shocked' },
  { key: 'neutral', emoji: '😐', label: 'Neutral' },
]

export function reactionFor(key) {
  return REACTIONS.find((r) => r.key === key) || REACTIONS[0]
}

export const INITIAL_COMMENTS = {
  p1: [
    { id: 'p1-c1', author: 'Ananya Mehta', avatarColor: '#5558F0', isAuthor: true, text: "Thank you all for the love on this! We've been building CogniFlow for the last 8 months and can't wait for you to try it. 🙏", time: '2h', likes: 80 },
    { id: 'p1-c2', author: 'Randy Rosser', avatarColor: '#0A75A6', text: 'Amazing announcement! Really looking forward to seeing how this reshapes personal finance for early-career folks like me. #TechFuture', time: '1h', likes: 42 },
    { id: 'p1-c3', author: 'Alena George', avatarColor: '#996206', text: "Incredible work — can't wait to see how this improves daily budgeting. Signed up for the waitlist already!", time: '55m', likes: 27 },
    { id: 'p1-c4', author: 'Desirae Curtis', avatarColor: '#D21673', text: "Fantastic update! Excited to explore what this means for financial literacy tools going forward.", time: '30m', likes: 15 },
  ],
  p2: [
    { id: 'p2-c1', author: 'Rajeev Kumar', avatarColor: '#0A75A6', isAuthor: true, text: 'Huge thanks to the clinical team in Nashik who piloted this with us for the past 3 months — this is for you. 🩺', time: '5h', likes: 63 },
    { id: 'p2-c2', author: 'Priya Sharma', avatarColor: '#D21673', text: 'This is exactly the kind of tooling rural clinics need. Would love to learn more about the diagnostic accuracy numbers.', time: '4h', likes: 31 },
    { id: 'p2-c3', author: 'Aman Verma', avatarColor: '#167F3D', text: 'Congrats to the whole team — early-stage screening access is such an underrated problem to solve.', time: '2h', likes: 19 },
  ],
  p3: [
    { id: 'p3-c1', author: 'Priya Sharma', avatarColor: '#D21673', isAuthor: true, text: "So proud of what the team shipped here — campaign planning shouldn't take a whole afternoon anymore.", time: '20h', likes: 38 },
    { id: 'p3-c2', author: 'Ananya Mehta', avatarColor: '#5558F0', text: 'This looks great! Curious how it handles multi-channel campaigns.', time: '18h', likes: 12 },
  ],
  p4: [
    { id: 'p4-c1', author: 'Aman Verma', avatarColor: '#167F3D', isAuthor: true, text: 'Built this because I was tired of juggling five spreadsheets to track our own metrics. Hope it helps other solo founders too.', time: '9h', likes: 21 },
    { id: 'p4-c2', author: 'Rajeev Kumar', avatarColor: '#0A75A6', text: 'Been waiting for something like this — signing up right now.', time: '7h', likes: 9 },
  ],
  p5: [
    { id: 'p5-c1', author: 'Aman Verma', avatarColor: '#167F3D', isAuthor: true, text: "Day-to-day tracking shouldn't be a chore — that's the whole idea behind this release.", time: '9h', likes: 14 },
  ],
}
