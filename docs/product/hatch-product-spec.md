# Hatch Docs

## Table of Contents

- [Authentication](#authentication)
  - [Flow (Google OAuth - MVP)](#flow-google-oauth---mvp)
  - [Deferred to Version 2](#deferred-to-version-2)
  - [Post-Auth Routing](#post-auth-routing)
  - [Other Cases](#other-cases)
- [Onboarding](#onboarding)
  - [Flow](#flow-1)
  - [Onboarding Incomplete Flow](#onboarding-incomplete-flow)
  - [Post-Onboarding Profile Editing](#post-onboarding-profile-editing)
  - [Post-Onboarding Routing](#post-onboarding-routing)
  - [Other Cases](#other-cases-1)
- [Notifications](#notifications)
  - [Flow](#flow-2)
  - [Notification Types](#notification-types)
  - [Post-Notification Navigation](#post-notification-navigation)
  - [Other Cases](#other-cases-2)
- [Home](#home)
  - [Flow](#flow-3)
  - [Post Types](#post-types)
  - [Reaction Types](#reaction-types)
  - [Post Visibility](#post-visibility)
  - [Other Cases](#other-cases-3)
- [Profile](#profile)
  - [Flow](#flow-4)
  - [Profile Visibility](#profile-visibility)
  - [Connection States](#connection-states)
  - [Other Cases](#other-cases-4)
- [Messages](#messages)
  - [Flow](#flow-5)
  - [Message Content Types](#message-content-types)
  - [Conversation Types](#conversation-types)
  - [Other Cases](#other-cases-5)
- [Communities](#communities)
  - [Flow](#flow-6)
  - [Community Visibility](#community-visibility)
  - [Member Roles](#member-roles)
  - [Posting Access](#posting-access)
  - [Other Cases](#other-cases-6)
- [Events](#events)
  - [Flow](#flow-7)
  - [Event States](#event-states)
  - [RSVP States](#rsvp-states)
  - [Other Cases](#other-cases-7)
- [Work](#work)
  - [Flow](#flow-8)
  - [Employment Types](#employment-types)
  - [Work Modes](#work-modes)
  - [Application Statuses](#application-statuses)
  - [Other Cases](#other-cases-8)
- [Company](#company)
  - [Overview](#overview)
  - [Company Tab (Entry Point)](#company-tab-entry-point)
  - [Create Company](#create-company)
  - [Company Listing](#company-listing)
  - [Company Profile](#company-profile)
  - [Overview Tab](#overview-tab)
  - [People Tab](#people-tab)
  - [Jobs Tab](#jobs-tab)
  - [About Tab](#about-tab)
  - [Follow Company](#follow-company)
  - [Company Admin Panel](#company-admin-panel)
  - [Job Panel](#job-panel)
  - [Create Job](#create-job)
  - [Job Detail (Admin View)](#job-detail-admin-view)
  - [Applicants](#applicants)
  - [Applicant Detail](#applicant-detail)
  - [Interviews](#interviews)
  - [Share Job](#share-job)
  - [User States](#user-states)
  - [Edge Cases](#edge-cases)
  - [Behind-the-Scenes Logic](#behind-the-scenes-logic)
- [Jobs](#jobs)
  - [Overview](#overview-1)
  - [Jobs Tab (Entry Point)](#jobs-tab-entry-point)
  - [Job Listing (Discover)](#job-listing-discover)
  - [Job Preferences](#job-preferences)
  - [Job Detail Page](#job-detail-page)
  - [Save Job](#save-job)
  - [Apply Job](#apply-job)
  - [Saved Jobs](#saved-jobs)
  - [Applied Jobs](#applied-jobs)
  - [3-Dot Menu ()](#3-dot-menu-)
  - [Hiring Contact Actions](#hiring-contact-actions)
  - [Job States](#job-states)
  - [User States](#user-states-1)
  - [Edge Cases](#edge-cases-1)
  - [Behind-the-Scenes Logic](#behind-the-scenes-logic-1)

---

## Authentication
### Flow (Google OAuth - MVP)
1. User opens the app and is greeted with the "Landing Screen".
2. User taps "Continue with Google". (This is the only login method for V1 MVP).
3. User is redirected to the native Google OAuth consent screen.
4. Backend receives Google profile data (email, name, avatar, and Google ID/sub).
5. Backend silently checks the `identities` table using the Google ID (`provider_sub`):
   - **If identity exists:** Log user in -> Redirect to Home Feed.
   - **If identity does not exist:** Create new `users` record + new `identities` record -> Redirect to Onboarding.

### Deferred to Version 2
- **Email OTP Login:** Deferred to V2 to save on email infrastructure costs during MVP.
- **Apple Sign-In:** Deferred to V2.

### Post-Auth Routing
| Scenario | Redirect To | Condition |
|---|---|---|
| New user (Google) | Onboarding | Identity just created |
| Existing user (Google) | Home Feed | Identity exists, onboarding complete |
| Existing user (incomplete onboarding) | Onboarding | Identity exists, `is_onboarding_complete = false` |

### Other Cases

| Edge Case | Solution | Message to show |
|---|---|---|
| Google OAuth cancelled by user | Return to Landing Screen | - |
| Google token verification failed | Show error, allow retry | Sign in failed. Please try again. |
| Network failure | Retry options + preserve input | You are offline. Try turning on mobile data. |
| Account pending deletion tries to log in | Block login | This account is scheduled for deletion. Contact support to recover it. |
| Multiple devices login | Allow concurrent sessions | - |
| Session expired | Redirect to landing | Session expired. Please log in again. |

### Screens & Actions

| Screen | Actions |
|--------|---------|
| Landing Screen | Tap "Continue with Google" |
| Google OAuth Consent Screen | Select Google account, Grant permissions, Cancel |
| Home Feed | View feed (post-auth entry for existing users) |
| Onboarding | Complete profile setup (post-auth entry for new users) |

## Onboarding

### Flow

1. Onboarding Start (User sees this page only if he is coming to the application for the first time ever otherwise he is taken directly to the home page)
   1. User is shown the "Onboarding Start" screen
   2. User must enter their first name and last name
   3. First name fields is required - cannot be left empty
   4. Last name can be empty
   5. Name validation: letters only, max 50 characters each for both first and last name
   6. User presses "Continue" to proceed to "Add your Profile Picture" page

2. Add Profile Picture
1. User is prompted to add a profile picture
2. User can upload from gallery or take a photo with camera
3. Apart from that he can also choose to pick an avatar from a list of avatars shown if he does not want to upload or click a picture
4. User can skip this step if they choose to
5. A default avatar is assigned if skipped
6. If the user presses "skip" he is taken to the "Tell us about yourself" page
7. User presses "Continue" to proceed to the "Tell us about yourself" page

3. Role Selection (Tell us about yourself page)
  1. User is asked to select one or more roles:
    1. Student
    2. Founder
    3. Working Professional
    4. Freelancer
  2. User must select exactly one role to proceed
  3. User selects exactly one role (multi-role support is Version 2)
  4. User fills the detail form for their selected role
  5. Based on the selected role(s), user is shown role-specific forms
  6. User presses "Continue" after selecting role(s)
  7. This page is not skippable

4. Role-Specific Details

#### Student
1. If user clicks on "Student" on the "Tell us about yourself" page he is taken to this page
2. User selects education level: college or High School[skippable]
3. If user chooses to skip this page he is taken to the "Tell us about your interests" page
4. Else if he wants to enter the details and he is a college student then he selects college tab and enters:
  1. College name (Max 200 Characters)
  2. Field of study.
  3. User enters start date and end date or else he may enter only start date and click on "I  currently study here" check box if he is currently pursuing studies
  4. User enters degree
  5. User can optionally enter college email (Max 150 character)
  6. If user enters College/University, then he must also compulsorily enter "Field of study", "Year" and "Degree" to press continue and move forward else he may press "Skip" to move forward
5. If he is a high school student then he selects the high school tab and enters:
  1. school name
  2. class
  3. location
6. After that user presses continue button
7. The skip button is clickable always and if user presses skip he is taken directly to the "Tell us about your interests" page
8. User is greeted with "Tell us about your interests" page[skippable]
9. He is shown a message to atleast select 3 topics to personalise feed (Either user can skip the page or he must select atleast 3 interest, he cannot just select 1 or 2 interest only).After selecting 3 topics user can click on continue and he is taken to the home page of the app.
10. The skip button is clickable always and if user skips this page("Tell us about your interests") also then he is directly taken to the home page of the app

#### Founder
1. If user clicks on "Founder" on the "Tell us about yourself" page he is taken to this page (This page is skippable)
2. User enters startup name (Max 150 Characters)
3. User enters a one-line description of the startup (Max 150 Characters)
4. User selects industry from the following options:
   1. Tech & Software
   2. Business & Finance
   3. Creative & Design
   4. Education & EdTech
   5. Healthcare & Biotech
   6. Social Impact & NGO
   7. Web & Emerging Tech
   8. Media & Entertainment
   9. Other / Generalist
5. User selects stage from the following options:
   1. Idea Stage
   2. Validation
   3. MVP / Prototyping
   4. Pre-launch
   5. Early Traction
   6. Product-Market Fit
   7. Scaling
   8. Established
6. User selects team size
   1. 1
   2. 10+
   3. 50+
   4. 100+
7. User selects funding stage
   1. Bootstrapped (Self-funded)
   2. Friends & Family
   3. Pre-Seed
   4. Seed
   5. Series A
   6. Series B
   7. Series C+
   8. Grants / Equity-free
   9. Crowdfunded
   10. Not seeking funding
8. User can optionally enter website URL (Max 100 characters)
9. User can click continue on this page only if he enters at least the startup name, otherwise the "Continue" button is not clickable.
10. After user clicks "Continue", he is taken to the "Tell us about your interests" page
11. The skip button is clickable always and if user presses skip on this page he is taken directly to the "Tell us about your interests" page
12. User is greeted with "Tell us about your interests" page[skippable]
13. He is shown a message to atleast select 3 topics to personalise feed (Either user can skip the page or he must select atleast 3 interest, he cannot just select 1 or 2 interest only). After selecting 3 topics user can click on continue and he is taken to the "Join communities" page.
14. The skip button is clickable always and if user skips this page("Tell us about your interests") also then he is directly taken to the "Join communities" page.

#### Working Professional
1. If user clicks on "Founder" on the "Tell us about yourself" page he is taken to this page (This page is skippable)
2. User enters job title (Max 100 Characters)
3. User enters company name (Max 100 Characters)
4. User selects industry from the following options:
  1. Tech & Software
  2. Business & Finance
  3. Creative & Design
  4. Education & EdTech
  5. Healthcare & Biotech
  6. Social Impact & NGO
  7. Web & Emerging Tech
  8. Media & Entertainment
  9. Other / Generalist
5. User enters location
6. User selects experience level from the following options:
  1. No experience
  2. 0–1 years
  3. 1–3 years
  4. 3–5 years
  5. 5–10 years
  6. 10+ years
7. User selects employment type from the following options:
  1. Full-time
  2. Contract
  3. Freelance
  4. Internship
8. user selects career goals from the following options:
  1. Learning new skills
  2. Looking for opportunities
  3. Open to freelance
  4. Networking only
  5. Exploring new industries
9. User can click continue on this page only if he enters at least the Job title, otherwise the "Continue" button is not clickable.
10. After user clicks "Continue", he is taken to the "Tell us about your interests" page
11. The skip button is clickable always and if user presses skip on this page he is taken directly to the "Tell us about your interests" page
12. User is greeted with "Tell us about your interests" page[skippable]
13. He is shown a message to atleast select 3 topics to personalise feed (Either user can skip the page or he must select atleast 3 interest, he cannot just select 1 or 2 interest only). After selecting 3 topics user can click on continue and he is taken to the "Join communities" page.
14. The skip button is clickable always and if user skips this page("Tell us about your interests") also then he is directly taken to the "Join communities" page.

#### Freelancer
1. If user clicks on "Freelancer" on the "Tell us about yourself" page he is taken to this page (This page is skippable)
2. User Enters Primary skill (Max 100 characters)
3. User selects Freelance category from the following options:
  1. Design
  2. Development
  3. Writing & Content
  4. Marketing
  5. Video & Animation
  6. Data & Analytics
  7. Business & Consulting
  8. Finance & Accounting
  9. Product Management
  10. Other
4. User selects freelance type from the following options:
  1. Part-time
  2. Full-time
  3. Project-based
  4. Contract
  5. Hourly
5. User types minimum and maximum hourly/project rate in the space provided
6. User can optionally enter portfolio URL
7. User enters location
8. User selects current status from the following options: 
  1. Actively Looking
  2. Open to offers
  3. In a break
9. User can select project preferences from the following options: 
  1. Short-term
  2. Long-term
  3. Retainer basis
10. User can click continue on this page only if he enters at least the Primary skill, otherwise the "Continue" button is not clickable.
11. After user clicks "Continue", he is taken to the "Tell us about your interests" page
12. The skip button is clickable always and if user presses skip on this page he is taken directly to the "Tell us about your interests" page
13. User is greeted with "Tell us about your interests" page[skippable]
14. He is shown a message to atleast select 3 topics to personalise feed (Either user can skip the page or he must select atleast 3 interest, he cannot just select 1 or 2 interest only). After selecting 3 topics user can click on continue and he is taken to the "Join communities" page.
15. The skip button is clickable always and if user skips this page("Tell us about your interests") also then he is directly taken to the "Join communities" page.

5. Join Communities Page
  1. User is shown a list of recommended communities based on selected roles and interests
  2. Community cards are shown with the following community details:
    1. Community Name
    2. Community Description
    3. Profile Picture
    4. Cover Image
    5. Member Count
    6. Tags
    7. Currently Active Members
    8. Join Community Button
   3. User can join one or more communities
   4. After clicking on "Join Communities" the user gets automtically added to those communities
   5. There is no skip button here. User can directly click on "Continue button" to move to the "You're all set" page.

6. Completion
   1. User is redirected to the "You're all set" page and shown a "Welcome Screen" with a success message
   2. User clicks "Let's Get Started" or similar CTA
   3. User is redirected to "Home" feed
   4. The flag `is_onboarding_complete` is set to `true` on the user record

### Onboarding Incomplete Flow

1. If user closes the app or loses connection during onboarding:
   1. On next login, user is redirected back to Onboarding
   2. Previously entered data is preserved
   3. User resumes from the last incomplete step
   4. Backend uses `onboarding_step` column (INT) to determine which step to resume from
   5. `is_onboarding_complete` remains false until the final step is completed

### Post-Onboarding Profile Editing

1. After onboarding, user can edit all profile information from "My Profile" screen
2. User can add or update:
1. Name and profile picture
2. Role-specific details
3. Career goals
4. Interests and topics
5. Social links
6. Experience and education
7. Skills
8. Work portfolio
3. Changes are saved immediately and reflected across the platform

### Post-Onboarding Routing

| Scenario | Redirect To | Condition |
|----------|-------------|-----------|
| Onboarding completed | Home Feed | All steps done or skipped |
| Onboarding incomplete (exited app) | Onboarding (resume) | User logs in again, `is_onboarding_complete = false` |
| All steps skipped except name | Home Feed | Minimum required: name only |
| Social login new user | Onboarding | First time, no profile data |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|First name fields left empty|block proceed+highlight fields|Please enter your first name|
|Invalid name (numbers/special chars)|show error|Name can only contain letters|
|Profile picture too large (>5MB)|compress or reject|Image too large. Max 5MB.|
|Profile picture wrong format|show error|Please upload JPG, PNG, or WebP|
|Profile picture upload failure|retry options+allow skip|Failed to upload image, please try again|
|No role selected in "Tell us about yourself"|block proceed|Please select at least one role|
|Student: missing education level|block continue but allow skip|Please select your education level|
|Student: Finish year is less than or equal to start year|show error|Please enter a valid finish year|
|Founder: missing startup name|block continue but allow skip|Please enter your startup name|
|Founder: invalid URL|show error|Please enter a valid URL|
|Professional: missing job title|block continue but allow skip|Please enter your job title|
|Freelancer: missing primary skill|block continue but allow skip|Please enter your primary skill|
|Freelancer: min rate > max rate|show error|Minimum rate cannot exceed maximum rate|
|Freelancer: negative min or max rate|show error|Rate cannot be negative|
|No topic selected (if not skipped) in "Tell us about your interests"|Don't allow continue|Please select at least three topics|
|Interests: none selected|allow skip||
|Communities: none joined|allow clicking on continue||
|Network failure during onboarding|retry options+preserve input|You are offline, try turning on mobile data|
|App closed during onboarding|resume from last step on next login|your progess has been restored|
|User tries to select multiple roles selected|Allow user to select only 1 role|You are allowed to select only one role| 
|User wants to change role after completing onboarding|allow in Settings > Profile||
|Duplicate community join request|ignore duplicate+show joined state|You have already joined this community|
|Social login pre-fills name/avatar|allow user to edit before continuing||
|App crash during onboarding|resume from last saved step|your progress has been restored|
|Very long first and last name (>50 chars each)|limit input|max 50 characters|
|Very long input in text fields|limit characters|Max {n} characters|
|College email domain mismatch|warn but allow|This email doesn't match your college domain|
|User skips all optional steps|allow proceed to completion||

## Notifications

### Flow

1. Notifications Feed
  1. User taps "Notifications" button in the top right corner of the screen.
  2. The button shows the number to how many notifications are unread
  3. As soon as he taps notifications he is taken to the notification page and the bottom navigation tabs disappear.
  4. User sees a feed of all notifications, sorted by most recent
  5. Each notification shows: actor name, action type, the place where the action was taken (Communities), snippet text, and timestamp
  6. Unread notifications are visually distinguished (Highlighted in blue)

2. Category Filters
  1. User can filter notifications by category tabs:
  - **All** - All notifications
  - **Activities** - Likes, comments, replies, trending posts
  - **Connections** - connection requests accepted or sent to the user
  - **Events** - Event RSVPs, reminders, updates, new events
  - **Mentions** - User mentions in posts/comments
  2. Tapping a tab filters the notification feed to show only that category
  3. Badge count shows unread notifications per category

3. Date Filtering
  1. User taps calendar icon on the top right to open date filter model
  2. A pop up appears at the bottom of the screen with the heading "Filter by date" and the preset options
  3. User can select from preset options:
  - Today
  - Yesterday
  - Last 7 Days
  - Last 30 Days
  - This Month
  - Last Month
  - Custom Date Range
  3. For custom range, user selects start and end dates from date picker
  4. After selection, notification feed is filtered to show only notifications within the date range
  5. User can clear filter by clicking the cross button on the top left to return to all notifications

4. Notification Interaction
  1. User taps on a notification to navigate to the related content:
  - Post notification  Opens post detail
  - Comment notification  Opens post with comment highlighted
  - Community notification  Opens community feed
  - Event notification  Opens event detail page
  - Connection notification  Opens user profile
  2. The actor and the place of action are written in blue with a redirect like the user can click on the actor or the place of action (Community) and gets redirected to either the profile page of the actor or the place of action feed respectively
  3. If a notification is on the visible area of screen then it is marked as read for the user but it is marked read only after the user exits the notifications screen


5. Notification Options (Long Press / Swipe)
  1. User long presses or clicks on three dots on the top right of a notification to open options modal
  2. Available actions:
  - **Mark as Read** - Mark single notification as read
  - **Turn Off This Type** - Disable notifications for this action type
  - **Turn Off from This User** - Mute all notifications from this user
  - **Mute** - Mute all notifications from this user
  - **Block** - Block the user/community from which this notification is coming
  - **Delete** - Remove this notification
  - **report** - report this user/community
  3. After action, user returns to notification feed
  4. Confirmation dialog shown before destructive actions

7. Notification Preferences
  1. User can access notification preferences from Settings
  2. User can enable/disable notifications for each action type:
  - New followers
  - New connections
  - Mentions
  - Messages
  - Comments
  - Likes/Reactions
  - Shares
  - Community posts
  - Moderator announcements
  - Community invites
  - Upcoming events
  - Event registration
  - Event suggestions
  - Launch upvotes
  - Product comments
  - Job alerts
  - Application status updates
  - New device login

### Notification Types

| Action Type | Category | Description |
|-------------|----------|-------------|
| like | Activities | Someone liked your post |
| comment | Activities | Someone commented on your post |
| reply | Activities | Someone replied to your comment |
| trending | Activities | Your post is trending |
| community_join | Activities | You joined this community |
| community_join | Activities | Someone joined your community |
| new_community_post | Activities | New post in your community |
| mention | Mentions | Someone mentioned you in a post/comment |
| event_rsvp | Events | Someone RSVP'd to your event |
| event_reminder | Events | Reminder for upcoming event(only for 1 hour and 24 hours) |
| event_update | Events | Event details were updated |
| new_event | Events | New event in your community |

### Post-Notification Navigation

| Notification Type | Tap Destination |
|-------------------|-----------------|
| Like/Comment/Reply on post | Post detail view |
| Trending post | Post detail view |
| Community join/post | Community feed |
| Mention | Post/comment with mention highlighted |
| Event RSVP/update | Event detail page |
| Connection request | User profile |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|No notifications|show empty state|"No notifications yet"|
|All notifications read|no unread indicators||
|Notification for deleted post|show "This post has been deleted"|This content is no longer available|
|Notification for deleted user|show "User unavailable"|This user is no longer available|
|Notification for left community|show "You left this community"|You are no longer a member of this community|
|Network failure loading notifications|retry options|You are offline, try turning on mobile data|
|Too many notifications (>1000)|paginate/infinite scroll||
|Notification from blocked user|hide notification|Notification hidden|
|Duplicate notifications|deduplicate by action+actor+target||
|Notification tap but content loads slowly|show loading spinner||
|Date range with no notifications|show empty state|No notifications for this period|
|Custom date range invalid (end before start)|show error|End date must be after start date|
|Bulk action on own notifications|allow||
|Mute notification type from settings|stop generating those notifications|Notifications turned off for this type|
|Mute user from notification|add to MUTED_USER table|Notifications from this user are muted|
|Block user from notification|add to USER_BLOCK table|User blocked|
|Push notification arrives while in feed|auto-refresh feed||
|Mark all as read|mark all visible as read|All notifications marked as read|
|Notification preference change|update NOTIFICATION_PREFERENCE table|Settings saved|
|Very long snippet text|truncate with ellipsis|max 100 characters shown|
|Multiple rapid notifications|batch/group by type|Show grouped count like "John and 3 others liked your post"|
|Notification for private content user can't see|hide notification|Notification hidden|

## Home

### Flow

1. Home Feed
  1. User lands on "Home Feed" after login or completing onboarding
  2. Top left shows profile image and a message: "Hi, Name".
  3. The profile picture is clickable and clicking leads the user to the page where he can view his own profile
  4. Top right has 3 icons(All clickable):
    1. Search
    2. Notifications
    3. Messaging
  5. Feed displays posts from connections, public accounts and joined communities
  6. Posts are sorted chronologically (most recent first)
  7. Each post shows: author info(Profile picture, Name, His bio which he added on profile), content, media, timestamp, and engagement stats (like, comments, reposts)
  8. On each post in home feed there are 3 buttons:
     1. Connect button (Only available if the user is not connected with the author of the post)
     2. Options button
        1. **Send** - Send post via message to selected contacts
        2. **Share** - Share post externally
        3. **Save** - Bookmark post
        4. **Report** - Report post for policy violation
        5. **Copy link** - To copy link to post (Later when we will make the features available on website as well)
        6. **Mute** - Mute the person from feed
        7. **Disconnect** - Disconnect with the author of the post
        8. Feed supports infinite scroll for loading more posts
      3. See more or read less: If post has more than 3 lines then user can click on "Read more" to expand and read the full post or click on "Read less" to collapse the already expanded post
    9. There is also a filter option on the home page(On the top left below Profile image), which user can click on to filter the home feed. The options are:
      1. All: To view every kind of post on home feed
      2. Post: View only posts on the home feed
      3. Short: View only shorts on home feed (For V2)
      4. Work: View only work posted by other people on home feed
      5. Blog: View only blog on home screen
      6. Podcast: View only Podcasts on home screen (For V2)
      7. Event: View only Events in home feed

  
2. Main Navigation (Bottom Tabs)
  1. User can navigate between main sections via bottom tab bar:
    - **Home** - Main feed of posts
    - **Events** - Browse and manage events
    - **Community** - View and manage communities
    - **Jobs** - For Job Browsing and applying
    - **Work** - Work section
  2. Active tab is highlighted
  3. Badge indicators show unread counts (notifications, messages)

3. Scrolling Behavior: When the user scrolls down the feed, the bottom navigation tabs automatically hide to provide a more immersive viewing experience. When the user scrolls up, the bottom tabs reappear, allowing quick access to navigation options.

4. Create New (FAB Button)
  1. User taps "+ Add New" floating action button (it is just below the three buttons of search, notifications and message)
  2. User selects post type:
    - **New Post** - Text, media, short video
    - **Add Work** - Work/portfolio entry
    - **Write a Blog** - Article/blog post
    - **Add podcast** - Version 2, not in MVP. Hide this option entirely in the UI.
    - **Host event** - For hosting event. Clicking on this leads to the event creation page
    - **Launch Product** - Version 2, not in MVP. Hide this option entirely in the UI.
  3. User is taken to respective editor screen

5. Post Editor (New Post)
1. User enters text content
2. User can attach media (images, videos, GIFs):
- Upload from gallery
- Take photo with camera
- Multiple media items supported (carousel)
- Video and GIF option will be allowed in version 2 not now
3. User can add location
4. User selects audience/visibility:
- **Everyone** - Visible to all users
- **Connections** - Visible only to connections
5. User can add tags to categorize post
6. User taps "Post" to publish. The post option is available on the top right of the screen.
7. After tapping post the user gets a popup where he can choose whether the post is visible to everyone or to only connections and below that there is also a toggle switch button to ask whether they want to post to communities or not. If the post to communities button is selected users get the option to search communities and they can select one community to post to (posting to multiple communities is Version 2).
8. On the immediate left of post button there is also an option to save the post as draft which the user can create later
9. The user also has the option to schedule the post to get posted in 24 hours from now.
10. Post appears in feed immediately after publishing

6. Post Editor (Blog/Article)
1. User enters title
2. User enters brief description
3. User creates content blocks (rich text editor)
4. Text Authoring Options (Blog Editor): When the user enters the Blog Editor, they are provided with multiple options to create, format, and enhance their content. These options are grouped as follows:
   - Markdown-based editor (not block-based, not Notion-style)
   - Toolbar supports: Heading (#, ##, ###), Bold, Italic, Ordered List, Unordered List, Blockquote, Code Block (fenced ```), Links
   - One cover image upload at the top of the article
   - Content is stored as a plain Markdown string (TEXT column) - no JSON blocks
5. User uploads cover image (optional)
6. User can preview rendered Markdown by tapping "Preview" (top right, immediate left of Publish)
7. User taps "Publish" to post the article

7. Post Editor (Work/Portfolio)
   1. User is redirected to the Work Editor (Empty State) page
    - Empty canvas message (prompt to add work)
    - Floating “+” button to start creation
    - Bottom actions:
      - Back (User redirected to home feed)
      - Preview (disabled initially but after user creates work and clicks preview, he is redirected to the preview screen)
      - Publish (disabled initially but after user creates work and clicks publish, the work gets directly published)

  2. After use clicks "+" button he gets redirected to the Get Started Screen             
    - Work Title input (max 50 characters)
    - Short Description input (max 100 characters)
    - Work Type selection:
      - Case Study
      - Research / Paper
      - Code Project
      - Marketing / Campaign
      - Other
    - Date selector:
      - Enter start and end date
      - “Currently working” checkbox
    - Visibility options:
      - Everyone
      - Connections only
      -  Only me
    - Self Project toggle (Yes / No)
    - Navigation:
      - Back
      - Next (Clicking here leads to Project Screen page)
      - Save (top right)
      
  3. Project Screen
    - Search Project bar
      - Option to link existing project or create new
    - Project Logo upload
    - Project Title input
    - Category selection:
      - Open Source
      - Academic
      - Company
      - Startup
      - Other
    - Contributors section:
      - Search users
      - Selected contributors shown as chips
    - Navigation:
      - Back
      - Next
      - Save (top right)

   4. Work Editor (Content Screen) has options:
     - Cover Section
     - Cover Image upload / edit / delete

   - Text & Structure
    - Heading 1 / Heading 2 / Heading 3
    - Paragraph Text
    - Numbered List (with add item)
    - Bullet List (with add item)
    - Divider
    - Tags (with add tag)

   - Collaboration & Context
    - Link input
    - Mention user (@)
    - Button (CTA element)

   - Media
    - Image upload (multiple allowed)
    - Video *(future scope)*
    - Audio *(future scope)*
    - Code Snippet input
    - File Upload

  - Embeds
    - GitHub repository link  
    - Figma file link
    - YouTube link

  - Controls
    - Add new block (+ button)
    - Delete block (per section)  
    - Save (top right)
    - Bottom actions:
      - Back
      - Preview
      - Publish

   - After clicking next user gets redirected to publish Work Screen 
    - Preview Image display
    - Edit cover option
    - Share as post toggle:
      - Description input (enabled if toggle on)
    - Bottom actions:
      - Edit
      - Publish Now

8. Post Interactions
1. **Like/React** - User taps reaction button to like/react to post
- Reaction types: Like, Celebrate, Support, Love, Insightful, Funny
- User can change reaction or remove it
2. **Comment** - User taps comment icon to open comment view
- User types comment and submits
- User can reply to existing comments (threaded)
- Comments can also receive likes
3. **Repost** - User taps repost icon to repost the post
3. **Save** - User taps bookmark icon to save post for later
- Saved posts accessible from profile
4. **Share** - User taps share icon to open share options
- Share via message to contacts
- Share externally (copy link, share to other apps)

9. Post Options Menu
1. User taps "..." menu on a post
2. Options available for own post:
- **Send** - Send post via message to selected contacts
- **Share** - Share post externally
- **Save** - Bookmark post
- **Copy link** - To copy link to post (Later when we will make the features available on website as well)
- **Delete** - Delete own post (only for post author)
- **Edit** - Edit own post (only for post author)
3. For other users' posts, options available are:
  1. **Send** - Send post via message to selected contacts
  2. **Share** - Share post externally
  3. **Save** - Bookmark post
  4. **Report** - Report post for policy violation
  5. **Copy link** - To copy link to post (Later when we will make the features available on website as well)
  6. **Mute** - Mute the person from feed
  7. **Disconnect** - Disconnect with the author of the post
4. There is a "+" button on the immediate left of the "Post options menu". User can directly click it to send connection request to the person who is the author of the post.
5. If the button is clicked, the user gets a message that connection request has been sent to the post author and the "+ button disappears"
6. For comments on a post there are 3 dots on each comment which when clicked on user gets the following options:
  1. Copy link to comment
  2. Connect (Only available if the user is not connected to the person who commented, this button disappears after sending connection request)
  3. Report (Can only be clicked once, show warning "You can only report a comment once" if user tries to report more than once)
    * On clicking report user gets the dialog to select why he wants to report the comment:
      - Spam or excessive promotions
      - Harassment or bullying
      - Hate speech or offensive content
      - Misinformation
      - Inappropriate content
      - Scam or fraud
      - Impersonation
      - Copyright violation
      - Illegal activities
      - Other
    * User provides detailed description
    * Report is submitted for review

10. Search
1. User taps search icon in header
2. If he has not typed anything till now then he is shown with recent searches
3. User enters search query
4. Search results page shows results with filter tabs:
- **All** - All results related to the search query
- **Posts** - Matching posts
- **People** - Matching user profiles
- **Communities** - Matching communities
- **Podcast** - Matching Podcasts (Later for version 2)
- **Blogs** - Matching Blogs
5. User can tap on result to navigate to detail view
6. Recent searches are saved for quick access
7. User can clear his search history by clicking on "Clear all" button

11. Media Viewer
1. User taps on media (image/video) in post
2. Full-screen media viewer opens
3. User can swipe left/right to browse carousel items
4. User can pinch to zoom on images
5. User taps "X" or swipes down to close viewer

### Post Types

| Post Type | Description | Media Support | MVP Status |
|---|---|---|---|
| text | Plain text post | No | ✅ MVP |
| media | Image post | Yes (images only) | ✅ MVP |
| article | Blog post (Markdown) | Yes (cover image) | ✅ MVP |
| work | Work/portfolio entry | Yes (cover image) | ✅ MVP |
| event | Event (standalone entity) | Yes (poster image) | ✅ MVP |
| short_video | Short-form video | Yes (video) | Version 2 |
| product | Product/startup launch | Yes (cover image) | Version 2 |
| podcast | Podcast post | Yes (audio) | Version 2 |

### Reaction Types

| Reaction | Icon | Use Case |
|---|---|---|
| like | 👍 | General approval |
| celebrate | 🎉 | Celebrating achievement |
| support | 💪 | Showing support |
| love | ❤ | Loving the content |
| insightful | 💡 | Finding it insightful |
| funny | 😂 | Finding it funny |

### Post Visibility

| Visibility | Who Can See |
|------------|-------------|
| everyone | All users on the platform |
| connections | Only user's connections |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|Empty feed (no posts)|show empty state|"No posts yet. Follow people or join communities to see posts."|
|Post with no text and no media|block publish|Please add text or media to your post|
|User clicks on "" option while he is on the create post page|Show a popup and ask whether he wants to discard the changes or save as draft|Save this post as draft?|
|Media upload failure|retry options|Failed to upload media. Please try again.|
|Media too large (>50MB)|compress or reject|Media too large. Max 50MB.|
|Invalid media format|show error|Unsupported media format|
|Post too long (>10,000 chars)|limit input|max 10,000 characters|
|Network failure during post|save draft+retry|You are offline. Post saved as draft.|
|Post to deleted community|show error|Community no longer exists|
|Comment on deleted post|show error|This post has been deleted|
|Reply to deleted comment|show error|This comment has been deleted|
|Delete own post with comments|delete post+cascade comments|Post deleted|
|Delete other user's post|block action|You can only delete your own posts|
|Edit post after 4 hours|Don't allow edit|Post updated|
|Report own post|allow but warn|You are reporting your own post|
|Send post to blocked user|block action|Cannot send to this user|
|Share post from private account (connections only)|respect visibility|This post is only visible to connections|
|Search with no results|show empty state|"No results found for '{query}'"|
|Very long search query (>100 chars)|limit input|max 100 characters|
|Duplicate post submission|prevent duplicate|Post already submitted|
|Media carousel with mixed types|Don't allow mixed|We do not support images and videos in same carousel|
|Video autoplay in feed|autoplay muted on scroll|User can tap to unmute|
|Image load failure|show placeholder|Failed to load image|
|Post from suspended user|hide post|Post hidden|
|Tag limit per post|max 10 tags|Max 10 tags allowed|
|Location not found|allow manual entry|Enter location manually|
|Multiple rapid likes/reactions|debounce+latest only||
|Save post already saved|toggle save|Post removed from saved|
|Comment character limit|max 1,000 chars|max 1,000 characters|
|Nested reply limit|max 3 levels deep|Reply to the comment instead|
|Feed refresh (pull down)|refresh feed|Feed updated|
|Offline mode|show cached posts+sync when online|Showing cached posts|

## Profile

### Flow

1. View Own Profile
2. When user views anyone's profile(Be it own or connection's or strangers), the bottom navigation tabs are not visible. User clicks on back arrow in the top left of the screen to go back to the home page.
1. User taps on profile icon/avatar from Home or bottom navigation
2. User sees their own profile page with:
- Cover image
- Verification badge(to be ideated upon)
- Medal badge(Only for campus representatives)
- Crown badge(Only for hatch pro users)
- Profile picture/Avatar
- Full name
- Headline (Short Bio) (Max 100 characters)
- Location (Just below bio)
- Number of connections
- If user clicks on connections button he can see all the people he is connected to
- Edit profile(pen icon)
- Settings icon(at the top right)
- Tab navigation: Activities, About, Work, Posts
3. There are 4 tabs: Activities, About, Work, Posts
  1. Activities Tab:
  - Displays a chronological feed of user activity
  - Includes:
    - Events the user is attending
    - Posts the user has liked
    - Communities the user has joined
    - Posts the user has shared or interacted(likes, comments) with
    - Events the user has saved
    - Events the user is attending
    - Discussions the user has started
    - Live sessions the user has joined
  - Each activity card includes timestamp, relevant entity (user/community/event), and a short preview of the content

  2. About Tab:
    - Displays detailed personal and professional information
    - Includes:
      - About Me (description/bio with "Read more") (Max 1500 characters)
      - Experience (list of roles with company, duration, type, location and location type(onsite, remote, hybrid))
      - Education (institutions, degrees, course, details, and duration)
      - Experience and education description cannot be more than 1000 characters
      - Skills (tag-based skills)
      - Social links (Github, LinkedIn, Instagram, Twitter)
    - Each experience and education section can be expanded to view more details if it is long

  3. Work Tab:
    - Displays projects or work added by the user
    - Each work item includes:
      - Title and brief description
      - Respective link like figma, github, website, etc
      - If the user clicks on the link (added in work) the link should redirect him to the respective site on the default browser in his mobile
      - Associated user or collaborator
      - Tags (e.g., UX, Case Study, Web Design)
      - Media preview (images or links)
      - Engagement metrics (likes, comments, reposts, etc.)
      - User can add new work using "Add Work" button
      - Option to scroll through multiple work entries
  4. Posts Tab:
    - Displays posts created by the user
    - Highlights (Specific posts selected by user from his posted ones) (On the top just below the 4 tabs and just above posts created by user)
    - Includes:
      - Text content with "Read more" option
      - Media (images/videos)
      - Engagement metrics (likes, comments, reposts)
      - "View All" option for expanded feed
      - Functions similar to a standard post feed but filtered to user's own content

2. Edit Profile
1. User taps "Edit Profile" button on own profile
2. Editable fields:
- First name, Last name (Each with a limit of 50 characters)
- Headline(Bio)
- Pronouns
- Location
- About me
- Avatar/profile pictures (upload new)
- Cover image (upload new)
- Experience (Each experience has pen icon which on clicking leads to the edit experience page)
- Education (Each education has pen icon which on clicking leads to the edit education page)
- Skills
- Social links
3. User taps "Save" to apply changes (Button is on the top right of the screen)
4. Changes are reflected immediately

3. Manage Experience
1. User navigates to Experience section in profile
2. User can add new experience:
- Job title (required)
- Company name
- Employment type (Full-time, Contract, Freelance, Internship)
- Start date
- End date (or mark as "I Currently work here")
- Location
- Work mode (On-site, Hybrid, Remote)
- Description (Max 1000 characters(Displayed on screen so that the user knows how much to write))
3. User can edit or delete existing experience entries
4. Experience is displayed in reverse chronological order

4. Manage Education
1. User navigates to Education section in profile
2. User can add new education:
- School/University name (required)
- Degree
- Field of study
- Start date
- End date (or mark as "I Currently study here")
- Location
- Program type (Full-time, Part-time, Online)
- Description
3. User can edit or delete existing education entries

5. Manage Skills
1. User navigates to Skills section in profile
2. User can add skills from predefined list or create new
3. User can remove skills
4. Skills are displayed as tags/chips

6. Manage Social Links
1. User navigates to Social Links section
2. User can add links for:
- LinkedIn
- X (Twitter)
- Instagram
- GitHub
3. User enters URL for each platform
4. User can edit or remove links

7. Manage Work Portfolio
1. User navigates to Portfolio section
2. User can add portfolio items by clicking on add work:
- Title (required)
- Category (UX Case Study, Side Project, Freelance Project)
- Date completed
- Description
- External URL
- Cover image
- Tags
3. User can edit or delete portfolio items by clicking on the 3 dots displayed with each post
4. Portfolio items show likes, comments and repost count

8. Highlighted/Pinned Posts
1. User can pin posts to top of profile
2. User selects posts to highlight (max 3)
3. Highlighted posts appear in dedicated section at top of profile
4. User can reorder or remove highlighted posts

9. View Stranger(non-connected) Profile
1. User taps on a profile they are not connected with (They can come to this page through a post in the feed of the profile or from a community where the profile might have posted something or through their comment on a post)
2. Limited profile view shown:
- Avatar, cover image, name, headline(Bio), location, number of connections, badges
- Three tabs: About, work, posts (same as in profile)

3. About Tab:
    - Displays detailed personal and professional information
    - Includes:
      - About Me (description/bio with "Read more") (Max 1500 characters)
      - Experience (list of roles with company, duration, type, location and location type(onsite, remote, hybrid))
      - Education (institutions, degrees, course, details, and duration)
      - Experience and education description cannot be more than 1000 characters
      - Skills (tag-based skills)
      - Social links (Github, LinkedIn, Instagram, Twitter)
    - Each experience and education section can be expanded to view more details if it is long

4. Work Tab:
    - Displays projects or work added by the user
    - Each work item includes:
      - Title and brief description
      - Respective link like figma, github, website, etc
      - If the user clicks on the link (added in work) the link should redirect him to the respective site on the default browser in his mobile
      - Associated user or collaborator
      - Tags (e.g., UX, Case Study, Web Design)
      - Media preview (images or links)
      - Engagement metrics (likes, comments, reposts, etc.)
      - User can add new work using "Add Work" button
      - Option to scroll through multiple work entries

5. Posts Tab:
    - Displays posts created by the user
    - Highlights (Specific posts selected by user from his posted ones) (On the top just below the 4 tabs and just above posts created by user)
    - Includes:
      - Text content with "Read more" option
      - Media (images/videos)
      - Engagement metrics (likes, comments, reposts)
      - "View All" option for expanded feed
      - Functions similar to a standard post feed but filtered to user's own content
6. Connection request can only be sent once; shows "Request Pending" after that
7. There are three dots at the top right of the screen, clicking on which user gets the following buttons:
  - **Connect** - To send connection request
  - **Contact No** - Only if allowed by the profile user
  - **Email** - Only if allowed by the profile user
  - **Send** - To send profile on Hatch messages to connectiond
  - **Share** - To share profile externally (To be ideated upon)
  - **Copy link** - To copy link to the profile so that it can be shared externally
  - **Mute** - To mute and hide posts/work/events from this profile to the user
  - **Block** - To block and not show any of posts/work/events/comments from this profile to the user
  - **Report** - To report the profile to the hatch admins/moderators. The admins/moderators get notified on which profiles have been reported.
8. Behavior:
  - Users can switch between tabs to explore different sections
  - All sections are scrollable
  - Interaction actions (connect, share, report, etc.) are always accessible
  - No editing capabilities are available for a stranger's profile
  - Content visibility depends on user's privacy settings (Contact number and email are not visible)
  - Message cannot be sent unless the profile is a connection

10. View Connection Profile
1. User taps on a connected user's profile
2. Full profile view(same view as a strangers profile) shown based on their privacy settings
3. There are three dots at the top right of the screen, clicking on which user gets the following buttons:
  - **Message** - To send a message to the profile
  - **Mail** - View mail id of the profile (Only if enabled by the profile)
  - **Contact number** - View contact number of the profile(Only if enabled by the profile)
  - **Send** - To send profile on Hatch messages to connections
  - **Share** - To share profile externally (To be ideated upon)
  - **Copy link** - To copy link to the profile so that it can be shared externally
  - **Mute** - To mute and hide posts/work/events from this profile to the user
  - **Block** - To block and not show any of posts/work/events/comments from this profile to the user
  - **Report** - To report the profile to the hatch admins/moderators. The admins/moderators get notified on which profiles have been reported.
  - **Disconnect** - Remove connection between the user and profile

11. Settings
1. User accesses Settings from own profile by clicking on settings icon in the top right corner of the screen
2. Settings Flow (Own Profile)

When a user navigates to Settings, they are presented with a list of configurable sections. Each section opens a dedicated screen where the user can view or update specific preferences.

---

### **Settings Home**

* Displays a list of all settings categories:

  * Company
  * Account
  * Profile
  * Privacy & Visibility
  * Notifications
  * Integrations
  * Communities & Feed
  * Security & Access
  * Campus Representative - Coming Soon. Feature not defined for MVP. Remove from Settings navigation entirely.
  * Data & Legal
  * Billing & Payments
  * Advanced

* User can tap on any option to navigate to its respective screen

---
**1. Company** : Not decided yet (Dont allow click from user right now)
**2. Account**

* User can view and edit:

  * Email address (with verification status)
  * Mobile number (with country code and verification)
  * Display language (dropdown selection)
  * Location (dropdown selection)

* Changes require tapping "Update" on the top right of the screen to save

---

**3. Profile**

* User can edit basic personal details:

  * First name
  * Last name
  * Pronouns (dropdown, user selects from the options: Mr., Ms., Mrs., Miss, Mx. (gender-neutral), Dr., Prof., Other (optional)

* Changes require tapping "Update" on the top right of the screen to save

---

**4. Privacy & Visibility**

* User controls what information is visible on their profile:

  * Toggle visibility for email, phone number, location, school, current company

* Content visibility controls:

  * Posts visibility (Everyone / Communities only / Connections only)
  * Joined communities visibility (Everyone / Communities only / Connections only / No one)
  * Contact visibility (Public / Connections / No one)
  * Email visibility (Public / Connections / No one)

* Blocked accounts:

  * List of blocked users
  * Option to unblock by toggle

---

**5. Notifications**

* Notification preferences grouped into categories:

  * General (new followers, new connections, mentions, messages)
  * Social (likes, comments, shares)
  * Community (New community posts (for communities you follow), moderator announcements, community invites)
  * Events (reminders, event registration confirmations, event suggestions)
  * Products & Launches (New launch upvotes, Comments on product)
  * Jobs & Applications (new job alerts, application status updates)
  * Security (login alerts)

* Each category has:

  * Individual toggles
  * "All" toggle for bulk control

* Bell icon indicates global mute/unmute state

---

**6. Integrations**

* User can connect or disconnect external accounts:

  * LinkedIn
  * GitHub
  * Figma

* Toggle switch enables/disables each integration

---

**7. Communities & Feed**

* User selects personalization preferences:

  * Select your Journey point message shown where user can select from various tags and these get updated as the user types(e.g., Founder, Student, Investor, etc.) (multiple selectable tags)
  * Choose your interest message shown below journey point where user can select from various tags and these get updated as the user types(e.g., Founder, Student, Investor, etc.) (multiple selectable tags)

* Feed algorithm controls:

  * Toggle for "All" notifications
  * Individual toggles for:

    * New followers
    * New connections
    * Mentions
    * Messages

---

**8. Security & Access**

* Connected Accounts:
  * View linked Google Account
* Active sessions:
  * List of logged-in devices with location
  * Option to revoke access per device

---

**9. Billing & Payments**

* Payment methods:

  * Add new payment method

* Subscription:

  * Displays current plan (e.g., Hatch Pro)
  * Option to downgrade

* Invoices:

  * List of invoices with date
  * Option to download

---

**10. Data & Legal**

* Data management:

  * Request data export

* Account actions:

  * Delete account (request-based) user gets the option to send request to delete account

* Legal:

  * View privacy policy & terms
  * View attached agreements

---

**11. Advanced**
 * Not decided yet

---

### **Behavior**

* Each settings page has:

  * Back/close option ( icon(button) on top left to move back to the edit profile page)
  * "Update" button on the top right to save changes
  * Once the user clicks update the settings are update and the user stays on the settings page only until he explicitly taps the  icon

* Changes are not applied until the user explicitly taps "Update"

* All settings are modular and independently configurable



### Profile Visibility: Profile is visible to everyone

### Connection States

| State | Description | Actions Available |
|-------|-------------|-------------------|
| Not Connected | No relationship | Connect, Message |
| Pending | Request sent, awaiting response | Withdraw Request |
| Accepted | Connected | Message, Remove Connection |
| Blocked | User is blocked | Unblock |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|Empty profile (no info filled)|show empty state prompts|"Complete your profile to stand out" - for own profile|
|Empty profile (no info filled)|show empty state prompts|"No posts yet/ No work created yet/ No experience added yet/ No education added yet" - for connections or strangers|
|First name, last name invalid characters|show error|Name can only contain letters and numbers|
|First name, last name too long (>50 chars)|limit input|max 50 characters|
|Headline(Bio) too long (>100 chars)|limit input|max 100 characters|
|About me too long (>1500 chars)|limit input|max 1500 characters|
|Avatar too large (>5MB)|compress or reject|Image too large. Max 5MB.|
|Cover image too large (>10MB)|compress or reject|Image too large. Max 10MB.|
|Invalid image format|show error|Please upload JPG, PNG, or WebP|
|Experience: end date before start date|show error|End date must be after start date|
|Experience: future start date|show error|Start date cannot be in the future|
|Education: end date before start date|show error|End date must be after start date|
|Education: future start date|show error|Start date cannot be in the future|
|Invalid social link URL|show error|Please enter a valid URL|
|Portfolio: no cover image|allow but suggest|Consider adding a cover image|
|Highlight more than 3 posts|block|You can highlight up to 3 posts|
|Connect to self|block|You cannot connect with yourself|
|Connect to blocked user|block|Cannot connect to blocked user|
|Send connection request twice|prevent duplicate|Connection request already sent|
|View profile of deleted user|show error|This user no longer exists|
|View profile of suspended user|show error|This account is suspended|
|Block already blocked user|show already blocked|User is already blocked|
|Report own profile|allow but warn|You are reporting your own profile|
|Remove connection|confirm action|Are you sure you want to remove this connection?|
|Delete account|confirm+verify|Account will be permanently deleted after 30 days|
|Linked socials(Linkedin, twitter, github) already linked to another user|show error|This account is already linked to another user|
|Network failure during profile update|save locally+retry|You are offline. Changes saved locally.|
|Profile visibility change|immediate effect|Profile visibility updated|
|Multiple rapid connection requests|debounce||
|Skill limit|max 50 skills|Max 50 skills allowed|
|Social links limit|max 10 links|Max 10 social links allowed|
|Portfolio limit|max 20 items|Max 20 portfolio items allowed|
|Experience limit|max 50 entries|Max 50 experience entries allowed|
|Education limit|max 20 entries|Max 20 education entries allowed|

## Messages

## Messages

---

## **1. Direct Message (1:1 Chat)**

### Flow

**Access & Inbox**

1. User taps "Messages" button on the top right of home screen (next to notifications)
2. Once he clicks messages button then he is redirected to inbox page and the bottom tabs disappear
3. Inbox shows list of conversations sorted by most recent activity
4. Each conversation shows:

   * Avatar
   * Name
   * Last message preview (truncated)
   * Timestamp
   * Unread count badge
5. Pinned conversations appear at top
6. Online/last seen status shown

---

### Start Direct Conversation

1. User taps "New Message"
2. User selects a user
3. Chat window opens
4. Cannot start conversation with blocked users or self

---

### Chat Window

1. Messages sorted chronologically (oldest at top)
2. Each message shows timestamp and delivery status
3. Read receipts visible (if enabled)
4. User can scroll to load older messages

---

### Send Messages

* Text message (max 5,000 characters)
* Image / Document / Audio / Location via attachment menu

---

### Message Actions

* Reply
* Copy
* Delete (own messages only)
* Forward
* Save / Share (media only)

---

### Conversation Options (Top Right)

* Mute / Unmute
* Pin / Unpin
* Search within conversation
* View shared media/files
* Delete conversation
* View profile

---

### Behavior

* Read receipts: Sent / Delivered / Read
* Online status visible (can be hidden)
* Blocked users cannot message each other

---

---

## **2. Group Chat**

### Create Group Chat

1. User taps "New Message"
2. Selects multiple users
3. Enters group name
4. Group is created with creator as admin
5. Max group size: 100 members

---

### Group Chat Flow

* Group name and avatar displayed
* All members can send messages (unless restricted by admin)
* Messages include sender name and avatar/profile picture
* Read receipts show count (e.g., "Read by 3")

---

### Send Messages

* Text (max 5,000 characters)
* Image / Document / Audio / Location

---

### Message Actions

* Reply
* Copy
* Delete
* Forward
* Save / Share (media)

---

### Group Chat Settings Flow (Split Entry Points)

#### 1. From Group Name (Top Left)  Group Info & Management

* Opens Group Info Screen

**Group Details**

* Group name (editable by admin)
* Group icon (editable by admin)
* Group description

**Members**

* View all members
* Add members (based on permission)
* Remove members (admin only)
* Leave group

**Permissions**

* Who can send messages (Everyone / Admins only)
* Who can add members (Everyone / Admins only)

**Media & Links**

* View shared media/files

**Safety**

* Report group

---

#### 2. From Top Right (Chat Settings)  Personal Preferences

* Opens Chat Settings Screen

**Notifications**

* Mute / Unmute
* Notifications: All / Mentions only

**Chat Preferences**

* Block group

---

### Conversation Options

* Mute
* Pin
* Search
* Media
* Members
* Leave group
* Delete conversation

---

### Behavior

* Admin-only actions enforced
* Personal settings apply per user
* Group auto-deletes if no members remain

---

---

## **3. Community Chat**

### Overview

* Community chat is linked to a community
* All community members can participate

---

### Access

1. User joins a community
2. User gets access to its chat

---

### Chat Flow

* Similar to group chat
* Messages include sender name and avatar
* All members can send messages

---

### Admin Controls

* Community admins can:

  * Moderate messages
  * Remove users
  * Control permissions

---

### Chat Settings

#### From Community Header

* View community info
* View members
* Report community

---

#### From Top Right (Chat Settings)

**Notifications**

* Mute / Unmute
* Notifications: All / Mentions only

**Chat Preferences**

* Leave community

---

### Conversation Options

* Mute
* Pin
* Search
* Media
* Members
* Leave community
* View community

---

### Behavior

* Leaving community removes access to chat
* If community is deleted, chat is deleted
* Moderation rules apply

---

---

## Search Conversations

1. User taps search icon in messages header
2. User enters search query
3. Results show matching conversations and messages
4. Tapping result opens conversation
5. User can view past searches and clear them by clicking on "Clear all"

---

---

## Message Content Types

| Content Type | Description        | File Size Limit  |
| ------------ | ------------------ | ---------------- |
| TEXT         | Plain text message | 5,000 characters |
| IMAGE        | Image file         | 20MB             |
| AUDIO        | Voice message      | 25MB / 10 min    |
| DOCUMENT     | PDF, DOC, etc.     | 50MB             |
| LOCATION     | Shared location    | N/A              |

---

## Conversation Types

| Type      | Participants      | Admin Control          | Linked Entity |
| --------- | ----------------- | ---------------------- | ------------- |
| DIRECT    | 2 users           | No                     | None          |
| GROUP     | 2+ users          | Yes (creator is admin) | None          |
| COMMUNITY | Community members | Community admins       | Community     |

---

---

## Edge Cases

| Edge Case | Solution| Message to show {if any}|
| ----------------------------------------- | ------------------------- | ------------------------------------- |
| Empty inbox (no conversations) |Show empty state with CTA | Start a conversation  |
| Message to blocked user | Block sending   | Cannot message this user   |
| Message to user who blocked you  | Block sending  | Cannot message this user  |
| Empty message (no content)  | Prevent send  | Please enter a message    |
| Message with only whitespace   | Prevent send   | Please enter a message |
| Message too long (>5,000 chars)    | Limit input  | Max 5,000 characters                  |
| File too large      | Reject upload | File too large. Max {limit}MB |
| Invalid file format                       | Reject upload             | Unsupported file format               |
| Upload failure                            | Retry option              | Failed to upload. Please try again    |
| Network failure during send               | Queue and retry           | Message will be sent when online      |
| Recipient deleted account                 | Block action              | This user no longer exists            |
| Conversation with self                    | Block creation            | Cannot message yourself               |
| Forward to blocked user                   | Block action              | Cannot forward to this user           |
| Forward to self                           | Allow                     | -                                     |
| Forward message from deleted conversation | Block action              | Original message no longer available  |
| Audio recording too long (>10 min)        | Auto stop recording       | Recording limit reached               |
| Multiple rapid messages                   | Rate limit                | Slow down. Please wait before sending |
| Emoji-only message                        | Allow                     | -                                     |
| Link in message                           | Generate preview          | Link preview shown                    |
| Muted conversation                        | Show badge but no alert   | Notifications muted                   |
| Pin limit exceeded                        | Restrict pin              | Max 5 pinned conversations            |
| Search with no results                    | Show empty state          | No messages found                     |
| Typing indicator for offline user         | Do not show               | -                                     |
| Read receipts disabled                    | Show delivered only       | Delivered                             |
| Delete message for everyone (within 1 hr) | Allow delete              | Message deleted                       |
| Delete message after 1 hour               | Delete for self only      | Message deleted for you               |
| Group with no members                     | Auto delete group         | Group deleted                         |
| Last member leaves group                  | Auto delete group         | Group deleted                         |
| Add member to full group (>100)           | Block action              | Group is full (max 100 members)       |
| Remove yourself from group                | Leave group               | You left the group                    |
| Group name too long (>50 chars)           | Limit input               | Max 50 characters                     |
| Duplicate group name                      | Allow                     | -                                     |
| Leave community chat                      | Auto leave with community | Left community chat                   |
| Message in deleted community chat         | Block action              | This conversation no longer exists    |
| Location permission denied                | Block access              | Location permission required          |
| Camera permission denied                  | Block access              | Camera permission required            |
| Storage permission denied                 | Block access              | Storage permission required           |
| Report message                            | Submit report             | Report submitted                      |
| Spam detection                            | Flag message              | Message flagged                       |
| Blocked user sends message in group chat | Allow visibility | Messages from blocked users are visible in groups |
| Blocked user sends message in community chat | Allow visibility | Messages from blocked users are visible in communities |
| User tries to view blocked user's profile from group | Restrict access | You have blocked this user |
| User tries to message blocked user from group | Block action | Cannot message this user |
| User is blocked but both are in same group | Allow interaction in group only | - |

## Communities

### Flow

1. Community Tab
1. User taps "Community" tab from bottom navigation
2. The bottom navigation tab is visible when user lands on the communities page. It disappears when the user scrolls down but reappears again when the user starts scrolling up.
3. User sees two sections (There is an option to switch between sections in the top left of the screen):
- **Joined Communities** - Communities user is a member of
- **Discover Communities** - Suggested/public communities to join
3. Each community shows: icon/avtar/profile image(in a circular frame), cover image, name, description, member count, currently active members, category tags
4. There is a search button on the top right of the screen. User can click on that to search communities (user can search in joined as well as discovered communities)
5. There is also a "+new" button on the top right of the screen on the right of the search button clicking on which user may get the following option:
  1. User will be redirected to the "new community" page where he can create a new community only if the user has upgraded to hatch pro.
  2. User will get a pop-up on the entire screen to upgrade to hatch pro for accessing the feature of making new communities. This pop up shows all the features user gets with "Hatch Pro" along with the feature to create communities:
    * Create Communities : Build public or private communities around any topic or interest.
    * Community Moderation : Assign moderators, approve members, and manage roles with full control.
    * Community Analytics : Track member growth, engagement, and top-performing content.
    * Community Events : Host exclusive workshops, meetups, and AMAs within your community.
    * Community Guidelines : Set custom rules and posting permissions to keep your space focused.
    * Invite via DM : Send direct invitations to people you want in your community.
6. There are three dots on the community page clicking on which the user gets the following options:
  * Mute / Unmute Community
  * Hide Community
  * Share Community
  * Send
  * Block Community
  * Help / Support

Option Flows

1. Mute / Unmute Community

* User taps Mute
* Notifications from the community are disabled
* User remains a member
* Can toggle back anytime

2. Hide Community

* User taps Hide
* Community content is removed from feed/recommendations
* Membership is not affected

3. Share Community

* Opens share pop up
* User can copy link or share externally

4. Block Community

* User taps Block
* Confirmation modal appears. On confirmation:
  * User is removed from community
  * Community content is hidden from feed of user
  * User cannot rejoin unless he himself unblocks the community

5. Help / Support

* User taps Help
* Opens Help screen with:
  * Contact Admin option (message/email)
* If user selects Contact Admin:
* Opens chat with admin OR shows admin email/contact

Behavior
All actions are user-specific
Blocking overrides mute/hide (strongest action)
Help does not affect community state, only provides support access

2. Discover Communities
1. User can browse recommended communities based on interests/roles
2. User can search communities by name or category
3. User taps on community to view details before joining

3. Join Community
1. User taps "Join" on a community
2. For **Public** communities: User joins immediately
3. For **Private** communities: Request sent, awaiting admin approval
4. After joining, community appears in "Joined Communities"

4. View Community
1. User taps on a joined community
2. Community page shows sections:
- **Feed** - Posts within the community
- **Events** - Upcoming and past events
- **About** - Community description, guidelines, members
3. Community header shows: cover image, icon/profile image/avtar, name, member count, category

5. Community Feed (Same as home feed)
1. Feed shows posts created within the community
2. Posts are sorted chronologically (most recent first)
3. Posts can include: text, images, videos, documents
4. Members can like, comment, and reshare posts (same as Home feed)
5. Posts numbers (likes, comments, reshare) are visible along with other things same as in home feed.

6. Create Post in Community
1. User taps "+ New Post/Event" FAB in community
2. User selects: **Create Post** or **Create Event**
3. User selects **Create Post** option
4. Post Editor opens with community pre-selected as audience
5. User enters content and taps "Post" on the top right of the screen
6. Post appears in community feed

7. Create Event in Community
1. User taps "Create Event" from FAB
2. Event creation form includes:
- Title (required)
- Description (Max 1000 characters)
- Start date and time, End date and time (User has to enter both start and end date and time other wise he is not allowed to create event)
- Venue/Meeting URL
- Language
- Capacity (optional)
- Speaker details (name, company, designation, intro(max 100 characters))
- Poster image
- Tags
- Guidelines (can be added via pointers with a character limit of 100 for each character)
3. User can save as Draft or Publish
4. Published events appear in Events section

8. Events Section
1. Shows upcoming and past events for the community
2. There is also a search option in the community where user can search for events if he is in event tab or search for posts if he is in feed tab.
3. User can tap on event to view details
4. User can RSVP to upcoming events by clicking on attend event
5. Event details include: title, time, venue, speaker, description, attendees

9. About Section
1. Shows community information:
- Description
- Category
- Tags
- Creator/Admin info
- Visibility (There is a pen icon in visiblity for admins if they want to change it):
  - "Public" - if anyone can find and view
  - "Private" - if its private and members can be added via invite only
- Member count
- Guidelines
- Member list
- "Who can post?" (There is a pen icon in visiblity for admins if they want to change it)
  - "Everyone" if allowed for all
  - "Only those who have access" if not allowed for all
2. Actions available:
- **Report Issue** - Report community for policy violation
- **Leave Community** - Leave the community

10. Leave Community
1. User taps "Leave Community" in About section (at the bottom of the screen)
2. If admin taps "Leave community" then he is given a warning that first he need to dismiss himself as admin then only he can leave the community.
3. Confirmation dialog shown
4. User selects options from dropdown for leaving community:
   - Not relevant to me anymore
   - Too many notifications
   - Content is low quality
   - Not active enough
   - Joined by mistake
   - Found a better community
   - Privacy concerns
   - Don't like the discussions
   - Too many promotions/spam
   - Other (option given for writing reason)
5. After confirmation, user leaves the community
6. User can rejoin later (public communities)

11. Report Community/Content
1. User taps "Report" on community page (at the bottom of the screen)
2. If admin views the community report option is replaced with edit option.
3. User selects issue category:
- Spam or excessive promotions
- Harassment or bullying
- Hate speech or offensive content
- Misinformation
- Inappropriate content
- Scam or fraud
- Impersonation
- Copyright violation
- Illegal activities
- Other
3. User provides detailed description
4. Report is submitted for review

12. Create New Community
1. User taps "+ New Community" from Community tab
2. Community creation form includes:
- Community Name (required) (Max 120 characters)
- Description (Max 1500 characters)
- Category Tags
- Profile icon
- Cover image
- Visibility: Public or Private
- Posting access: Everyone, Approved Members, Only Admins
- Moderators section with the person creating community already added as admin. He can click on edit button to add other people in the community. As soon as he clicks on edit he gets a list of all people to whom he can assign roles in community:
  * Admin
  * Moderator
  * Analyst
- After the user edits and assigns roles to people, he clicks on save roles in the top right of the screen
- If he changes roles of people and presses back button on the top left of the screen he is shown a dialog whether he wants to dicard changes or go back to assigning roles.
- Members section with the person creating community already added. He can click on invite button to send an invite on hatch messaging to other people to join the community
- As soon as he clicks on invite he gets a list of all people who he can send invite to based on his recent interactions
- After he selects the people he gets a confirmation message that an invite is going to be sent and the user can click on either "Cancel" or "Send invitations"
- Enable community events toggle and in that :
- Event creation access: Everyone, Approved Members, Only Admins
- Enable discussions toggle
- Discussion access: Everyone, Approved Members, Only Admins
3. User taps "Create" to create community
4. User can invite members after creation
5. Community is created with creator as Admin

13. Invite Members
1. Admin/creator can invite users to community
2. Search for users by name or username
3. Select users to invite
4. Invited users receive notification

14. ## Community Admin Panel Flow (Admin / Moderator / Analyst)

---

### **Accessing Admin Panel**

1. User opens a community page
2. Based on role, user sees role-based action buttons (Admin / Moderator / Analyst)
3. Clicking on these buttons navigates to respective panels

---

### **Role-Based Access**

* **Admin**

  * Can access: Admin Panel, Moderator Panel, Analyst Panel

* **Moderator**

  * Can access: Moderator Panel, Analyst Panel

* **Analyst**

  * Can access: Analyst Panel only

---

### **Admin Panel Flow** (Admin view is the same as the page one gets when creating community except that all the details are filled up)

When user (Admin) enters Admin Panel:

**Community Management**

* Edit community name
* Edit category
* Update profile icon
* Edit description

**Posting & Visibility Controls**

* Set posting access (Everyone / Approved Members / Only Admins)
* Set visibility (Public / Private)

**Roles Management**

* View roles (Admin, Moderator, Analyst)
* Only admin can click on edit button to add other people in the community. As soon as he clicks on edit he gets a list of all people to whom he can assign roles in community as:
  * Admin
  * Moderator
  * Analyst
- After the user edits and assigns roles to people, he clicks on save roles in the top right of the screen
- If he changes roles of people and presses back button on the top left of the screen he is shown a dialog whether he wants to dicard changes or go back to assigning roles.

**Members**

* View members list
* Invite members
* As soon as admin clicks on invite he gets a list of all people who he can send invite to based on his recent interactions
- After he selects the people he gets a confirmation message that an invite is going to be sent and the user can click on either "Cancel" or "Send invitations"

**Guidelines**

* Add / edit community guidelines

**Feature Controls**

* Enable/disable:

  * Community events
  * Discussions
* Control who can create events/discussions

**Save**

* Changes saved via "Save" or "Save as Draft"

---

### **Moderator Panel Flow**

When user (Moderator/Admin) enters Moderator Panel:

**Reported Content**

* View reported posts
* Remove reported post
* Dismiss reported posts from view (This means they will not be visible to moderator after this and they dismiss/ignore the report)

**Reported Comments**

* View flagged/reported comments
* Remove reported comments from the post
* Dismiss reported comments from view (This means they will not be visible to moderator after this and they dismiss/ignore the report)

**Flagged Users**

* View flagged users
* Remove user from community
* Dismiss reported users from view (This means they will not be visible to moderator after this and they dismiss/ignore the report)
---

### **Analyst Panel Flow**

When user (Analyst/Moderator/Admin) enters Analyst Panel:

**Time Filters**

* 7 Days / 30 Days / 90 Days / All Time

**Member Analytics**

* Total members (Also visible: Growth since last month)
* New members (Also visible: Growth since last month)
* Active members (Also visible: percentage of total)
* Churn rate (Also visible: Growth since last month)

**Growth Analytics**

* Member growth graph monthwise

**Engagement Analytics**

* Total posts (Also visible: Growth since last month)
* Avg likes/post (Also visible: Growth since last month)
* Avg comments (Also visible: Growth since last month)
* Events count (Also visible: Growth since last month)
* Most active day (Also visible: Peak hours, the duration in which most of the people were active as compared to other timings) (mathematics to be defined)

**Weekly Engagement**

* Day-wise activity

**Event Analytics**

* Events this month (Also visible: Growth since last month)
* Avg attendance (Also visible: Growth since last month)
* Attendance rate (Also visible: Growth since last month)

**Top Content**

* Top posts (Only one post visible, can click on view all to view all posts)
* Top contributors (Only one post visible, can click on view all to view all posts)

---

### **Community Page Role Buttons (Important)**

* Community page shows role-based buttons:

  * Admin
  * Moderator
  * Analyst

* Clicking each button opens respective panel

* Access rules:

  * Admin  can access all three
  * Moderator  can access Moderator + Analyst
  * Analyst  can access only Analyst

---




### Community Visibility

| Visibility | Join Behavior | Content Visibility |
|------------|---------------|-------------------|
| Public | Anyone can join immediately | Visible to all members |
| Private | Join request requires admin approval | Visible only to members |

### Member Roles

| Role | Permissions |
|---|---|
| Member | View content, create posts (if allowed), join events |
| Approved Member | Same as Member, approved by admin for private communities |
| Moderator | Moderate content: remove posts/comments, manage flagged users, view analytics |
| Analyst | View-only access to analytics and insights |
| Admin | Full control: edit community, manage roles, manage members, control settings, moderate content, view analytics |

### Role Limits (enforced at application layer)
- Maximum 5 Admins per community
- Maximum 15 Moderators per community
- Maximum 25 Analysts per community


### Posting Access

| Access Level | Who Can Post |
|--------------|--------------|
| Everyone | All community members |
| Approved Members | Only approved members and admins |
| Only Admins | Only admins can post |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|Join full community (member limit)|block join|Community is full|
|Join community you're already in|show joined state|You are already a member|
|Private community join rejected|notify user|Your request to join was declined|
|Post in community without permission|block post|You don't have permission to post|
|Create event without permission|block|You don't have permission to create events|
|Event at full capacity|block RSVP|Event is full|
|RSVP to past event|block RSVP|This event has already ended|
|Delete community with members|confirm action|Community will be permanently deleted|
|Leave as only admin|transfer admin or delete|Transfer admin role before leaving|
|Report own community|allow but warn|You are reporting your own community|
|Duplicate community name|allow|Community name already taken by another|
|Community name too long (>100 chars)|limit input|max 100 characters|
|Description too long (>5,000 chars)|limit input|max 5,000 characters|
|No category selected|allow but suggest|Consider adding a category|
|Invalid event time (end before start)|show error|End time must be after start time|
|Past event start time|show error|Start time cannot be in the past|
|Event capacity negative|show error|Capacity must be positive|
|Speaker details incomplete|allow but suggest|Consider adding speaker details|
|No guidelines|allow|Guidelines are optional|
|Network failure during post|save draft+retry|You are offline. Post saved as draft.|
|Community deleted while viewing|redirect+show error|This community no longer exists|
|Post deleted by admin while viewing|show error|This post has been removed|
|Banned user tries to join|block|You have been banned from this community|
|Banned user tries to post|block|You have been banned from this community|
|Multiple join requests (rapid taps)|debounce|Request already sent|
|Event with no end time|allow|End time optional|
|Draft event visibility|only visible to creator|Draft saved|
|Published event to draft|allow admin only|Event unpublished|
|Member count not updating|refresh on action|Member count updated|
|Leave and rejoin (public)|allow|Welcome back|
|Leave and rejoin (private)|new approval required|Join request sent|
|Invite banned user|block|Cannot invite banned user|
|Invite already member|show already member|User is already a member|
|Delete post with comments|delete post+cascade|Post deleted|
|Community with no posts|show empty state|"No posts yet. Be the first to post!"|
|Community with no events|show empty state|"No events scheduled"|
| Moderator tries to access Admin panel          | Restrict access        | You do not have permission          |
| Analyst tries to access Moderator/Admin panel  | Restrict access        | You do not have permission          |
| Admin removes own admin role                   | Prevent action only if there is no other admin, otherwise allow       | Cannot remove your own admin access(Only if there is no other admin in the community) |
| Removing last admin from community             | Block action           | At least one admin required         |
| Duplicate community name                       | Allow but show warning | This name already exists            |
| Empty required fields (name/description)       | Prevent save           | Please fill required fields         |
| Invalid category selection                     | Prevent save           | Please select a valid category      |
| Too many moderators assigned  (Dont allow more than 15)                 | Limit roles            | Maximum moderators reached    (dont allow more than 15)      |
| Too many admins assigned  (Dont allow more than 5)                 | Limit roles            | Maximum admins reached    (dont allow more than 5)      |
| Too many analysts assigned  (Dont allow more than 25)                 | Limit roles            | Maximum analysts reached    (dont allow more than 25)      |
| Removing user not in community                 | Ignore action          | User not found                      |
| Reported post already deleted                  | Hide from list         | Post already removed                |
| Reported user already removed                  | Hide from list         | User already removed                |
| No analytics data available                    | Show empty state       | No data available                   |
| Network error on save                          | Retry                  | Failed to save. Try again           |
| Permission conflict (role changed mid-session) | Refresh state          | Permissions updated                 |
| Large member list load                         | Lazy loading           | -                                   |
| Analyst tries to edit data                     | Restrict action        | View-only access                    |

## Events

## Events - User Flow (Hatch)

### Overview
The Events section allows users to discover, attend, manage, and interact with events across the platform.

---

### Events Tab (Entry Point)

**Flow**
1. User taps **Events** from bottom navigation
2. Default screen: **Discover Events**
3. Top toggle:
   - Discover (User can see all events here)
   - My Events (Here user can see all the events which he is attending)
4. User can view Events under different headings mainly:
  - Hatch Events
  - Community Events

**Filter 1** (As tags in bottom pop-up - Applicable for both Discover as well as My Events)
1. If user clicks on the filter button in the top right, he gets a pop-up from the bottom with the following filters:
 1. Category
  - Design
  - Marketing
  - Engineering
  - Product
  - Data & AI
  - Finance
  - Career
 2. Event Type
  - Hackathon
  - Workshop
  - Webinar
  - Meetup
  - Panel
  - Podcast
  - Bootcamp
 3. Price
  - All
  - Paid
  - Free
 4. Community
  - When the user clicks on this filter he gets a list of all the communities he is a member of
  - If he is not joined in any of the communities then he gets a list of all the Hatch communities on the basis of member count in each community
 5. User can apply none or all from the 4 filters above.
 6. If no events match the above filters applied, user is shown "No Events found with the current filters" and below that he gets a list of all the recommended events

**Filter 2** (As tags - Applicable for both Discover as well as My Events)
- All
- Live
- Upcoming
- Past
- Saved
- All these filters can be applied in addition to **Filter 1** and they are always visible on the page, exept for the page when there is no match for the filter.
- Also if there is no match for **Filter 2**, then user is shown "No Events found with the current filters" and below that he gets a list of all the recommended events


**Sections**
- All events
- Mega Events
- Cohort-Based Courses
- AMA Section
- Workshops
- Career
- All above sections have a view all button which when clicked on opens the list of events of that section only

**Event Card Includes**
- Poster image
- Title
- Date, time and Day
- Attendee count
- Cards displayed on each event card:
  - `View Event` (not joined) (Shown when the user toggles to "Discover")
  - `Attending` (joined) (Shown when the user toggles to "My events") 
- When the user clicks at any place on the event card, he is redirected to the full page event view of the event with all the details and specifications
- 3-dot menu ()

---

### Filters Bottom Sheet

**Flow**
1. User taps filter chip (e.g., "All")
2. Bottom sheet opens

**Options**
- All
- Mega Events
- AMA Section
- Workshops
- Career
- Cohort

**Behavior**
- Selecting filter updates event list
- User remains on same screen

---

### Discover Events

**Flow**
1. User scrolls through events
2. Events grouped by type

**Sorting**
- Upcoming first
- Then live events
- Past events excluded

**Actions**
- Tap event card  Open Event Detail
- If user is not attending event, then he is shown the tag of: `View Event`
- Tap 3-dot menu ()

---

### My Events

**Flow**
1. User switches to **My Events**
2. Displays:
   - Events user is attending

**Card Behavior**
- Tag shows `Attending`
- "View Event" Tag
- User can directly click on the card to view event details

---

### Event Detail Page

**Sections**
- Header (poster, title, speaker)
- Key info (day, date, time, platform (Google meet, zoom, etc) with clickable link)
- Attendees (count, avatars/profile pics, seats left)
- Post info (user(who created the event) + on which community)
- About (expandable description)
- Event details (language, duration, custom fields, venue (User can mention the platform if the event is being held online))
- Guest (speaker card)
- Guidelines (rules list)
- CTA to "Withdraw", if the user wants to withdraw from the event. This leads to an increase in the number of seats left by 1 for each person withdrawing from the event.

---

### RSVP / Attend Event

**Flow**
1. User opens event detail
2. User taps **Attend**

**System Behavior**
- Checks capacity
- Confirms instantly

**Result**
- Status  `Attending`
- Added to **My Events**

---

### Withdraw from Event

**Flow**
1. User taps **Withdraw** option when viewing the entire event details.
2. Confirmation - User gets warning that "Do you really want to withdraw from this event?". If the user clicks "Yes" then:
  - He is removed from event (attendee count decreases in the frontend as well as the database)
  - Slot freed

---

### 3-Dot Menu ()

**Normal User**
- Share Event
- Save / Unsave Event
- Report Event
- If the user clicks on report event then he gets a dialog with options for why he wants to report event:
- User selects issue category:
  * Spam or excessive promotions
  * Harassment or bullying
  * Hate speech or offensive content
  * Misinformation
  * Inappropriate content
  * Scam or fraud
  * Impersonation
  * Copyright violation
  * Illegal activities
  * Other
3. User provides detailed description
4. Report is submitted for review

**Attending User**
- Share Event
- Unsave Event
- Withdraw
- Report Event

**Creator / Admin**
- Edit Event
- Share Event
- Cancel Event
- Delete Event

---

### Save / Bookmark Event

**Flow**
1. User taps Save
2. Event added to **Saved**

**Behavior**
- Tap again  Unsave

---

### Edit Event (Admin / Creator)

**Flow**
1. User taps **Edit Event**
2. Opens pre-filled form

**Editable Fields**
- Title
- Time
- Description
- Poster
- Speaker
- Guidelines

**Result**
- Updates saved
- Notify attendees (if major change)

---

### Event Owner View

**Additional Controls**
- Edit Event
- Withdraw (if attending)

---

### Attendee Logic

- Shows current vs max capacity
- Displays remaining seats

**Behavior**
- If full RSVP disabled (User cannot click attend event) (A message is shown that the event is full)

---

### Event States

| State      | Description              | UI Behavior          |
|------------|--------------------------|----------------------|
| Upcoming   | Not started              | RSVP enabled         |
| Live       | Ongoing                  | Show join link       |
| Full       | Capacity reached         | RSVP disabled        |
| Attending  | User joined              | Green badge          |
| Past       | Event ended              | View only            |
| Cancelled  | Cancelled by creator     | Disabled interaction |

---

### RSVP States

| Status      | Description              |
|-------------|--------------------------|
| Not Joined  | Default state            |
| Attending   | User confirmed           |
| Withdrawn   | User left event          |

---

### Edge Cases

| Case | Solution | Message |
|------|--------|--------|
| Event full | Disable RSVP | Event is full |
|RSVP to past event|block RSVP|This event has already ended|
| Event deleted | Remove from lists | Event no longer available |
| Double withdraw | Ignore | Already withdrawn |
| Network failure | Retry | Check connection |
| Missing speaker | Hide section | - |
| No attendees | Show empty state | Be the first to join |
| Invalid link | Disable redirect | Link unavailable |
| Past event in discover | Filter out | - |
| Saved event deleted | Remove | Event removed |
| Time updated | Notify users | Event time updated |
|Double RSVP (already attending)|show attending state|You are already attending|
|Withdraw from past event|Don't allow|Event has already ended|
|Create event in past|show error|Start time cannot be in the past|
|End time before start time|show error|End time must be after start time|
|Zero or negative capacity|show error|Capacity must be at least 1|
|No title|block publish|Please enter event title|
|No start time|block publish|Please select a start time|
|Invalid meeting URL|show error|Please enter a valid URL|
|Poster too large (>10MB)|compress or reject|Image too large. Max 10MB.|
|Speaker search with no results|allow manual entry|Enter speaker details manually|
|Cancel event with no attendees|notify creator only|Event cancelled|
|Cancel event with attendees|notify all attendees|Event cancelled notification|
|Delete draft event|allow without confirmation|Draft deleted|
|Delete published event|confirm action|Event will be permanently deleted|
|Edit event time after RSVPs|notify attendees|Event time has been updated|
|Network failure during RSVP|save locally+retry|You are offline. RSVP saved.|
|Event from deleted community|show error|This community no longer exists|
|Event from banned community|hide event|Event not available|
|Saved event deleted|remove from saved|Event no longer available|
|Rewind shows upcoming event|correct filter|Only past events shown|
|Discover shows past event|correct filter|Only upcoming events shown|
|Multiple rapid RSVPs|debounce|RSVP already processing|
|Custom details too long|limit input|max 500 characters per field|
|Guideline too long (>1,000 chars)|limit input|max 1,000 characters|
|Tag limit|max 10 tags|Max 10 tags allowed|
|Language not in list|allow custom entry||
|Duration doesn't match time difference|warn but allow|Duration doesn't match event times|
|Event with no attendees|show empty state|"No attendees yet"|
|Speaker cancels|update event+notify|Speaker has been removed|
|Recurring events|not supported (v1)|Feature not available|
|Timezone handling|show in user's local timezone|Event time shown in your timezone|
|Export event to calendar|allow download|Calendar file downloaded|
|Share event|allow share externally|Share link copied|
|Report event|submit report|Report submitted|

---

### Behind-the-Scenes Logic

- Attending stored as user-event relation
- Capacity validated before RSVP
- Discover API  upcoming events only
- My Events  attending events only
- Role-based permissions:
  - User
  - Attendee
  - Creator/Admin
- Real-time seat updates
- Conditional UI rendering based on state

## Work

### Flow

1. Work Tab
1. User taps "Work" tab from bottom navigation
2. User sees:
- **Job Feed** - Personalized job listings
- **Job Preferences** - Filter settings
3. Jobs are displayed as cards showing: title, company, location, salary, work mode, tags

2. Job Feed
1. Feed shows job listings based on user preferences
2. Jobs sorted by relevance and recency
3. Each job card shows:
- Company logo and name
- Job title
- Employment type (Full-time, Contract, Internship)
- Work mode (Remote, Hybrid, On-site)
- Location
- Salary range
- Skills required
- Urgency tag (if "HIRING URGENTLY")
- Posted date
4. User can scroll to load more jobs

3. Job Preferences
1. User taps preferences icon to set job search criteria:
- **Job Role** - Desired position/title
- **Location** - Preferred location
- **Salary Range** - Min and max (LPA)
- **Only Remote** - Filter for remote jobs only
- **Only Highly Responsive** - Filter for active recruiters
2. Preferences are saved and applied to job feed
3. User can update preferences anytime

4. Job Detail Page
1. User taps on a job card to view full details:
- Company info (logo, name, verified badge)
- Job title
- Employment type
- Work mode
- Location
- Salary range with currency
- Visa sponsorship status
- Full job description (HTML)
- Required skills
- Urgency tag
- Recruiter activity status
- Posted date
2. Actions available:
- **Apply** - Submit application
- **Save** - Bookmark job for later
- **Share** - Share job externally

5. Apply for Job
1. User taps "Apply" on job detail page
2. Application form may include:
- Resume upload (or use profile)
- Cover letter (optional)
- Additional questions (if set by recruiter)
3. User submits application
4. Application status set to "Applied"
5. Confirmation message shown
6. Recruiter notified of new application

6. Save Job
1. User taps bookmark icon to save job
2. Job added to "Saved Jobs" list
3. User can access saved jobs from profile
4. Tapping again removes from saved

7. Company Profile
1. User taps on company name from job listing
2. Company page shows sections:
- **Overview** - Description, tagline, industry tags, website
- **People** - Employees on platform
- **Open Jobs** - Current job listings
3. Company info includes:
- Logo and cover image
- Name and verified badge
- Tagline
- About description
- Website URL
- Employee count range
- Investment stage
- Follower count
- Social links (LinkedIn, X, Instagram)
- Locations
4. Actions:
- **Follow** - Follow company for updates
- **Share** - Share company profile

8. Follow Company
1. User taps "Follow" on company profile
2. User receives updates about new jobs and posts
3. Follower count increases
4. Tapping again unfollows

9. Create Job Posting (Company Admin)
1. Company admin taps "+ New Job"
2. Job creation form:
- **Title** (required)
- **Employment Type** - Full-time, Contract, Internship
- **Work Mode** - Remote, Hybrid, On-site
- **Location**
- **Salary Range** - Min, Max, Currency, Period
- **Visa Sponsorship** - Available, Not Available
- **Description** (rich text editor)
- **Skills Required**
- **Urgency Tag** - None, Hiring Urgently
3. User can save as **Draft** or **Publish**
4. Published jobs appear in job feed

10. Manage Job Applications (Recruiter)
1. Recruiter views applications for their job postings
2. Can see: applicant info, resume, cover letter, answers
3. Can update application status:
- Applied
- Under Review
- Shortlisted
- Interview
- Offered
- Rejected
4. Applicants notified of status changes

11. Application Status Tracking (Job Seeker)
1. User can view their applications from profile
2. Each application shows:
- Job title
- Company name
- Applied date
- Current status
3. User receives notifications for status updates

### Employment Types

| Type | Description |
|------|-------------|
| Full-time | Permanent, full-time position |
| Contract | Fixed-term contract |
| Freelance | Freelance/project-based |
| Internship | Intern position |

### Work Modes

| Mode | Description |
|------|-------------|
| Remote | Work from anywhere |
| Hybrid | Mix of office and remote |
| On-site | Work from office |

### Application Statuses

| Status | Description |
|--------|-------------|
| Applied | Application submitted |
| Under Review | Recruiter reviewing |
| Shortlisted | Selected for next round |
| Interview | Interview scheduled |
| Offered | Job offer made |
| Rejected | Application not selected |

### Other Cases

|Edge Case|Solution|Message to show {if any}|
|---------|--------|--------|
|Empty job feed|show empty state|"No jobs match your preferences"|
|Apply to closed job|block apply|This position is no longer open|
|Apply to same job twice|show already applied|You have already applied|
|Save already saved job|toggle save|Job removed from saved|
|Invalid salary range (min > max)|show error|Minimum salary cannot exceed maximum|
|Negative salary|show error|Salary cannot be negative|
|No job title|block publish|Please enter job title|
|No description|block publish|Please enter job description|
|Description too long (>10,000 chars)|limit input|max 10,000 characters|
|Company not verified|show unverified badge|Company not verified|
|Job from deleted company|hide job|Job no longer available|
|Recruiter inactive for 30+ days|show warning|Recruiter may be inactive|
|Apply without resume|allow (use profile)|Application submitted with profile|
|Resume too large (>10MB)|compress or reject|Resume too large. Max 10MB.|
|Invalid resume format|show error|Please upload PDF, DOC, or DOCX|
|Network failure during apply|save locally+retry|You are offline. Application saved.|
|Status update notification|send push notification|Application status updated|
|Multiple locations for job|allow multiple|Support multiple locations|
|Salary not disclosed|show "Not Disclosed"|Salary not disclosed|
|Visa not available|show visa status|Visa sponsorship not available|
|Follow already followed company|toggle follow|Unfollowed company|
|Company with no jobs|show empty state|"No open positions"|
|Company with no employees|show empty state|"No employees on platform"|
|Delete job with applications|notify applicants|Job posting has been closed|
|Edit job after applications|allow+notify applicants|Job details updated|
|Job search with no results|show empty state|"No jobs found for '{query}'"|
|Filter with no results|show empty state|"No jobs match these filters"|
|Multiple rapid applications|debounce|Application already processing|
|Application for deleted job|show error|Job no longer exists|
|Expired job (posted >90 days)|show warning|This job was posted over 90 days ago|
|Salary currency mismatch|show both|Salary shown in original currency|
|Skill limit per job|max 20 skills|Max 20 skills allowed|
|Location limit per job|max 5 locations|Max 5 locations allowed|
|Duplicate company claim|prevent|Company already claimed|
|Verify company|admin approval required|Verification pending|
|Report job|submit report|Report submitted|
|Report company|submit report|Report submitted|

## Company

### Overview

The Company section allows users to discover companies, follow their updates, explore jobs, connect with team members, and create/manage their own company presence.

---

### Company Tab (Entry Point)

**Flow**
**Option 1 (Admin Users)**
1. User can click on company button in the profile settings to come to the profile page.
2. Switches to the **Company** tab
3. System displays available companies

**Option 2 (Non-Admin Users)**
1. User taps **Search** from bottom navigation
2. Types company name in the search bar
3. Company appears in search results
4. User taps on the company to open Company Profile page

**States**

#### Companies Available
- List of company cards displayed (All the companies of which user is an admin are displayed)
- User can tap any company card to open Company Profile

#### No Company Created
- Empty state displayed
- CTA:
  - `Create a Company`

---

### Create Company

#### Entry Points

**Option 1**
1. User taps **Create a Company** from Company empty state

---

#### Company Creation Form

##### Fields

- Company Logo
- Company Banner
- Company Name
- Description (Bio - Max 100 characters)
- Industry
  - Search + selectable tags

- Company Size
  - Only Me
  - 1-5
  - 5-10
  - 10-20
  - 20-50
  - 50+

- Company Type
  - Startup
  - SMB
  - Enterprise
  - Education
  - Non-Profit

- Website URL

- Locations
  - Search + selectable cities 

- Social Links
  - LinkedIn
  - X (Twitter)
  - Instagram
  - GitHub

- Investment Stage
  - Seed
  - Series A
  - Series B
  - Growth
  - IPO
  - Acquired

- Culture Media
  - Upload images/videos to show company culture

- Benefits
  - Search + selectable tags

---

#### Create Company Flow

**Flow**
1. User fills company information
2. Uploads branding assets
3. Adds locations and socials
4. Taps **Create**
5. User becomes Company Admin
6. Company can be created by just the above user flow only and it will be visible for all users (In version 1)
7. In version 2 the company page will hold a verified badge only if the creator enters the website URL and it will be verified by Hatch moderators.

---

### Company Listing

**Flow**
1. User opens Company tab
2. Scrolls through company cards
3. Company cards display key information
4. User taps company card

---

#### Company Card Includes

- Company banner
- Company logo
- Company name
- Short description
- Tags (AI, SaaS, Fintech, etc.)
- Followers count
- Mutual connections preview

**CTA**
- View Company

---

### Company Profile

**Flow**
1. User opens a company profile
2. Visible on company page:
  - Company banner
  - Company logo
  - Company name
  - Short description
  - Tags (AI, SaaS, Fintech, etc.)
  - Location
  - No. of employees
  - Followers count
  - Mutual connections preview
  - A "+" button near the name on the right side to follow the company
  - Options icon which when clicked on creates a pop-up
3. Also there are 4 tabs:
  - Overview
  - People
  - Jobs
  - About
4. Default tab: Overview

---

#### Tabs

- Overview
- People
- Jobs
- About

---

### Overview Tab

#### Highlights 
- Only some highlights(Can be posts or blogs) are shown, user can scroll to the right to view others. He can also click on "View all" button near the highlights heading to view all highlights
- Shows all the posts along with likes, comments and repost count
- All highlights are shown in card format with name of the author, heading, date posted, description, likes and comment count
- If the user clicks anywhere on the highlight he is directly taken to the full view of the post where he can see the entire post(Along with feature and content) and by scrolling down he can also see the comments

#### Posts
- Only some posts are shown, user can scroll to the right to view others. He can also click on "View all" button near the Posts heading to view all highlights
- Shows all the posts along with likes, comments and repost count
- All posts are shown in card format with name of the author, heading, date posted, description, likes and comment count
- If the user clicks anywhere on the post he is directly taken to the full view of the post where he can see the entire post(Along with feature and content) and by scrolling down he can also see the comments

#### Blogs
- Only some blogs are shown, user can scroll to the right to view others. He can also click on "View all" button near the Blogs heading to view all highlights
- Shows all the blogs along with likes, comments and repost count
- All blogs are shown in card format with name of the author, heading, date posted, description, likes and comment count
- If the user clicks anywhere on the blog he is directly taken to the full view of the post where he can see the entire post(Along with feature and content) and by scrolling down he can also see the comments


#### Community
- Associated communities
- Only some communities are shown, user can scroll to the right to view others. He can also click on "View all" button near the communities heading to view all highlights
- All communities are shown in card format with name of the community, icon, banner, description, Member count, Category Tags, Associated connections who are members of the community
- If the user clicks anywhere on the community he is directly taken to the community page

#### Events
- Upcoming events of the company
- Only some events are shown, user can scroll to the right to view others. He can also click on "View all" button near the events heading to view all highlights
- All events are shown in card format with title of the event, banner, date and time, atendee count, and "View Event" Button to view the details of the event
- - If the user clicks anywhere on the event he is directly taken to the full view of the event where he can see all the details of the event and can also click on "attend" event to register for the event

---

### People Tab

#### People You May Know
- Recommended people associated with the company

#### Team Members
- Founders
- Employees
- Contributors

---

#### People Card Includes
##### People you may know

- It includes all the people who are the connections of the user and work in the company
- Profile picture
- Name
- Headline
- Location
- Mutual connections
- Connection count
- Badges (if applicable)
- Every user can click on "View all" button near the "People you may know" heading to view all people associated with the company (Version 1)
- In version 2 only some people of the company will be shown under the "People you may know" heading. To view all people, a user must have access to Hatch Pro
- If a user clicks on the profile of the person he is directly taken to his profile page

##### People
- It includes other people who are the connections of the user and work in the company and may hold important positions
- Profile picture
- Name
- Headline
- Location
- Mutual connections
- Connection count
- Badges (if applicable)
- Each People card has an option to send connection request to the person if the user is not connected with him
- Every user can click on "View all" button near the "People" heading to view all people associated with the company (Version 1)
- In version 2 only some people of the company will be shown under the "People" heading. To view all people, a user must have access to Hatch Pro
- If a user clicks on the profile of the person he is directly taken to his profile page

---

#### Actions

- View Profile
- Connect

---

### Jobs Tab

**Flow**
1. User opens Jobs tab inside Company Profile
2. All open jobs in the company are displayed as cards

---

#### Job Card Includes

- Job role
- Location
- Work mode (remote/on-site)
- Salary range
- Hiring signal
  - Hiring Urgently
  - Recruiter Recently Active
  - Screening Started
- Posted timeline (Posted 4 days ago)

**CTA**
- Save
- View Job

---

### About Tab

#### Company Information
- Company description (detailed)
- Mission
- Vision

#### Culture
- Uploaded culture media

#### Website
- Company website link

#### Social Links
- LinkedIn
- X
- Instagram
- GitHub

#### Locations
- Office locations
- Global presence map

---

### Follow Company

**Flow**
1. User taps Follow (+)
2. Company is added to followed companies

**Result**
- Company updates appear in feed
- Job recommendations of the company to the user appear in his feed
- Event notifications enabled for the company

---

### Company Admin Panel

Available only to Company Admins.

---

### Job Panel

**Flow**
1. Company Admin opens Job Panel
2. Views and manages company jobs
3. Company admin can click on "+" button in the top right of the screen to create a new job

---

#### Tabs

- All Jobs
- Active
- In Draft
- Closed
- Under each Tab Company admin can see the listed jobs

---

#### Filters

- 7 Days
- 30 Days
- 90 Days
- All Time
- Company admin can select one of these filters to view the jobs under a specific tab and under a specific time period (Filter)

---

#### Job States

| State | Description |
|---------|------------|
| Active | Job open for applications |
| Hiring Urgently | High-priority hiring |
| Recruiter Active | Recruiter recently active |
| Screening Started | Candidate review started |
| In Draft | Job not published |
| Hiring Paused | Hiring temporarily paused |
| Closed | Position filled |

---

#### Admin Actions

- Create Job
- Edit Job
- Delete Job
- Pause Hiring
- View Applicants

---

### Create Job

**Flow**
1. Admin taps (+)
2. Opens New Job screen

---

#### Fields

- Job Role

- Employment Type
  - Full Time
  - Contract
  - Internship
  - Co-Founder
  - Freelancer

- Work Mode
  - On Site
  - Remote
  - Hybrid

- Location (Search + selectable tags)

- Salary Range

- Visa Sponsorship
  - Available
  - Not Available

- Skills
  - Search + selectable tags

- Hiring Contact

- About The Job (Max 100 characters)

---

#### Publish Job Flow

1. Admin enters job information
2. Selects hiring contact
3. Adds job description
4. Taps **Post**
5. Job becomes active

---

### Job Detail (Admin View)

#### Job Summary (When a company admin clicks a particular job on the job panel he is taken to this page)

Displays:
- Total Applicants
- Shortlisted
- In Review
- Rejected

---

#### Applicants Preview

Displays:
- Applicant name
- Current role
- Quick access to profile (User can view profile of every candidate by clicking on their profile card)

---

#### Actions

- Review Applicants
- Schedule Interviews

---

### Applicants

**Flow**
1. Admin opens applicant list by clicking on "View All" option next to the applicants heading
2. Filters applicants by stage

---

#### Applicant list (Opened when user clicks on "View All" option next to the applicants heading)
The list has filter tags by clicking on which the user can filter the applicants based on:
- All
- New
- Shortlisted
- Interview
- Rejected

---

#### Applicant Card Includes

- Profile picture
- Name
- Headline
- View button
- Options button to take action on the candidate for the particular job application as: 
  - View Applicant
  - Shortlist
  - Reject
  - Schedule Interview

---

### Applicant Detail

#### Profile Information
- Name
- Headline
- Location
- Connections

#### Resume / CV
- Uploaded resume
- View resume action

#### About Me

#### Match Score Breakdown (Shown as a line whose length is a percentage out of 100 based on match)
- Skill Match
- Portfolio Relevance
- Experience Level
- Profile Completeness

#### Skills & Expertise (Visible in form of blue tags)

#### Work & Portfolio 
- Shows work of the applicant in the form of cards with the following details:
  - Title
  - Type of work
  - Duration

#### Experience of the applicant (Top 3 as uploaded by applicant while creating Hatch profile, company admin can click on view all to go to the page where all the experiences(Only experiences) of the applicant are shown)

#### Education of the applicant (Top 3 as uploaded by applicant while creating Hatch profile, company admin can click on view all to go to the page where all the educations(Only education) of the applicant are shown)

#### Social Links

---


### Interviews

**Flow**
1. Admin opens Interviews (From the applicants page he can click on the interview filter)
2. Admin reviews scheduled interviews

---

#### Tabs

- Upcoming
- Completed
- Cancelled
- The admin can view the respective candidate cards in each tab and also the duration for which the interview will be conducted or was conducted.
- Each candidate card includes name, bio of candidate, the person to which the interview has been assigned to, his connection count and an options button. The admin can click on options button to change the status of the candidate or to schedule an interview.
---

#### Interview Summary

Displays:
- Scheduled
- Completed
- Rejected

---

#### Schedule Interview 
- Admin can click on options button on candidate card to get options and then select to schedule interview

##### Fields

- Candidate
- Date
- Time

---

**Flow**
1. Admin selects candidate
2. Chooses date and time
3. Sends interview request
4. Candidate receives invitation

---

### Share Job

**Flow**
1. Admin publishes a job
2. Share screen opens

---

#### Audience
- The job will be visible on the jobs tab to everyone. But admin can also choose to share the job as a post to:
  - Everyone
  - Connections
  - Select one or multiple communities

---

#### Actions

- Post
- Share to Community
- Cancel

---

### User States

| State | Description |
|---------|------------|
| Visitor | Viewing company profile |
| Follower | Following company |
| Applicant | Applied to company jobs |
| Company Admin | Managing company |
| Hiring Manager | Managing recruitment |

---

### Edge Cases

| Case | Solution | Message |
|---------|---------|---------|
| No companies available | Show empty state | No companies found |
| Company creation fails | Retry | Unable to create company |
| Missing required fields | Block submission | Please complete all required fields |
| Duplicate company name | Prevent creation | Company already exists |
| Invalid website URL | Validation | Invalid website URL |
| Job published without recruiter | Block publish | Select hiring contact |
| Applicant profile unavailable | Hide profile | Profile unavailable |
| Resume missing | Disable preview | Resume not uploaded |
| Interview time conflict | Block scheduling | Time slot unavailable |
| Job deleted | Remove references | Job no longer available |
| Company removed | Redirect user | Company no longer available |
| Network failure | Retry | Check connection |

---

### Behind-the-Scenes Logic

- Companies indexed using:
  - Industry
  - Size
  - Investment Stage
  - Location

- Company recommendations based on:
  - User interests
  - Followed companies
  - Skills
  - Communities

- Following a company influences:
  - Feed content
  - Job recommendations
  - Event suggestions

- Jobs automatically inherit company branding

- Applicant scoring uses:
  - Skills match
  - Portfolio relevance
  - Experience level
  - Profile completeness

- Interview scheduling integrated with recruiter workflow

- Company Admins can:
  - Manage company profile
  - Publish jobs
  - Review applicants
  - Schedule interviews
  - Share jobs to communities

## Jobs

### Overview
The Jobs section allows users to discover relevant job opportunities, set preferences, save jobs, and apply seamlessly.

---

### Jobs Tab (Entry Point)

**Flow**
1. User taps **Jobs** from bottom navigation
2. Default screen is **Empty state**, if the user has not set preferences till now for what kind of jobs he want to see
3. If the user has already set preferences, then the default screen is **Discover Jobs**

**Empty state**
1. User types the Job role for what kind of jobs he wants (e.g Product Designer). This field cannot be left empty
2. He sets his work preference from the following (He can select multiple but has to select at least one):
  1. On site
  2. Hybrid
  3. Remote
3. He selects job type from the following (He can select multiple but has to select at least one):
  1. Full-time
  2. Contract
  3. Internship
  4. Freelancer
  5. Co - Founder

**Top Navigation** (Only Visible if the user has set preferences for what kind of jobs he want to see)
- Discover
- Saved
- Applied

**Header**
- Selected role (e.g., Product Designer)
- Edit icon opens Job Preferences

---

### Job Listing (Discover)

**Flow**
1. User scrolls through job listings
2. Jobs displayed as cards grouped by company

**Job Card Includes**
- Company logo
- Company name + tagline
- Tags (AI, SaaS, Fintech, etc.)
- Role title
- Timeline of when was the job posted (e.g. 1 day ago, 1 week ago, 1 month ago, etc)
- Location + work mode
- Salary range
- Hiring signal:
  - Recruiter recently active
  - Hiring urgently
  - Screening started
- CTA buttons:
  - `Save`
  - `View Job`

---

### Job Preferences

**Flow**
1. User taps edit icon on header
2. Opens **Job Preferences screen**

**Fields**

- **Job Role**
- **Location**
- **Salary Range (min-max)**

- **Skills**
  - Search + selectable tags

- **Markets**
  - Industry tags

- **Job Type**
  - Full-time, Contract, Internship, Co-Founder, Freelancer, etc.

- **Experience**
  - Fresher
  - 1-2 Yrs
  - 3-5 Yrs
  - 6-10 Yrs
  - 15+ yrs

- **Company Size**
- 1-10
- 11-50
- 51-200
- 201-500
- 501-1000
- 1001-5000
- 5000+

- **Investment Stage**
  - Seed, Series A, Series B, Growth, IPO, Acquired, etc.

- **Remote Culture (toggle)**
  - Text Displayed - "Only show jobs at companies that are mostly or fully remote"

- **Responsiveness (toggle)**
  - Text Displayed - "Only show jobs at companies highly responsive to incoming applications"

3. User taps **Update**
4. Job feed refreshes based on preferences

---

### Job Detail Page

**Flow**
1. User taps **View Job**

**Sections**

- **Header**
  - Role title
  - Job type + work mode + salary

- **Company Info**
  - Name
  - Size
  - Description
  - Timeline of when was the job posted (e.g. 1 day ago, 1 week ago, 1 month ago, etc)

- **Key Details**
  - Location
  - Work mode
  - Visa sponsorship

- **Skills Required**
  - Tag-based list

- **Hiring Contact**
  - Recruiter card
  - Actions:
    - Connect (+)
    - More ()

- **About the Job**
  - Company intro
  - Product / context
  - Responsibilities
  - Requirements
  - What they offer

- **Bottom CTA**
  - Save
  - Apply

---

### Save Job

**Flow**
1. User taps **Save**
2. Job added to **Saved tab**

**Behavior**
- Tap again  Unsave

---

### Apply Job

**Flow**
1. User taps **Apply**
2. The job gets applied for with the user's Hatch profile and the admin of the company can see the applicant details on the Job view page as mentioned on company page earlier

**Result**
- Job added to **Applied tab**

---

### Saved Jobs

**Flow**
1. User switches to **Saved**
2. Sees bookmarked jobs

**Actions**
- View Job
- Unsave

---

### Applied Jobs

**Flow**
1. User switches to **Applied**
2. Sees jobs applied to

**State**
- Informational (no re-apply)

---

### 3-Dot Menu ()

**On Job Card / Detail**

**Normal User**
- Share Job
- Report Job
- Hide Job

**Saved Job**
- Unsave
- Share
- Report

---

### Hiring Contact Actions

- Connect with recruiter
- View profile
- More options ()

---

### Job States

| State | Description | UI Behavior |
|------|------------|-------------|
| Active | Job open | Apply enabled |
| Hiring Urgently | High priority | Highlighted |
| Recruiter Active | Recently active recruiter | Green tag |
| Screening Started | Hiring in progress | Purple tag |
| Closed | Role filled | Disable apply |

---

### User States

| State | Description |
|------|------------|
| Not Applied | Default |
| Saved | Bookmarked |
| Applied | Application submitted |

---

### Edge Cases

| Case | Solution | Message |
|------|--------|--------|
| No jobs match preferences | Show empty state | No jobs found |
| Invalid salary range (min > max) | Block update | Invalid salary range |
| No role selected | Prompt user | Please select a role |
| Network failure on save | Retry | Check connection |
| Apply link broken | Show error | Unable to open link |
| Job deleted | Remove from lists | Job no longer available |
| Job closed after viewing | Disable apply | This role is closed |
| Duplicate apply | Prevent | Already applied |
| Save spam tapping | Debounce | Processing... |
| Missing recruiter info | Hide section | - |
| Invalid location filter | Ignore filter | - |
| Preferences not saved | Retry | Unable to update |
| Toggle filters conflict | Prioritize strict filters | - |
| Saved job removed by company | Remove | Job removed |
| Applied job removed | Keep in history | Position closed |
| External apply failure | Fallback message | Try again later |

---

### Behind-the-Scenes Logic

- Job feed filtered using preferences:
  - Role
  - Location
  - Salary
  - Skills
  - Market
- Saved jobs stored per user
- Applied jobs tracked separately
- Hiring signals fetched dynamically
- Apply action tracked (even if external)
- Role-based personalization of feed
- Toggle filters:
  - Remote  filter by remote jobs
  - Responsiveness  recruiter activity score
- Debouncing for rapid actions (save/apply)
