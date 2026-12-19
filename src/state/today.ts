import { useEffect, useState } from 'react'
import { dayToMs, todayDay } from '../lib/bs'

/** Today's day number, turning over at local midnight. One timer armed for the next midnight only. */
export function useToday(): number {
  const [today, setToday] = useState(todayDay)
  useEffect(() => {
    const next = dayToMs(today + 1) - Date.now() + 1000
    const id = setTimeout(() => setToday(todayDay()), Math.max(1000, next))
    return () => clearTimeout(id)
  }, [today])
  return today
}
