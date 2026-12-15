'use client'
import { useEffect, useState } from 'react'
import { loadPowerIndex } from '../lib/powerIndex'

// The league's all-time power index ({ scale, byTeam }), or null while it loads.
export function usePowerIndex() {
  const [index, setIndex] = useState(null)
  useEffect(() => {
    let live = true
    loadPowerIndex().then(ix => { if (live) setIndex(ix) }).catch(() => {})
    return () => { live = false }
  }, [])
  return index
}
