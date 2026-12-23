import type { AircraftId } from '../data/aircraft'
import type { AirportId, AirportSpec } from '../data/airports'
import type { WeatherId } from '../data/weather'
import type { FlightSnapshot, LandingReport } from './physics'

export type FlightMode = 'free' | 'training' | 'challenge' | 'mission'

export interface WaypointDef {
  label: string
  /** metres along the departure direction from the runway centre */
  alongM: number
  /** metres to the right of the extended centreline */
  acrossM: number
  /** target altitude, feet AGL */
  altFt: number
  radiusM: number
}

export interface FlightTask {
  id: string
  mode: Exclude<FlightMode, 'free'>
  title: string
  tagline: string
  description: string
  aircraftId: AircraftId
  airportId: AirportId
  weatherId: WeatherId
  hour: number
  difficulty: 1 | 2 | 3
  duration: string
  badge: string
  steps?: string[]
  airborne?: { aglFt: number; speedKt: number; distanceFromThresholdM?: number; flaps?: number }
  targetScore?: number
  waypoints?: WaypointDef[]
  reward: string
  brief: string[]
}

export const TASKS: FlightTask[] = [
  /* ----------------------------- TRAINING ----------------------------- */
  {
    id: 'training-takeoff',
    mode: 'training',
    title: 'Takeoff & Climb',
    tagline: 'Full power, rotate at 55 kt, climb out and level at 1,000 ft.',
    description:
      'The first lesson every pilot flies. Accelerate down the centreline, ease the nose up at 55 knots, let the wing start flying and establish a positive climb, then trim it out at 1,000 ft.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'clear',
    hour: 8.0,
    difficulty: 1,
    duration: '4 min',
    badge: 'Lesson 01',
    steps: [
      'Apply full throttle and hold the centreline',
      'Rotate at 55 kt, then ease back on the yoke',
      'Establish a positive climb above 150 ft',
      'Level off and hold 1,000 ft AGL',
    ],
    reward: 'Takeoff endorsement',
    brief: [
      'Hold Shift or drag the throttle to full power.',
      'At 55 kt pull back gently with S or ↓.',
      'Raise the nose 8–10° and let the aircraft fly off.',
      'Ease forward at 1,000 ft and hold altitude.',
    ],
  },
  {
    id: 'training-turns',
    mode: 'training',
    title: 'Turns & Coordination',
    tagline: 'Enter a 30° bank, hold the turn and roll out on altitude.',
    description:
      'A good turn is one smooth motion: bank, back-pressure, trim. Start airborne at 2,500 ft AGL and practise holding a 30° bank for six seconds before rolling wings level without losing height.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'partly',
    hour: 10.0,
    difficulty: 2,
    duration: '5 min',
    badge: 'Lesson 02',
    steps: [
      'Set cruise power and hold altitude',
      'Roll into a 25–40° bank',
      'Hold the turn for 6 seconds',
      'Roll wings level and stabilise',
    ],
    airborne: { aglFt: 2500, speedKt: 95 },
    reward: 'Turn endorsement',
    brief: [
      'Use A / D or ← / → to roll. Add a touch of back pressure in the turn.',
      'The attitude indicator shows your bank angle.',
      'Keep the slip ball centred with Q / E.',
      'Start rolling out early; the aircraft keeps turning while it levels.',
    ],
  },
  {
    id: 'training-stall',
    mode: 'training',
    title: 'Slow Flight & Stall Recovery',
    tagline: 'Recognise the break, release the back pressure and recover.',
    description:
      'Stalls are practised at altitude so they are never a surprise. Close the throttle, raise the nose until the stall warning horn sounds, then release back pressure and add full power to recover.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'clear',
    hour: 12.5,
    difficulty: 2,
    duration: '5 min',
    badge: 'Lesson 03',
    steps: [
      'Close the throttle to idle',
      'Raise the nose until the stall warning sounds',
      'Release back pressure and apply full power',
      'Accelerate to 60 kt and level the wings',
    ],
    airborne: { aglFt: 4500, speedKt: 72 },
    reward: 'Stall recovery endorsement',
    brief: [
      'Hold Ctrl or drag the throttle to idle.',
      'Ease back on S / ↓ and hold it; the horn is your cue.',
      'At the break, relax the stick forward and apply full power.',
      'Level the wings and let the speed build back past 60 kt.',
    ],
  },
  {
    id: 'training-landing',
    mode: 'training',
    title: 'Stabilised Approach & Landing',
    tagline: 'You are on final. Configure, stabilise and grease the landing.',
    description:
      'You are already established 3,600 m out on final at 800 ft. Set flaps, hold a stable speed and sink rate, then flare gently over the numbers and roll out on the runway.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'clear',
    hour: 16.5,
    difficulty: 3,
    duration: '3 min',
    badge: 'Lesson 04',
    steps: [
      'Set flaps 20°',
      'Stabilise the approach: 60–80 kt, 300–900 fpm down',
      'Flare and touch down on the runway',
      'Roll out and bring the aircraft to a stop',
    ],
    airborne: { aglFt: 800, speedKt: 82, distanceFromThresholdM: 3600, flaps: 0.3 },
    reward: 'Landing endorsement',
    brief: [
      'Press F to lower the flaps one notch.',
      'Control descent with throttle. Small changes only.',
      'Just above the runway, ease back gently to flare.',
      'Hold Space once on the ground to brake.',
    ],
  },

  /* ---------------------------- CHALLENGES ---------------------------- */
  {
    id: 'challenge-indore-dawn',
    mode: 'challenge',
    title: 'Indore Dawn Greaser',
    tagline: 'First light on runway 07. Score 82 or higher.',
    description:
      'Calm air, golden light and a 2,754 m runway. The perfect conditions for a smooth, centred arrival. Take off, fly a circuit and bring it back for a greaser.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'clear',
    hour: 6.5,
    difficulty: 1,
    duration: '6 min',
    badge: 'Skyhawk',
    targetScore: 82,
    reward: 'Dawn Greaser badge',
    brief: [
      'Calm winds and long visibility.',
      'Aim for a 300–450 fpm descent on final.',
      'Keep the wings level and the sink rate low at touchdown for a high score.',
    ],
  },
  {
    id: 'challenge-mumbai-breeze',
    mode: 'challenge',
    title: 'Mumbai Sea Breeze',
    tagline: 'A coastal crosswind at Chhatrapati Shivaji. Score 78+.',
    description:
      'The Arabian Sea sends a warm crosswind across runway 09. Use rudder to hold the centreline and keep the upwind wing low in the flare.',
    aircraftId: 'c172',
    airportId: 'VABB',
    weatherId: 'partly',
    hour: 15.5,
    difficulty: 2,
    duration: '6 min',
    badge: 'Coastal',
    targetScore: 78,
    reward: 'Sea Breeze badge',
    brief: [
      'Moderate onshore breeze; expect drift on final.',
      'Use Q / E for rudder to keep the nose straight.',
      'Land close to the centreline for the biggest score gain.',
    ],
  },
  {
    id: 'challenge-heathrow-grey',
    mode: 'challenge',
    title: 'Heathrow Grey',
    tagline: 'A 737 under an overcast deck at Heathrow. Score 78+.',
    description:
      'Low cloud, flat light and a long 737 approach. Manage the energy of a 65-tonne airliner: gear down, flaps out, throttles steady and sink rate under control.',
    aircraftId: 'b737',
    airportId: 'EGLL',
    weatherId: 'overcast',
    hour: 9.5,
    difficulty: 3,
    duration: '8 min',
    badge: 'Airliner',
    targetScore: 78,
    reward: 'Heathrow Grey badge',
    brief: [
      'Rotate around 150 kt. Climb at 180 kt with flaps up.',
      'Fly a wide circuit; airliners turn slowly.',
      'On final: gear down (G), full flaps (F), target 140 kt.',
      'Reduce thrust to idle over the threshold and flare gently.',
    ],
  },
  {
    id: 'challenge-dubai-night',
    mode: 'challenge',
    title: 'Dubai Night Ops',
    tagline: 'After dark on runway 12L. Lights, heat and a 737. Score 80+.',
    description:
      'The desert cools and Dubai lights up. Fly the approach into Runway 12L by the glow of the approach lighting system and set the jet down with precision.',
    aircraftId: 'b737',
    airportId: 'OMDB',
    weatherId: 'clear',
    hour: 21.0,
    difficulty: 3,
    duration: '8 min',
    badge: 'Night',
    targetScore: 80,
    reward: 'Night Ops badge',
    brief: [
      'Approach lights lead you to the threshold.',
      'The PAPI lights sit left of the touchdown zone: two white, two red is on slope.',
      'Use the instruments; the runway picture is deceiving at night.',
    ],
  },
  {
    id: 'challenge-delhi-falcon',
    mode: 'challenge',
    title: 'Delhi Falcon Break',
    tagline: 'F-16C out of Indira Gandhi. Fast, steep, precise. Score 72+.',
    description:
      'A fighter pattern is flown at 300 kt and 4,000 ft. Take the F-16C up, keep the energy under control and fly a tight visual circuit back to the runway.',
    aircraftId: 'f16',
    airportId: 'VIDP',
    weatherId: 'partly',
    hour: 16.5,
    difficulty: 3,
    duration: '6 min',
    badge: 'Fighter',
    targetScore: 72,
    reward: 'Falcon badge',
    brief: [
      'The F-16 accelerates quickly. Ease the throttle to 85%.',
      'Rotate at 140 kt and raise the gear immediately.',
      'On final extend the speedbrake (B) and keep 150–160 kt.',
      'The F-16 floats; cut the throttle over the numbers.',
    ],
  },

  /* ------------------------------ MISSIONS ------------------------------ */
  {
    id: 'mission-malwa',
    mode: 'mission',
    title: 'Malwa Cross-Country',
    tagline: 'Depart Indore, climb to 4,000 ft, reach ALPHA and return.',
    description:
      'A short navigation exercise over the Malwa plateau. Take off from Indore, climb to 4,000 ft AGL, fly outbound to waypoint ALPHA 6.5 km ahead, then bring the Skyhawk home.',
    aircraftId: 'c172',
    airportId: 'VAID',
    weatherId: 'partly',
    hour: 9.0,
    difficulty: 2,
    duration: '10 min',
    badge: 'VFR Navigation',
    steps: [
      'Take off from Indore',
      'Climb to 4,000 ft AGL',
      'Reach waypoint ALPHA',
      'Return and land at VAID',
    ],
    waypoints: [{ label: 'ALPHA', alongM: 6500, acrossM: 0, altFt: 4000, radiusM: 520 }],
    reward: 'Cross-country wings',
    brief: [
      'Full throttle, rotate at 55 kt, climb at 75 kt.',
      'Follow the magenta guidance arrow to ALPHA.',
      'Turn back after the waypoint and set up for a landing on runway 07.',
    ],
  },
  {
    id: 'mission-harbour',
    mode: 'mission',
    title: 'Harbour Departure',
    tagline: 'A 737 out of Mumbai: climb to 6,000 ft, fly BRAVO, return.',
    description:
      'Load the jet, power out of Mumbai on runway 09 and climb over the Arabian Sea to 6,000 ft. Hit waypoint BRAVO 9 km ahead, then return for a full-stop landing.',
    aircraftId: 'b737',
    airportId: 'VABB',
    weatherId: 'clear',
    hour: 17.5,
    difficulty: 3,
    duration: '12 min',
    badge: 'Line Operations',
    steps: [
      'Take off from Mumbai',
      'Climb to 6,000 ft AGL',
      'Reach waypoint BRAVO',
      'Return and land at VABB',
    ],
    waypoints: [{ label: 'BRAVO', alongM: 9000, acrossM: 0, altFt: 6000, radiusM: 800 }],
    reward: 'Line pilot stripes',
    brief: [
      'Set takeoff thrust and rotate at 150 kt.',
      'Clean up: gear up at positive rate, flaps up above 180 kt.',
      'Fly to BRAVO, then make a wide 180° turn back to the field.',
    ],
  },
  {
    id: 'mission-gulf',
    mode: 'mission',
    title: 'Gulf Survey',
    tagline: 'Climb out of Dubai to 6,500 ft, orbit GULF and land.',
    description:
      'A desert charter out of Dubai International. Climb to 6,500 ft AGL, track to waypoint GULF off the coast, then return to runway 12L as the sun drops.',
    aircraftId: 'b737',
    airportId: 'OMDB',
    weatherId: 'clear',
    hour: 18.2,
    difficulty: 3,
    duration: '12 min',
    badge: 'Charter',
    steps: [
      'Take off from Dubai',
      'Climb to 6,500 ft AGL',
      'Reach waypoint GULF',
      'Return and land at OMDB',
    ],
    waypoints: [{ label: 'GULF', alongM: 10000, acrossM: 2500, altFt: 6500, radiusM: 800 }],
    reward: 'Gulf charter badge',
    brief: [
      'Runway 12L is 4,000 m long, plenty for the 737.',
      'The guidance arrow and map point to GULF.',
      'Watch the fuel and keep the approach stabilised on return.',
    ],
  },
  {
    id: 'mission-falcon',
    mode: 'mission',
    title: 'Falcon Dash',
    tagline: 'F-16C: climb to 10,000 ft, hit VIPER and recover at Delhi.',
    description:
      'A high-energy sortie from Indira Gandhi. Light the afterburner, climb to 10,000 ft AGL, run out to waypoint VIPER 12 km ahead and recover for landing before the fuel runs low.',
    aircraftId: 'f16',
    airportId: 'VIDP',
    weatherId: 'clear',
    hour: 15.0,
    difficulty: 3,
    duration: '9 min',
    badge: 'Fighter Ops',
    steps: [
      'Take off from Delhi',
      'Climb to 10,000 ft AGL',
      'Reach waypoint VIPER',
      'Return and land at VIDP',
    ],
    waypoints: [{ label: 'VIPER', alongM: 12000, acrossM: 0, altFt: 10000, radiusM: 900 }],
    reward: 'Falcon qualification',
    brief: [
      'Afterburner engages above 92% throttle.',
      'Climb at 350 kt and level off at 10,000 ft.',
      'Throttle back for the descent; the F-16 sheds height quickly.',
    ],
  },
]

