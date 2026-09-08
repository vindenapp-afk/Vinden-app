import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge, Separator, TextField } from '@radix-ui/themes'
import {
  ArrowLeftIcon,
  Share1Icon,
  CheckCircledIcon,
  ChatBubbleIcon,
  EyeOpenIcon,
  HeartIcon,
  BookmarkIcon,
  ClockIcon,
} from '@radix-ui/react-icons'
import { Handshake, Repeat2 } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import VouchSheet from '../../components/VouchSheet.jsx'
import RateLimitToast from '../../components/RateLimitToast.jsx'
import { VOUCH_RATE_LIMIT_THRESHOLD } from '../../data/workData.js'

const STATUS_BADGE = {
  open: { label: 'Open to opportunities', color: 'blue' },
  match: { label: 'You look like a match', color: 'amber' },
  collab: { label: 'Need collaborators', color: 'orange' },
  hire: { label: 'Looking to hire', color: 'red' },
}

const VERIFY_DELAY_MS = 2500

function SkillVouchRow({ vouch }) {
  return (
    <Flex direction="column" gap="1">
      <Flex align="center" justify="between">
        <Text size="2" weight="medium">
          {vouch.skill}
        </Text>
        <Flex align="center" gap="2">
          <Text size="1" color="gray">
            Vouched by {vouch.vouchedBy}
          </Text>
          {vouch.note && (
            <Badge color="gray" variant="soft" radius="full">
              {vouch.note}
            </Badge>
          )}
        </Flex>
      </Flex>
      <Box style={{ height: 6, borderRadius: 999, background: 'var(--gray-4)', overflow: 'hidden' }}>
        <Box style={{ height: '100%', width: `${vouch.progress * 100}%`, background: 'var(--accent-9)' }} />
      </Box>
    </Flex>
  )
}

function CommentRow({ comment, nested = false }) {
  return (
    <Flex direction="column" gap="2" style={{ marginLeft: nested ? 32 : 0 }}>
      <Flex align="center" gap="2">
        <Box style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--gray-6)', flexShrink: 0 }} />
        <Text size="2" weight="bold">
          {comment.name}
        </Text>
        <Text size="1" color="gray">
          {comment.time}
        </Text>
      </Flex>
      <Text size="2" style={{ marginLeft: 36 }}>
        {comment.text}
      </Text>
      <Flex align="center" gap="3" style={{ marginLeft: 36 }}>
        <Text size="1" color="gray" className="tap-target">
          Reply
        </Text>
        <Flex align="center" gap="1">
          <HeartIcon width="13" height="13" style={{ color: 'var(--gray-9)' }} />
          <Text size="1" color="gray">
            {comment.likes}
          </Text>
        </Flex>
      </Flex>
      {comment.replies?.map((r) => <CommentRow key={r.id} comment={r} nested />)}
    </Flex>
  )
}

