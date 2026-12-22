import { Image, View } from 'nitro-ui-renderer'
import type { OrgProfile } from '../../shared/api'
import { useOrgLogo } from '../state/sync'
import { T } from './T'

/** The organisation's logo, or its initial on its colour until a logo arrives. */
export function OrgBadge({ org, slug, size = 40 }: { org?: OrgProfile; slug: string; size?: number }) {
  const logo = useOrgLogo(slug)
  const color = org?.color ?? '#71717b'
  if (logo !== undefined) {
    return (
      <View layout={{ width: size, height: size, overflow: 'hidden' }} style={{ cornerRadius: size * 0.3 }}>
        <Image image={logo} resizeMode="cover" layout={{ width: size, height: size }} />
      </View>
    )
  }
  return (
    <View layout={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} style={{ background: color, cornerRadius: size * 0.3 }}>
      <T size={size * 0.42} weight="bold" color="#ffffff">{(org?.name ?? slug).slice(0, 1).toUpperCase()}</T>
    </View>
  )
}