export const getTask = (id: string | undefined) => TASKS.find((t) => t.id === id) ?? null

export interface TaskStepState {
  label: string
  done: boolean
  active: boolean
}

export interface TaskState {
  taskId: string
  steps: TaskStepState[]
  activeStep: number
  completed: boolean
  failed: boolean
  passed: boolean | null
  resultText: string | null
  stars: number
  /** world-space guidance target (mission waypoint / landing threshold) */
  waypoint: { x: number; z: number; altFt: number; label: string; radiusM: number } | null
  /** list of all mission waypoints for the moving map */
  waypoints: { x: number; z: number; altFt: number; label: string; radiusM: number }[]
  landing: LandingReport | null
}

interface WorldWaypoint {
  x: number
  z: number
  altFt: number
  label: string
  radiusM: number
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz)

const CHALLENGE_STEPS = ['Take off and get airborne', 'Climb through 350 ft AGL', 'Land on the runway above the target score']

function taskSteps(task: FlightTask): string[] {
  if (task.steps && task.steps.length) return task.steps
  if (task.mode === 'challenge') {
    return [CHALLENGE_STEPS[0], CHALLENGE_STEPS[1], `Land with a score of ${task.targetScore ?? 75}+`]
  }
  return []
}

export class TaskRunner {
  task: FlightTask
  private airport: AirportSpec
  private center: { x: number; z: number }
  private threshold: WorldWaypoint
  private waypointList: WorldWaypoint[]
  stepIndex = 0
  private stepTime = 0
  private completed = false
  private failed = false
  private passed: boolean | null = null
  private resultText: string | null = null
  private stars = 0
  private landing: LandingReport | null = null
  private landingConsumed = false
  private quit = false

