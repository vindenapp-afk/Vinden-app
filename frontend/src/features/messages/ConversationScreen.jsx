import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, DropdownMenu, Button, Heading, VisuallyHidden } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, PaperPlaneIcon, FaceIcon, Cross2Icon } from '@radix-ui/react-icons'
import { Mic, Paperclip, Video, MoreVertical, VolumeX, Flag, Ban, Users, Reply, PhoneOff } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import { getConversationById } from '../../data/messagesData.js'

// Stand-in stock images for the attachment picker, same pattern as the Home
// feed's post composer (frontend-only build, no real file/camera access).
const IMAGE_OPTIONS = [
  'linear-gradient(135deg,#F59E0B,#EF4444)',
  'linear-gradient(135deg,#374151,#111827)',
  'linear-gradient(135deg,#38BDF8,#1D4ED8)',
  'linear-gradient(135deg,#7C3AED,#DB2777)',
  'linear-gradient(135deg,#22C55E,#0EA5E9)',
]

function Bubble({ message, isGroup, onReply }) {
  const mine = message.from === 'me'
  return (
    <Flex direction="column" align={mine ? 'end' : 'start'} mb="3">
      {isGroup && !mine && (
        <Text size="1" color="gray" mb="1" ml="2">{message.sender}</Text>
      )}
      <Flex align="center" gap="1" direction={mine ? 'row' : 'row-reverse'}>
        <Box
          className="tap-target"
          onClick={() => onReply(message)}
          style={{ padding: 4, opacity: 0.5 }}
          aria-label="Reply"
        >
          <Reply size={15} style={{ color: 'var(--gray-9)' }} />
        </Box>
        <Box
          style={{
            maxWidth: '78%',
            padding: '10px 14px',
            borderRadius: 16,
            borderBottomRightRadius: mine ? 4 : 16,
            borderBottomLeftRadius: mine ? 16 : 4,
            background: mine ? 'var(--accent-9)' : 'var(--gray-3)',
            color: mine ? 'white' : 'var(--gray-12)',
          }}
        >
          {message.replyTo && (
            <Box
              mb="2"
              pl="2"
              style={{ borderLeft: `2px solid ${mine ? 'rgba(255,255,255,0.6)' : 'var(--gray-8)'}`, opacity: 0.85 }}
            >
              <Text size="1" weight="bold" style={{ display: 'block', color: 'inherit' }}>{message.replyTo.sender}</Text>
              <Text size="1" style={{ color: 'inherit', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {message.replyTo.text}
              </Text>
            </Box>
          )}
          {message.image ? (
            <Box style={{ width: 160, height: 120, borderRadius: 10, background: message.image }} />
          ) : (
            <Text size="2" style={{ color: 'inherit' }}>{message.text}</Text>
          )}
        </Box>
      </Flex>
      <Flex align="center" gap="1" mt="1">
        <Text size="1" color="gray">{message.time}</Text>
        {mine && message.read && <Text size="1" color="gray">✓</Text>}
      </Flex>
    </Flex>
  )
}

// Full-screen mock call UI — Figma's Messages frames show the phone/video
// icons but no dedicated call screen, so this is a self-contained, pragmatic
// stand-in: no real audio/video, just a "ringing" state you can end.
function CallOverlay({ open, kind, convo, onEnd }) {
  if (!open || !convo) return null
  return (
    <Box
      style={{
        position: 'fixed',
        inset: 0,
        background: 'linear-gradient(160deg,#1E1B2E,#111827)',
        zIndex: 70,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '64px 24px 48px',
      }}
    >
      <Flex direction="column" align="center" gap="3">
        <Flex
          align="center"
          justify="center"
          style={{ width: 96, height: 96, borderRadius: '50%', background: convo.avatarColor }}
        >
          {convo.type === 'community' ? <Users size={36} color="white" /> : <PersonIcon width="36" height="36" style={{ color: 'white' }} />}
        </Flex>
        <Text size="6" weight="bold" style={{ color: 'white' }}>{convo.name}</Text>
        <Text size="3" style={{ color: 'rgba(255,255,255,0.7)' }}>
          {kind === 'video' ? 'Video calling…' : 'Calling…'}
        </Text>
      </Flex>
      <IconButton
        size="4"
        radius="full"
        color="red"
        onClick={onEnd}
        aria-label="End call"
        style={{ width: 64, height: 64 }}
      >
        <PhoneOff size={26} />
      </IconButton>
    </Box>
  )
}

export default function ConversationScreen() {
  const navigate = useNavigate()
  const { id } = useParams()
  const convo = getConversationById(id)
  const [messages, setMessages] = useState(convo?.messages || [])
  const [draft, setDraft] = useState('')
  const [replyingTo, setReplyingTo] = useState(null)
  const [attachOpen, setAttachOpen] = useState(false)
  const [call, setCall] = useState(null) // null | 'voice' | 'video'
  const [muted, setMuted] = useState(false)
  const [blocked, setBlocked] = useState(false)

  if (!convo) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Conversation not found.</Text>
          <Button onClick={() => navigate('/messages')}>Back to Messages</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const isGroup = convo.type === 'community'

  const buildReplyRef = (message) => ({
    sender: message.from === 'me' ? 'You' : message.sender || convo.name,
    text: message.text || 'Photo',
  })

  const send = () => {
    const text = draft.trim()
    if (!text) return
    setMessages((prev) => [
      ...prev,
      { id: `local-${prev.length}`, from: 'me', text, time: 'Now', read: false, replyTo: replyingTo ? buildReplyRef(replyingTo) : undefined },
    ])
    setDraft('')
    setReplyingTo(null)
  }

  const sendImage = (bg) => {
    setMessages((prev) => [
      ...prev,
      { id: `local-${prev.length}`, from: 'me', image: bg, time: 'Now', read: false, replyTo: replyingTo ? buildReplyRef(replyingTo) : undefined },
    ])
    setReplyingTo(null)
    setAttachOpen(false)
  }

  return (
    <PhoneShell
      footer={
        blocked ? (
          <Flex align="center" justify="between" gap="3" px="4" py="3" flexShrink="0" style={{ borderTop: '1px solid var(--gray-4)', background: 'var(--gray-2)' }}>
            <Text size="2" color="gray">
              You&apos;ve blocked {convo.name}. Unblock to send messages.
            </Text>
            <Button size="1" variant="soft" color="gray" style={{ flexShrink: 0 }} onClick={() => setBlocked(false)}>
              Unblock
            </Button>
          </Flex>
        ) : (
        <Flex direction="column" flexShrink="0" style={{ borderTop: '1px solid var(--gray-4)' }}>
          {replyingTo && (
            <Flex align="center" justify="between" px="4" pt="2" gap="2">
              <Box pl="2" style={{ borderLeft: '2px solid var(--accent-9)', minWidth: 0 }}>
                <Text size="1" weight="bold" color="gray" style={{ display: 'block' }}>
                  Replying to {buildReplyRef(replyingTo).sender}
                </Text>
                <Text size="1" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {buildReplyRef(replyingTo).text}
                </Text>
              </Box>
              <IconButton size="1" variant="ghost" color="gray" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
                <Cross2Icon />
              </IconButton>
            </Flex>
          )}
          <Flex align="center" gap="2" px="4" py="3">
            <FaceIcon width="20" height="20" style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
            <TextField.Root
              size="3"
              placeholder="Write a message..."
              aria-label="Message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') send()
              }}
              style={{ flex: 1 }}
            />
            {draft.trim() ? (
              <IconButton radius="full" onClick={send} aria-label="Send">
                <PaperPlaneIcon />
              </IconButton>
            ) : (
              <>
                <Box className="tap-target" onClick={() => setCall('voice')} aria-label="Voice call">
                  <Mic size={20} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
                </Box>
                <Box className="tap-target" onClick={() => setAttachOpen(true)} aria-label="Add attachment">
                  <Paperclip size={20} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
                </Box>
              </>
            )}
          </Flex>
        </Flex>
        )
      }
    >
      <Flex direction="column" style={{ flex: 1 }}>
        {/* The header below already shows the contact's name visually — this
            just gives the page a real level-one heading for assistive tech. */}
        <VisuallyHidden>
          <Heading>{convo.name}</Heading>
        </VisuallyHidden>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <Flex align="center" gap="3" className="tap-target" onClick={() => (!isGroup ? navigate(`/profile/${convo.id}`) : null)} style={{ minWidth: 0 }}>
            <IconButton variant="ghost" color="gray" onClick={(e) => { e.stopPropagation(); navigate(-1) }} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Flex
              align="center"
              justify="center"
              style={{ width: 36, height: 36, borderRadius: '50%', background: convo.avatarColor, flexShrink: 0 }}
            >
              {isGroup ? <Users size={16} color="white" /> : <PersonIcon width="16" height="16" style={{ color: 'white' }} />}
            </Flex>
            <Box style={{ minWidth: 0 }}>
              <Text size="3" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {convo.name}
              </Text>
              {convo.role && <Text size="1" color="gray">{convo.role}</Text>}
              {isGroup && <Text size="1" color="gray">{convo.membersLabel} Members</Text>}
              {muted && <Text size="1" color="gray"><VolumeX size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Muted</Text>}
            </Box>
          </Flex>
          <Flex align="center" gap="3" flexShrink="0">
            {!blocked && (
              <Box className="tap-target" onClick={() => setCall('video')} aria-label="Video call">
                <Video size={20} style={{ color: 'var(--gray-9)' }} />
              </Box>
            )}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton variant="ghost" color="gray" aria-label="More">
                  <MoreVertical size={18} />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onClick={() => setMuted((m) => !m)}>
                  <VolumeX size={14} /> {muted ? 'Unmute' : 'Mute'}
                </DropdownMenu.Item>
                <DropdownMenu.Item color="red">
                  <Flag size={14} /> Report
                </DropdownMenu.Item>
                <DropdownMenu.Item color="red" onClick={() => setBlocked((b) => !b)}>
                  <Ban size={14} /> {blocked ? 'Unblock' : 'Block'}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </Flex>
        </Flex>

        <Flex direction="column" px="4" pt="4" style={{ flex: 1 }}>
          <Flex justify="center" mb="3">
            <Text size="1" color="gray">Today</Text>
          </Flex>
          {messages.map((m) => (
            <Bubble key={m.id} message={m} isGroup={isGroup} onReply={setReplyingTo} />
          ))}
        </Flex>
      </Flex>

      <BottomSheet open={attachOpen} onClose={() => setAttachOpen(false)}>
        <Text size="4" weight="bold" style={{ display: 'block', marginBottom: 4 }}>Add a photo</Text>
        <Text size="2" color="gray" style={{ display: 'block', marginBottom: 16 }}>
          Pick an image to send (stands in for a real camera/file picker).
        </Text>
        <Flex gap="3" wrap="wrap">
          {IMAGE_OPTIONS.map((bg, i) => (
            <Box
              key={bg}
              className="tap-target"
              onClick={() => sendImage(bg)}
              aria-label={`Send photo ${i + 1}`}
              style={{ width: 72, height: 72, borderRadius: 'var(--radius-3)', background: bg }}
            />
          ))}
        </Flex>
      </BottomSheet>

      <CallOverlay open={!!call} kind={call} convo={convo} onEnd={() => setCall(null)} />
    </PhoneShell>
  )
}
