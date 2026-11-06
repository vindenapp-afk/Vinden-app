import { DropdownMenu, IconButton } from '@radix-ui/themes'
import { DotsHorizontalIcon } from '@radix-ui/react-icons'
import { Send, Share2, Bookmark, Link as LinkIcon, Pencil, Trash2, VolumeX, EyeOff, Flag, UserMinus } from 'lucide-react'

// Shared "..." menu for a post — used on the feed card and the full post view.
// Handlers are optional; an omitted one leaves the item present but inert
// (Send / See Less / Disconnect are wired in later milestones).
export default function PostOptionsMenu({
  contextLabel,
  isOwn,
  saved,
  onSend,
  onShare,
  onSave,
  onEdit,
  onDelete,
  onMute,
  onSeeLess,
  onReport,
  onDisconnect,
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton size="2" variant="ghost" color="gray" aria-label={contextLabel ? `More options for ${contextLabel}` : 'More'} onClick={(e) => e.stopPropagation()}>
          <DotsHorizontalIcon />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu.Item onClick={onSend}>
          <Send size={14} /> Send
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={onShare}>
          <Share2 size={14} /> Share
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={onSave}>
          <Bookmark size={14} /> {saved ? 'Unsave' : 'Save'}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => navigator.clipboard?.writeText(window.location.href)}>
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
            <DropdownMenu.Item color="red" onClick={onDelete}>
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
            <DropdownMenu.Item color="red" onClick={onDisconnect}>
              <UserMinus size={14} /> Disconnect
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}