  constructor(task: FlightTask, airport: AirportSpec, runway: { heading: number; length: number }) {
    this.task = task
    this.airport = airport
    const h = (runway.heading * Math.PI) / 180
    this.center = { x: 0, z: 0 }
    // threshold of the landing direction (+Z end of the runway, in heading-aligned local frame)
    const zt = runway.length / 2 - 40
    this.threshold = {
      label: 'THRESHOLD',
      x: -zt * Math.sin(h),
      z: zt * Math.cos(h),
      altFt: 0,
      radiusM: 160,
    }
    this.waypointList = (task.waypoints ?? []).map((w) => {
      const dirX = Math.sin(h)
      const dirZ = -Math.cos(h)
      const rightX = Math.cos(h)
      const rightZ = Math.sin(h)
      return {
        label: w.label,
        altFt: w.altFt,
        radiusM: w.radiusM,
        x: this.center.x + dirX * w.alongM + rightX * w.acrossM,
        z: this.center.z + dirZ * w.alongM + rightZ * w.acrossM,
      }
    })
  }

  onLanding(report: LandingReport) {
    this.landing = report
    this.landingConsumed = false
  }

  onCrash(reason: string) {
    if (this.completed || this.failed) return
    this.failed = true
    this.resultText = reason || 'Aircraft destroyed'
    this.stars = 0
  }