export default function WorkDetailScreen({
  workPosts,
  setWorkPosts,
  vouchSessionCount,
  setVouchSessionCount,
  followedWorkAuthors,
  setFollowedWorkAuthors,
}) {
  const navigate = useNavigate()
  const { id } = useParams()
  const post = workPosts?.find((p) => p.id === id)
  const following = (followedWorkAuthors || []).includes(post?.author?.name)
  const [saved, setSaved] = useState(false)
  const [vouchSheetOpen, setVouchSheetOpen] = useState(false)
  const [showRateLimitToast, setShowRateLimitToast] = useState(false)

  useEffect(() => {
    if (post?.pendingVerification) {
      const t = setTimeout(() => {
        setWorkPosts((posts) => posts.map((p) => (p.id === post.id ? { ...p, pendingVerification: false } : p)))
      }, VERIFY_DELAY_MS)
      return () => clearTimeout(t)
    }
    return undefined
  }, [post?.id, post?.pendingVerification, setWorkPosts])

  const handleVouchSubmit = ({ skills, note }) => {
    setWorkPosts((posts) =>
      posts.map((p) => {
        if (p.id !== post.id) return p
        const skillVouches = [...p.skillVouches]
        skills.forEach((skill) => {
          const idx = skillVouches.findIndex((v) => v.skill === skill)
          if (idx >= 0) {
            skillVouches[idx] = { ...skillVouches[idx], vouchedBy: skillVouches[idx].vouchedBy + 1 }
          } else {
            skillVouches.push({ skill, vouchedBy: 1, progress: 0.2 })
          }
        })
        const commentsList = note
          ? [{ id: `vouch-${Date.now()}`, name: 'You', time: 'now', text: `Vouched for ${skills.join(', ')} — ${note}`, likes: 0, replies: [] }, ...p.commentsList]
          : p.commentsList
        return { ...p, vouches: p.vouches + 1, skillVouches, commentsList }
      })
    )
    const nextCount = (vouchSessionCount || 0) + 1
    setVouchSessionCount(nextCount)
    if (nextCount >= VOUCH_RATE_LIMIT_THRESHOLD) {
      setShowRateLimitToast(true)
      setTimeout(() => setShowRateLimitToast(false), 5000)
    }
  }

  if (!post) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Work post not found.</Text>
          <Button onClick={() => navigate('/work')}>Back to Work</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const status = STATUS_BADGE[post.status]

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="bold">
            {post.category}
          </Text>
          <IconButton variant="ghost" color="gray" aria-label="Share">
            <Share1Icon width="18" height="18" />
          </IconButton>
        </Flex>

        <Box style={{ position: 'relative', height: 160, background: post.cover, flexShrink: 0 }}>
          <Text
            size="1"
            weight="medium"
            style={{ position: 'absolute', left: 16, bottom: 12, color: 'white', background: 'rgba(0,0,0,0.35)', padding: '4px 10px', borderRadius: 999 }}
          >
            {post.category}
          </Text>
        </Box>

        {showRateLimitToast && (
          <Box px="5" pt="3">
            <RateLimitToast show={showRateLimitToast} />
          </Box>
        )}

        <Flex direction="column" px="5" pt="4" gap="4">
          <Flex align="center" justify="between">
            <Flex align="center" gap="2">
              <Box style={{ width: 40, height: 40, borderRadius: '50%', background: post.author.avatarColor, flexShrink: 0 }} />
              <Flex direction="column">
                <Text size="2" weight="bold">
                  {post.author.name} @ {post.author.company}
                </Text>
                <Text size="1" color="gray">
                  {post.postedTime} · {post.viewsLabel}
                </Text>
              </Flex>
            </Flex>
            <Button
              size="2"
              variant={following ? 'soft' : 'solid'}
              color={following ? 'gray' : undefined}
              onClick={() =>
                setFollowedWorkAuthors?.((prev) =>
                  following ? prev.filter((name) => name !== post.author.name) : [...prev, post.author.name]
                )
              }
            >
              {following ? 'Following' : 'Follow'}
            </Button>
          </Flex>

          <Flex align="center" gap="2" wrap="wrap">
            <Heading size="5">{post.title}</Heading>
            <CheckCircledIcon width="18" height="18" style={{ color: 'var(--jade-9)' }} />
          </Flex>

          <Flex align="center" gap="2" wrap="wrap">
            {post.pendingVerification ? (
              <Badge color="amber" variant="soft" radius="full">
                <ClockIcon /> Will verify after publish
              </Badge>
            ) : (
              <Badge color="green" variant="soft" radius="full">
                <CheckCircledIcon /> Verified · score {post.verifiedScore}
              </Badge>
            )}
            {status && (
              <Badge color={status.color} variant="soft" radius="full" style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}>
                💼 {status.label}
                {post.statusDetail ? `: ${post.statusDetail}` : ''}
              </Badge>
            )}
          </Flex>

          <Flex align="center" gap="4">
            <Flex align="center" gap="1" className="tap-target" onClick={() => setVouchSheetOpen(true)}>
              <Handshake size={17} color="var(--gray-10)" />
              <Text size="2" color="gray">
                Vouch {post.vouches}
              </Text>
            </Flex>
            <Flex align="center" gap="1">
              <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
              <Text size="2" color="gray">
                {post.comments}
              </Text>
            </Flex>
            <Flex align="center" gap="1">
              <EyeOpenIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
              <Text size="2" color="gray">
                {post.views}
              </Text>
            </Flex>
            <Flex align="center" gap="1">
              <Repeat2 size={16} color="var(--gray-10)" />
              <Text size="2" color="gray">
                {post.reposts}
              </Text>
            </Flex>
            <IconButton
              variant="ghost"
              color="gray"
              size="1"
              style={{ marginLeft: 'auto' }}
              onClick={() => setSaved((s) => !s)}
              aria-label="Save"
            >
              <BookmarkIcon style={{ color: saved ? 'var(--accent-9)' : undefined }} />
            </IconButton>
          </Flex>

          <Flex gap="2" wrap="wrap">
            {post.tags.map((t) => (
              <Chip key={t} label={t} selected={false} />
            ))}
          </Flex>

          <Text size="2" color="gray">
            {post.description}
          </Text>

          {post.link && (
            <Text size="2" style={{ color: 'var(--accent-9)' }}>
              🔗 {post.link}
            </Text>
          )}

          <Separator size="4" />

          <Box>
            <Heading size="3" mb="1">
              Skill vouches
            </Heading>
            <Text size="1" color="gray" mb="3" style={{ display: 'block' }}>
              Peer verified
            </Text>
            <Flex direction="column" gap="3">
              {post.skillVouches.length === 0 && (
                <Text size="2" color="gray">
                  No vouches yet — be the first to vouch for a skill.
                </Text>
              )}
              {post.skillVouches.map((v) => (
                <SkillVouchRow key={v.skill} vouch={v} />
              ))}
            </Flex>
          </Box>

          <Separator size="4" />

          <Box>
            <Heading size="3" mb="3">
              Comments ({post.commentsList.length})
            </Heading>
            <Flex direction="column" gap="4">
              {post.commentsList.length === 0 && (
                <Text size="2" color="gray">
                  Be the first to comment.
                </Text>
              )}
              {post.commentsList.map((c) => (
                <CommentRow key={c.id} comment={c} />
              ))}
            </Flex>
          </Box>
        </Flex>

        <Flex align="center" gap="2" px="5" pt="3" flexShrink="0">
          <Box style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent-9)', flexShrink: 0 }} />
          <TextField.Root placeholder="Add a comment…" style={{ flex: 1 }} />
          <Button size="2">Post</Button>
        </Flex>
      </Flex>

      <VouchSheet open={vouchSheetOpen} onClose={() => setVouchSheetOpen(false)} post={post} onSubmit={handleVouchSubmit} />
    </PhoneShell>
  )
}
