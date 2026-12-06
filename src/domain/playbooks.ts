/**
 * Fault-finding playbooks: how an electrician narrows a symptom down, written as data. The
 * diagnosis agent gets the matching playbook as grounding (it adapts the order to the site and
 * the answers), and the app falls back to it verbatim when AI is unavailable.
 *
 * Method, as in the trade: (1) make safe, (2) gather the story, (3) split the installation in
 * halves (all off → one by one on) until the faulty circuit, then the faulty appliance or point,
 * (4) confirm with a measurement, (5) repair or hand over, (6) test after repair.
 */
import type { DiagnosisStep, Symptom } from './model'

type Draft = Omit<DiagnosisStep, 'id' | 'targetIds' | 'hazards' | 'isolateFirst'> &
  Partial<Pick<DiagnosisStep, 'hazards' | 'isolateFirst'>>

const s = (d: Draft): Draft => d

export const PLAYBOOKS: Partial<Record<Symptom, { goal: string; steps: Draft[] }>> = {
  rcd_trips: {
    goal: 'Find whether a leaking appliance, a circuit’s fixed wiring or the RCD itself causes the trips.',
    steps: [
      s({ kind: 'question', title: 'When does it trip?', instructions: 'Immediately when you reset it, at random, when a specific appliance runs, or when it rains?', requires: 'BA1' }),
      s({ kind: 'observe', title: 'Which RCD tripped?', instructions: 'Open the panel door (not the cover). Find the RCD whose lever is down: the main one (often 300 mA) or a 30 mA one for the bathroom/washing machine.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Unplug and switch off everything behind it', instructions: 'Switch off every breaker under that RCD and unplug appliances on those circuits.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Reset the RCD', instructions: 'Push the RCD lever up. If it trips with every breaker off, the fault is in the RCD or the wiring before the breakers: stop here.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Breakers on, one at a time', instructions: 'Switch the breakers on one by one, waiting ~10 s each. The breaker that makes the RCD trip marks the faulty circuit.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Appliances back, one at a time', instructions: 'On the faulty circuit, plug appliances back one by one. If one trips it, that appliance leaks to earth: keep it unplugged and have it repaired.', requires: 'BA1' }),
      s({ kind: 'measure', title: 'Insulation test of the circuit', instructions: 'If the circuit trips with nothing plugged in, the fixed wiring leaks. Isolate and measure insulation resistance L–PE and N–PE at 500 V DC.', hazards: ['opens_panel', 'touches_conductors'], measurement: { kind: 'insulation_resistance', instrument: 'insulation tester (500 V DC)', expected: 'well above 1 MΩ; low values locate the leak' }, requires: 'BA5', isolateFirst: true }),
      s({ kind: 'measure', title: 'Test the RCD', instructions: 'Press the RCD’s T button: it must trip. An electrician can measure trip time and current.', measurement: { kind: 'rcd_trip_time', instrument: 'RCD tester', expected: '≤ 300 ms at IΔn' }, requires: 'BA1' }),
    ],
  },
  breaker_trips: {
    goal: 'Tell overload (too much on one circuit) from a short circuit, and find where.',
    steps: [
      s({ kind: 'question', title: 'How does it trip?', instructions: 'Straight away when switched on (short circuit), or after minutes/hours of use (overload)? With which appliances on?', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Unplug everything on the circuit', instructions: 'Unplug all appliances on this circuit, then switch the breaker on.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Add loads back', instructions: 'Plug appliances back one by one. Trips at once with one appliance: that appliance is shorted. Trips only with several heaters/kettles/ovens running: overload, so spread them over circuits.', requires: 'BA1' }),
      s({ kind: 'observe', title: 'Check the rating', instructions: 'Read the breaker rating (e.g. C16, B20) and compare with what the single-line diagram says for this circuit and cable.', requires: 'BA1' }),
      s({ kind: 'escalate', title: 'Trips with nothing connected', instructions: 'A short in the fixed wiring or a point. An electrician isolates and measures to locate it.', requires: 'BA1' }),
    ],
  },
  no_power_point: {
    goal: 'Find why one socket or light is dead while the rest of the circuit works.',
    steps: [
      s({ kind: 'operate', title: 'Rule out the appliance', instructions: 'Plug a lamp or phone charger you know works into the socket (for a light: try a new bulb).', requires: 'BA1' }),
      s({ kind: 'observe', title: 'Breaker and RCD', instructions: 'Check whether the circuit’s breaker or RCD is down; reset it once.', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Neighbouring points', instructions: 'Test the other points of the same circuit, in chain order. The first dead point after a working one usually hides the loose connection (in it or in the last working one).', requires: 'BA1' }),
      s({ kind: 'measure', title: 'Socket tester', instructions: 'Plug in a socket tester: it shows missing earth, swapped L/N or no live.', measurement: { kind: 'voltage_l_n', instrument: 'plug-in socket tester', expected: 'all OK lights' }, requires: 'BA1' }),
      s({ kind: 'repair', title: 'Tighten or replace the point', instructions: 'Isolate the circuit, remove the faceplate, check and re-make the terminals (or replace the socket). Look for discoloured insulation.', hazards: ['opens_accessory', 'touches_conductors'], requires: 'BA4', isolateFirst: true }),
    ],
  },
  flicker: {
    goal: 'Separate a bad lamp/dimmer from a loose connection or a neutral fault.',
    steps: [
      s({ kind: 'question', title: 'Where does it flicker?', instructions: 'One light, one room, or the whole house? When large appliances start?', requires: 'BA1' }),
      s({ kind: 'operate', title: 'Swap the lamp', instructions: 'Swap the bulb with one that works elsewhere; LED bulbs on old dimmers flicker often.', requires: 'BA1' }),
      s({ kind: 'escalate', title: 'Whole-house flicker or lights brighten/dim', instructions: 'This can be a loose neutral at the panel or the grid connection, which can damage appliances. Call an electrician; if it is at the meter, the grid operator.', requires: 'BA1' }),
      s({ kind: 'measure', title: 'Voltage under load', instructions: 'Measure L–N and N–PE at the affected point while a heavy load runs.', hazards: ['live_measurement'], measurement: { kind: 'voltage_n_pe', instrument: 'multimeter (CAT III)', expected: 'N–PE a few volts at most' }, requires: 'BA5' }),
    ],
  },
  no_power_house: {
    goal: 'Tell a grid outage from the main switch, main RCD or main fuse.',
    steps: [
      s({ kind: 'observe', title: 'Neighbours and meter display', instructions: 'Do neighbours or street lights have power? Is the digital meter display on?', requires: 'BA1' }),
      s({ kind: 'observe', title: 'Main switch and main RCD', instructions: 'At the panel: is the main switch or the main (300 mA) RCD down? If the RCD, follow the RCD playbook.', requires: 'BA1' }),
      s({ kind: 'escalate', title: 'Meter dark, neighbours fine', instructions: 'The main fuse before the meter belongs to the grid operator: call their fault line. Do not open the meter cabinet.', requires: 'BA1' }),
    ],
  },
}