  private advance() {
    if (this.stepIndex < taskSteps(this.task).length) {
      // mark done by moving the active pointer
      this.stepIndex++
    }
    this.stepTime = 0
    if (this.stepIndex >= taskSteps(this.task).length && this.passed === null) {
      this.completed = true
      if (this.task.mode === 'training') {
        this.passed = true
        this.stars = 3
        this.resultText = `${this.task.title} complete`
      }
    }
  }

  private dwell(cond: boolean, dt: number, seconds: number): boolean {
    if (cond) this.stepTime += dt
    else this.stepTime = 0
    return this.stepTime >= seconds
  }

  private finishChallenge(score: number) {
    const target = this.task.targetScore ?? 75
    if (score >= target) {
      this.passed = true
      this.stars = score >= Math.min(100, target + 10) ? 3 : score >= target + 4 ? 2 : 1
      this.resultText = `Landed · ${score}/100, target ${target} met`
    } else {
      this.passed = false
      this.stars = 0
      this.resultText = `Landed · ${score}/100, target ${target} missed`
    }
    this.completed = true
  }

  private finishMission(report: LandingReport | null) {
    const ok = !!report && report.runway !== ''
    this.passed = ok
    this.completed = true
    this.stars = ok ? (report!.score >= 80 ? 3 : report!.score >= 62 ? 2 : 1) : 0
    this.resultText = ok
      ? `Route complete · landed runway ${report!.runway} with ${report!.score}/100`
      : 'Route flown, but the arrival was off-runway'
  }

