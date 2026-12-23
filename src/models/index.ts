import type { AircraftId } from '../data/aircraft'
import { buildBoeing737 } from './Boeing737'
import { buildCessna172 } from './Cessna172'
import { buildF16 } from './F16'
import type { AircraftModel } from './types'

export function buildAircraft(id: AircraftId): AircraftModel {
  switch (id) {
    case 'b737':
      return buildBoeing737()
    case 'f16':
      return buildF16()
    case 'c172':
    default:
      return buildCessna172()
  }
}

export type { AircraftModel }
