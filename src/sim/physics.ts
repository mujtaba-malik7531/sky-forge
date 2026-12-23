import { MathUtils, Quaternion, Vector3 } from 'three'
import type { AircraftSpec } from '../data/aircraft'

export interface FlightEnvironment {
  wind: Vector3
  turbulence: number
  time: number
  groundHeight: (x: number, z: number) => number
  runway?: {
    center: Vector3
    heading: number
    length: number
    width: number
    elevation: number
    designator: string
  }
}

export interface ControlInputs {
  pitch: number
  roll: number
  yaw: number
  throttle: number
  brake: boolean
  flaps: number
  gear: number
  airbrake: number
  engineOn: boolean
}

export interface LandingReport {
  sinkRate: number
  bank: number
  centerline: number
  speed: number
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  time: number
  runway: string
}

export interface FlightSnapshot {
  ias: number
  tas: number
  altitude: number
  agl: number
  vs: number
  heading: number
  pitch: number
  roll: number
  slip: number
  alpha: number
  gForce: number
  throttle: number
  rpm: number
  rpmPct: number
  fuel: number
  fuelPct: number
  flaps: number
  flapIndex: number
  gear: number
  gearDown: boolean
  airbrake: number
  onGround: boolean
  engineOn: boolean
  stall: boolean
  stallWarning: boolean
  overspeed: boolean
  damage: number
  crashed: boolean
  parkingBrake: boolean
  x: number
  z: number
  takeoffEvent: boolean
  landing: LandingReport | null
  windSpeed: number
  windDirection: number
  time: number
  distanceToAirport: number
  bearingToAirport: number
}

const clamp = MathUtils.clamp
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

const G = 9.80665

/**
 * Six-degree-of-freedom rigid-body flight model.
 *
 * Body axes: +X right wing, +Y up, +Z aft. The model therefore faces -Z.
 * Aero forces are resolved in the body frame from the air-relative velocity,
 * while gravity and wind live in the world frame.
 */
export class FlightPhysics {
  spec: AircraftSpec
  position = new Vector3()
  velocity = new Vector3()
  quaternion = new Quaternion()
  angularVelocity = new Vector3()

  throttle = 0
  flapTarget = 0
  flapPosition = 0
  gearTarget = 1
  gearPosition = 1
  airbrake = 0
  brake = false
  parkingBrake = true
  engineOn = true

  fuel = 0
  rpm = 0
  onGround = true
  crashed = false
  damage = 0
  gForce = 1
  alpha = 0
  beta = 0
  stall = false
  stallWarning = false
  overspeed = false

  time = 0
  private wasOnGround = true
  private impactVelocity = 0
  private takeoffEvent = false
  private landing: LandingReport | null = null
  private buffetPhase = Math.random() * 20

  constructor(spec: AircraftSpec) {
    this.spec = spec
    this.fuel = spec.fuelCapacity
    this.rpm = spec.idleRpm
  }

