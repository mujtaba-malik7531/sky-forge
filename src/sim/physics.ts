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
  parkingBrake?: boolean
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
/** Fixed physics rate. The simulator steps at this rate and interpolates for display. */
export const PHYSICS_HZ = 120
export const PHYSICS_DT = 1 / PHYSICS_HZ

/**
 * Six-degree-of-freedom rigid-body flight model.
 *
 * Body axes: +X right wing, +Y up, +Z aft. The model therefore faces -Z.
 * Aero forces are resolved in the body frame from the air-relative velocity,
 * while gravity and wind live in the world frame.
 *
 * Ground contact is a unilateral constraint: while weight exceeds the upward
 * aerodynamic/thrust force the undercarriage supports the aircraft, cancelling
 * downward acceleration and following the surface instead of sinking and
 * being clamped back every step. No smoothing is applied to hide instability.
 */
export class FlightPhysics {
  spec: AircraftSpec
  position = new Vector3()
  velocity = new Vector3()
  quaternion = new Quaternion()
  angularVelocity = new Vector3()

  /** Pose at the end of the previous physics step, used for render interpolation. */
  previousPosition = new Vector3()
  previousQuaternion = new Quaternion()

  throttle = 0
  flapTarget = 0
  flapPosition = 0
  gearTarget = 1
  gearPosition = 1
  airbrake = 0
  brake = false
  parkingBrake = false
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
  /** True only after the wheels have clearly left the surface; gates touchdown scoring. */
  private airborneArmed = false
  private takeoffArmed = false
  private takeoffEvent = false
  private landing: LandingReport | null = null
  private buffetPhase = Math.random() * 20

  // Scratch objects (avoid allocating inside the fixed step).
  private tmpInvQuat = new Quaternion()
  private tmpVBody = new Vector3()
  private tmpWindBody = new Vector3()
  private tmpVRel = new Vector3()
  private tmpAirDir = new Vector3()
  private tmpLiftDir = new Vector3()
  private tmpBodyForce = new Vector3()
  private tmpForceWorld = new Vector3()
  private tmpForward = new Vector3()
  private tmpRight = new Vector3()
  private tmpUp = new Vector3()
  private tmpRightH = new Vector3()
  private tmpAxis = new Vector3()
  private tmpDq = new Quaternion()

  constructor(spec: AircraftSpec) {
    this.spec = spec
    this.fuel = spec.fuelCapacity
    this.rpm = spec.idleRpm
  }

