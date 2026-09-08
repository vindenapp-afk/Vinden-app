import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import RouteFallback from './components/RouteFallback.jsx'
import usePersistedState from './hooks/usePersistedState.js'
import { useAuth } from './state/AuthProvider.jsx'

// Every screen is code-split by route: each import() below becomes its own
// chunk that only downloads the first time a user navigates there, instead
// of all screens shipping in one bundle up front. Login/Onboarding are the
// only two loaded eagerly by nature of being the very first thing rendered.
const LoginScreen = lazy(() => import('./features/auth/LoginScreen.jsx'))
const OnboardingFlow = lazy(() => import('./features/onboarding/OnboardingFlow.jsx'))
const HomeFeedScreen = lazy(() => import('./features/home/HomeFeedScreen.jsx'))
const SearchScreen = lazy(() => import('./features/home/SearchScreen.jsx'))
const NotificationsScreen = lazy(() => import('./features/home/NotificationsScreen.jsx'))
const CommunitiesScreen = lazy(() => import('./features/communities/CommunitiesScreen.jsx'))
const CommunityDetailScreen = lazy(() => import('./features/communities/CommunityDetailScreen.jsx'))
const NewCommunityScreen = lazy(() => import('./features/communities/NewCommunityScreen.jsx'))
const CommunityMembersScreen = lazy(() => import('./features/communities/CommunityMembersScreen.jsx'))
const ModeratorPanelScreen = lazy(() => import('./features/communities/ModeratorPanelScreen.jsx'))
const RoleManagementScreen = lazy(() => import('./features/communities/RoleManagementScreen.jsx'))
const EventsScreen = lazy(() => import('./features/events/EventsScreen.jsx'))
const EventsViewAllScreen = lazy(() => import('./features/events/EventsViewAllScreen.jsx'))
const EventDetailScreen = lazy(() => import('./features/events/EventDetailScreen.jsx'))
const WorkScreen = lazy(() => import('./features/work/WorkScreen.jsx'))
const WorkDetailScreen = lazy(() => import('./features/work/WorkDetailScreen.jsx'))
const WorkUploadFlow = lazy(() => import('./features/work/WorkUploadFlow.jsx'))
const WorkAnalyticsScreen = lazy(() => import('./features/work/WorkAnalyticsScreen.jsx'))
const JobsScreen = lazy(() => import('./features/jobs/JobsScreen.jsx'))
const JobPreferencesScreen = lazy(() => import('./features/jobs/JobPreferencesScreen.jsx'))
const JobDetailScreen = lazy(() => import('./features/jobs/JobDetailScreen.jsx'))
const ProfileScreen = lazy(() => import('./features/profile/ProfileScreen.jsx'))
const EditProfileScreen = lazy(() => import('./features/profile/EditProfileScreen.jsx'))
const EditExperienceScreen = lazy(() => import('./features/profile/EditExperienceScreen.jsx'))
const EditEducationScreen = lazy(() => import('./features/profile/EditEducationScreen.jsx'))
const EditSkillsScreen = lazy(() => import('./features/profile/EditSkillsScreen.jsx'))
const SettingsScreen = lazy(() => import('./features/profile/SettingsScreen.jsx'))
const SettingsSubScreen = lazy(() => import('./features/profile/SettingsSubScreen.jsx'))
const SettingsProfileScreen = lazy(() => import('./features/profile/SettingsProfileScreen.jsx'))
const AccountSettingsScreen = lazy(() => import('./features/profile/AccountSettingsScreen.jsx'))
const PrivacySettingsScreen = lazy(() => import('./features/profile/PrivacySettingsScreen.jsx'))
const NotificationSettingsScreen = lazy(() => import('./features/profile/NotificationSettingsScreen.jsx'))
const IntegrationsSettingsScreen = lazy(() => import('./features/profile/IntegrationsSettingsScreen.jsx'))
const CommunitiesFeedSettingsScreen = lazy(() => import('./features/profile/CommunitiesFeedSettingsScreen.jsx'))
const SecuritySettingsScreen = lazy(() => import('./features/profile/SecuritySettingsScreen.jsx'))
const CampusRepScreen = lazy(() => import('./features/profile/CampusRepScreen.jsx'))
const DataLegalSettingsScreen = lazy(() => import('./features/profile/DataLegalSettingsScreen.jsx'))
const BillingSettingsScreen = lazy(() => import('./features/profile/BillingSettingsScreen.jsx'))
const CompanyScreen = lazy(() => import('./features/company/CompanyScreen.jsx'))
const CreateCompanyIntroScreen = lazy(() => import('./features/company/CreateCompanyIntroScreen.jsx'))
const CreateCompanyFormScreen = lazy(() => import('./features/company/CreateCompanyFormScreen.jsx'))
const JobDashboardScreen = lazy(() => import('./features/company/JobDashboardScreen.jsx'))
const JobViewScreen = lazy(() => import('./features/company/JobViewScreen.jsx'))
const ApplicantsListScreen = lazy(() => import('./features/company/ApplicantsListScreen.jsx'))
const ApplicantDetailScreen = lazy(() => import('./features/company/ApplicantDetailScreen.jsx'))
const InterviewsScreen = lazy(() => import('./features/company/InterviewsScreen.jsx'))
const ScheduleInterviewScreen = lazy(() => import('./features/company/ScheduleInterviewScreen.jsx'))
const NewJobScreen = lazy(() => import('./features/company/NewJobScreen.jsx'))
const MessagesScreen = lazy(() => import('./features/messages/MessagesScreen.jsx'))
const ConversationScreen = lazy(() => import('./features/messages/ConversationScreen.jsx'))
const ComingSoonScreen = lazy(() => import('./features/app/ComingSoonScreen.jsx'))
const PostComposerScreen = lazy(() => import('./features/home/PostComposerScreen.jsx'))
const PostDetailScreen = lazy(() => import('./features/home/PostDetailScreen.jsx'))
const CommentsScreen = lazy(() => import('./features/home/CommentsScreen.jsx'))
import { POSTS } from './data/feedData.js'
import { INITIAL_COMMENTS } from './data/commentsData.js'
import { COMMUNITIES } from './data/mockData.js'
import { WORK_POSTS } from './data/workData.js'
import { SELF_PROFILE } from './data/profileData.js'
import { INITIAL_POSTED_JOBS, INITIAL_INTERVIEWS } from './data/companyDashboardData.js'