  update(snap: FlightSnapshot, dt: number) {
    if (this.completed || this.failed) return
    void this.airport

    const taskId = this.task.id
    const onGround = snap.onGround
    const agl = snap.agl
    const vs = snap.vs
    const absRoll = Math.abs(snap.roll)
    const landing = this.landing && !this.landingConsumed ? this.landing : null
    if (landing) this.landingConsumed = true

    /* ------------------------------ Training ------------------------------ */
    if (taskId === 'training-takeoff') {
      switch (this.stepIndex) {
        case 0:
          if (snap.throttle > 0.9 && snap.ias > 25) this.advance()
          break
        case 1:
          if (snap.ias >= 52 && snap.pitch >= 3.5) this.advanceWeak()
          break
        case 2:
          if (!onGround && agl > 150 && vs > 200) this.advance()
          break
        case 3:
          if (this.dwell(agl >= 920 && Math.abs(vs) < 380, dt, 2.0)) {
            this.advance()
            this.resultText = 'Takeoff complete. You held 1,000 ft AGL'
          }
          break
      }
      return
    }

    if (taskId === 'training-turns') {
      switch (this.stepIndex) {
        case 0:
          if (this.dwell(snap.throttle > 0.45 && Math.abs(vs) < 380, dt, 1.5)) this.advance()
          break
        case 1:
          if (this.dwell(absRoll >= 24 && absRoll <= 42, dt, 1.0)) this.advance()
          break
        case 2:
          if (this.dwell(absRoll >= 21 && absRoll <= 45, dt, 6.0)) this.advance()
          break
        case 3:
          if (this.dwell(absRoll < 6 && Math.abs(vs) < 500 && snap.ias > 70, dt, 2.0)) {
            this.advance()
            this.resultText = 'Turn complete. Wings level and stable'
          }
          break
      }
      return
    }

    if (taskId === 'training-stall') {
      switch (this.stepIndex) {
        case 0:
          if (snap.throttle < 0.12) this.advance()
          break
        case 1:
          if (snap.stallWarning || snap.stall) this.advance()
          break
        case 2:
          if (snap.throttle > 0.8 && snap.alpha < 12 && (snap.stallWarning === false || snap.ias > 46)) {
            this.stepIndex++
            this.stepTime = 0
          }
          break
        case 3:
          if (this.dwell(snap.ias > 62 && absRoll < 12 && vs > -150, dt, 1.5)) {
            this.advance()
            this.resultText = 'Recovery complete. Speed and wings under control'
          }
          break
      }
      return
    }

    if (taskId === 'training-landing') {
      switch (this.stepIndex) {
        case 0:
          if (snap.flapIndex >= 2) this.advance()
          break
        case 1:
          if (this.dwell(snap.ias >= 56 && snap.ias <= 86 && vs <= -260 && vs >= -980, dt, 1.8)) this.advance()
          break
        case 2:
          if (landing) {
            this.advance()
          }
          break
        case 3:
          if (onGround && snap.ias < 4) {
            const report = this.landing
            this.completed = true
            this.passed = !!report && report.score >= 55 && report.runway !== ''
            this.stars = report && report.score >= 85 ? 3 : report && report.score >= 70 ? 2 : report && this.passed ? 1 : 0
            this.resultText =
              report && this.passed
                ? `Landed runway ${report.runway || 'unknown'} · ${report.score}/100`
                : 'Landing was not on the runway. Try again'
          }
          break
      }
      return
    }

    /* ------------------------------ Challenges ------------------------------ */
    if (this.task.mode === 'challenge') {
      switch (this.stepIndex) {
        case 0:
          if (agl > 80 && !onGround) this.advance()
          break
        case 1:
          if (agl >= 350) this.advance()
          break
        case 2:
          if (landing) {
            this.landingConsumed = true
            this.finishChallenge(landing.score)
          }
          break
      }
      return
    }

    /* -------------------------------- Missions -------------------------------- */
    if (this.task.mode === 'mission') {
      const n = Math.max(1, this.waypointList.length)
      const lastIndex = 2 + n
      if (this.stepIndex === 0) {
        if (agl > 80 && !onGround) this.advance()
        return
      }
      if (this.stepIndex === 1) {
        const targetAlt = this.waypointList[0]?.altFt ?? 4000
        if (agl >= targetAlt - 300) this.advance()
        return
      }
      if (this.stepIndex >= 2 && this.stepIndex < lastIndex) {
        const wp = this.waypointList[this.stepIndex - 2]
        if (wp && dist(snap.x, snap.z, wp.x, wp.z) <= wp.radiusM) {
          this.advance()
        }
        return
      }
      if (this.stepIndex === lastIndex) {
        if (landing) {
          this.landingConsumed = true
          this.finishMission(landing)
        }
      }
    }
  }

