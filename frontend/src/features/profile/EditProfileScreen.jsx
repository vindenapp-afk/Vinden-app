import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, PlusIcon, Pencil1Icon, LinkedInLogoIcon, TwitterLogoIcon, InstagramLogoIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

export default function EditProfileScreen({ profile, setProfile, experience, education, skills }) {
  const navigate = useNavigate()

  const [firstName, setFirstName] = useState(profile?.firstName || SELF_PROFILE.name.split(' ')[0])
  const [bio, setBio] = useState(profile?.aboutMe ?? SELF_PROFILE.aboutMe)
  const [location, setLocation] = useState(profile?.location ?? SELF_PROFILE.location)
  const [linkedin, setLinkedin] = useState(profile?.socialLinks?.linkedin ?? SELF_PROFILE.socialLinks.linkedin)
  const [x, setX] = useState(profile?.socialLinks?.x ?? SELF_PROFILE.socialLinks.x)
  const [instagram, setInstagram] = useState(profile?.socialLinks?.instagram ?? SELF_PROFILE.socialLinks.instagram)

  const experienceList = experience || SELF_PROFILE.experience
  const educationList = education || SELF_PROFILE.education
  const skillsList = skills || SELF_PROFILE.skills

  const handleSave = () => {
    setProfile?.((p) => ({
      ...p,
      firstName: firstName.trim() || p?.firstName,
      aboutMe: bio,
      location,
      socialLinks: { linkedin, x, instagram },
    }))
    navigate(-1)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Edit Profile</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Name</Text>
            <TextField.Root size="3" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Your name" aria-label="Name" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Bio</Text>
            <TextArea size="3" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} aria-label="Bio" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Location</Text>
            <TextField.Root size="3" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location" />
          </Flex>

          <Flex direction="column" gap="3">
            <Flex align="center" justify="between">
              <Heading size="4">Experience</Heading>
              <IconButton size="1" variant="soft" radius="full" onClick={() => navigate('/profile/edit/experience')} aria-label="Add experience">
                <PlusIcon />
              </IconButton>
            </Flex>
            {experienceList.map((e, i) => (
              <Flex key={i} align="center" justify="between" gap="3">
                <Flex gap="3" style={{ minWidth: 0 }}>
                  <Box style={{ width: 32, height: 32, borderRadius: 'var(--radius-3)', background: e.color, flexShrink: 0 }} />
                  <Box style={{ minWidth: 0 }}>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{e.role}</Text>
                    <Text size="1" color="gray" style={{ display: 'block' }}>{e.company} · {e.type}</Text>
                  </Box>
                </Flex>
                <IconButton size="1" variant="ghost" color="gray" onClick={() => navigate(`/profile/edit/experience/${i}`)} aria-label="Edit">
                  <Pencil1Icon />
                </IconButton>
              </Flex>
            ))}
          </Flex>

          <Flex direction="column" gap="3">
            <Flex align="center" justify="between">
              <Heading size="4">Education</Heading>
              <IconButton size="1" variant="soft" radius="full" onClick={() => navigate('/profile/edit/education')} aria-label="Add education">
                <PlusIcon />
              </IconButton>
            </Flex>
            {educationList.map((e, i) => (
              <Flex key={i} align="center" justify="between" gap="3">
                <Flex gap="3" style={{ minWidth: 0 }}>
                  <Box style={{ width: 32, height: 32, borderRadius: 'var(--radius-3)', background: 'var(--gray-4)', flexShrink: 0 }} />
                  <Box style={{ minWidth: 0 }}>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{e.school}</Text>
                    <Text size="1" color="gray" style={{ display: 'block' }}>{e.degree}</Text>
                  </Box>
                </Flex>
                <IconButton size="1" variant="ghost" color="gray" onClick={() => navigate(`/profile/edit/education/${i}`)} aria-label="Edit">
                  <Pencil1Icon />
                </IconButton>
              </Flex>
            ))}
          </Flex>

          <Flex direction="column" gap="3">
            <Flex align="center" justify="between">
              <Heading size="4">Skills</Heading>
              <IconButton size="1" variant="soft" radius="full" onClick={() => navigate('/profile/edit/skills')} aria-label="Edit skills">
                <Pencil1Icon />
              </IconButton>
            </Flex>
            <Flex gap="2" wrap="wrap">
              {skillsList.map((s) => (
                <Chip key={s} label={s} selected={false} />
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Social Links</Heading>
            <Flex align="center" gap="2">
              <LinkedInLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} aria-label="LinkedIn" style={{ flex: 1 }} />
            </Flex>
            <Flex align="center" gap="2">
              <TwitterLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={x} onChange={(e) => setX(e.target.value)} aria-label="X (Twitter)" style={{ flex: 1 }} />
            </Flex>
            <Flex align="center" gap="2">
              <InstagramLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={instagram} onChange={(e) => setInstagram(e.target.value)} aria-label="Instagram" style={{ flex: 1 }} />
            </Flex>
          </Flex>

          <Button size="3" mt="2" onClick={handleSave}>Save Changes</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
