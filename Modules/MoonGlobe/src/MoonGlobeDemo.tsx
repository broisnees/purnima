import { useState } from 'react'
import { MoonGlobe } from './index'

/** A globe that steps through the tithis on each spin, for trying the view on a device. */
export function MoonGlobeDemo() {
  const [tithi, setTithi] = useState(7)
  return (
    <MoonGlobe
      tithi={tithi}
      onSpinStart={() => setTithi((t) => (t + 1) % 30)}
      layout={{ width: 240, height: 240 }}
    />
  )
}
