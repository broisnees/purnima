/** What leads an event: its organisation's logo when it has one, else the event's own icon. */

import { useContext } from 'react'
import { Image, View } from 'nitro-ui-renderer'
import { useOrgLogo } from '../state/sync'
import { Icon, useIconSize, type IconName } from './Icon'
import { SheetSettled } from './Sheet'

/**
 * `size` is the icon's size. With `tile`, the icon sits on a rounded square and a logo sits on
 * the same square in white. Logo and icon take the same box, so a logo that arrives later moves nothing.
 */
export function EventMark({ source, icon, size, color, tile }: {
  source: string | undefined
  icon: IconName
  size: number
  color: string
  tile?: { readonly size: number; readonly radius: number; readonly background: string }
}) {
  const logo = useOrgLogo(source)
  const settled = useContext(SheetSettled)
  const drawn = useIconSize(size)
  const box = tile?.size ?? drawn
  if (logo !== undefined) {
    // On white like the dashboard draws it: many logos are dark on a transparent ground. The margin
    // keeps a square logo as light as the line icons around it.
    const mark = Math.round(tile !== undefined ? drawn : drawn * 0.76)
    return (
      <View layout={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} style={{ background: '#ffffff', cornerRadius: tile?.radius ?? drawn * 0.28 }}>
        <Image key={settled} image={logo} resizeMode="contain" layout={{ width: mark, height: mark }} />
      </View>
    )
  }
  if (tile === undefined) return <Icon name={icon} size={size} color={color} />
  return (
    <View layout={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} style={{ background: tile.background, cornerRadius: tile.radius }}>
      <Icon name={icon} size={size} color={color} />
    </View>
  )
}
