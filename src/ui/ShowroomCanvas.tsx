import { useEffect, useRef } from 'react'
import { Showroom } from '../sim/Showroom'
import type { AircraftId } from '../data/aircraft'

interface Props {
  aircraftId: AircraftId
  autoRotate?: boolean
  className?: string
}

/** React lifecycle wrapper for the real-time 3D showroom. */
export function ShowroomCanvas({ aircraftId, autoRotate = true, className }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const showRef = useRef<Showroom | null>(null)
  const idRef = useRef<AircraftId>(aircraftId)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let show: Showroom | null = null
    try {
      show = new Showroom(canvas, idRef.current, { autoRotate })
    } catch (err) {
      console.warn('Showroom unavailable', err)
      canvas.style.visibility = 'hidden'
    }
    showRef.current = show
    return () => {
      show?.dispose()
      showRef.current = null
    }
  }, [autoRotate])

  useEffect(() => {
    if (idRef.current === aircraftId) return
    idRef.current = aircraftId
    showRef.current?.setAircraft(aircraftId)
  }, [aircraftId])

  return <canvas ref={ref} className={className ?? 'showroom-canvas'} aria-label="Interactive 3D aircraft preview" />
}