export default function App() {
  // Auth + routing come from the backend (GET /auth/me via <AuthProvider>).
  // The remaining usePersistedState below still seeds screens that have not
  // yet been migrated off mock data — removed domain-by-domain (plan M2+).
  const { status, route, user, finishOnboarding } = useAuth()
  const [profile, setProfile] = usePersistedState('profile', null)

  // Keep the mock `profile` loosely in sync with the signed-in user so
  // already-migrated header/avatar bits show the right name in the meantime.
  useEffect(() => {
    if (user) setProfile((p) => ({ ...p, ...user, firstName: user.firstName || p?.firstName }))
  }, [user, setProfile])
  const [posts, setPosts] = usePersistedState('posts', () => POSTS.map((p) => ({ ...p, reaction: null })))
  const [commentsByPost, setCommentsByPost] = usePersistedState('commentsByPost', () => ({ ...INITIAL_COMMENTS }))
  const [communities, setCommunities] = usePersistedState('communities', () => COMMUNITIES)
  const [workPosts, setWorkPosts] = usePersistedState('workPosts', () => WORK_POSTS)
  const [vouchSessionCount, setVouchSessionCount] = useState(0)
  const [followedWorkAuthors, setFollowedWorkAuthors] = usePersistedState('followedWorkAuthors', () => [])
  const [profileExperience, setProfileExperience] = usePersistedState('profileExperience', () => SELF_PROFILE.experience)
  const [profileEducation, setProfileEducation] = usePersistedState('profileEducation', () => SELF_PROFILE.education)
  const [profileSkills, setProfileSkills] = usePersistedState('profileSkills', () => SELF_PROFILE.skills)
  const [employerJobs, setEmployerJobs] = usePersistedState('employerJobs', () => INITIAL_POSTED_JOBS)
  const [employerInterviews, setEmployerInterviews] = usePersistedState('employerInterviews', () => INITIAL_INTERVIEWS)

  if (status === 'loading') {
    return <RouteFallback />
  }

  if (status === 'anonymous') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LoginScreen />
      </Suspense>
    )
  }

  if (route === 'onboarding') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <OnboardingFlow
          onComplete={async (data) => {
            setProfile((p) => ({ ...p, ...data }))
            try {
              await finishOnboarding({ firstName: data.firstName, lastName: data.lastName })
            } catch (err) {
              // eslint-disable-next-line no-alert
              window.alert(err?.message || 'Could not finish onboarding.')
            }
          }}
        />
      </Suspense>
    )
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<HomeFeedScreen profile={profile} posts={posts} setPosts={setPosts} />} />
        <Route path="/search" element={<SearchScreen profile={profile} setProfile={setProfile} />} />
        <Route path="/notifications" element={<NotificationsScreen />} />
        <Route path="/community" element={<CommunitiesScreen profile={profile} setProfile={setProfile} communities={communities} />} />
        <Route path="/community/new" element={<NewCommunityScreen profile={profile} setProfile={setProfile} communities={communities} setCommunities={setCommunities} />} />
        <Route
          path="/community/:id"
          element={<CommunityDetailScreen profile={profile} setProfile={setProfile} communities={communities} posts={posts} setPosts={setPosts} workPosts={workPosts} />}
        />
        <Route path="/community/:id/members" element={<CommunityMembersScreen communities={communities} />} />
        <Route path="/community/:id/moderator" element={<ModeratorPanelScreen communities={communities} posts={posts} setPosts={setPosts} />} />
        <Route path="/community/:id/roles" element={<RoleManagementScreen communities={communities} setCommunities={setCommunities} />} />
        <Route path="/events" element={<EventsScreen />} />
        <Route path="/events/all/:section" element={<EventsViewAllScreen />} />
        <Route path="/events/:id" element={<EventDetailScreen />} />
        <Route
          path="/work"
          element={
            <WorkScreen
              workPosts={workPosts}
              setWorkPosts={setWorkPosts}
              profile={profile}
              communities={communities}
              followedWorkAuthors={followedWorkAuthors}
              vouchSessionCount={vouchSessionCount}
              setVouchSessionCount={setVouchSessionCount}
            />
          }
        />
        <Route
          path="/work/:id"
          element={
            <WorkDetailScreen
              workPosts={workPosts}
              setWorkPosts={setWorkPosts}
              vouchSessionCount={vouchSessionCount}
              setVouchSessionCount={setVouchSessionCount}
              followedWorkAuthors={followedWorkAuthors}
              setFollowedWorkAuthors={setFollowedWorkAuthors}
            />
          }
        />
        <Route path="/work/new" element={<WorkUploadFlow profile={profile} setWorkPosts={setWorkPosts} />} />
        <Route path="/work/analytics" element={<WorkAnalyticsScreen workPosts={workPosts} />} />
        <Route path="/jobs" element={<JobsScreen profile={profile} setProfile={setProfile} />} />
        <Route path="/jobs/preferences" element={<JobPreferencesScreen profile={profile} setProfile={setProfile} />} />
        <Route path="/jobs/:id" element={<JobDetailScreen profile={profile} setProfile={setProfile} />} />
        <Route
          path="/profile/edit"
          element={
            <EditProfileScreen
              profile={profile}
              setProfile={setProfile}
              experience={profileExperience}
              education={profileEducation}
              skills={profileSkills}
            />
          }
        />
        <Route path="/profile/edit/experience" element={<EditExperienceScreen experience={profileExperience} setExperience={setProfileExperience} />} />
        <Route path="/profile/edit/experience/:index" element={<EditExperienceScreen experience={profileExperience} setExperience={setProfileExperience} />} />
        <Route path="/profile/edit/education" element={<EditEducationScreen education={profileEducation} setEducation={setProfileEducation} />} />
        <Route path="/profile/edit/education/:index" element={<EditEducationScreen education={profileEducation} setEducation={setProfileEducation} />} />
        <Route path="/profile/edit/skills" element={<EditSkillsScreen skills={profileSkills} setSkills={setProfileSkills} />} />
        <Route
          path="/profile/:id"
          element={
            <ProfileScreen
              profile={profile}
              workPosts={workPosts}
              profileExperience={profileExperience}
              profileEducation={profileEducation}
              profileSkills={profileSkills}
            />
          }
        />
        <Route
          path="/profile"
          element={
            <ProfileScreen
              profile={profile}
              workPosts={workPosts}
              profileExperience={profileExperience}
              profileEducation={profileEducation}
              profileSkills={profileSkills}
            />
          }
        />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/settings/profile" element={<SettingsProfileScreen profile={profile} setProfile={setProfile} />} />
        <Route path="/settings/account" element={<AccountSettingsScreen />} />
        <Route path="/settings/privacy" element={<PrivacySettingsScreen />} />
        <Route path="/settings/notifications" element={<NotificationSettingsScreen />} />
        <Route path="/settings/integrations" element={<IntegrationsSettingsScreen />} />
        <Route path="/settings/communities-feed" element={<CommunitiesFeedSettingsScreen />} />
        <Route path="/settings/security" element={<SecuritySettingsScreen />} />
        <Route path="/settings/campus-representative" element={<CampusRepScreen />} />
        <Route path="/settings/data-legal" element={<DataLegalSettingsScreen />} />
        <Route path="/settings/data-legal/terms" element={<ComingSoonScreen title="Terms of Service" description="The full Terms of Service document exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="/settings/data-legal/privacy" element={<ComingSoonScreen title="Privacy Policy" description="The full Privacy Policy document exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="/settings/data-legal/guidelines" element={<ComingSoonScreen title="Community Guidelines" description="The full Community Guidelines document exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="/settings/billing" element={<BillingSettingsScreen />} />
        <Route path="/settings/:section" element={<SettingsSubScreen />} />
        <Route path="/company/new" element={<CreateCompanyIntroScreen />} />
        <Route path="/company/new/form" element={<CreateCompanyFormScreen />} />
        <Route path="/company/:id" element={<CompanyScreen />} />
        <Route path="/company/:id/dashboard" element={<JobDashboardScreen jobs={employerJobs} setJobs={setEmployerJobs} />} />
        <Route path="/company/:id/dashboard/new-job" element={<NewJobScreen jobs={employerJobs} setJobs={setEmployerJobs} />} />
        <Route path="/company/:id/dashboard/jobs/:jobId" element={<JobViewScreen jobs={employerJobs} setJobs={setEmployerJobs} />} />
        <Route path="/company/:id/dashboard/jobs/:jobId/applicants" element={<ApplicantsListScreen jobs={employerJobs} />} />
        <Route
          path="/company/:id/dashboard/jobs/:jobId/applicants/:candidateId"
          element={<ApplicantDetailScreen jobs={employerJobs} setJobs={setEmployerJobs} />}
        />
        <Route path="/company/:id/dashboard/jobs/:jobId/interviews" element={<InterviewsScreen interviews={employerInterviews} />} />
        <Route
          path="/company/:id/dashboard/jobs/:jobId/interviews/schedule/:candidateId"
          element={<ScheduleInterviewScreen interviews={employerInterviews} setInterviews={setEmployerInterviews} />}
        />
        <Route path="/messages" element={<MessagesScreen />} />
        <Route path="/messages/:id" element={<ConversationScreen />} />
        <Route path="/posts/new" element={<PostComposerScreen profile={profile} posts={posts} setPosts={setPosts} />} />
        <Route path="/posts/edit-unavailable" element={<ComingSoonScreen title="Edit Post" description="Editing an existing post exists as its own flow in Figma — not built out this pass." withBack />} />
        <Route
          path="/posts/:id/comments"
          element={<CommentsScreen profile={profile} posts={posts} setPosts={setPosts} commentsByPost={commentsByPost} setCommentsByPost={setCommentsByPost} />}
        />
        <Route path="/posts/:id" element={<PostDetailScreen profile={profile} posts={posts} setPosts={setPosts} />} />
        <Route path="/write-a-blog" element={<ComingSoonScreen title="Write a Blog" description="The blog composer exists as its own flow in Figma — not built out this pass." withBack />} />
        <Route path="/add-podcast" element={<ComingSoonScreen title="Add Podcast" description="The podcast upload flow exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="/host-event" element={<ComingSoonScreen title="Host Event" description="The event-creation flow exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="/launch-product" element={<ComingSoonScreen title="Launch Product" description="The product-launch flow exists in Figma but wasn't built out this pass." withBack />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