  /** allow a "weak" step to complete while still on the ground or just lifting off */
  private advanceWeak() {
    this.advance()
  }

  quitMission() {
    this.quit = true
  }

  get isQuit() {
    return this.quit
  }

  getState(): TaskState {
    const labels = taskSteps(this.task)
    const total = labels.length
    const steps: TaskStepState[] = labels.map((label, i) => ({
      label,
      done: this.completed || i < this.stepIndex,
      active: !this.completed && !this.failed && i === this.stepIndex,
    }))
    let waypoint: TaskState['waypoint'] = null
    if (this.task.mode === 'mission') {
      const n = Math.max(1, this.waypointList.length)
      const lastIndex = 2 + n
      if (this.stepIndex >= 2 && this.stepIndex < lastIndex) {
        const wp = this.waypointList[this.stepIndex - 2]
        if (wp) {
          waypoint = wp
        }
      }
    } else if (this.task.id === 'training-landing' && this.stepIndex <= 2) {
      waypoint = this.threshold
    }
    return {
      taskId: this.task.id,
      steps,
      activeStep: Math.min(this.stepIndex, total - 1),
      completed: this.completed,
      failed: this.failed,
      passed: this.passed,
      resultText: this.resultText,
      stars: this.stars,
      waypoint,
      waypoints: this.waypointList,
      landing: this.landing,
    }
  }
}
