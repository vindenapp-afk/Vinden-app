import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, DropdownMenu, Button, Heading, VisuallyHidden } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, PaperPlaneIcon } from '@radix-ui/react-icons'
import { MoreVertical, VolumeX, Flag, Users, Reply, Paperclip } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useMediaUpload } from '../../services/media.hooks.js'
import { useSocketEmit, useSocketEvent } from '../../realtime/SocketProvider.jsx'
import {
  useThread,
  useSendMessage,
  useMarkRead,
  useConversationPrefs,
  useConversationMeta,
  useConversationPresence,
} from '../../services/messages.hooks.js'
import { dayLabel } from '../../services/messages.js'

function Bubble({ message, isGroup, onReply }) {
  const mine = message.from === 'me'
  return (
    <Flex direction="column" align={mine ? 'end' : 'start'} mb="3">
      {isGroup && !mine && message.sender && <Text size="1" color="gray" mb="1" ml="2">{message.sender}</Text>}
      <Flex align="center" gap="1" direction={mine ? 'row' : 'row-reverse'}>
        <Box className="tap-target" onClick={() => onReply(message)} style={{ padding: 4, opacity: 0.5 }} aria-label="Reply">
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
            <Box mb="2" pl="2" style={{ borderLeft: `2px solid ${mine ? 'rgba(255,255,255,0.6)' : 'var(--gray-8)'}`, opacity: 0.85 }}>
              <Text size="1" weight="bold" style={{ display: 'block', color: 'inherit' }}>{message.replyTo.sender}</Text>
              <Text size="1" style={{ color: 'inherit', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {message.replyTo.text}
              </Text>
            </Box>
          )}
          {message.image ? (
            <Box style={{ width: 160, height: 120, borderRadius: 10, background: `center / cover no-repeat url(${JSON.stringify(message.image)})` }} />
          ) : (
            <Text size="2" style={{ color: 'inherit' }}>{message.text}</Text>
          )}
        </Box>
      </Flex>
      <Flex align="center" gap="1" mt="1">
        <Text size="1" color="gray">{message.time}</Text>
        {mine && message.read && <Text size="1" color="gray">✓✓</Text>}
      </Flex>
    </Flex>
  )
}

