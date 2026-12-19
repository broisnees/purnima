import { Keyboard } from 'nitro-ui-renderer'
import { Pickers } from 'app-pickers'

let pickers: Pickers | null = null

/** The phone's own time picker. Resolves minutes since midnight, or -1 when cancelled. */
export function pickTime(hour: number, minute: number): Promise<number> {
  void Keyboard.dismiss({ animated: true })
  pickers ??= new Pickers()
  return pickers.pickTime(hour, minute)
}
