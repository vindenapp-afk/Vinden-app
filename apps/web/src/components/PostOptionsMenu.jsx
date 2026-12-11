import { useState } from 'react'
import { AlertDialog, Button, DropdownMenu, Flex, IconButton } from '@radix-ui/themes'
import { DotsHorizontalIcon } from '@radix-ui/react-icons'
import { Share2, Bookmark, Link as LinkIcon, Pencil, Trash2, VolumeX, EyeOff, Flag } from 'lucide-react'
import { useToast } from '../state/ToastProvider.jsx'

// Shared "..." menu for a post: used on the feed card and the full post view.
// Handlers are optional; an omitted one leaves the item present but inert
// (See Less is not wired yet). `linkPath` is the in-app path of the post
// (for example /work/<id>); Copy Link copies that, not the current page.
// Share records the share (`onShare`), then opens the system share sheet or
// copies the link, and says what happened. Delete always asks for
// confirmation first.
export default function PostOptionsMenu({
  contextLabel,
  isOwn,
  saved,
  onShare,
  onSave,
  onEdit,
  onDelete,
  onMute,
  onSeeLess,
  onReport,
  linkPath,
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const toast = useToast()
  const linkUrl = linkPath ? `${window.location.origin}${linkPath}` : window.location.href
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(linkUrl)
      toast('Link copied')
    } catch {
      toast('Could not copy the link.', { tone: 'error' })
    }
  }
  const share = async () => {
    onShare?.()
    if (!navigator.share) {
      await copyLink()
      return
    }
    try {
      await navigator.share({ url: linkUrl })
    } catch (error) {
      if (error?.name !== 'AbortError') toast('Could not share this. Try Copy Link.', { tone: 'error' })
    }
  }
  return (
    <>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton size="2" variant="ghost" color="gray" aria-label={contextLabel ? `More options for ${contextLabel}` : 'More'} onClick={(e) => e.stopPropagation()}>
          <DotsHorizontalIcon />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu.Item onClick={share}>
          <Share2 size={14} /> Share
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={onSave}>
          <Bookmark size={14} /> {saved ? 'Unsave' : 'Save'}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={copyLink}>
          <LinkIcon size={14} /> Copy Link
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        {isOwn ? (
          <>
            {onEdit && (
              <DropdownMenu.Item onClick={onEdit}>
                <Pencil size={14} /> Edit
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item color="red" onClick={() => setConfirmingDelete(true)}>
              <Trash2 size={14} /> Delete
            </DropdownMenu.Item>
          </>
        ) : (
          <>
            <DropdownMenu.Item color="red" onClick={onMute}>
              <VolumeX size={14} /> Mute
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red" onClick={onSeeLess}>
              <EyeOff size={14} /> See Less
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red" onClick={onReport}>
              <Flag size={14} /> Report
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
    <AlertDialog.Root open={confirmingDelete} onOpenChange={setConfirmingDelete}>
      <AlertDialog.Content maxWidth="400px" onClick={(e) => e.stopPropagation()}>
        <AlertDialog.Title>Delete this work?</AlertDialog.Title>
        <AlertDialog.Description size="2">
          It is removed for everyone and cannot be restored. A deleted work still counts toward your free project limit.
        </AlertDialog.Description>
        <Flex gap="3" mt="4" justify="end">
          <AlertDialog.Cancel>
            <Button variant="soft" color="gray">Cancel</Button>
          </AlertDialog.Cancel>
          <AlertDialog.Action>
            <Button color="red" onClick={() => onDelete?.()}>Delete</Button>
          </AlertDialog.Action>
        </Flex>
      </AlertDialog.Content>
    </AlertDialog.Root>
    </>
  )
}
