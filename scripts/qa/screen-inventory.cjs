// Static route and overlay discovery. This records source evidence, not visual QA.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const groups = [
  [/auth|welcome|login|create-account|reset-password|verify-otp|account-verified/, 'Authentication', 'Sign in or establish an account', 'Identity API'],
  [/onboarding/, 'Onboarding', 'Complete initial profile', 'Identity/profile API'],
  [/community/, 'Community', 'Discover or manage a community', 'Community/content API'],
  [/events|host-event/, 'Events', 'Discover, attend, or host events', 'Events API'],
  [/work/, 'Work', 'Publish or inspect evidence of work', 'Work/media API'],
  [/jobs|company/, 'Jobs and company', 'Find work or manage hiring', 'Jobs/company API'],
  [/profile|connections/, 'Profile and network', 'View or edit a profile', 'Profile/connections API'],
  [/settings/, 'Settings', 'Review or change account preferences', 'Settings/identity API'],
  [/messages/, 'Messaging', 'Read or send a conversation', 'Messaging API/socket'],
  [/posts|blogs|write-a-blog/, 'Content', 'Read or publish content', 'Content/media API'],
  [/notifications/, 'Notifications', 'Review activity', 'Notifications API'],
  [/search/, 'Search', 'Find people or content', 'Search API'],
  [/home|^\/$/, 'Home', 'Browse feed', 'Feed/content API'],
];
function describe(route) {
  const [, area, purpose, dependency] = (route.startsWith('/settings')
    ? groups.find(([, name]) => name === 'Settings')
    : groups.find(([pattern]) => pattern.test(route))) ??
    [null, 'Other', 'Inspect route purpose', 'NOT VERIFIED'];
  const primaryUser = area === 'Jobs and company' ? 'Job seeker or recruiter' :
    area === 'Authentication' ? 'New or returning user' : 'Signed-in member';
  return { area, purpose, primaryUser, primaryAction: purpose, secondaryActions: 'NOT VERIFIED',
    dataDependencies: dependency, apiDependencies: dependency, authentication: /auth|welcome|login|create-account|reset-password|verify-otp/.test(route) ? 'Public or pending verification' : 'Authenticated or onboarding-gated; verify per route',
    importantStates: 'Loading, loaded, empty, error, partial, offline, success: NOT VERIFIED per route',
    mobileBehavior: 'NOT VERIFIED per route', desktopBehavior: 'NOT VERIFIED per route' };
}

const web = [...read('apps/web/src/App.jsx').matchAll(/<Route path="([^"]+)" element=\{<([A-Za-z]\w*)/g)]
  .map((match) => ({ platform: 'web', route: match[1], screen: match[2], source: 'apps/web/src/App.jsx', ...describe(match[1]) }));

function walk(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const child = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(child) : [child];
  });
}
const mobile = walk('apps/mobile/app').filter((file) => file.endsWith('.tsx') && !file.endsWith('/_layout.tsx'))
  .map((file) => {
    const route = '/' + file.slice('apps/mobile/app/'.length, -4)
      .split('/').filter((part) => !/^\(.+\)$/.test(part) && part !== 'index')
      .map((part) => part.replace(/^\[(.+)\]$/, ':$1')).join('/');
    return { platform: 'Expo', route, screen: path.basename(file, '.tsx'), source: file, ...describe(route) };
  });

const overlayPatterns = /<(BottomSheet|Modal|Dialog(?:\.[A-Za-z]+)?|AlertDialog(?:\.[A-Za-z]+)?|DropdownMenu\.Root)\b/g;
const overlays = walk('apps/web/src').concat(walk('apps/mobile/src'))
  .filter((file) => /\.(jsx|tsx)$/.test(file) && !/\.(test|spec)\./.test(file))
  .flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(overlayPatterns)].map((match) => ({
      source: file,
      line: source.slice(0, match.index).split('\n').length,
      surface: match[1],
      verification: 'NOT VERIFIED individually',
    }));
  });

const inventory = {
  generatedAt: new Date().toISOString(),
  method: 'Static route JSX/file inventory plus overlay JSX match; dynamic state and interaction coverage are NOT VERIFIED',
  webRoutes: web.length, mobileRoutes: mobile.length, overlayInstances: overlays.length,
  routes: [...web, ...mobile], overlays,
};
const outDir = path.join(root, '.local/inventories');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'screen-inventory.json');
fs.writeFileSync(out, JSON.stringify(inventory, null, 2) + '\n');
console.log(JSON.stringify({ webRoutes: web.length, mobileRoutes: mobile.length, overlayInstances: overlays.length, output: '.local/inventories/screen-inventory.json' }));
