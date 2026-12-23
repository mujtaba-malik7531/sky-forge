import { IconClose } from './Icons'

const KEY_ROWS: { keys: string[]; action: string }[] = [
  { keys: ['W', 'S'], action: 'Pitch: nose down / nose up' },
  { keys: ['A', 'D'], action: 'Roll left / right' },
  { keys: ['Q', 'E'], action: 'Rudder / nosewheel steering' },
  { keys: ['↑', '↓', '←', '→'], action: 'Alternative pitch & roll' },
  { keys: ['Shift'], action: 'Increase throttle' },
  { keys: ['Ctrl'], action: 'Decrease throttle' },
  { keys: ['Space'], action: 'Wheel brakes (hold)' },
  { keys: ['X'], action: 'Parking brake latch' },
  { keys: ['G'], action: 'Landing gear up / down' },
  { keys: ['F'], action: 'Flaps down one notch' },
  { keys: ['V'], action: 'Flaps up one notch' },
  { keys: ['B'], action: 'Speedbrake / spoilers' },
  { keys: ['I'], action: 'Engine start / shut down' },
  { keys: ['C'], action: 'Cycle camera' },
  { keys: ['H'], action: 'Show / hide HUD strip' },
  { keys: ['P', 'Esc'], action: 'Pause menu' },
  { keys: ['R'], action: 'Reset to runway' },
]

export function ControlGuide({ onClose }: { onClose?: () => void }) {
  return (
    <div className="guide">
      {onClose && (
        <div className="guide-head">
          <div>
            <span className="eyebrow">Reference</span>
            <h2>Controls</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close controls guide">
            <IconClose size={18} />
          </button>
        </div>
      )}
      <div className="guide-grid">
        <div className="guide-col">
          <h3 className="settings-h">Keyboard</h3>
          <ul className="key-list">
            {KEY_ROWS.map((row) => (
              <li key={row.action}>
                <span className="keys">
                  {row.keys.map((k, i) => (
                    <span key={k}>
                      <kbd>{k}</kbd>
                      {i < row.keys.length - 1 && <em>/</em>}
                    </span>
                  ))}
                </span>
                <span className="key-action">{row.action}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="guide-col">
          <h3 className="settings-h">Mouse & touch</h3>
          <ul className="key-list">
            <li>
              <span className="keys">
                <kbd>Drag</kbd>
              </span>
              <span className="key-action">Look around in cockpit · orbit in external views</span>
            </li>
            <li>
              <span className="keys">
                <kbd>Wheel</kbd>
              </span>
              <span className="key-action">Zoom external cameras</span>
            </li>
            <li>
              <span className="keys">
                <kbd>Double-click</kbd>
              </span>
              <span className="key-action">Recentre view / reset zoom</span>
            </li>
            <li>
              <span className="keys">
                <kbd>Touch</kbd>
              </span>
              <span className="key-action">Virtual stick, yaw pads and throttle slider appear on touch screens</span>
            </li>
          </ul>
          <h3 className="settings-h" style={{ marginTop: 22 }}>
            Gamepad / joystick
          </h3>
          <ul className="key-list">
            <li>
              <span className="keys">
                <kbd>L-Stick</kbd>
              </span>
              <span className="key-action">Pitch & roll</span>
            </li>
            <li>
              <span className="keys">
                <kbd>R-Stick</kbd>
              </span>
              <span className="key-action">Rudder · triggers for throttle</span>
            </li>
            <li>
              <span className="keys">
                <kbd>A</kbd>
              </span>
              <span className="key-action">Wheel brake</span>
            </li>
            <li>
              <span className="keys">
                <kbd>X</kbd> / <kbd>LB</kbd>
              </span>
              <span className="key-action">Flaps down / up</span>
            </li>
            <li>
              <span className="keys">
                <kbd>Y</kbd>
              </span>
              <span className="key-action">Landing gear</span>
            </li>
            <li>
              <span className="keys">
                <kbd>B</kbd> / <kbd>Back</kbd> / <kbd>Start</kbd>
              </span>
              <span className="key-action">Speedbrake / camera / pause</span>
            </li>
          </ul>
        </div>
      </div>
      <div className="guide-foot">
        <span><i className="dot dot-amber" /> Takeoff: full throttle, rotate at the rotation speed, ease back gently.</span>
        <span><i className="dot dot-cyan" /> Landing: stabilise speed, control descent with throttle, flare just above the runway.</span>
      </div>
    </div>
  )
}
