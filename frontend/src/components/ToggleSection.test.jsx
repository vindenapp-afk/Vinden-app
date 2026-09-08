import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '../test/test-utils.jsx'
import ToggleSection from './ToggleSection.jsx'

const ITEMS = [
  { key: 'likes', label: 'Likes' },
  { key: 'comments', label: 'Comments' },
  { key: 'mentions', label: 'Mentions' },
]

describe('ToggleSection', () => {
  it('starts every item on when initialOn defaults to true', () => {
    renderWithProviders(<ToggleSection label="Notifications" items={ITEMS} />)
    expect(screen.getByLabelText('Toggle all Notifications')).toBeChecked()
    ITEMS.forEach((item) => expect(screen.getByLabelText(item.label)).toBeChecked())
  })

  it('starts every item off when initialOn is false', () => {
    renderWithProviders(<ToggleSection label="Notifications" items={ITEMS} initialOn={false} />)
    expect(screen.getByLabelText('Toggle all Notifications')).not.toBeChecked()
    ITEMS.forEach((item) => expect(screen.getByLabelText(item.label)).not.toBeChecked())
  })

  it('the master switch turns every item on or off together', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ToggleSection label="Notifications" items={ITEMS} />)

    await user.click(screen.getByLabelText('Toggle all Notifications'))
    ITEMS.forEach((item) => expect(screen.getByLabelText(item.label)).not.toBeChecked())

    await user.click(screen.getByLabelText('Toggle all Notifications'))
    ITEMS.forEach((item) => expect(screen.getByLabelText(item.label)).toBeChecked())
  })

  it('turning off a single item also turns the master switch off', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ToggleSection label="Notifications" items={ITEMS} />)

    await user.click(screen.getByLabelText('Comments'))

    expect(screen.getByLabelText('Comments')).not.toBeChecked()
    expect(screen.getByLabelText('Likes')).toBeChecked()
    expect(screen.getByLabelText('Toggle all Notifications')).not.toBeChecked()
  })

  it('the master switch turns back on once every item is individually re-enabled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ToggleSection label="Notifications" items={ITEMS} initialOn={false} />)

    await user.click(screen.getByLabelText('Likes'))
    await user.click(screen.getByLabelText('Comments'))
    expect(screen.getByLabelText('Toggle all Notifications')).not.toBeChecked()

    await user.click(screen.getByLabelText('Mentions'))
    expect(screen.getByLabelText('Toggle all Notifications')).toBeChecked()
  })
})
