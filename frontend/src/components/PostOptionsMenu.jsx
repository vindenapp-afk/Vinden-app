import { DropdownMenu, IconButton } from '@radix-ui/themes'
import { DotsHorizontalIcon } from '@radix-ui/react-icons'
import { Send, Share2, Bookmark, Link as LinkIcon, Pencil, Trash2, VolumeX, EyeOff, Flag, UserMinus } from 'lucide-react'

// Shared "..." menu for a post — used on the feed card and the full post
// view. Matches the Figma "More Options" (others' post) / "More Options for
// your post" (own post) bottom sheets, implemented as a dropdown menu (same
// pattern already used for Profile/Messages "..." menus in this app).
export default function PostOptionsMenu({ isOwn, onEdit, onDelete }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton size="1" variant="ghost" color="gray" aria-label="More" onClick={(e) => e.stopPropagation()}>
          <DotsHorizontalIcon />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu.Item>
          <Send size={14} /> Send
        </DropdownMenu.Item>
        <DropdownMenu.Item>
          <Share2 size={14} /> Share
        </DropdownMenu.Item>
        <DropdownMenu.Item>
          <Bookmark size={14} /> Save
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => navigator.clipboard?.writeText(window.location.href)}>
          <LinkIcon size={14} /> Copy Link
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        {isOwn ? (
          <>
            <DropdownMenu.Item onClick={onEdit}>
              <Pencil size={14} /> Edit
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red" onClick={onDelete}>
              <Trash2 size={14} /> Delete
            </DropdownMenu.Item>
          </>
        ) : (
          <>
            <DropdownMenu.Item color="red">
              <VolumeX size={14} /> Mute
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red">
              <EyeOff size={14} /> See Less
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red">
              <Flag size={14} /> Report
            </DropdownMenu.Item>
            <DropdownMenu.Item color="red">
              <UserMinus size={14} /> Disconnect
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}
