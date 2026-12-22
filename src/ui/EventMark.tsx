/** What leads an event: its organisation's logo when it has one, else the event's own icon. */

import { useContext } from 'react'
import { Image, View } from 'nitro-ui-renderer'
import { useOrgLogo } from '../state/sync'
import { Icon, type IconName } from './Icon'
import { SheetSettled } from './Sheet'

/**
 * `size` is the icon's size. With `tile`, the icon sits on a rounded square and a logo fills that
 * square. Logo and icon take the same box, so a logo that arrives later moves nothing.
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
  const box = tile?.size ?? size
  if (logo !== undefined) {
    // On white like the dashboard draws it: many logos are dark on a transparent ground.
    return (
      <View layout={{ width: box, height: box, overflow: 'hidden' }} style={{ background: '#ffffff', cornerRadius: tile?.radius ?? size * 0.28 }}>
        <Image key={settled} image={logo} resizeMode="contain" layout={{ width: box, height: box }} />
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
