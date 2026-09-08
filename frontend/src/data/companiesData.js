// Mock/static data for the Company section (public company profile pages).
// No network calls.

import { JOBS } from './jobsData.js'

export const COMPANY_TABS = ['Overview', 'People', 'Jobs', 'Culture']

const GENERIC_PEOPLE = [
  { id: 'noah-thompson', name: 'Noah Thompson', role: 'Aspiring UX Specialist at NexaSoft', avatarColor: '#0A75A6', mutual: '4 Mutual Connections' },
  { id: 'sophia-patel', name: 'Sophia Patel', role: 'Software Engineer at QuantumLeap Technologies', avatarColor: '#D21673', mutual: '8 Mutual Connections' },
  { id: 'liam-anderson', name: 'Liam Anderson', role: 'AI Enthusiast at NeXTech', avatarColor: '#167F3D', mutual: "Innovating Tomorrow's Solutions" },
]

export const COMPANIES = [
  {
    id: 'netskope',
    name: 'Netskope',
    verified: true,
    // The one company this account manages — Settings > Company already
    // deep-links here, and this flag adds a "Manage" entry point into
    // the employer-side Job Dashboard / New Job / Create Company screens.
    isOwner: true,
    tagline: 'Netskope is redefining cloud, network, and data security.',
    logo: 'linear-gradient(135deg,#2563EB,#0EA5E9)',
    location: 'San Francisco, USA',
    followersLabel: '12K Followers',
    employeesLabel: '700K+ Employees',
    website: 'www.netskope.com',
    socialLinks: { linkedin: 'linkedin.com/company/netskope', x: 'x.com/netskope', instagram: 'instagram.com/netskope' },
    locations: ['San Francisco', 'London', 'Bengaluru'],
    about:
      'Today, Netskope is redefining cloud, network, and data security to help organizations apply zero trust principles to protect data. Netskope helps customers reduce risk, accelerate performance, and get unrivaled visibility into any cloud, web, and private application activity.',
    culture:
      'We believe great security should be invisible to the people it protects. Our teams are distributed, ship fast, and default to trusting each other — with a strong bias toward writing things down.',
    cultureImage: 'linear-gradient(135deg,#1E3A8A,#2563EB)',
    highlights: [
      { id: 'h1', image: 'linear-gradient(135deg,#111827,#4B5563)' },
    ],
    postIds: ['p2'],
    blogIds: ['redesign-college'],
    community: { name: 'Founders Club', description: 'For founders building in security, infra, and dev tools to trade notes and get feedback.', members: '1.2K Members' },
    eventPreview: { title: 'Zero Trust in Practice', dateLabel: 'Thu, 12 Dec · 6:00 PM' },
    people: GENERIC_PEOPLE,
  },
  {
    id: 'lumina-ai',
    name: 'Lumina AI',
    verified: true,
    tagline: 'AI-powered Sales Automation',
    logo: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
    location: 'Global · Remote',
    followersLabel: '3.4K Followers',
    employeesLabel: '51-200 Employees',
    website: 'www.lumina.ai',
    socialLinks: { linkedin: 'linkedin.com/company/lumina-ai', x: 'x.com/luminaai', instagram: 'instagram.com/luminaai' },
    locations: ['Remote — Global'],
    about:
      "Lumina AI is building the next generation of AI Sales Copilot, led by a team from Udaan, KreditBee, Amazon, Uber and Microsoft. With over 30k users since our proof of concept launched, we're now building an ecosystem that lives everywhere — Instagram DM, WhatsApp, and native apps.",
    culture:
      "Small team, high trust, and a bias for shipping. We're training our AI with sales experts from top PE firms and sales orgs, and everyone here gets to be part of that from day one.",
    cultureImage: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
    highlights: [],
    postIds: [],
    blogIds: [],
    community: null,
    eventPreview: null,
    people: GENERIC_PEOPLE,
  },
  {
    id: 'growthhive',
    name: 'GrowthHive',
    verified: false,
    tagline: 'Growth Marketing Platform for Startups',
    logo: 'linear-gradient(135deg,#F59E0B,#F97316)',
    location: 'India · Remote',
    followersLabel: '1.1K Followers',
    employeesLabel: '11-50 Employees',
    website: 'www.growthhive.io',
    socialLinks: { linkedin: 'linkedin.com/company/growthhive', x: 'x.com/growthhive', instagram: 'instagram.com/growthhive' },
    locations: ['Remote — India'],
    about:
      'GrowthHive helps early-stage startups find product-market fit through data-driven growth marketing — channel strategy, experimentation, and reporting, all in one place.',
    culture: "We move fast and iterate in public. Comfort with ambiguity matters more than a polished resume here.",
    cultureImage: 'linear-gradient(135deg,#F59E0B,#F97316)',
    highlights: [],
    postIds: [],
    blogIds: [],
    community: null,
    eventPreview: null,
    people: GENERIC_PEOPLE,
  },
  {
    id: 'instabase',
    name: 'Instabase',
    verified: true,
    tagline: 'Instabase is a horizontal application platform',
    logo: 'linear-gradient(135deg,#EF4444,#F59E0B)',
    location: 'Bengaluru, India',
    followersLabel: '8.9K Followers',
    employeesLabel: '201-500 Employees',
    website: 'www.instabase.com',
    socialLinks: { linkedin: 'linkedin.com/company/instabase', x: 'x.com/instabase', instagram: 'instagram.com/instabase' },
    locations: ['Bengaluru', 'San Francisco'],
    about:
      "Instabase's Payments team builds the ledger and reconciliation systems that move money reliably at scale, working closely with compliance and risk across a fast-growing platform.",
    culture: 'Correctness and auditability come before cleverness on this team — we ship carefully and document everything.',
    cultureImage: 'linear-gradient(135deg,#EF4444,#F59E0B)',
    highlights: [],
    postIds: [],
    blogIds: [],
    community: null,
    eventPreview: null,
    people: GENERIC_PEOPLE,
  },
  {
    id: 'fictiv',
    name: 'Fictiv',
    verified: true,
    tagline: 'A leading tech company building the future',
    logo: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
    location: 'India · Remote',
    followersLabel: '5.2K Followers',
    employeesLabel: '51-200 Employees',
    website: 'www.fictiv.com',
    socialLinks: { linkedin: 'linkedin.com/company/fictiv', x: 'x.com/fictiv', instagram: 'instagram.com/fictiv' },
    locations: ['Remote — India', 'San Francisco'],
    about:
      'Fictiv operates a manufacturing marketplace connecting engineering teams with a global network of vetted suppliers — from quoting to order tracking.',
    culture: 'We care more about how you think through a hard flow than how polished the final pixels are.',
    cultureImage: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
    highlights: [],
    postIds: [],
    blogIds: [],
    community: null,
    eventPreview: null,
    people: GENERIC_PEOPLE,
  },
]

export function getCompanyById(id) {
  return COMPANIES.find((c) => c.id === id) || null
}

export function getJobsByCompanyId(id) {
  return JOBS.filter((j) => j.company.id === id)
}
