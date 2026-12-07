// Config-driven role detail forms — one entry per role, rendered generically
// by RoleDetailsStep. Field ids are aligned 1:1 with the backend `roleSchema`
// (services/api/src/modules/onboarding/schemas/onboarding.schema.ts) so
// AuthProvider.buildRolePayload can pass the values straight through. A few
// fields the form collects but the schema doesn't take (`college`,
// `description`, `company`, `location`, `currentStatus`, `projectPreferences`)
// are kept for the local profile mirror — Zod strips unknown keys server-side.

import { CAREER_GOALS, PROJECT_PREFERENCES } from './mockData.js'

export const ROLE_FORMS = {
  student: {
    title: 'Tell us about your studies',
    subtitle: 'This helps us connect you with peers and relevant career opportunities.',
    // segmented `id` = the schema field it fills.
    segmented: { id: 'eduLevel', options: ['Graduate', 'Undergraduate', 'High School'] },
    fields: [
      { id: 'college', label: 'College/University', type: 'search', placeholder: 'Search' },
      {
        id: 'field', label: 'Field of Study', type: 'select', placeholder: 'Select field',
        options: ['Computer Science', 'Business', 'Design', 'Engineering', 'Data Science', 'Other'],
      },
      {
        row: [
          { id: 'year', label: 'Year', type: 'select', placeholder: 'Select Year', options: ['1st Year', '2nd Year', '3rd Year', '4th Year', 'Final Year'] },
          { id: 'degree', label: 'Degree', type: 'select', placeholder: 'Select degree', options: ['B.Tech', 'B.Sc', 'B.A', 'M.Tech', 'M.Sc', 'MBA'] },
        ],
      },
      { id: 'collegeEmail', label: 'College email address', type: 'text', placeholder: 'College mail address' },
    ],
  },

  founder: {
    title: 'Tell us about your startup',
    subtitle: 'Connect with fellow founders and like-minded people to grow together.',
    fields: [
      { id: 'startupName', label: 'Startup name', type: 'text', placeholder: 'Vinden Inc' },
      { id: 'description', label: 'One-line Description', type: 'textarea', placeholder: 'About company' },
      {
        row: [
          { id: 'industry', label: 'Industry', type: 'select', placeholder: 'Select industry', options: ['SaaS', 'Fintech', 'Healthtech', 'E-commerce', 'AI/ML', 'Other'] },
          { id: 'stage', label: 'Stage', type: 'select', placeholder: 'Select stage', options: ['Idea', 'Pre-seed', 'Seed', 'Series A+'] },
        ],
      },
      {
        row: [
          { id: 'teamSize', label: 'Team size', type: 'select', placeholder: 'Select size', options: ['Solo', '2-5', '6-20', '21-50', '50+'] },
          { id: 'fundingStage', label: 'Funding stage', type: 'select', placeholder: 'Select stage', options: ['Bootstrapped', 'Angel', 'VC-backed'] },
        ],
      },
      { id: 'website', label: 'Website', type: 'text', placeholder: 'hatchinc.com' },
    ],
  },

  professional: {
    title: 'Tell us about your work',
    subtitle: 'Help us personalize your feed with relevant content.',
    fields: [
      { id: 'jobTitle', label: 'Job Title', type: 'text', placeholder: 'UX Architect' },
      { id: 'company', label: 'Company', type: 'text', placeholder: 'Vinden Inc' },
      {
        row: [
          { id: 'industry', label: 'Industry', type: 'select', placeholder: 'Select industry', options: ['Technology', 'Finance', 'Healthcare', 'Education', 'Other'] },
          { id: 'location', label: 'Location', type: 'location', placeholder: 'New York, NY' },
        ],
      },
      {
        row: [
          { id: 'experienceLevel', label: 'Experience', type: 'select', placeholder: 'Select experience', options: ['0-2 yrs', '3-5 yrs', '6-10 yrs', '10+ yrs'] },
          { id: 'employmentType', label: 'Type', type: 'select', placeholder: 'Full-time', options: ['Full-time', 'Part-time', 'Contract'] },
        ],
      },
      { id: 'careerGoals', label: 'Career Goals', type: 'chips', multi: true, options: CAREER_GOALS },
    ],
  },

  freelancer: {
    title: 'Tell us about your work',
    subtitle: 'Showcase your skills & services to get the best matches.',
    fields: [
      { id: 'primarySkill', label: 'Primary Skill', type: 'text', placeholder: 'UX Architect' },
      { id: 'category', label: 'Freelance Category', type: 'select', placeholder: 'Select category', options: ['Design', 'Development', 'Writing', 'Marketing', 'Consulting'] },
      { id: 'freelanceType', label: 'Freelance Type', type: 'select', placeholder: 'Full-time', options: ['Full-time', 'Part-time', 'Side gig'] },
      {
        row: [
          { id: 'minRate', label: 'Rate range (Min)', type: 'text', placeholder: '$45' },
          { id: 'maxRate', label: 'Rate range (Max)', type: 'text', placeholder: '$75' },
        ],
      },
      { id: 'portfolioUrl', label: 'Portfolio URL', type: 'text', placeholder: 'folio.com/rosalie' },
      { id: 'location', label: 'Location', type: 'location', placeholder: 'New York, NY' },
      { id: 'currentStatus', label: 'Current Status', type: 'radio', options: ['Actively Looking', 'Open to offers', 'In a break'] },
      { id: 'projectPreferences', label: 'Project Preferences', type: 'chips', multi: true, options: PROJECT_PREFERENCES },
    ],
  },
}