function Thread({ conversationId }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const meId = user?.id
  const emit = useSocketEmit()

  const meta = useConversationMeta(conversationId)
  const { data } = useThread(conversationId, meId, useSocketEvent)
  const send = useSendMessage(conversationId)
  const markRead = useMarkRead(conversationId)
  const prefs = useConversationPrefs(conversationId)
  const upload = useMediaUpload()

  const [draft, setDraft] = useState('')
  const [replyingTo, setReplyingTo] = useState(null)
  const [muted, setMuted] = useState(meta?.muted ?? false)
  const [peerTyping, setPeerTyping] = useState(false)
  const [attachError, setAttachError] = useState(null)
  const typingStopRef = useRef(null)
  const bottomRef = useRef(null)
  const fileRef = useRef(null)

  const pickImage = () => fileRef.current?.click()
  const onImagePick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAttachError(null)
    try {
      const { mediaId } = await upload.mutateAsync({ file, kind: 'chat_image' })
      send.sendImage({ attachmentMediaId: mediaId, caption: draft.trim() || undefined })
      setDraft('')
    } catch (err) {
      setAttachError(err?.message || 'Could not send that image.')
    }
  }

  useConversationPresence(emit, conversationId)

  useSocketEvent('TYPING', (d) => {
    if (d?.conversationId !== conversationId || d?.userId === meId) return
    setPeerTyping(!!d.isTyping)
  })

  // Mark read whenever the newest message changes.
  const newestId = data.raw[data.raw.length - 1]?.id
  useEffect(() => {
    if (newestId) markRead.mutate(newestId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [data.messages.length, peerTyping])

  const isGroup = meta?.type === 'community' || meta?.type === 'group'
  const title = meta?.name ?? 'Conversation'

  const onDraftChange = (v) => {
    setDraft(v)
    emit('TYPING_START', { conversationId })
    if (typingStopRef.current) clearTimeout(typingStopRef.current)
    typingStopRef.current = setTimeout(() => emit('TYPING_STOP', { conversationId }), 1500)
  }

  const doSend = () => {
    const text = draft.trim()
    if (!text || send.isPending) return
    send.mutate(text)
    setDraft('')
    setReplyingTo(null)
    emit('TYPING_STOP', { conversationId })
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    prefs.mutate({ isMuted: next })
  }

  // Group day separators.
  let lastDay = null

  return (
    <PhoneShell
      footer={
        <Flex direction="column" flexShrink="0" style={{ borderTop: '1px solid var(--gray-4)' }}>
          {replyingTo && (
            <Flex align="center" justify="between" px="4" pt="2" gap="2">
              <Box pl="2" style={{ borderLeft: '2px solid var(--accent-9)', minWidth: 0 }}>
                <Text size="1" weight="bold" color="gray" style={{ display: 'block' }}>
                  Replying to {replyingTo.from === 'me' ? 'yourself' : replyingTo.sender || title}
                </Text>
                <Text size="1" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {replyingTo.text || 'Photo'}
                </Text>
              </Box>
              <IconButton size="1" variant="ghost" color="gray" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
                <PersonIcon style={{ transform: 'rotate(45deg)' }} />
              </IconButton>
            </Flex>
          )}
          {attachError && <Text size="1" color="red" px="4" pb="1">{attachError}</Text>}
          <Flex align="center" gap="2" px="4" py="3">
            <IconButton variant="ghost" color="gray" onClick={pickImage} aria-label="Attach image" disabled={upload.isPending || send.isSendingImage}>
              <Paperclip size={18} />
            </IconButton>
            <TextField.Root
              size="3"
              placeholder="Write a message..."
              aria-label="Message"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') doSend() }}
              style={{ flex: 1 }}
            />
            <IconButton radius="full" onClick={doSend} aria-label="Send" disabled={!draft.trim() || send.isPending}>
              <PaperPlaneIcon />
            </IconButton>
          </Flex>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onImagePick} aria-label="Attach image file" />
        </Flex>
      }
    >
      <Flex direction="column" style={{ flex: 1 }}>
        <VisuallyHidden><Heading>{title}</Heading></VisuallyHidden>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <Flex align="center" gap="3" style={{ minWidth: 0 }}>
            <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Flex
              align="center" gap="2"
              className={meta?.peerUsername ? 'tap-target' : undefined}
              onClick={() => meta?.peerUsername && navigate(`/profile/${meta.peerUsername}`)}
              style={{ minWidth: 0 }}
            >
              <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: meta?.avatarColor ?? 'var(--gray-6)', flexShrink: 0 }}>
                {isGroup ? <Users size={16} color="white" /> : <PersonIcon width="16" height="16" style={{ color: 'white' }} />}
              </Flex>
              <Box style={{ minWidth: 0 }}>
                <Text size="3" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</Text>
                {peerTyping ? <Text size="1" color="accent">typing…</Text> : meta?.online ? <Text size="1" color="green">online</Text> : null}
                {muted && <Text size="1" color="gray"><VolumeX size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Muted</Text>}
              </Box>
            </Flex>
          </Flex>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <IconButton variant="ghost" color="gray" aria-label="More"><MoreVertical size={18} /></IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item onClick={toggleMute}><VolumeX size={14} /> {muted ? 'Unmute' : 'Mute'}</DropdownMenu.Item>
              <DropdownMenu.Item color="red"><Flag size={14} /> Report</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </Flex>

        <Flex direction="column" px="4" pt="4" style={{ flex: 1, overflowY: 'auto' }}>
          {data.messages.length === 0 && (
            <Flex justify="center" py="8"><Text size="2" color="gray">No messages yet — say hello.</Text></Flex>
          )}
          {data.messages.map((m) => {
            const day = dayLabel(m.createdAt)
            const sep = day !== lastDay ? day : null
            lastDay = day
            return (
              <Box key={m.id}>
                {sep && <Flex justify="center" mb="3"><Text size="1" color="gray">{sep}</Text></Flex>}
                <Bubble message={m} isGroup={isGroup} onReply={setReplyingTo} />
              </Box>
            )
          })}
          {peerTyping && <Text size="1" color="gray" ml="2" mb="2">typing…</Text>}
          <div ref={bottomRef} />
        </Flex>
      </Flex>
    </PhoneShell>
  )
}

export default function ConversationScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <QueryBoundary
      key={id}
      pending={<PhoneShell><Flex justify="center" align="center" style={{ flex: 1 }}><Text color="gray">Loading…</Text></Flex></PhoneShell>}
      fallback={(err, retry) => (
        <PhoneShell>
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Conversation not found.'}</Text>
            <Button onClick={() => navigate('/messages')}>Back to Messages</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        </PhoneShell>
      )}
    >
      <Thread conversationId={id} />
    </QueryBoundary>
  )
}