  reset(position: Vector3, headingDeg: number, speed = 0, engineOn = true, airborne = false, parkingBrake = false) {
    this.position.copy(position)
    this.velocity.set(0, 0, 0)
    this.quaternion.setFromAxisAngle(this.tmpAxis.set(0, 1, 0), -MathUtils.degToRad(headingDeg))
    this.angularVelocity.set(0, 0, 0)
    this.throttle = 0
    this.flapTarget = 0
    this.flapPosition = 0
    this.gearTarget = 1
    this.gearPosition = 1
    this.airbrake = 0
    this.brake = false
    this.parkingBrake = parkingBrake
    this.engineOn = engineOn
    this.fuel = this.spec.fuelCapacity
    this.rpm = engineOn ? this.spec.idleRpm : 0
    this.crashed = false
    this.damage = 0
    this.onGround = !airborne
    this.wasOnGround = !airborne
    this.airborneArmed = airborne
    this.takeoffArmed = false
    this.time = 0
    this.landing = null
    this.takeoffEvent = false
    this.stall = false
    this.stallWarning = false
    this.overspeed = false
    this.alpha = 0
    this.beta = 0
    this.gForce = 1
    this.crashReason = ''
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.quaternion)
    this.velocity.copy(this.tmpForward).multiplyScalar(airborne ? speed : 0)
    this.previousPosition.copy(this.position)
    this.previousQuaternion.copy(this.quaternion)
  }

  /**
   * Interpolated pose for rendering between the previous and current fixed step.
   * alpha = 0 renders the previous step, alpha = 1 the current step.
   */
  interpolatePose(alpha: number, outPosition: Vector3, outQuaternion: Quaternion) {
    const a = clamp(alpha, 0, 1)
    outPosition.lerpVectors(this.previousPosition, this.position, a)
    outQuaternion.slerpQuaternions(this.previousQuaternion, this.quaternion, a)
  }

  setControls(input: ControlInputs) {
    this.throttle = clamp(input.throttle, 0, 1)
    this.flapTarget = clamp(input.flaps, 0, 1)
    this.gearTarget = clamp(input.gear, 0, 1)
    this.airbrake = clamp(input.airbrake, 0, 1)
    this.brake = input.brake
    this.parkingBrake = !!input.parkingBrake
    this.engineOn = input.engineOn
  }

  getForward(out = new Vector3()): Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.quaternion)
  }

  getUp(out = new Vector3()): Vector3 {
    return out.set(0, 1, 0).applyQuaternion(this.quaternion)
  }

  getRight(out = new Vector3()): Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.quaternion)
  }

  getHeadingDeg(): number {
    const f = this.getForward(this.tmpForward)
    return (MathUtils.radToDeg(Math.atan2(f.x, -f.z)) + 360) % 360
  }

  getPitch(): number {
    const f = this.getForward(this.tmpForward)
    return Math.asin(clamp(f.y, -1, 1))
  }

  getRoll(): number {
    const right = this.getRight(this.tmpRight)
    const up = this.getUp(this.tmpUp)
    return Math.atan2(-right.y, up.y)
  }

  getAirspeed(): number {
    return this.velocity.length()
  }

  update(dtRaw: number, env: FlightEnvironment, input: ControlInputs) {
    const dt = clamp(dtRaw, 0.00025, 0.05)
    this.time += dt
    this.previousPosition.copy(this.position)
    this.previousQuaternion.copy(this.quaternion)
    this.setControls(input)

    const spec = this.spec

    if (this.crashed) {
      this.updateCrashed(dt, env)
      return
    }

    const mass = spec.mass

    /* ---------------- Systems ---------------- */
    const flapRate = 0.55
    this.flapPosition += clamp(this.flapTarget - this.flapPosition, -flapRate * dt, flapRate * dt)
    const gearRate = 0.32
    this.gearPosition += clamp(this.gearTarget - this.gearPosition, -gearRate * dt, gearRate * dt)
    if (this.gearPosition < 0.02) this.gearPosition = 0
    if (this.gearPosition > 0.98) this.gearPosition = 1

    const fuelAvailable = this.fuel > 0.01
    const running = this.engineOn && fuelAvailable
    if (running) {
      const targetRpm = spec.idleRpm + this.throttle * (spec.maxRpm - spec.idleRpm)
      const spool = spec.engineKind === 'piston' ? 2.2 : 1.1
      this.rpm += (targetRpm - this.rpm) * clamp(dt * spool, 0, 1)
      this.fuel = Math.max(0, this.fuel - this.throttle * spec.fuelBurn * dt - spec.fuelBurn * 0.08 * dt)
    } else {
      this.rpm += (0 - this.rpm) * clamp(dt * 1.4, 0, 1)
    }

    /* ---------------- Air data ---------------- */
    const inverseQuat = this.tmpInvQuat.copy(this.quaternion).invert()
    const vBody = this.tmpVBody.copy(this.velocity).applyQuaternion(inverseQuat)
    const windBody = this.tmpWindBody.copy(env.wind).applyQuaternion(inverseQuat)
    const vRel = this.tmpVRel.copy(vBody).sub(windBody)
    const V = vRel.length()
    const u = -vRel.z
    const forwardSpeed = Math.max(u, 0.1)
    const alpha = clamp(Math.atan2(-vRel.y, forwardSpeed), -0.9, 0.9)
    const beta = clamp(Math.atan2(vRel.x, forwardSpeed), -0.7, 0.7)
    this.alpha = alpha
    this.beta = beta

    const altitude = this.position.y
    const rho = 1.225 * Math.exp(-Math.max(0, altitude) / 8500)
    const qbar = 0.5 * rho * V * V
    const flapFrac = this.flapPosition
    const gearDown = this.gearPosition > 0.5

    /* ---------------- Ground geometry & contact ---------------- */
    const gh = env.groundHeight(this.position.x, this.position.z)
    // Effective undercarriage height shrinks as the gear retracts.
    const gearHeight = spec.gearHeight * Math.max(0.35, this.gearPosition)
    const clearance = this.position.y - gh
    const touching = clearance <= gearHeight + 0.02
    // Also arm from the authoritative onGround flag so a repositioned aircraft
    // (reset/teleport) starts in a valid airborne state on its first step.
    if (!this.onGround && clearance > gearHeight + 0.35) this.airborneArmed = true
    const wasAirborne = this.airborneArmed
    if (touching && clearance < gearHeight) this.position.y = gh + gearHeight

    /* ---------------- Lift & drag ---------------- */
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

    const groundEffect = 1 + 0.1 * (1 - smoothstep(0, spec.wingSpan * 1.3, Math.max(0, clearance)))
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

    const airDir = V > 0.001 ? this.tmpAirDir.copy(vRel).normalize() : this.tmpAirDir.set(0, 0, -1)
    const liftDir = this.tmpLiftDir.set(1, 0, 0).cross(airDir)
    if (liftDir.lengthSq() < 0.0001) liftDir.set(0, 1, 0)
    liftDir.normalize()

    const forceWorld = this.tmpForceWorld.set(0, -mass * G, 0)
    const bodyForce = this.tmpBodyForce.set(0, 0, 0)
    bodyForce.addScaledVector(liftDir, lift)
    bodyForce.addScaledVector(airDir, -drag)
    bodyForce.x += sideForce

    /* ---------------- Thrust ---------------- */
    let thrust = 0
    if (running) {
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

    // On the ground the nose wheel resists rotation until elevator authority
    // builds near the rotation speed. Below that, pulling back only unloads the
    // nose leg instead of pitching the aircraft into the air.
    const rotateSpeed = spec.rotationSpeed * 0.514444
    const rotAuth = touching ? smoothstep(rotateSpeed * 0.55, rotateSpeed * 0.98, Math.max(u, 0)) : 1
    const groundPitchScale = touching ? 0.08 + 0.92 * rotAuth : 1

    const qScale = qbar * spec.wingArea
    const pitchMoment =
      qScale * spec.chord * (spec.Cm0 + spec.CmAlpha * (alpha - spec.trimAlpha) + spec.CmElev * elevator) * groundPitchScale -
      spec.pitchDamp * this.angularVelocity.x
    const rollMoment =
      -qScale * spec.wingSpan * (spec.ClAileron * aileron + spec.ClBeta * beta) -
      spec.rollDamp * this.angularVelocity.z
    const yawMoment =
      -qScale * spec.wingSpan * (spec.CnRudder * rudder + spec.CnBeta * beta) * (touching ? 0.12 : 1) -
      spec.yawDamp * this.angularVelocity.y

    this.angularVelocity.x += (pitchMoment / spec.inertia.x) * dt
    this.angularVelocity.y += (yawMoment / spec.inertia.y) * dt
    this.angularVelocity.z += (rollMoment / spec.inertia.z) * dt

    /* Stall wing rock & departure buffet */
    if (!touching && alpha > stallAlpha * 0.94 && V > 8) {
      const sev = smoothstep(stallAlpha * 0.94, stallAlpha + 0.15, alpha)
      this.angularVelocity.z += Math.sin(this.time * 8.3 + this.buffetPhase) * 0.35 * sev * dt
      this.angularVelocity.x += Math.sin(this.time * 5.7) * 0.12 * sev * dt
    }

    const pitch = this.getPitch()
    const roll = this.getRoll()
    const forward = this.getForward(this.tmpForward)
    const right = this.getRight(this.tmpRight)
    const speedH = Math.hypot(this.velocity.x, this.velocity.z)
    void forward

    /* ---------------- Ground handling ---------------- */
    let holdStatic = false
    if (touching) {
      /* Touchdown: scored once, on the step where the wheels first meet the surface. */
      if (wasAirborne && this.velocity.y <= 0.3) {
        this.handleTouchdown(env, rho, V, Math.abs(MathUtils.radToDeg(roll)))
        this.airborneArmed = false
      }

      if (!gearDown || this.gearPosition < 0.5) {
        this.damage = Math.min(1, this.damage + 0.5)
        if (speedH > 6) this.crash('Gear-up landing')
      }

      /* Wheel brakes, rolling friction and static hold at idle. */
      if (this.throttle < 0.02 && speedH < 1.0) {
        // Engine at idle: static rolling resistance holds the aircraft without
        // needing a parking brake (and without the idle-thrust creep of old).
        // Re-applied after force integration so idle thrust cannot nudge it.
        holdStatic = true
        this.velocity.x = 0
        this.velocity.z = 0
      } else if (speedH > 0.001) {
        const braking = this.brake || this.parkingBrake
        if (braking) {
          const newSpeed = Math.max(0, speedH - 0.48 * G * dt)
          const ratio = newSpeed / speedH
          this.velocity.x *= ratio
          this.velocity.z *= ratio
        } else {
          const newSpeed = Math.max(0, speedH - 0.022 * G * dt)
          const ratio = newSpeed / speedH
          this.velocity.x *= ratio
          this.velocity.z *= ratio
        }
      }

      /* Tyre grip removes sideways drift. */
      const rightH = this.tmpRightH.copy(right)
      rightH.y = 0
      if (rightH.lengthSq() > 0.001) {
        rightH.normalize()
        const lateral = this.velocity.x * rightH.x + this.velocity.z * rightH.z
        const grip = Math.min(1, 12 * dt)
        this.velocity.x -= rightH.x * lateral * grip
        this.velocity.z -= rightH.z * lateral * grip
      }

      /* Nose-wheel steering: rate command that fades with speed. */
      const yawInput = clamp(input.yaw, -1, 1)
      if (speedH > 0.2) {
        const steerAuth = smoothstep(0.4, 2.5, speedH) * (1 - 0.8 * clamp(speedH / 60, 0, 1))
        const maxSteerRate = Math.min(0.55, spec.maxYawRate)
        if (Math.abs(yawInput) > 0.01) {
          const targetYawRate = -yawInput * steerAuth * maxSteerRate
          this.angularVelocity.y += (targetYawRate - this.angularVelocity.y) * (1 - Math.exp(-6 * dt))
        } else {
          this.angularVelocity.y *= Math.exp(-2.2 * dt)
        }
      } else {
        this.angularVelocity.y *= Math.exp(-3 * dt)
      }

      /* Undercarriage keeps the wings level and the nose wheel tracking. */
      // getRoll() is the negative of rotation about body +Z, so level the wings
      // by driving omega.z toward +roll.
      const rollRateTarget = clamp(roll * 6, -1.5, 1.5)
      this.angularVelocity.z += (rollRateTarget - this.angularVelocity.z) * (1 - Math.exp(-9 * dt))

      const maxGroundPitch = spec.alphaStall * 0.92 + 0.02
      if (pitch < 0) {
        this.angularVelocity.x += (-pitch * 32 - this.angularVelocity.x * 6) * dt
      } else if (pitch > maxGroundPitch) {
        this.angularVelocity.x += ((maxGroundPitch - pitch) * 20 - this.angularVelocity.x * 3.5) * dt
      } else if (Math.abs(elevator) < 0.05) {
        const target = -pitch * 1.4
        this.angularVelocity.x += (target - this.angularVelocity.x) * (1 - Math.exp(-2.5 * dt))
      }
    } else {
      this.angularVelocity.multiplyScalar(Math.exp(-0.04 * dt))
    }

    /* ---------------- Integrate linear motion ---------------- */
    // Decide whether the surface carries the weight this step. forceWorld.y is
    // the net vertical force (lift + thrust component − weight): while it is
    // downward or zero the undercarriage supplies the balancing normal force,
    // so the net vertical force becomes exactly zero. Only once lift exceeds
    // weight (net upward) does the aircraft accelerate off the surface.
    const netVertical = forceWorld.y
    let surfaceSupported = false
    if (touching) {
      if (netVertical <= 0) {
        forceWorld.y = 0
        this.velocity.y = 0
        surfaceSupported = true
      }
    }

    this.velocity.x += (forceWorld.x / mass) * dt
    this.velocity.y += (forceWorld.y / mass) * dt
    this.velocity.z += (forceWorld.z / mass) * dt
    if (holdStatic && this.throttle < 0.02) {
      // Static friction cancels idle thrust completely while parked.
      this.velocity.x = 0
      this.velocity.z = 0
    }
    this.velocity.multiplyScalar(Math.exp(-0.0018 * dt))

    const maxPitchRate = spec.maxPitchRate
    const maxRollRate = spec.maxRollRate
    const maxYawRate = spec.maxYawRate
    this.angularVelocity.x = clamp(this.angularVelocity.x, -maxPitchRate * 1.35, maxPitchRate * 1.35)
    this.angularVelocity.y = clamp(this.angularVelocity.y, -maxYawRate * 1.35, maxYawRate * 1.35)
    this.angularVelocity.z = clamp(this.angularVelocity.z, -maxRollRate * 1.35, maxRollRate * 1.35)

    this.integrateRotation(dt)
    this.position.addScaledVector(this.velocity, dt)

    /* ---------------- Surface constraint after integration ---------------- */
    const ghNow = env.groundHeight(this.position.x, this.position.z)
    if (surfaceSupported) {
      // Follow the surface height smoothly (also over gentle slopes / ramps).
      this.position.y = ghNow + gearHeight
      this.velocity.y = 0
    } else if (this.position.y < ghNow + gearHeight) {
      // Airborne step that crossed the gear plane: place the wheels on the
      // surface but keep the downward velocity so the next step's touchdown
      // handler scores (or crashes on) the real sink rate.
      this.position.y = ghNow + gearHeight
    } else if (this.position.y < ghNow + 0.15) {
      // Hard floor safety (should only be reachable while crashed / gear up).
      this.position.y = ghNow + 0.15
      if (this.velocity.y < 0) this.velocity.y = 0
    }

    const gearHeightNow = spec.gearHeight * Math.max(0.35, this.gearPosition)
    const grounded = this.position.y - ghNow <= gearHeightNow + 0.03 && this.velocity.y <= 0.2
    this.onGround = grounded
    // Arm touchdown scoring only once the undercarriage is properly clear of
    // the ground (0.35 m), so a rotation bob on the runway is not a "landing".
    if (!touching && this.position.y - ghNow > gearHeightNow + 0.35) {
      this.airborneArmed = true
    }

    if (this.wasOnGround && !this.onGround) {
      this.takeoffArmed = true
    }
    if (this.takeoffEvent === false && this.takeoffArmed && !this.onGround) {
      if (this.position.y - ghNow > gearHeightNow + 1.2) {
        this.takeoffEvent = true
        this.takeoffArmed = false
      }
    }
    this.wasOnGround = this.onGround

    /* ---------------- State / warnings ---------------- */
    const gLoad = Math.abs(lift) / (mass * G)
    this.gForce = this.gForce + (clamp(gLoad, 0, 12) - this.gForce) * Math.min(1, dt * 8)
    const tas = this.velocity.length()
    const iasMs = tas * Math.sqrt(rho / 1.225)
    this.stall = !this.onGround && alpha > stallAlpha && iasMs < spec.stallSpeed * 1.45
    this.stallWarning = !this.onGround && alpha > stallAlpha * 0.9 && iasMs < spec.stallSpeed * 1.55
    this.overspeed = iasMs > spec.vne
    if (this.overspeed) this.damage = Math.min(1, this.damage + (iasMs - spec.vne) * 0.003 * dt)
    if (iasMs > spec.vne * 1.35) this.crash('Structural overspeed')
  }

  private handleTouchdown(env: FlightEnvironment, rho: number, V: number, touchdownBank: number) {
    const spec = this.spec
    const sink = Math.max(0, -this.velocity.y)
    let centerline = 0
    let runwayName = ''
    let overRunway = false
    if (env.runway) {
      const dx = this.position.x - env.runway.center.x
      const dz = this.position.z - env.runway.center.z
      const heading = MathUtils.degToRad(env.runway.heading)
      const along = dx * Math.sin(heading) - dz * Math.cos(heading)
      const across = dx * Math.cos(heading) + dz * Math.sin(heading)
      centerline = Math.abs(across)
      if (Math.abs(along) < env.runway.length / 2 + 30 && centerline < env.runway.width / 2 + 8) {
        runwayName = env.runway.designator
        overRunway = true
      }
    }
    const ias = V * Math.sqrt(rho / 1.225) * 1.94384
    const centerPenalty = overRunway ? Math.max(0, centerline - 2) * 0.9 : 35 + centerline * 0.02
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

  private updateCrashed(dt: number, env: FlightEnvironment) {
    const gh = env.groundHeight(this.position.x, this.position.z)
    const onFloor = this.position.y <= gh + 0.3 && this.velocity.y <= 0
    if (onFloor) {
      this.position.y = gh + 0.3
      this.velocity.set(0, 0, 0)
      this.angularVelocity.set(0, 0, 0)
      this.onGround = true
      this.wasOnGround = true
      return
    }
    this.velocity.y -= G * dt
    this.velocity.multiplyScalar(Math.exp(-1.2 * dt))
    this.angularVelocity.multiplyScalar(Math.exp(-2 * dt))
    this.integrateRotation(dt)
    this.position.addScaledVector(this.velocity, dt)
    const ghEnd = env.groundHeight(this.position.x, this.position.z)
    if (this.position.y < ghEnd + 0.3) {
      this.position.y = ghEnd + 0.3
      this.velocity.set(0, 0, 0)
    }
    this.onGround = this.position.y <= ghEnd + 0.35
    this.wasOnGround = this.onGround
  }

  private integrateRotation(dt: number) {
    const omega = this.angularVelocity
    const len = omega.length()
    if (len * dt < 1e-9) return
    // Exact exponential map in the body frame.
    this.tmpAxis.copy(omega).multiplyScalar(1 / len)
    this.tmpDq.setFromAxisAngle(this.tmpAxis, len * dt)
    this.quaternion.multiply(this.tmpDq).normalize()
  }

  crash(reason: string) {
    if (this.crashed) return
    this.crashed = true
    this.damage = 1
    this.engineOn = false
    this.airborneArmed = false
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
