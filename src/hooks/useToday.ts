import { useEffect, useState } from 'react'

function nextMidnight(from: Date): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1, 0, 0, 2)
}

export function useToday(): Date {
  const [today, setToday] = useState(() => new Date())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = () => {
      const now = new Date()
      timer = setTimeout(
        () => {
          setToday(new Date())
          schedule()
        },
        Math.max(1000, nextMidnight(now).getTime() - now.getTime())
      )
    }

    schedule()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [])

  return today
}