  reset(position: Vector3, headingDeg: number, speed = 0, engineOn = true) {
    this.position.copy(position)
    this.velocity.set(0, 0, 0)
    this.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), -MathUtils.degToRad(headingDeg))
    this.angularVelocity.set(0, 0, 0)
    this.throttle = 0
    this.flapTarget = 0
    this.flapPosition = 0
    this.gearTarget = 1
    this.gearPosition = 1
    this.airbrake = 0
    this.brake = false
    this.parkingBrake = false
    this.engineOn = engineOn
    this.fuel = this.spec.fuelCapacity
    this.rpm = engineOn ? this.spec.idleRpm : 0
    this.crashed = false
    this.damage = 0
    this.onGround = true
    this.wasOnGround = true
    this.time = 0
    this.landing = null
    this.takeoffEvent = false
    this.stall = false
    this.stallWarning = false
    this.overspeed = false
    this.alpha = 0
    this.beta = 0
    this.gForce = 1
    const forward = new Vector3(0, 0, -1).applyQuaternion(this.quaternion)
    this.velocity.copy(forward).multiplyScalar(speed)
  }

  setControls(input: ControlInputs) {
    this.throttle = clamp(input.throttle, 0, 1)
    this.flapTarget = clamp(input.flaps, 0, 1)
    this.gearTarget = clamp(input.gear, 0, 1)
    this.airbrake = clamp(input.airbrake, 0, 1)
    this.brake = input.brake
    this.engineOn = input.engineOn
    if (this.engineOn && this.rpm < 1) this.rpm = this.spec.idleRpm * 0.4
  }

  getForward(): Vector3 {
    return new Vector3(0, 0, -1).applyQuaternion(this.quaternion)
  }

  getUp(): Vector3 {
    return new Vector3(0, 1, 0).applyQuaternion(this.quaternion)
  }

  getRight(): Vector3 {
    return new Vector3(1, 0, 0).applyQuaternion(this.quaternion)
  }

  getHeadingDeg(): number {
    const f = this.getForward()
    return (MathUtils.radToDeg(Math.atan2(f.x, -f.z)) + 360) % 360
  }

  getPitch(): number {
    return Math.asin(clamp(this.getForward().y, -1, 1))
  }

  getRoll(): number {
    const right = this.getRight()
    const up = this.getUp()
    return Math.atan2(-right.y, up.y)
  }

  getAirspeed(): number {
    return this.velocity.length()
  }

  update(dtRaw: number, env: FlightEnvironment, input: ControlInputs) {
    const dt = clamp(dtRaw, 0.0005, 0.05)
    this.time += dt
    this.setControls(input)

    if (this.crashed) {
      this.velocity.multiplyScalar(Math.exp(-2 * dt))
      this.angularVelocity.multiplyScalar(Math.exp(-2 * dt))
      this.integrateRotation(dt)
      this.position.addScaledVector(this.velocity, dt)
      const gh = env.groundHeight(this.position.x, this.position.z)
      if (this.position.y < gh + 0.3) {
        this.position.y = gh + 0.3
        this.velocity.set(0, 0, 0)
      }
      this.updateAirportInfo(env)
      return
    }

    const spec = this.spec
    const mass = spec.mass

    /* ---------------- Systems ---------------- */
    const flapRate = 0.55
    this.flapPosition += clamp(this.flapTarget - this.flapPosition, -flapRate * dt, flapRate * dt)
    const gearRate = 0.32
    this.gearPosition += clamp(this.gearTarget - this.gearPosition, -gearRate * dt, gearRate * dt)
    if (this.gearPosition < 0.02) this.gearPosition = 0
    if (this.gearPosition > 0.98) this.gearPosition = 1

    const fuelAvailable = this.fuel > 0.01
    if (this.engineOn && fuelAvailable) {
      const targetRpm = spec.idleRpm + this.throttle * (spec.maxRpm - spec.idleRpm)
      const spool = spec.engineKind === 'piston' ? 2.2 : 1.1
      this.rpm += (targetRpm - this.rpm) * clamp(dt * spool, 0, 1)
      this.fuel = Math.max(0, this.fuel - this.throttle * spec.fuelBurn * dt - spec.fuelBurn * 0.08 * dt)
    } else {
      this.rpm += (0 - this.rpm) * clamp(dt * 1.4, 0, 1)
    }

    /* ---------------- Air data ---------------- */
    const inverseQuat = this.quaternion.clone().invert()
    const vBody = this.velocity.clone().applyQuaternion(inverseQuat)
    const windBody = env.wind.clone().applyQuaternion(inverseQuat)
    const vRel = vBody.clone().sub(windBody)
    const V = vRel.length()
    const u = -vRel.z
    const forwardSpeed = Math.max(u, 0.5)
    const alpha = clamp(Math.atan2(-vRel.y, forwardSpeed), -0.7, 0.7)
    const beta = clamp(Math.atan2(vRel.x, forwardSpeed), -0.6, 0.6)
    this.alpha = alpha
    this.beta = beta

    const altitude = this.position.y
    const rho = 1.225 * Math.exp(-Math.max(0, altitude) / 8500)
    const qbar = 0.5 * rho * V * V
    const flapFrac = this.flapPosition
    const gearDown = this.gearPosition > 0.5

    /* ---------------- Lift ---------------- */
    const stallAlpha = spec.alphaStall + flapFrac * 0.035
    const clMax = spec.CL0 + spec.CLalpha * stallAlpha + spec.flapCL * flapFrac
    let cl = spec.CL0 + spec.CLalpha * alpha + spec.flapCL * flapFrac
    if (alpha > stallAlpha) {
      const t = smoothstep(0, 0.2, alpha - stallAlpha)
      cl = clMax * (1 - 0.5 * t)
    } else if (alpha < -stallAlpha * 0.82) {
      const t = smoothstep(0, 0.16, -alpha - stallAlpha * 0.82)
      cl = -clMax * (1 - 0.45 * t)
    }
    cl = clamp(cl, -1.9, 2.5)

    const groundClearance = this.position.y - env.groundHeight(this.position.x, this.position.z)
    const groundEffect = 1 + 0.1 * (1 - smoothstep(0, spec.wingSpan * 1.3, groundClearance))
    const lift = qbar * spec.wingArea * cl * groundEffect
    const cd =
      spec.CD0 +
      spec.inducedK * cl * cl +
      flapFrac * spec.flapDrag +
      (gearDown ? spec.gearDrag : 0) +
      this.airbrake * spec.airbrakeDrag +
      Math.abs(beta) * 0.06 +
      (alpha > stallAlpha ? (alpha - stallAlpha) * 0.9 : 0)
    const drag = qbar * spec.wingArea * Math.max(0.012, cd)
    const sideForce = -qbar * spec.wingArea * spec.CYbeta * beta

    const airDir = V > 0.001 ? vRel.clone().normalize() : new Vector3(0, 0, -1)
    const liftDir = new Vector3(1, 0, 0).cross(airDir)
    if (liftDir.lengthSq() < 0.0001) liftDir.set(0, 1, 0)
    liftDir.normalize()

    const forceWorld = new Vector3(0, -mass * G, 0)
    const bodyForce = new Vector3()
    bodyForce.addScaledVector(liftDir, lift)
    bodyForce.addScaledVector(airDir, -drag)
    bodyForce.addScaledVector(new Vector3(1, 0, 0), sideForce)

    /* ---------------- Thrust ---------------- */
    let thrust = 0
    if (this.engineOn && fuelAvailable) {
      const densityFactor = Math.pow(rho / 1.225, 0.7)
      const falloff = Math.max(0.08, 1 - Math.max(0, u) / spec.thrustFalloff)
      const staticFactor = spec.engineKind === 'piston' ? falloff : 0.72 + 0.28 * falloff
      thrust = (spec.idleThrust + this.throttle * (spec.maxThrust - spec.idleThrust)) * staticFactor * densityFactor
      if (this.damage > 0.6) thrust *= 0.7
      bodyForce.z -= thrust
    }
    forceWorld.add(bodyForce.applyQuaternion(this.quaternion))

    /* ---------------- Turbulence ---------------- */
    const turb = env.turbulence
    if (turb > 0.001 && V > 2) {
      const t = this.time
      const buff = turb * Math.min(V / 45, 1)
      bodyForce.set(
        Math.sin(t * 1.7 + this.buffetPhase) * 260 * buff,
        Math.sin(t * 2.3 + 1.7) * 200 * buff,
        Math.sin(t * 1.3 + 4.1) * 120 * buff,
      )
      forceWorld.add(bodyForce.applyQuaternion(this.quaternion))
    }

    /* ---------------- Moments ---------------- */
    const stallFactor = 1 - 0.55 * smoothstep(stallAlpha * 0.92, stallAlpha + 0.12, alpha)
    const elevator = clamp(input.pitch, -1, 1) * stallFactor
    const aileron = clamp(input.roll, -1, 1) * (0.55 + 0.45 * stallFactor)
    const rudder = clamp(input.yaw, -1, 1) * (0.5 + 0.5 * stallFactor)
    const qScale = qbar * spec.wingArea
    const pitchMoment =
      qScale * spec.chord * (spec.Cm0 + spec.CmAlpha * (alpha - spec.trimAlpha) + spec.CmElev * elevator) -
      spec.pitchDamp * this.angularVelocity.x
    const rollMoment =
      -qScale * spec.wingSpan * (spec.ClAileron * aileron + spec.ClBeta * beta) -
      spec.rollDamp * this.angularVelocity.z
    const yawMoment =
      -qScale * spec.wingSpan * (spec.CnRudder * rudder + spec.CnBeta * beta) * (this.onGround ? 0.12 : 1) -
      spec.yawDamp * this.angularVelocity.y

    this.angularVelocity.x += (pitchMoment / spec.inertia.x) * dt
    this.angularVelocity.y += (yawMoment / spec.inertia.y) * dt
    this.angularVelocity.z += (rollMoment / spec.inertia.z) * dt

    /* Stall wing rock & departure buffet */
    if (alpha > stallAlpha * 0.94 && V > 8) {
      const sev = smoothstep(stallAlpha * 0.94, stallAlpha + 0.15, alpha)
      this.angularVelocity.z += Math.sin(this.time * 8.3 + this.buffetPhase) * 0.35 * sev * dt
      this.angularVelocity.x += Math.sin(this.time * 5.7) * 0.12 * sev * dt
    }

    /* ---------------- Ground handling ---------------- */
    const gearHeight = spec.gearHeight * Math.max(0.35, this.gearPosition)
    const contact = this.position.y - env.groundHeight(this.position.x, this.position.z) <= gearHeight + 0.02
    const wasAirborne = !this.wasOnGround
    this.onGround = contact

    if (contact) {
      const gh = env.groundHeight(this.position.x, this.position.z)
      const forward = this.getForward()
      const right = this.getRight()
      const up = this.getUp()
      const pitch = Math.asin(clamp(forward.y, -1, 1))
      const roll = Math.atan2(-right.y, up.y)
      const speedH = Math.hypot(this.velocity.x, this.velocity.z)

      if (!gearDown || this.gearPosition < 0.5) {
        this.damage = Math.min(1, this.damage + 0.5)
        if (speedH > 6) this.crash('Gear-up landing')
      }

      if (wasAirborne) {
        const sink = Math.max(0, -this.velocity.y)
        this.impactVelocity = sink
        const touchdownBank = Math.abs(MathUtils.radToDeg(roll))
        let centerline = 0
        let runwayName = ''
        if (env.runway) {
          const dx = this.position.x - env.runway.center.x
          const dz = this.position.z - env.runway.center.z
          const heading = MathUtils.degToRad(env.runway.heading)
          const along = dx * Math.sin(heading) - dz * Math.cos(heading)
          const across = dx * Math.cos(heading) + dz * Math.sin(heading)
          centerline = Math.abs(across)
          if (Math.abs(along) < env.runway.length / 2 + 30 && centerline < env.runway.width / 2 + 8) {
            runwayName = env.runway.designator
          }
        }
        const ias = V * Math.sqrt(rho / 1.225) * 1.94384
        const centerPenalty = Math.max(0, centerline - 2) * 0.9
        const sinkPenalty = Math.max(0, sink - 0.6) * 11
        const bankPenalty = Math.max(0, touchdownBank - 4) * 1.4
        const speedPenalty = Math.max(0, ias - (spec.stallSpeed * 1.94384 + 22)) * 0.55
        let score = 100 - sinkPenalty - bankPenalty - centerPenalty - speedPenalty
        if (sink > 5.5) score -= 25
        score = clamp(Math.round(score), 0, 100)
        const grade: LandingReport['grade'] = score >= 90 ? 'A' : score >= 78 ? 'B' : score >= 62 ? 'C' : score >= 40 ? 'D' : 'F'
        this.landing = {
          sinkRate: sink,
          bank: touchdownBank,
          centerline,
          speed: ias,
          score,
          grade,
          time: this.time,
          runway: runwayName,
        }
        if (sink > 7.2) {
          this.crash('Hard impact')
        } else if (sink > 3.2) {
          this.damage = Math.min(1, this.damage + (sink - 3.2) * 0.09)
        }
        if (touchdownBank > 22) this.damage = Math.min(1, this.damage + (touchdownBank - 22) * 0.02)
      }

      /* Keep the aircraft on the surface, record sink rate before clamping. */
      if (this.position.y < gh + gearHeight) {
        const impact = -this.velocity.y
        if (impact > 0) this.impactVelocity = Math.max(this.impactVelocity, impact)
        this.position.y = gh + gearHeight
        if (this.velocity.y < 0) this.velocity.y = 0
      }

      /* Rolling / braking friction. */
      if (speedH > 0.01) {
        const brakeDecel = (this.brake || this.parkingBrake ? 0.62 : 0.028) * G
        const newSpeed = Math.max(0, speedH - brakeDecel * dt)
        const ratio = newSpeed / speedH
        this.velocity.x *= ratio
        this.velocity.z *= ratio
      }

      /* Tyre grip removes sideways drift. */
      const rightH = right.clone()
      rightH.y = 0
      if (rightH.lengthSq() > 0.001) {
        rightH.normalize()
        const lateral = this.velocity.dot(rightH)
        this.velocity.addScaledVector(rightH, -lateral * Math.min(1, 14 * dt))
      }

      /* Nose-wheel steering. */
      if (speedH > 0.4) {
        const authority = clamp(speedH / 5, 0, 1) * (1 - clamp(speedH / 70, 0, 0.75))
        this.angularVelocity.y -= input.yaw * authority * 1.9 * dt
      }

      /* Keep the wings level and nose wheel on the ground. */
      this.angularVelocity.z += (roll * 11 - this.angularVelocity.z * 4.5) * dt
      if (pitch < -0.005) this.angularVelocity.x += (-pitch * 10 - this.angularVelocity.x * 2.4) * dt
      else if (pitch > 0.27) this.angularVelocity.x += ((0.27 - pitch) * 6 - this.angularVelocity.x * 0.8) * dt
      else if (Math.abs(input.pitch) < 0.06) this.angularVelocity.x += (-pitch * 1.5) * dt
      this.angularVelocity.x *= Math.exp(-0.55 * dt)
      this.angularVelocity.y *= Math.exp(-0.7 * dt)
      this.angularVelocity.z *= Math.exp(-1.6 * dt)
    } else {
      this.angularVelocity.multiplyScalar(Math.exp(-0.04 * dt))
    }

    /* ---------------- Integrate ---------------- */
    const accel = forceWorld.multiplyScalar(1 / mass)
    this.velocity.addScaledVector(accel, dt)
    this.velocity.multiplyScalar(Math.exp(-0.0018 * dt))

    const maxPitch = spec.maxPitchRate
    const maxRoll = spec.maxRollRate
    const maxYaw = spec.maxYawRate
    this.angularVelocity.x = clamp(this.angularVelocity.x, -maxPitch * 1.35, maxPitch * 1.35)
    this.angularVelocity.y = clamp(this.angularVelocity.y, -maxYaw * 1.35, maxYaw * 1.35)
    this.angularVelocity.z = clamp(this.angularVelocity.z, -maxRoll * 1.35, maxRoll * 1.35)

    this.integrateRotation(dt)
    this.position.addScaledVector(this.velocity, dt)

    /* Hard floor safety. */
    const ghNow = env.groundHeight(this.position.x, this.position.z)
    if (this.position.y < ghNow + 0.15) {
      this.position.y = ghNow + 0.15
      if (this.velocity.y < 0) this.velocity.y = 0
    }

    /* ---------------- State / warnings ---------------- */
    const gLoad = Math.abs(lift) / (mass * G)
    this.gForce = clamp(gLoad, 0, 12)
    const stallSpeedNow = spec.stallSpeed
    const tas = this.velocity.length()
    const iasMs = tas * Math.sqrt(rho / 1.225)
    this.stall = alpha > stallAlpha && iasMs < stallSpeedNow * 1.45
    this.stallWarning = alpha > stallAlpha * 0.9 && !this.onGround && iasMs < stallSpeedNow * 1.55
    this.overspeed = iasMs > spec.vne
    if (this.overspeed) this.damage = Math.min(1, this.damage + (iasMs - spec.vne) * 0.003 * dt)
    if (iasMs > spec.vne * 1.35) this.crash('Structural overspeed')

    const takeoffNow = !this.onGround && this.wasOnGround
    if (takeoffNow && this.position.y - ghNow > 2) this.takeoffEvent = true
    this.wasOnGround = this.onGround
    if (this.onGround) this.takeoffEvent = false

    this.updateAirportInfo(env)
  }

  private updateAirportInfo(env: FlightEnvironment) {
    void env
  }

  private integrateRotation(dt: number) {
    const omega = this.angularVelocity
    if (omega.lengthSq() < 1e-10) return
    const dq = new Quaternion(omega.x * dt * 0.5, omega.y * dt * 0.5, omega.z * dt * 0.5, 1)
    this.quaternion.multiply(dq).normalize()
  }

  crash(reason: string) {
    if (this.crashed) return
    this.crashed = true
    this.damage = 1
    this.engineOn = false
    this.crashReason = reason
  }

  crashReason = ''

  consumeTakeoffEvent() {
    const value = this.takeoffEvent
    this.takeoffEvent = false
    return value
  }

  consumeLanding() {
    const value = this.landing
    this.landing = null
    return value
  }

  snapshot(env: FlightEnvironment): FlightSnapshot {
    const spec = this.spec
    const rho = 1.225 * Math.exp(-Math.max(0, this.position.y) / 8500)
    const tas = this.velocity.length()
    const iasMs = tas * Math.sqrt(rho / 1.225)
    const heading = this.getHeadingDeg()
    const pitch = MathUtils.radToDeg(this.getPitch())
    const roll = MathUtils.radToDeg(this.getRoll())
    const gh = env.groundHeight(this.position.x, this.position.z)
    const vs = this.velocity.y * 196.85
    const flapIndex = Math.round(this.flapPosition * spec.flapSteps)
    const gearDown = this.gearPosition > 0.98
    const distance = env.runway
      ? Math.hypot(this.position.x - env.runway.center.x, this.position.z - env.runway.center.z)
      : 0
    const bearing = env.runway
      ? (MathUtils.radToDeg(
          Math.atan2(this.position.x - env.runway.center.x, -(this.position.z - env.runway.center.z)),
        ) +
          360) %
        360
      : 0
    return {
      ias: iasMs * 1.94384,
      tas: tas * 1.94384,
      altitude: this.position.y * 3.28084,
      agl: Math.max(0, this.position.y - gh) * 3.28084,
      vs,
      heading,
      pitch,
      roll,
      slip: this.beta * 57.2958,
      alpha: this.alpha * 57.2958,
      gForce: this.gForce,
      throttle: this.throttle,
      rpm: this.rpm,
      rpmPct: this.rpm / spec.maxRpm,
      fuel: this.fuel,
      fuelPct: (this.fuel / spec.fuelCapacity) * 100,
      flaps: this.flapPosition,
      flapIndex,
      gear: this.gearPosition,
      gearDown,
      airbrake: this.airbrake,
      onGround: this.onGround,
      engineOn: this.engineOn,
      stall: this.stall,
      stallWarning: this.stallWarning,
      overspeed: this.overspeed,
      damage: this.damage,
      crashed: this.crashed,
      parkingBrake: this.parkingBrake,
      x: this.position.x,
      z: this.position.z,
      takeoffEvent: this.takeoffEvent,
      landing: this.landing,
      windSpeed: env.wind.length() * 1.94384,
      windDirection: (MathUtils.radToDeg(Math.atan2(env.wind.x, env.wind.z)) + 360) % 360,
      time: this.time,
      distanceToAirport: distance,
      bearingToAirport: bearing,
    }
  }
}
