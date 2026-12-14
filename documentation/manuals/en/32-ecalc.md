# Chapter 32: ECalc – electronics formulas in the Virtual Desktop

ECalc is a formula collection for electronics in the Virtual Desktop. A calculator page shows the circuit, the formula and the results side by side, and it recalculates while you type. You enter the values you know and ECalc works out the rest. For resistors it also suggests the nearest standard value from an E series, and the standard-value combiner finds standard values that reach a target resistance, in series or in parallel.

ECalc has 118 calculators in twelve categories, 55 reference tables (see [Tables](#tables)), seven component code pages (see [Component Codes](#component-codes)) and 671 pinouts of connectors, board headers, modules, ICs, displays, transistors and other parts with pins (see [Pinouts](#pinouts)). The agent can calculate with the same formulas, read the tables, codes and pinouts, and open a calculator for you (see [Using ECalc from the Agent](#using-ecalc-from-the-agent)). ECalc runs in your browser. It needs no provider and has no switch of its own in **Config**.

## Table of Contents
1. [Opening ECalc](#opening-ecalc)
2. [Finding a Calculator](#finding-a-calculator)
3. [The Calculator Page](#the-calculator-page)
4. [Entering Values](#entering-values)
5. [Standard Values (E Series)](#standard-values-e-series)
6. [Settings](#settings)
7. [The Calculators](#the-calculators)
8. [Tables](#tables)
9. [Component Codes](#component-codes)
10. [Pinouts](#pinouts)
11. [Key Data and Replacement Types](#key-data-and-replacement-types)
12. [Sources and Honesty](#sources-and-honesty)
13. [Using ECalc from the Agent](#using-ecalc-from-the-agent)
14. [Privacy and Safety](#privacy-and-safety)
15. [When Something Goes Wrong](#when-something-goes-wrong)

---

## Opening ECalc

Open **ECalc** from the start menu, in the category **Development**. The window opens at about 1100 × 760 pixels and you can
resize it. ECalc reopens on the calculator you used last.

The window has three columns: a **category rail** on the left, a **list** of calculators in the middle and the **calculator
page** on the right. In a narrow window (below about 720 pixels) the three become one stack. Choose a category, then a
calculator, and use **Back** to return to the previous level.

## Finding a Calculator

- **Category rail:** **Favorites** and **Recent** come first, followed by the categories that hold items: Basics, Passive,
  Filters, Semiconductors, Power supply, Op-amps, Timers, RF, Digital, Wiring & PCB, Sensors, Drives & motors, **Tables**, **Codes** and **Pinouts**. Each
  category shows how many items it holds. The rail lists a category only when it has content.
- **Search:** type in the search box at the top to find a calculator, a table, a component code or a pinout by its name in your language, by
  its English name or by a keyword such as "divider". Each item has keywords, and the search matches them too.
- **Favorites:** the favorite button on a calculator page adds it to **Favorites**. Click it again to remove it.
- **Recent:** ECalc remembers the last 12 calculators you opened.

## The Calculator Page

A calculator page has these parts:

- **Title bar:** the name of the calculator and the buttons **Add to favorites**, **Copy results** and **Reset to defaults**.
- **Schematic:** the circuit, with an input field next to each component it belongs to. A calculator without a schematic shows
  its fields in a plain list.
- **Formula:** the formula in typeset form, and below it a live line with your values filled in, for example
  *V_out = 12 V · 2.2 kΩ / (4.7 kΩ + 2.2 kΩ) = 3.83 V*.
- **Nearest standard values:** the E-series suggestions for the resistors (see [Standard Values (E Series)](#standard-values-e-series)).
- **Combinations:** only on the **Standard-value combiner**. It shows the nearest single standard value to the target, and up to
  five pairs in series and up to five pairs in parallel, each with its value and its deviation from the target. The block is
  headed with the series you chose, for example "Combinations of E24 values".
- **Derived values:** further quantities that follow from the result, for example the current through a divider and its power.
- **Chart:** a curve under the formula. It plots one value against another from 0 to an end value, and every other value stays at
  the value on the page. The RC time constant, for example, draws the capacitor voltage over time from 0 to 5 τ. The chart stays
  hidden while the values it needs are unknown.
- **Warnings:** a note when the values do not make sense, for example an output voltage that is not below the input voltage.
- **Explanation:** a collapsible text about the calculator, with its **Source**: the standard, datasheet or textbook behind the
  formula.

**Copy results** puts the values of the page on the clipboard. **Reset to defaults** restores the starting values of the
calculator.

**Dimmed fields:** some calculators offer an option, such as the power system of a cable (DC, single-phase AC or three-phase
AC). A field that the selected option does not use is dimmed, and its tooltip reads "Not used with the selected option". For
DC in the **Cable voltage drop** calculator, for example, cos φ is dimmed. Dimmed fields are left out of **Copy results** and of
the E-series suggestions.

## Entering Values

Every calculator needs a fixed number of known values. Ohm's law, for example, needs two of the four quantities voltage,
current, resistance and power. The fields you fill in are **inputs**. ECalc fills the other fields with **computed** values and
tints them.

- **Change what is known:** type into a computed field. It becomes an input, and the input you edited longest ago becomes
  computed. This way you can work from whichever value you have at hand.
- **Lock a value:** the lock icon on a field pins it. A locked field stays an input until you unlock it, even when you edit
  other fields.
- **Number formats:** you can type `4k7` (4.7 kΩ), `2u2` (2.2 µ), `10 mA`, `1e-6` or `0,5`. A decimal comma and a decimal point
  both work. A unit after the number is optional.
- **Number systems:** the four fields of the **Number systems** calculator (dec, hex, bin, oct) show the same whole number, each in
  its own base. Type the number into any of them, using the digits of that field's base. The prefix of that base is optional: `0x`
  for hexadecimal (`0xFF`), `0b` for binary (`0b1111_1111`) and `0o` for octal (`0o377`). Decimal takes plain digits (`255`), and
  `_` or a space may separate the digits. Long hexadecimal and binary results are grouped for readability, by four digits in
  hexadecimal (`0xDEAD_BEEF`) and by eight in binary (`0b1_00000000`).
- **Units:** the dropdown next to a field chooses the unit, and it offers only the units that suit the field. **Auto** picks a
  suitable prefix, such as mA or kΩ. A cross-section offers mm², AWG and kcmil, a temperature offers °C, °F and K, and the copper
  thickness of a PCB trace offers oz (copper weight). Some fields offer special units, such as dBm, dBV and dBu for levels, or
  mAh, Ah and Wh for charge and energy.
  Switching between °C, °F and K preserves the full internal precision of the entered temperature.
- **Lists:** the series and parallel calculator takes a list such as `4k7, 10k, 2k2`. Separate the entries with commas,
  semicolons or spaces. A comma directly in front of a digit is a decimal comma, so `4,7k, 10k` is two entries (4.7 kΩ and
  10 kΩ) while `1,2,3` is one entry that cannot be read; put a space after a comma that separates entries.
- **Display:** the results show a decimal comma in German, Czech, Danish, Greek, Spanish, French, Italian, Dutch, Norwegian,
  Polish, Portuguese and Swedish, and a decimal point in the other languages. Lists always show a decimal point, because the
  comma separates their entries.

When something is wrong, the field shows a message instead of a number:

| Message | Meaning |
|---------|---------|
| "Enter more values to calculate this." | The known values do not determine this field yet. |
| "These values give no finite result." | The calculation divides by zero or leaves the range of numbers. |
| "This value must be greater than zero." | Resistance, for example, cannot be zero or negative. |
| "Could not read this value. Examples: 4k7, 10 mA, 1e-6." | The text is not a number with an optional prefix and unit. Your previous values stay as they were. |

## Standard Values (E Series)

Resistors come in standard values. Every resistor field of a calculator shows **Nearest E24 value**: the closest standard
value and how far it is from the calculated one, in percent. For example, 4.7 kΩ is in the E24 series, and a calculated 4.6 kΩ
would show 4.7 kΩ with a deviation of about +2.2 %.

Choose another series (E6 to E192) in the **E series** selector. The default is E24. Series with more values, such as E96, give
a smaller deviation. ECalc remembers your choice.

**Standard-value combiner.** The calculator **Standard-value combiner** in the Basics category turns a target resistance into
standard values. It uses the same **E series** selector. It shows the nearest single value of the chosen series, and up to five
pairs in series and up to five pairs in parallel. Each pair shows its combined value and its deviation from the target in
percent. For example, 5 kΩ from E12 gives 4.7 kΩ + 270 Ω (−0.6 %), or 10 kΩ in parallel with 10 kΩ (exactly 5 kΩ).

## Settings

The settings menu has two options:

- **Significant digits:** how many digits the results show, from 3 to 6. The default is 4.
- **Schematic symbols:** **IEC** draws the resistor as a rectangle (the default). **ANSI** draws the zigzag resistor.

ECalc keeps its settings, your favorites, the recent list, the units you chose and the last values of each calculator in the
browser, under the key `aurago.ecalc.v1`. They stay in that browser. Nothing is stored on the AuraGo server, and clearing the
browser data resets them. ECalc works without browser storage too, it just forgets everything when you close the window.

## The Calculators

ECalc has 118 calculators in twelve categories. Each table lists the calculators of one category, in the order of the category rail.
The source behind each formula, the standard, datasheet or textbook, is shown on the calculator's page under **Explanation**, so
the tables leave it out.

### Basics

| Calculator | What it does |
|------------|--------------|
| Ohm's law and power | Voltage, current, resistance and power. Enter any two and get the other two. |
| Voltage divider | The output voltage of a divider of two resistors. It also finds a resistor or the input voltage for a target output, and shows current and power. |
| Loaded voltage divider | The same divider with a load resistor on the output. It shows the unloaded output for comparison and warns when the load makes the target impossible. |
| Current divider | How a current splits between two parallel resistors. |
| Series and parallel resistors | The total resistance of a list of resistors, in series and in parallel. |
| Decibel ratio | Converts between a ratio and decibels. Choose voltage (20 log) or power (10 log). |
| dB levels | Voltage, resistance and power with the levels in dBm, dBV and dBu. |
| Wheatstone bridge | The bridge voltage from the supply and four resistors, or the resistor that balances the bridge. |
| Star-delta transform | Converts three delta resistors to the equivalent star, and back. |
| RMS, peak and average | Converts between the RMS, peak, peak-to-peak and average value of a sine, square or triangle wave. |
| Charge and energy | Converts between charge (for example the mAh of a battery), voltage and energy (Wh or J). |
| Standard-value combiner | The nearest single standard value to a target resistance, and series or parallel pairs that come closest. |

### Passive

| Calculator | What it does |
|------------|--------------|
| Capacitive reactance | Reactance of a capacitor. Any two of frequency, capacitance and reactance give the third. |
| Inductive reactance | Reactance of a coil. Any two of frequency, inductance and reactance give the third. |
| Series impedance (RC, RL, RLC) | Net reactance, impedance and phase of a resistor in series with a coil, a capacitor or both. |
| Parallel impedance (RC, RL, RLC) | Impedance, phase and equivalent parallel reactance of a resistor in parallel with a coil, a capacitor or both. |
| RC time constant | Charging and discharging of a capacitor through a resistor, with the time constant and the voltage curve. |
| Series and parallel capacitors | Total capacitance of a list of capacitors, in series and in parallel. |
| Series and parallel inductors | Total inductance of a list of coils, in series and in parallel, without mutual coupling. |
| Capacitor energy and charge | Energy, charge, voltage and capacitance of a capacitor. Any two of them give the other two. |
| Air-core coil (Wheeler) | Inductance of a single-layer air-core coil from its diameter, length and turns, or any one of them for a wanted inductance. |
| Toroid inductance (A_L) | Inductance of a toroid core from its A_L value and the number of turns, or any one of the three. |
| Wire resistance | DC resistance of a copper, aluminium or silver conductor, with temperature correction. Also solves for the length, cross-section or temperature. |
| Transformer turns ratio | Voltages, currents and turns of an ideal transformer, the impedance it reflects and the apparent power. |

**Limit.** The transformer is ideal. Winding resistance, leakage inductance, core losses and the magnetising current are ignored, and a transformer passes no direct current. A real transformer has losses, and its secondary voltage falls under load.

### Filters

| Calculator | What it does |
|------------|--------------|
| RC low-pass filter | Cutoff frequency and response of a first-order low-pass at a test frequency. |
| RC high-pass filter | Cutoff frequency and response of a first-order high-pass at a test frequency. |
| LC resonance | Resonant frequency of an LC circuit and its characteristic impedance. |
| RLC circuit: Q and bandwidth | Quality factor and −3 dB bandwidth of a series or parallel RLC circuit. |
| Sallen-Key low-pass (unity gain) | Second-order active low-pass with equal resistors, and the capacitor values for a Butterworth response. |
| Twin-T notch filter | Notch frequency of the passive twin-T network. |
| Pi attenuator | Resistors of a matched π pad for a system impedance and an attenuation in dB. |
| T attenuator | Resistors of a matched T pad for a system impedance and an attenuation in dB. |
| LC low-pass, 2nd-order Butterworth | Inductor and capacitor of a second-order Butterworth LC low-pass for a cutoff frequency, with the termination cases of the source and load. |
| Sallen-Key high-pass (unity gain) | Natural frequency, Q, resistors and capacitance of a unity-gain second-order Sallen-Key high-pass. Any three independent values give the rest. |
| MFB band-pass (multiple feedback) | Centre frequency, Q, gain and bandwidth of a multiple-feedback band-pass with one op-amp, and its parts for a design. |
| 2-way speaker crossover, 2nd order | Inductor and capacitor of a second-order two-way crossover for a driver impedance and a crossover frequency, Butterworth or Linkwitz-Riley. |
| L-pad attenuator | Series and parallel resistors of a constant-impedance L-pad for a driver impedance and an attenuation in dB. |

**Limits.** The LC low-pass depends on its termination: a wrong choice halves or doubles the capacitor. The Sallen-Key high-pass calls R_1 the feedback resistor, although some sources number the resistors the other way round. The 2-way speaker crossover needs the impedance of each driver at the crossover frequency, not its nominal 4 Ω or 8 Ω. The L-pad belongs on a tweeter, never on a woofer, and always between the crossover and the driver.

### Semiconductors

| Calculator | What it does |
|------------|--------------|
| LED series resistor | Series resistor of an LED string from the supply voltage, the forward voltage and the current. Parallel strings too. |
| Zener regulator | Series resistor of a Zener shunt regulator for a load current, with the Zener power and the efficiency. |
| Transistor switch | Base resistor of an NPN transistor used as a saturated switch, with the base current. |
| BJT divider bias | DC operating point of a common-emitter stage with a four-resistor voltage-divider bias. |
| MOSFET losses | Conduction loss and switching loss of a hard-switched MOSFET, and their sum. |
| MOSFET as a logic-level switch | Voltage drop and conduction loss of a MOSFET switched by a logic output, with its drive margin above the maximum gate threshold. Warns when the gate drive does not exceed the threshold, or lies below the gate voltage at which the on-resistance is specified. |
| Heatsink | Thermal chain from junction to ambient. Finds the one missing value, for example the heatsink you need. |
| Optocoupler resistors (CTR) | LED series resistor and the smallest pull-up resistor of a phototransistor optocoupler, from the derated current transfer ratio. |
| MOSFET gate drive | Gate-drive power and current, and the switching time or gate resistor from the gate charge and the Miller plateau. |

**Limits.** For the optocoupler resistors enter the minimum current transfer ratio after derating, not the typical value from the datasheet. The MOSFET gate drive uses the total gate charge Q_g, not the input capacitance C_iss. Its switching time is a first-order estimate, and measured edges can deviate from it by 16 % to more than 100 %. The MOSFET as a logic-level switch takes the maximum values from the datasheet table: below the gate voltage at which the datasheet specifies the on-resistance, the datasheet guarantees no resistance and the calculator warns.

### Power supply

| Calculator | What it does |
|------------|--------------|
| LM317 output voltage | Output voltage of an LM317 regulator from its two resistors, or the resistor for a wanted voltage. |
| LM317 constant-current source | Load current of an LM317 current source, or the resistor for a wanted current. |
| Linear regulator power loss | Heat in a linear regulator, with input power, output power and efficiency. |
| Buck converter (step-down) | Ideal step-down converter: duty cycle, ripple and peak currents, or the inductance or frequency for a wanted ripple. |
| Boost converter (step-up) | Ideal step-up converter: duty cycle, input current, ripple and peak currents, or the inductance or frequency for a wanted ripple. |
| Smoothing capacitor | Capacitor behind a half-wave or full-wave rectifier for a wanted ripple. |
| Battery runtime | Runtime of a battery from its capacity and the load current. |
| Battery charge time | Charge time from the capacity, the charge current and the charge efficiency. |
| Battery pack (series/parallel) | Voltage, capacity and energy of cells in series and in parallel, for example 3S2P. |
| Cable voltage drop | Voltage drop of a copper or aluminium cable for DC and AC, with guide values for mains installations. |
| Power triangle (P, Q, S, cos φ) | Real, reactive and apparent power and the power factor of a single-phase load. Any two of them give the others. |
| Three-phase power | Real, apparent and reactive power of a balanced three-phase load from the line-to-line voltage, the line current and cos φ. |
| Power-factor correction capacitor | Capacitance that raises the power factor from one value to a higher one, in star or delta connection. |
| Energy consumption and cost | Energy a device uses over time, and its cost at a price per kWh. |
| LED strip supply (WS2812) | Current, power and voltage at the far end of an addressable LED strip that is fed from one end. |
| Supercapacitor hold-up time | Hold-up time, capacitance or usable energy of a supercapacitor for a constant current or a constant power. |
| Inverting buck-boost converter | Duty cycle, inductor ripple and peak currents of an ideal inverting buck-boost converter. |

**Limits.** The three-phase power calculator takes the line-to-line voltage: entering 230 V instead of 400 V gives a result that is too small by √3. The power triangle works with magnitudes and does not say whether the load is inductive or capacitive. The power-factor correction capacitor is sized at mains frequency; use only capacitors rated for mains voltage and frequency, and leave the design of a mains installation to a qualified electrician. The supercapacitor hold-up time ignores the ESR, which shortens the real time, and the capacitance also falls with age and at low temperature. The LED strip supply assumes feeding from one end, so measure the rail resistance of the strip. In the energy cost calculator the price is a plain number in your own currency per kWh, and the default of 0.30 is only a placeholder.

### Op-amps

| Calculator | What it does |
|------------|--------------|
| Inverting amplifier | Gain and output of an ideal inverting op-amp stage. |
| Non-inverting amplifier | Gain and output of an ideal non-inverting op-amp stage. |
| Difference amplifier | Output of a difference amplifier with matched resistor pairs, from its input voltages. |
| Summing amplifier | Output of an inverting summing amplifier for a list of input voltages. |
| Integrator | Output of an ideal inverting integrator over time, with its time constant. |
| Schmitt trigger | Thresholds, hysteresis and centre of an inverting Schmitt trigger, and the resistors for wanted thresholds. |
| Instrumentation amplifier | Gain and output of a three-op-amp instrumentation amplifier. |
| Differentiator | Output of an inverting differentiator for a sine input, with its unity-gain and corner frequencies and the series input resistor against noise. |
| Closed-loop bandwidth from GBW | Bandwidth of an op-amp stage from its gain-bandwidth product and the signal gain, inverting or non-inverting. |
| Slew rate and full-power bandwidth | Highest sine frequency for a given amplitude before slew-rate limiting. Any two of slew rate, amplitude and frequency give the third. |

**Limits.** The closed-loop bandwidth uses the noise gain: an inverting stage has the noise gain G + 1, so an inverting gain of −1 has only half the GBW as bandwidth. The differentiator needs its series input resistor, because without it the circuit is unstable, and the highest signal frequency must stay at least 3.5 times below its corner frequency f_1.

### Timers

| Calculator | What it does |
|------------|--------------|
| NE555 astable (oscillator) | Frequency, high and low time and duty cycle of the NE555 oscillator. Can also size both resistors from frequency, duty cycle and capacitor. |
| NE555 monostable (one-shot) | Pulse width of the NE555 one-shot. Solves for the resistor, the capacitor or the width. |
| Crystal load capacitors | The two load capacitors of a crystal in a Pierce oscillator, with the nearest standard value. |
| Frequency, period and duty cycle | Converts between frequency, period, duty cycle, high time and low time of a rectangular signal. |
| PWM average voltage | Average and RMS voltage of a PWM signal from the duty cycle and the two levels. |
| Crystal drift (ppm ↔ s/day) | Converts a crystal tolerance in ppm into seconds per day, per 30 and 365 days, and into a frequency error. |
| AVR timer compare value (CTC) | Compare value OCR and the real frequency of an AVR timer in CTC mode, with the prescaler chosen automatically. |

**Limits.** The AVR timer assumes that the timer clock is the I/O clock and that OCR does not change while the timer runs. The crystal drift result is a magnitude: the sign of the error is not kept, and temperature, aging and the load capacitance are not included.

### RF

| Calculator | What it does |
|------------|--------------|
| Wavelength | Converts between frequency, velocity factor and wavelength, with the half and quarter wavelength. |
| Half-wave dipole length | Length of a half-wave dipole with its shortening factor, and the quarter-wave length. |
| Microstrip impedance | Characteristic impedance of a PCB microstrip line from its geometry and permittivity. |
| Stripline impedance (symmetric) | Characteristic impedance of a symmetric stripline, a trace between two planes, from its width, the plane spacing, the copper thickness and the relative permittivity. Four of the five values give the fifth. |
| Differential microstrip impedance | Differential impedance of two coupled microstrip traces from the trace width, the gap between them, the height above the plane, the copper thickness and the relative permittivity. An empirical approximation, within about ±10 %. |
| Coaxial cable impedance | Characteristic impedance of a coaxial cable from its diameters and permittivity, with the velocity factor. |
| SWR and return loss | Converts between SWR, reflection coefficient and return loss, with the reflected power. |
| RF power and voltage (dBm, dBµV) | Power, voltage and resistance of a sine wave, with the levels in dBm and dBµV. |
| Free-space path loss | Loss of a radio link from distance and frequency, or the distance or frequency for a given loss. |
| Skin depth | Skin depth of copper, silver, gold or aluminium at a frequency, with the surface resistance. |
| Thermal (Johnson) noise | Noise voltage, noise current, noise density and available noise power of a resistor at a temperature and bandwidth. |
| L-network matching | L and C values of a two-element L network that matches two resistances at one frequency. |
| EIRP and ERP | Effective isotropic and effective radiated power from transmitter power, feeder loss and antenna gain. |
| Coax stub / electrical length | Physical length of a coaxial line for an electrical length at a frequency, from the velocity factor. |
| Cascaded noise figure (Friis) | Overall noise figure and equivalent noise temperature of three cascaded stages. |

**Limits.** The L-network matches resistive source and load at one frequency. When R_S is larger than R_L, mirror the network: the series element sits next to R_L and the shunt element across R_S. Its bandwidth is not f / Q. EIRP and ERP are regulatory quantities, so check which one a limit refers to. The velocity factor of a foam cable comes from its datasheet, and the coax stub length is exact at one frequency only. Thermal noise takes B as the noise bandwidth, not the −3 dB frequency. The differential microstrip impedance is an empirical approximation with errors of up to about ±10 %. The stripline calculator warns when the trace is wide for the plane spacing (w/(b − t) of 0.5 or more) or the copper is thick for it (t/b of 0.25 or more).

### Digital

| Calculator | What it does |
|------------|--------------|
| ADC (voltage to code) | Output code of an ideal N-bit converter, in decimal, hexadecimal and binary. |
| DAC (code to voltage) | Output voltage of an ideal DAC for a code, or the nearest code for a wanted voltage. |
| I²C pull-up resistors | Smallest and largest pull-up resistor for a bus, with the nearest standard values. |
| Level shifter (resistor divider) | One-way divider from 5 V to 3.3 V, checked against the input-high threshold of the receiver. |
| Logic level compatibility | Noise margins HIGH and LOW between a driver family and a receiver family, from their output and input levels. Pick the two families; the calculator has no input fields. |
| UART baud rate error | Divisor and baud rate error from the clock and the wanted baud rate, at 16× or 8× oversampling. |
| Number systems (dec, hex, bin, oct) | One whole number shown in decimal, hexadecimal, binary and octal. |
| Bits and value range | The largest unsigned value of a number of bits, its signed (two's complement) range and the number of distinct values, or the bits needed for a largest value. |
| RC debounce | Delay of an RC network in front of a Schmitt-trigger input, from the resistor, capacitor, supply voltage and threshold. |
| Data transfer time | Time to send a data size at a line rate, with the framing of a UART 8N1 or 8E1/8N2 line, and the net rate. |

**No input fields.** The logic level compatibility calculator has no input fields. Pick the driver (output) family and the receiver (input) family, and it shows the noise margins. The values come from the datasheets of the families named in the choices; check the datasheet of your exact parts.

**Limits.** The RC debounce needs an input with hysteresis, a Schmitt trigger: a plain logic input gives no defined result from a slow RC edge. The data transfer time is a lower limit, because protocol overhead, pauses and retransmissions make a real transfer slower. Binary and decimal prefixes differ: 1 MiB is 4.86 % more than 1 MB.

### Wiring & PCB

| Calculator | What it does |
|------------|--------------|
| PCB trace width (IPC-2221) | Width, current or temperature rise of a copper trace on an outer or inner layer. |
| PCB trace resistance | Resistance, voltage drop and power of a copper trace. Also solves for its length, width or thickness. |
| Via current capacity | Copper cross-section, resistance and current of a plated-through via. |
| AWG wire size conversion | Converts wire diameter and cross-section between AWG, mm, mil, inch, kcmil and mil². |
| Cable cross-section finder | Finds the smallest standard cross-section for a design current from the cable current-rating tables, with the ambient temperature and grouping factors of the installation method. The result row is highlighted in the table. |
| PCB conductor spacing finder (IPC-2221) | Finds the minimum conductor spacing for a voltage from IPC-2221B or IPC-2221C table 6-1, including the rule per volt above 500 V. The result band is highlighted in the table. |

### Sensors

| Calculator | What it does |
|------------|--------------|
| NTC thermistor (B equation) | Resistance of an NTC thermistor at a temperature from its B value, or the temperature from a measured resistance. |
| NTC voltage divider | Output voltage of a divider with an NTC and a fixed resistor, the temperature from a measured voltage, and the power in the NTC. |
| Pt100/Pt1000 resistance thermometer (IEC 60751) | Resistance of a Pt100 or Pt1000 at a temperature, or the temperature from a measured resistance. |
| 4–20 mA current loop | Loop current and percent of span for a value within its range, and the voltage and power across the burden resistor. |
| Shunt current measurement | Voltage and power of a shunt resistor at a current, and the gain of a current-sense amplifier for a wanted output. |

**Limits.** The NTC equation is exact only at the reference temperature and at the second temperature that defines B. B is not constant, and the model is best between about 0 and 100 °C for the material of the example. The Pt100/Pt1000 temperature covers −200 °C to +850 °C and is for IEC 60751 platinum only; below 0 °C the full equation with its fourth-order term is used. A two-wire connection adds the lead resistance, about 2.6 °C per ohm for a Pt100. A resistance from a table, rounded to 0.01 Ω, gives the temperature only to about ±0.013 °C. The 4–20 mA loop treats a current outside 4 to 20 mA as under range, over range or a fault. A milliohm shunt needs a four-wire (Kelvin) connection, and its output must stay within the range of the amplifier at the maximum current.

### Drives & motors

| Calculator | What it does |
|------------|--------------|
| Stepper motor steps per mm | Steps per millimetre of travel from the steps per revolution, the microstepping and the travel per revolution of a belt or leadscrew. |
| Motor torque, speed and power | Mechanical power from torque and speed, or the torque or the speed from the other two. |

**Limits.** For a leadscrew the stepper calculator wants the lead (pitch times the number of starts), not the pitch: on a four-start T8 screw, 2 mm instead of 8 mm gives a result four times too high. The result excludes a gear stage (multiply it by the gear ratio), belt stretch, backlash and thread errors. For the motor calculator the torque and speed must be those at the same point of the shaft; behind a gearbox use the output values and include the gearbox efficiency. The rated power on a nameplate is shaft power, not electrical input.

## Tables

The **Tables** category holds 55 reference tables. 45 are transcribed from standards and published sources. 4 are generated by ECalc from formulas: the AWG wire gauges, the PCB trace width after IPC-2221 and the two E-series tables. The other 6 are replacement-type comparisons of parts, the authors' own evaluation of datasheet values (see [Key Data and Replacement Types](#key-data-and-replacement-types)). Open a table from the category. The list is sorted into the groups **Conductors and Cables**, **Components**, **Materials** and **General**.

On the table page:

- **Filter:** type in the filter box, or press `/` to jump to it. The filter keeps the rows in which a shown cell contains the text.
- **Sort:** click a column header to sort the rows ascending or descending, or back in table order. Empty cells always come last.
- **Units:** each column has its own unit dropdown, with the units that suit it (a cross-section can be shown as mm², kcmil or AWG). ECalc remembers your choice for that column of that table.
- **Digits:** the numbers of a table transcribed from a standard are shown with every digit they were written with (434.79 MHz, 2.4835 GHz), whatever the significant-digit setting says; the setting applies to the computed tables (AWG, IPC-2221 widths, E24 and E192) and to a value you convert into another unit.
- **Empty columns:** a column without any value is hidden. The line under the table says how many columns are hidden: "Columns without verified data are hidden: N".
- **Copy table:** copies the visible rows, in the units shown, as tab-separated text that you can paste into a spreadsheet.
- **Banners and notes:** a table marked as guide values shows a banner: the values are guide values from the cited source, and the standard itself is authoritative. A table with mains installation data shows a mains note: the applicable national rules decide, and the installation work is for qualified persons. Each table names its source and shows its notes.
- **Symbols:** a column of schematic symbols draws each symbol twice, in the IEC style and in the ANSI style, side by side. The table always shows both, whatever the **Schematic symbols** setting says; that setting changes only the drawings of the calculators.
- **Finders:** two calculators select a row of a table, the **Cable cross-section finder** and the **PCB conductor spacing finder (IPC-2221)**. Their card sits on the table page, shows the inputs that are still free and hides the fixed choice of the finder. The row that matches the result is highlighted and scrolled into view, and the highlight moves when you change the inputs. If the inputs lie outside the verified data, the finder shows the warning "Not covered by the verified data" and highlights no row.

### Conductors and Cables

| Table | What it shows |
|-------|---------------|
| Cable current ratings, copper, PVC (70 °C) | Current-carrying capacity of copper cables with PVC insulation for the installation methods A1 to F. |
| Cable current ratings, copper, XLPE/EPR (90 °C) | Current-carrying capacity of copper cables with XLPE or EPR insulation (90 °C). |
| Cable current ratings, aluminium, PVC (70 °C) | Current-carrying capacity of aluminium cables from 16 to 240 mm² with PVC insulation; only the confirmed cells are filled. |
| Cable current ratings, aluminium, XLPE/EPR (90 °C) | Current-carrying capacity of aluminium cables from 16 to 240 mm² with XLPE or EPR insulation; only the confirmed cells are filled. |
| Ambient temperature factors for cables in air | Correction factors for ambient temperatures from 10 to 85 °C. |
| Grouping factors for cables | Reduction factors for 1 to 20 circuits in one group, by installation arrangement. |
| Factors for multi-core cables and cords | Factors for cables and cords up to 10 mm² with more than three loaded cores. |
| Flexible cord current ratings (DIN VDE 0298-4) | Current-carrying capacity of flexible copper cords from 0.5 to 400 mm², by cord type. |
| NEC ampacities by AWG (table 310.16) | Allowable ampacities of copper and aluminium conductors from 18 AWG to 500 kcmil at 60, 75 and 90 °C. |
| Standard conductor sizes (IEC 60228) | The standard cross-sections from 0.5 to 2500 mm² with the maximum DC resistance per km. |
| PCB conductor spacing by voltage (IPC-2221B) | Minimum spacing between conductors on a printed board by voltage band. Functional spacing, not safety isolation. |
| PCB conductor spacing by voltage (IPC-2221C) | The revised IPC-2221C table (December 2023). Functional spacing, not safety isolation. |
| PCB copper weight and thickness | Copper weight in oz/ft² from 1/4 to 4 oz, with the area weight and the thickness by four conventions. |
| AWG wire gauges | Generated: the AWG sizes from 4/0 to 40, from the AWG formula of ASTM B258. |
| PCB trace width (IPC-2221) | Generated: trace widths for a grid of currents, outer and inner layers, copper weights and temperature rises. |

### Components

| Table | What it shows |
|-------|---------------|
| SMD chip sizes (resistors, capacitors) | EIA and metric size codes from 01005 to 2512 with the body size, and the typical power and voltage of chip resistors. |
| Ceramic capacitor dielectrics (C0G, X7R …) | Temperature range and capacitance behaviour of C0G, X8R, X7R, X7S, X7T, X6S, X5R and Y5V. |
| Fuse time-current characteristics (FF, F, M, T, TT) | The characteristic letters of miniature fuses with their speed order and, for F and T, the pre-arcing time at 10 times the rated current. |
| Fuse pre-arcing times (IEC 60127-2, 5×20 mm) | Minimum and maximum melting times of 5×20 mm fuses at 1.5 to 10 times the rated current. |
| Miniature fuse formats (5×20, 6.3×32, TR5) | Body diameter, length and lead spacing of three common formats. |
| Battery chemistries (voltages and energy density) | Nominal and cut-off voltages per cell and the specific energy of common chemistries. |
| Battery sizes (AA, 18650, CR2032 …) | IEC and ANSI designations, dimensions and nominal voltage of common cells. |
| DC barrel connectors (power plugs) | Outer and inner diameter, centre pin, voltage class and rated current of common DC plugs. |
| Automotive blade fuses: ratings and colours | Rated current and housing colour of automotive blade fuses: 13 ratings from 1 to 40 A in the colour code shared by the Micro2, Micro3, low-profile Mini, Mini and regular (ATO, ATC, ATOF) formats, and 10 MAXI ratings from 20 to 100 A, whose colours differ. |
| Logic level shifting: methods and parts | Ten ways to connect logic signals of two voltages, for example 3.3 V and 5 V: resistor divider, series resistor, discrete MOSFET, pass-gate and auto-direction translators, direction-controlled dual-supply buffers and single-supply buffers, with the direction each supports, its suitability for open-drain and push-pull signals and the maximum data rate the maker states. |
| Preferred values E3 to E24 | Generated: the IEC 60063 values, with the series each value belongs to. |
| Preferred values E48 to E192 | Generated: the same for E48 to E192. |

### Materials

| Table | What it shows |
|-------|---------------|
| Resistivity of conductor and resistance materials | Resistivity at 20 °C and temperature coefficient of 22 materials, with the spread between the sources. |
| Relative permittivity and loss tangent of dielectrics | εr and tan δ of 14 materials (circuit board laminates, cable insulation, air, glass and alumina), each with its test frequency. |
| Thermocouple types (IEC 60584) | The eight standard types B, E, J, K, N, R, S and T with their materials, tolerance classes, voltages and cable colours. |
| Solder alloys | Seven common soft solders with their ISO 9453 numbers, solidus and liquidus, and their typical use. |

### General

| Table | What it shows |
|-------|---------------|
| SI prefixes | The 24 prefixes from quetta to quecto with symbol and factor. |
| SI units | The seven base units, the named units and the common derived units, each with its expression in base units. |
| Physical constants | 30 constants for electronics with the CODATA 2022 value, uncertainty and unit. |
| Greek alphabet | The 24 letters with their variant forms, names and typical uses as symbols. |
| IP codes (IEC 60529) | The characteristic numerals of the IP code for solids and water, with their meaning. |
| Protection classes (IEC 61140) | Protection classes 0, I, II and III against electric shock, with protection principle and marking. |
| Mains voltage, frequency and plugs by country | Nominal voltage, frequency and plug types of 48 countries. Guide values. |
| ISM and SRD bands | The ITU ISM bands and the EU short-range-device bands, with their limits, power and duty cycle. |
| LoRaWAN regional channel plans (EU868, US915, AS923) | Default channels and RX2 and beacon settings of the regional plans. |
| Wi-Fi channels 2.4 and 5 GHz | Centre frequencies, channel edges and availability in Germany/EU and the USA. |
| Amateur radio bands in Germany (AFuV) | The 45 frequency ranges of AFuV Annex 1 with their status and the maximum power per licence class. |
| Logic levels | Input and output voltages, currents and switching thresholds of TTL and CMOS families. |
| RS-232, RS-485 and LVDS signal levels | Driver and receiver voltages, thresholds, loads and terminations. |
| ASCII table | The codes 0 to 127 in decimal and hexadecimal, with the character or control name. |
| Wire colours (IEC/DE and US NEC) | Conductor colours for L1, L2, L3, N and PE in Germany and the EU, and for the grounded and ungrounded conductors in the USA. |
| Twisted-pair cable categories (Cat 5 … Cat 8) | The categories with their ISO/IEC 11801 class, the frequency they are specified to, the channel length and the BASE-T Ethernet variants that run over each. |
| USB versions and speeds | The USB data modes from Low Speed (1.5 Mbit/s) to USB4 Version 2.0 (80 and 120 Gbit/s), with their names, signalling rates, lanes, line coding, connectors and the year of the first specification. |
| Schematic symbols (IEC and ANSI) | The 25 schematic symbols of ECalc's own library, drawn in the IEC and the ANSI style side by side, with the IEC 617 item number where it was read and the differences between the two standards. |

## Component Codes

The **Codes** category decodes component markings and writes them from a value. There is one page for each kind of code:

- **Resistor colour code** and **Inductor colour code**: the colour bands. Click a band to choose its colour in the menu, or use the keyboard: Tab moves to a band, Enter, Space or the down arrow opens its menu, the arrow keys move through the colours, Enter picks one and Escape closes the menu. The page shows the value, the tolerance and, for six-band resistors, the temperature coefficient, and it gives the nearest standard value of the chosen series. Inductors have four or five bands.
- **SMD resistor codes**: the three-digit code (472 is 4.7 kΩ), the four-digit code, the EIA-96 code (01C) and the R notation (4R7 is 4.7 Ω). A value that you enter shows its three-digit, four-digit and EIA-96 marking.
- **SMD inductor codes**: the three-character value marking of chip inductors. Three digits are microhenry (101 is 100 µH), R is the decimal point in microhenry (4R7 is 4.7 µH, R47 is 0.47 µH) and N is the decimal point in nanohenry (4N7 is 4.7 nH, 47N is 47 nH); N never comes first. A fourth letter is the tolerance. ECalc decodes the tolerance letters C, G, H, J, K and M: C is ±0.2 nH, and the others are percentages (G ±2 %, H ±3 %, J ±5 %, K ±10 %, M ±20 %). The letters B, D, F, N, P, S, W and Y are reported as not cross-checked, because the makers disagree about them or only one maker states them. Any other letter is an invalid code. Many chip inductors carry no printed value at all.
- **Capacitor codes**: the picofarad code (104 is 100 nF, 4p7 is 4.7 pF), the tolerance letter and the voltage code. A marking can have up to three parts, for example `104K 1H`: 100 nF, ±10 % and 50 V. For `3F`, ECalc shows both manufacturer ratings. TDK uses 3 kV and Murata uses 3.15 kV. Either rating encodes as `3F`.
- **Ceramic capacitor temperature codes**: class 1 (temperature compensating, for example C0G or NP0) with its temperature coefficient in ppm/K and its tolerance, and class 2 (high permittivity, for example X7R or U2J) with its temperature range and the permitted capacitance change. A class 2 code has no value of its own, so the page shows no number for it.
- **Component date codes**: the date of manufacture that makers print on a part. Four digits are YYWW: the last two digits of the year and the ISO 8601 week, Monday to Sunday (`2448` is week 48 of 2024; week 53 exists only in some years). Two characters are the IEC 60062 letter code: a year letter of a 20-year cycle and a month character (1 to 9, O for October, N for November, D for December). The letter code repeats every 20 years, so `J5` is May 2017, but also May 1997, 1977 and 2037; the page lists the candidate years from 1970 to 2049. A date, such as 2026-11-27, gives its YYWW code and its letter code. Makers count weeks in slightly different ways, so a decoded week can be off by one.

Resistor colours follow IEC 60062:2016. Where makers still print an older tolerance reading, the page shows it as a warning. Voltage codes are a maker convention, so the page says so and the datasheet decides. Warnings and error messages come from the engine and are in English in every language.

## Pinouts

The **Pinouts** category holds 671 pinouts of connectors, board headers, modules, IC packages, displays, transistors and other parts with pins. Open a pinout from the category. The list is sorted into the ten groups **Data and video**, **Audio**, **PC power and fans**, **Boards**, **Modules and sensors**, **Displays**, **Debug and interfaces**, **ICs**, **Transistors and diodes** and **Vehicle and mains**. The groups **Displays** and **Transistors and diodes** are explained in [Key Data and Replacement Types](#key-data-and-replacement-types); the other groups are listed at the end of this section.

A pinout page shows:

- **The drawing:** ECalc draws the part from its shape and its pin list. It is a drawing, not a photo.
- **The title bar:** the name, the favorite button and **Copy pinout**.
- **Variant:** a choice of variants, on the pinouts that have them.
- **View:** a choice of plug or socket, on the pinouts that have two views. The caption next to it reads **Looking at the mating face**.
- **Pin types:** a legend of the pin types that the pinout uses.
- **Detail panel:** the function, type, wire and notes of the selected pin.
- **Pin table:** the columns **Pin**, **Name**, **Function**, **Type**, **Wire** and **Notes**. The Wire column appears only when a pin of the variant has a wire colour.
- **Notes and source:** the notes of the pinout and the source it was taken from, at the foot of the page.

**Two views.** 114 of the 671 pinouts have a **View** choice. Their two views carry the names of the item, for example *Plug (cable end)* and *Receptacle (on the host or hub)*. The drawing shows the contacts as you see them when you look at the mating face, the face that meets the other part. A plug and its socket face each other when they are mated, so seen from their mating faces they are mirror images: left and right swap. ECalc draws the view that the pinout stores as its drawn view as it is, and the other view as the mirror image. Numbers and names stay readable, but the contacts move to the other side of the drawing. ICs have one fixed view. You can switch views for the Raspberry Pi 40-pin header and the DE-9 on the Waveshare adapter.

**SOT packages.** The SOT examples are drawn from above, with the marking side up, as the datasheets show them. On SOT-23, pin 1 is at the lower left, pin 2 at the lower right and pin 3 alone at the top. On SOT-223, pins 1 to 3 run along the bottom from left to right, and the tab is pin 4 at the top. Like the TO-92 page, the SOT pages list examples only. They have one fixed view and no **View** choice.

**Pin colours.** Each contact is filled with the colour of its pin type. The legend names the types the pinout uses:

| Type | Colour | What it means |
|------|--------|---------------|
| Power | red | A supply voltage, such as VBUS or +5 V |
| Ground | dark slate | The return or earth connection, GND |
| Signal | amber | A control, status or analogue line, such as an audio channel, a reset or the speed signal of a fan |
| Data | blue | A line of a data link, such as the USB D+ and D- lines |
| General-purpose I/O | green | A pin that the user programs, such as a GPIO pin of a board |
| Not connected | grey | A pin that is not connected or reserved, or a key position without a pin |

**Wire colours.** A wire colour is shown only where a standard or guide names one, for example for USB Type-A, RJ45, ATX, FTDI, Qwiic, Grove and the servo cable. Some cables differ from those colours. The ATX notes say to go by position, not by colour.

**Variants.** 66 pinouts have variants. RJ45 (8P8C) has T568A and T568B, which differ only in the wire colours of the green and orange pairs. The 3.5 mm headset jack (TRRS) has CTIA (AHJ) and OMTP. DisplayPort has the Source side (output) and the Sink side (monitor input), which number pins 1 to 12 differently. The 6.35 mm jack has the balanced, stereo and insert variants. D-Sub 25 has the parallel port (IEEE 1284, PC side) and RS-232 variants. RJ11 / RJ12 has RJ11 (6P4C, positions 2 to 5) and RJ12 (6P6C), and the microSD card has SD mode and SPI mode. TO-92: examples has thirteen part examples: BC337, BC547, BC557, PN2222A, 2N3904, 2N3906, 2N7000, BS170, LM35, 78L05, TL431, DS18B20 and TMP36. SOT-23: examples has four (BC847, MMBT3904, 2N7002 and BSS84), and SOT-223: examples has two (LM1117 and BCP56). Two of these examples are traps. The BS170 is wired the other way round from the 2N7000: drain on the left, source on the right. The DS18B20 has ground on the left and the supply on the right, the reverse of the LM35. The twelve variants that come with the new pinouts are these. The LOLIN C3 mini, in V2.1.0 (with an RGB LED) and V1.0.0 (with a blue LED), where the order of GPIO0 to GPIO3 on J2 differs. The ST-Link V2 clone dongle, with the print RST / SWDIO or RST / SWCLK in the first row. The 0.96 inch OLED module with I2C, with VCC and GND in either order. The Nokia 5110 LCD, in the RST-first and the VCC-first order. The single-digit and four-digit 0.56 inch 7-segment displays and the 8×8 LED matrix 1088AS and 1088BS, each in its common cathode or common anode form (row cathodes or row anodes for the matrix). The StepStick stepper drivers A4988, DRV8825 and TMC2208. The TB6612FNG motor driver, in the SparkFun and the Pololu layout. The DHT11 module, with the carrier marked + OUT - or the KY-015. The MQ-2 gas sensor, as the blue board or as the Joy-IT SEN-MQ2. The ESP32-WROOM-32E and ESP32-WROOM-32D modules, whose pads 17 to 22 differ.

**Pin-compatible parts.** Some parts share the pins of a listed item. They are named in that item's notes rather than listed on their own, and the search finds them by name: the TLC555 on the NE555 (in the 8-pin packages), the TL072 and the NE5532 on the LM358 (in the 8-pin packages), the MAX3232 on the MAX232, and the AMS1117 with the same leads 1 to 3 as the SOT-223 LM1117. The TMP36 has its own variant on the TO-92 examples page. Read the notes before you swap a part: the datasheet of the AMS1117 does not say what its SOT-223 tab is connected to, so check the tab on the part.

**Hover, click and filter.** Hovering a contact in the drawing or a row in the table highlights both, and a hovered contact shows its details in the detail panel. A click selects the pin: its details stay in the detail panel and its row is scrolled into view. A second click clears the selection. The drawing reacts to the pointer only; with the keyboard, use the pin number button at the start of each row. The filter box above the table matches the pin number, name, function, type name, wire colour name and notes. Pins that do not match are dimmed in the drawing and their rows are hidden. Press `/` to jump to the filter box, and Escape to clear it.

**Copy pinout** copies the rows that are shown, after the filter, for the chosen variant. The text is tab-separated and starts with a header line, so you can paste it into a spreadsheet. ECalc remembers the variant and the view of each pinout in the browser, with its other settings.

**Check the view before you wire anything.** A connector seen from the other side is mirrored, and a mirrored connector is the classic mistake: left and right swap, and pin 1 sits at the other end of its row. Check which view you are looking at, and that it shows the mating face of the part you are wiring to. Clone boards can differ from the drawing; the NodeMCU entry says so and asks you to compare with the silk screen before wiring. The TO-92 and SOT pages list examples only. The pin order depends on the part and the maker, so check the datasheet of your exact part.

**Approximations.** The angles of the 13-pin trailer socket are within about 7 degrees of the maker's drawing; the contact numbers are exact. The angles of the Type 2 connector are rounded from a small drawing (about 5 degrees). The four sideband contacts S1 to S4 of the 12VHPWR and 12V-2x6 connector are drawn at the size of the power contacts; the real ones are smaller.

**Not included.** These are left out because their pins could not be verified from a reliable source: the CEE 2P+E and 3P+N+E plugs (the positions of line and neutral), the JST-XH balance plug, the speakON NL4 connector, the full-size SD card, the plain ULN2803 driver (the ULN2803A is included), the CP2102 and CH340 USB to TTL adapter boards (no two readable sources for one layout), the small CAN transceiver boards, the one-channel relay board (its sources disagree on NO and NC and on the active level), the AMS1117 and XL4015 regulator modules, the Sunton ESP32-2432S024 (the direction of its connectors cannot be read anywhere), the Digispark (its maker's site could not be reached), the TL071 (the Texas Instruments datasheet contradicts itself on whether pins 1 and 5 are offset null or not connected, and no second maker's sheet could be opened), the XR2206 (no maker document could be reached), and the Arduino Due and Arduino Zero (no pinout was written for them). The ATmega32A is not named in the ATmega32 item, because its datasheet could not be opened; the item rests on the ATmega32 and ATmega16 datasheets. The connector P1 of the Guition JC2432W328 is not drawn.

### Data and video

- USB 2.0 Type-A
- USB 3.x Type-A
- USB 2.0 Type-B
- USB Mini-B
- USB Micro-B
- USB Type-C
- HDMI Type A
- DisplayPort
- VGA (DE-15)
- RJ45 (8P8C)
- RS-232 (DE-9)
- DVI-I (Dual Link)
- SCART (21-pin)
- PS/2 (Mini-DIN 6)
- S-Video (Mini-DIN 4)
- D-Sub 25-pin
- RJ11 / RJ12 (6P4C, 6P6C)
- CAN (D-Sub 9)
- microSD card

### Audio

- 3.5 mm jack, stereo (TRS)
- 3.5 mm headset jack (TRRS)
- XLR, 3-pin (balanced audio)
- MIDI (DIN-5, 180°)
- 6.35 mm (1/4 in) jack, TRS
- RCA (cinch) connector
- XLR, 5-pin (DMX512)
- Eurorack power bus, 16-pin (Doepfer A-100)

### PC power and fans

- ATX main power, 24-pin
- EPS12V CPU power, 8-pin
- PCIe power, 6-pin (2x3)
- PCIe power, 8-pin (2x4)
- SATA data, 7-pin
- SATA power, 15-pin
- Peripheral power, 4-pin (Molex)
- Fan, 3-pin
- Fan, 4-pin PWM
- ATX12V CPU power, 4-pin
- PCIe power, 12VHPWR / 12V-2x6, 16-pin (12+4)
- Front panel header, 2x5
- Internal USB 2.0 header, 2x5
- Internal USB 3.x header, 19-pin
- HD Audio front panel header, 2x5
- RGB LED header, 4-pin, 12 V
- Addressable RGB header, 3-pin, 5 V

### Boards

- Arduino Uno R3
- Arduino Nano
- ESP32-DevKitC V4
- NodeMCU DevKit 1.0 (ESP8266)
- Raspberry Pi 40-pin header
- Raspberry Pi Pico / Pico W
- Arduino Mega 2560 Rev3
- Arduino Leonardo
- Arduino Micro
- Arduino Pro Mini
- BBC micro:bit V2
- SparkFun Pro Micro
- Arduino Nano Every
- Arduino Nano 33 IoT
- Arduino Nano ESP32
- Arduino UNO R4 Minima / WiFi
- Arduino Nano 33 BLE / BLE Sense
- Arduino Nano RP2040 Connect
- Arduino MKR WiFi 1010
- ESP32-2432S028R (Cheap Yellow Display)
- ESP32-3248S035 (R/C)
- ESP32-2432S032 (R/C/N)
- Guition JC2432W328
- ESP32-2424S012 (N/C)
- ESP32-1732S019 (N/C)
- Sunton ESP32-8048S043
- Sunton ESP32-8048S070
- Sunton ESP32-8048S050
- Sunton ESP32-4827S043
- Guition JC4827W543
- DOIT ESP32 DEVKIT V1 (30-pin)
- ESP32-C3 SuperMini
- LOLIN S2 mini
- LILYGO TTGO T-Display (ESP32)
- LILYGO T-Display-S3
- Waveshare ESP32-S3-Zero
- LOLIN C3 mini
- LOLIN S3 mini
- ESP32-C6-DevKitC-1
- Heltec WiFi LoRa 32 V3
- WT32-ETH01
- M5Stack ATOM Lite
- WEMOS D1 mini
- ESP32-C3-DevKitM-1
- ESP32-S3-DevKitC-1
- ESP32-CAM
- Blue Pill (STM32F103C8)
- Waveshare RP2040-Zero
- Seeed Studio XIAO ESP32C3
- Seeed Studio XIAO ESP32S3 / Sense
- Seeed Studio XIAO RP2040
- Seeed Studio XIAO SAMD21 (Seeeduino XIAO)
- WeAct Black Pill (STM32F411 / STM32F401)
- Teensy 4.0
- Teensy 4.1
- nice!nano v2 (nRF52840)
- Adafruit HUZZAH32 ESP32 Feather
- Adafruit Feather RP2040
- Guition JC3248W535
- Guition JC8048W550
- Wireless-Tag WT32-SC01 Plus

### Modules and sensors

- ESP-01 (ESP8266)
- nRF24L01 module (2×4)
- HC-SR04
- DHT22 / AM2302
- SSD1306 OLED 0.96" I2C (4-pin)
- HD44780 LCD 16×2 / 20×4 (16-pin)
- I2C LCD backpack (PCF8574)
- ILI9341 SPI TFT 2.4" / 2.8" / 3.2" (14-pin)
- ST7735 SPI TFT 1.8" (8-pin)
- ST7789 IPS TFT 1.3" 240×240 (7-pin)
- WS2812B (5050)
- MAX7219 8×8 LED matrix module
- TM1637 4-digit 7-segment module (4-pin)
- SSD1306 OLED 0.96" SPI (7-pin)
- Nokia 5110 LCD (PCD8544) (8-pin)
- GC9A01 round IPS TFT 1.28" (8-pin)
- Membrane keypad 4×4 (8-pin)
- Waveshare e-Paper module (SPI) (8-pin)
- 7-segment display 0.56", 1 digit (10-pin)
- 7-segment display 0.56", 4 digits (12-pin)
- LED matrix 8×8 1088AS / 1088BS (16-pin)
- L298N motor driver module
- Stepper driver module, StepStick format (2×8)
- ULN2003 stepper driver board (28BYJ-48)
- PCA9685 16-channel PWM/servo driver
- TB6612FNG motor driver module
- Relay module, 2 channels, 5 V (optocoupler)
- BTS7960 motor driver module (IBT-2)
- DRV8833 motor driver module (Pololu)
- L9110S motor driver module
- IRF520 MOSFET driver module
- MAX485 module (RS-485)
- MCP2515 CAN module (TJA1050)
- microSD card module (SPI, 6-pin)
- Logic level converter, 4-channel (BSS138)
- WIZ850io (W5500)
- ENC28J60 Ethernet module (2×5)
- TP4056 charger module (with protection)
- MAX98357A I2S amplifier breakout (Adafruit)
- DFPlayer Mini
- INMP441 I2S microphone module
- LM2596 step-down module
- MT3608 step-up module
- PCM5102A I2S DAC module (GY-PCM5102)
- PAM8403 amplifier module (2 × 3 W)
- PAM8403 amplifier module with volume control
- GY-521 (MPU-6050)
- GY-BME280 (4-pin, I2C)
- GY-BMP280 (6-pin)
- DHT11 module (3-pin)
- HC-SR501 (PIR)
- KY-040 (rotary encoder)
- ZS-042 (DS3231, RTC)
- ADS1115 module (10-pin)
- INA219 module (6-pin + terminal)
- HX711 module (load cell amplifier)
- VL53L0X module (6-pin)
- MAX6675 module (K thermocouple)
- KY-023 (joystick)
- MQ-2 gas sensor module (4-pin)
- Capacitive soil moisture sensor v1.2
- GY-302 (BH1750)
- Tiny RTC (DS1307)
- ACS712 module (3-pin + terminal)
- GY-291 (ADXL345)
- ESP32-WROOM-32E / 32D
- ESP-12F / ESP-12E (ESP8266)
- HC-05 (ZS-040)
- RFID-RC522
- GY-NEO6MV2 (NEO-6M)
- Ra-02 (SX1278)
- SIM800L (red module)
- RFM95W / RFM96W (LoRa)
- Ebyte E32 (E32-433T20D)
- CC1101 module (2×4)
- PN532 NFC Module V3
- HC-06 (4-pin)

**Serial adapters**

Match the board version and header label. TX and RX refer to the device named in the drawing. Check the power output and the logic voltage separately.

- Waveshare CP2102 USB UART Board (Type A, H3)
- Waveshare FT232 USB UART Board (Type A, PORT3)
- Waveshare CH343 USB UART Board (Type A)
- SparkFun Serial Basic (CH340, J2)
- Adafruit FTDI Friend (FT232RL)
- Adafruit CP2102N / CP2104 Friend (UART)
- Adafruit CP2105 Friend (Dual UART)
- Waveshare USB TO TTL (FT232, 2×4)
- Waveshare RS232 Board (H3)
- SparkFun RS232 Shifter (JP2)
- Waveshare USB TO RS232/485/TTL (DE-9)

### Debug and interfaces

- ARM JTAG (20-pin)
- Cortex Debug / SWD (10-pin)
- AVR ISP (6-pin)
- FTDI TTL-232R (6-pin)
- Qwiic / STEMMA QT
- Grove (4-pin)
- Hobby servo (3-pin)
- OBD-II (SAE J1962)
- ST-Link V2 clone dongle (10-pin)
- USBasp (10-pin ISP)
- SparkFun FTDI Basic (6-pin)
- mikroBUS
- Pmod (2×6)

### ICs

- NE555 (DIP-8)
- LM317 (TO-220)
- L78xx (TO-220)
- LM358 (DIP-8)
- LM324 (DIP-14)
- SN74HC595 (DIP-16)
- ULN2003A (DIP-16)
- ATmega328P (DIP-28)
- TO-92: examples
- PC817 (DIP-4)
- IRF540N / IRLZ44N (TO-220)
- TIP120 (TO-220)
- BT136 (TO-220)
- LM1117 (TO-220)
- SOT-23: examples
- SOT-223: examples
- LM393 (DIP-8)
- LM339 (DIP-14)
- LM386 (DIP-8)
- MAX232 (DIP-16)
- L293D (DIP-16)
- ATtiny85 (DIP-8)
- MCP3008 (DIP-16)
- MCP23017 (DIP-28)
- NE556 (DIP-14)
- LM741 (DIP-8)
- ULN2803A (DIP-18)
- SN75176B (DIP-8)
- 24LC32A / 24LC64 / 24LC256 (DIP-8)
- ATtiny13A (DIP-8)
- PCF8574 / PCF8574A (DIP-16)
- DS1307 (DIP-8)
- DS3231 (SO-16)
- MCP2515 (DIP-18)
- MCP2551 (DIP-8)
- W25Q32JV / W25Q64JV / W25Q128JV (SOIC-8)
- CH340G (SOP-16)
- FT232RL (SSOP-28)
- MAX7219 / MAX7221 (DIP-24)
- MCP3208 (DIP-16)
- TB6612FNG (SSOP-24)
- ATtiny24A / ATtiny44A / ATtiny84A (DIP-14)
- ATtiny2313A / ATtiny4313 (DIP-20)
- PIC16F627A / PIC16F628A / PIC16F648A (DIP-18)
- PIC12F629 / PIC12F675 (DIP-8)
- ATmega32 / ATmega16 (DIP-40)
- PIC16F874A / PIC16F877A (DIP-40)
- SN65HVD230 / SN65HVD231 (SOIC-8)
- MCP4131 / MCP4151 (DIP-8)
- PCF8591 (DIP-16)
- TM1637 (SOP-20)
- SN74HC00 (DIP-14)
- SN74HC04 (DIP-14)
- SN74HC14 (DIP-14)
- SN74HC138 (DIP-16)
- SN74HC165 (DIP-16)
- SN74HC245 (DIP-20)
- CD4017B (DIP-16)
- CD4051B (DIP-16)
- SN74HC02 (DIP-14)
- SN74HC08 (DIP-14)
- SN74HC32 (DIP-14)
- SN74HC86 (DIP-14)
- SN74HC74 (DIP-14)
- SN74HC139 (DIP-16)
- SN74HC161 / SN74HC163 (DIP-16)
- CD4011B (DIP-14)
- CD4013B (DIP-14)
- CD4511B (DIP-16)
- SN74HC164 (DIP-14)
- SN74HC573A (DIP-20)
- SN74HC244 (DIP-20)
- CD4066B / SN74HC4066 (DIP-14)
- CD74HC4067 (DIP-24)
- SN74HC125 (DIP-14)
- CD4060B (DIP-16)
- CD4040B (DIP-16)
- CD4093B (DIP-14)
- CD4081B (DIP-14)
- CD4071B (DIP-14)
- CD4069UB (DIP-14)
- SN74HC393 (DIP-14)
- SN74HC157 (DIP-16)
- SN74HC273 (DIP-20)
- SN74HC374 (DIP-20)
- SN74HC574 (DIP-20)
- SN74HC541 (DIP-20)
- CD4094B (DIP-16)
- CD4052B (DIP-16)
- CD4053B (DIP-16)
- CD4049UB / CD4050B (DIP-16)
- SN74HC193 (DIP-16)
- SN74HC151 (DIP-16)
- SN74HC153 (DIP-16)
- SN74HC148 (DIP-16)
- 74HC283 (DIP-16)
- SN74HC175 (DIP-16)
- 74HC123 (DIP-16)
- CD4026B (DIP-16)
- CD4046B (DIP-16)
- CD4047B (DIP-14)
- L79xx / LM79xx (TO-220)
- LM337 (TO-220)
- LM2596 (TO-220-5)
- TL072 / TL082 (DIP-8)
- NE5532 (DIP-8)
- LM311 (DIP-8)
- MC34063A (DIP-8)
- TL494 (DIP-16)
- UC3842 / UC3843 / UC3844 / UC3845 (DIP-8)
- IR2110 (DIP-14)
- IR2104 (DIP-8)
- 6N137 (DIP-8)
- 4N25 / 4N35 (DIP-6)
- MOC3021 / MOC3041 (DIP-6)
- TDA2030 / TDA2030A / LM1875 (Pentawatt)
- ICL7660 / ICL7660A (DIP-8)
- LM3914 (DIP-18)
- INA126 (DIP-8)
- INA128 (DIP-8)
- INA217 (DIP-8)
- LF353 (DIP-8)
- LF356 (DIP-8)
- LM13700 (DIP-16)
- LM318 (DIP-8)
- LM380 (DIP-14)
- OPA134 (DIP-8)
- OPA2134 (DIP-8)
- TL062 (DIP-8)
- TL064 (DIP-14)
- TLC272 (DIP-8)
- TLC274 (DIP-14)
- ADC0804 (DIP-20)
- ADC0832 (DIP-8)
- LM1881 (DIP-8)
- LM331 (DIP-8)
- LM567C (DIP-8)
- L293 (DIP-16)
- LM2941 (TO-220)
- LM350 (TO-220)
- LM723 (DIP-14)
- SG3524 (DIP-16)
- UCC27322 (SOIC-8)
- SN65HVD251 (SOIC-8)
- SN65HVD3082E (DIP-8)
- SN75179B (DIP-8)
- SN75188 (DIP-14)
- SN75189 (DIP-14)
- CD4007UB (DIP-14)
- CD40106B (DIP-14)
- CD4012B (DIP-14)
- CD4023B (DIP-14)
- CD4068B (DIP-14)
- CD4072B (DIP-14)
- CD4073B (DIP-14)
- CD4075B (DIP-14)
- CD4077B (DIP-14)
- CD4082B (DIP-14)
- SN74HC10 (DIP-14)
- SN74HC11 (DIP-14)
- SN74HC132 (DIP-14)
- SN74HC20 (DIP-14)
- SN74HC21 (DIP-14)
- SN74HC27 (DIP-14)
- CD4015B (DIP-16)
- CD4024B (DIP-14)
- CD4028B (DIP-16)
- CD4029B (DIP-16)
- CD4043B (DIP-16)
- CD4510B (DIP-16)
- CD4518B (DIP-16)
- CD4520B (DIP-16)
- CD4541B (DIP-14)
- SN74HC112 (DIP-16)
- SN74HC126 (DIP-14)
- SN74HC166 (DIP-16)
- SN74HC191 (DIP-16)
- SN74HC240 (DIP-20)
- SN74HC373 (DIP-20)
- SN74LS47 (DIP-16)
- SN74LS90 (DIP-14)
- SN74LS93 (DIP-14)

**Microcontrollers and packages**

Search for *PIC*, *AVR*, *8051* or *WCH*. Check both the full part number and the package. The CH32V003 routes SWIO to different pins depending on the package. QFP and QFN drawings show the top view. Pin 1 is beside the dot at the upper left and numbering proceeds counter-clockwise. See the notes for center pads. The pin list gives selected alternate functions, which depend on configuration.

- PIC10F200 / PIC10F202 (SOT-23-6)
- PIC12F508 / PIC12F509 (DIP-8)
- PIC16F84A (DIP-18)
- PIC16F88 (DIP-18)
- PIC16F690 (DIP-20)
- PIC16F876A / PIC16F873A (DIP-28)
- PIC16F886 / PIC16F883 / PIC16F882 (DIP-28)
- PIC16F887 / PIC16F884 (DIP-40)
- PIC18F452 / PIC18F442 (DIP-40)
- PIC18F2550 / PIC18F2455 (DIP-28)
- PIC18F4550 / PIC18F4455 (DIP-40)
- PIC12F1822 (DIP-8)
- PIC16F1825 / PIC16F1824 / PIC16F1823 (DIP-14)
- PIC32MX250F128B (SPDIP-28)
- ATmega8 (DIP-28)
- ATmega1284P / ATmega644PA (DIP-40)
- ATmega328PB (TQFP-32)
- ATmega32U4 / ATmega16U4 (TQFP-44)
- ATmega128 (TQFP-64)
- ATmega2560 / ATmega1280 / ATmega640 (TQFP-100)
- ATmega4809 (DIP-40)
- ATtiny202 / ATtiny402 (SOIC-8)
- ATtiny204 / ATtiny404 (SOIC-14)
- ATtiny406 (SOIC-20)
- ATtiny1614 (SOIC-14)
- ATtiny1616 (SOIC-20)
- Intel 8051AH / 8031AH (DIP-40)
- Intel 8052AH / 8032AH (DIP-40)
- Intel 80C51BH / 80C31BH (DIP-40)
- AT89C51 (DIP-40)
- AT89C52 (DIP-40)
- AT89S51 (DIP-40)
- AT89S52 (DIP-40)
- STC89C52RC HD (DIP-40)
- AT89C2051 (DIP-20)
- N76E003AT20 (TSSOP-20)
- EFM8BB10F8G (SOIC-16)
- STC8G1K08 (SOP-8)
- STC8G1K08A (SOP-8)
- CH552G (SOP-16)
- CH552T (TSSOP-20)
- CH32V003F4P6 (TSSOP-20)
- CH32V003F4U6 (QFN-20)
- CH32V003A4M6 (SOP-16)
- CH32V003J4M6 (SOP-8)
- CH32V006F8P6 (TSSOP-20)
- CH32V203C8T6 (LQFP-48)
- CH32V203F8P6 (TSSOP-20)

**USB UART bridges and RS-232 level converters**

USB UART bridges use logic levels on the serial side. An RS-232 line requires a suitable transceiver. Its drivers go from logic to cable and its receivers go in the opposite direction.

- CH340C (SOP-16)
- CH340B (SOP-16)
- CH340N (SOP-8)
- CH340E (MSOP-10)
- CH340K (ESSOP-10)
- CH343G (SOP-16)
- CH343K (ESSOP-10)
- CH343P (QFN-16)
- CH9102F (QFN-24)
- CH341A (SOP-28)
- CH341T (SSOP-20)
- CP2102 (QFN-28)
- CP2104 (QFN-24)
- CP2102N (QFN-28)
- CP2102N (QFN-24)
- CP2102N (QFN-20)
- FT230XS (SSOP-16)
- FT231XS (SSOP-20)
- PL2303HXD (SSOP-28)
- MCP2221A (DIP-14)
- MAX202 (SOIC-16)
- MAX3232E (SOIC-16)
- TRSF3232E (TSSOP-16)
- MAX3221 (TSSOP-16)
- TRSF3221E (TSSOP-16)
- MAX3238 (TSSOP-28)
- MC1488 / SN75188 (DIP-14)
- MC1489 / SN75189 (DIP-14)

**Retro ICs**

Search for *retro* to find processors, interfaces and custom chips from classic home computers. The MC6809 and MC6809E use different clock connections. The Commodore SID 6581 lists both supply voltages at their respective pins.

- MOS 6502 (DIP-40)
- MOS 6510 (DIP-40)
- MOS 6526 CIA (DIP-40)
- MOS 6532 RIOT (DIP-40)
- MOS 6551 ACIA (DIP-28)
- MOS 6567 VIC-II (DIP-40)
- MOS 6581 SID (DIP-28)
- Motorola MC6809 (DIP-40)
- Motorola MC6809E (DIP-40)
- Motorola MC6821 PIA (DIP-40)
- Rockwell R6522 VIA (DIP-40)
- WDC W65C02S (DIP-40)
- WDC W65C816S (DIP-40)
- Zilog Z80 CPU / Z8400 (DIP-40)
- Zilog Z80 CTC / Z8430 (DIP-28)
- Zilog Z80 PIO / Z8420 (DIP-40)
- Zilog Z80 SIO/2 / Z8442 (DIP-40)

### Vehicle and mains

**Safety.** These connectors carry vehicle and mains circuits. Work on them only if you are qualified, and check the actual connector before you wire anything. Never bridge the CP and PP contacts of a Type 2 connector to imitate a vehicle, and never apply power outside a charging station.

**ISO 10487.** The standard makes A7 the main supply and A4 a switched positive of at most 0.3 A. This differs from the common rule of A4 permanent and A7 ignition, so measure both contacts in the car before you connect a radio.

- Trailer socket, 7-pin (ISO 1724, 12N)
- Trailer socket, 13-pin (ISO 11446)
- Charging connector Type 2 (IEC 62196-2)
- Car radio connector ISO 10487, part A (power)
- Car radio connector ISO 10487, part B (speakers)

## Key Data and Replacement Types

**Key data.** Many parts with a datasheet, such as transistors, diodes, regulators, ICs, displays and modules, show a **Key data** block on their pinout page, between the drawing and the notes. It has tables for **General** (type, complement and similar details), **Absolute maximum ratings** and **Characteristics**. The absolute maximum ratings are stress limits: the part must not exceed them, not even briefly. They are not operating values to design with. The characteristics give the minimum, typical and maximum, each with the conditions under which it applies, for example *IC = 2 mA, VCE = 5 V*. A **Condition** column appears only when a value has one. For a part with variants, the block shows the values of the variant you have selected.

**Source.** The values come from the maker's datasheet, which is named under **Source** at the foot of the page. A value that the datasheet does not print is not in the block. A value that ECalc derived from other figures of the datasheet is marked as derived in its condition. Check a value that matters against the datasheet of your part.

**The two new groups.** The group **Displays** holds character and graphic LCDs, OLED, TFT and e-paper displays, LED matrices, seven-segment displays and Nextion panels. The group **Transistors and diodes** holds small-signal and power transistors, MOSFETs, thyristors and triacs, diodes, bridge rectifiers and LEDs, and the examples TO-92, SOT-23 and SOT-223.

The TRIAC pinouts identify the mounting tab. It is isolated on the BTA08-600B and connected to A2 on the BTB08-600B. The key data include the temperature at which the RMS current is rated.

**Replacement types.** The **Replacement types** tables in the **Tables** category compare parts of one class, such as small-signal transistors, power transistors, MOSFETs, diodes, voltage regulators or op-amps. Each row is a part of the catalog, and each variant has its own row. The column **Pins, left to right** names the pins in the drawing of the part's pinout page, for example C-B-E. The column **Substitutes** names the parts that can replace it, with one of these terms:

- **pin-compatible:** same case, same pin order, and the ratings are at least as high. A direct swap works, provided gain and speed suit the circuit.
- **pins differ:** same case, but the pins are in another order. Both orders are named, for example "2N3904 – pins differ (E-B-C instead of C-B-E)". When you swap, turn the leads or check the board.
- **other package:** a part in another case, which fits only another board.
- **lower rating:** same case and pin order, but at least one rating is lower.

**Check the pin order before you swap.** The same case does not mean the same pins. If you replace a BC547 (C-B-E) with a 2N3904 (E-B-C) without turning the leads, collector and emitter are swapped. Before every swap, compare the pin order of both parts on their pinout pages, and use the view that the drawing shows.

**Own comparison.** The tables are the authors' comparison of datasheet values, not a statement by any maker. Gain groups, switching speed, capacitances, safe operating area and thermal behaviour can differ even where the ratings match. The notes of each row name the traps. The datasheet of your part decides.

## Sources and Honesty

Transcribed standard tables are guide values, cross-checked against two independent sources. Cells that could not be cross-checked are left empty, and a column without any verified value is hidden. Each table names its source; check a design that matters against the standard or the datasheet. Pinouts name their sources the same way, at the foot of each page. Check the pin you wire against the datasheet of your part.

## Using ECalc from the Agent

The AuraGo agent can use ECalc's formulas, reference tables, component codes and pinouts through the `ecalc` tool. The tool computes on your AuraGo server with the same catalog
and formulas as the app. It reads nothing from the network or from files, and it has no switch of its own in **Config**.

The agent has eight operations:

- **search** finds calculators, tables and component codes by a topic, a part or a formula, in English or German. Without a search term it lists the categories.
- **describe** shows the variables of a calculator with their units and defaults, its choices, the sets of inputs that work, the
  values it computes and its checks. For a table it shows the columns and the key; for a component code, the forms it reads and writes; for a pinout, the connector, the view, the pin counts and the variants, but not the pins.
- **calculate** solves a calculator from the values you give. Any complete set of inputs works, so it can solve for whichever value
  is missing. It reports every value in SI units and as formatted text, with the calculator's warnings. It also tells you when a value
  you gave differs from the result by more than 1 %. For a computed resistor it names the nearest standard value of the chosen series,
  and the standard-value combiner returns its pairs.
- **table** reads the rows of a reference table. It filters them, pages through them (`offset`, `limit`) and answers one lookup:
  `exact` (the row whose column equals the value), `ge` (the row with the smallest cell that is at least the value) or `interp` (a value
  between the neighbouring rows). Rows come in the column units, with the SI values for further calculation.
- **pinout** lists the pins of a connector, a board header or an IC package, in pin order. Each pin has its number, name, function,
  type and, where a standard names one, its wire colour. Give `pin` for one pin, by number (`7`) or by name (`GND`; several pins can
  share a name), `variant` for a variant such as `t568b`, or `filter` for a word. The answer also says what the drawing shows (`view`);
  read it before you tell the user where a pin sits.
- **decode** reads a component code, for example the colour bands of a resistor, and reports its value and fields. **encode** writes
  one from a value: it picks the nearest standard value of the series that the tolerance implies and returns the matching marking
  or bands.
- **open** shows a calculator in the ECalc app on the desktop, with the values filled in as if you had typed them. The answer
  computes nothing; for the numbers the agent uses **calculate**. Names and values are checked one by one, but the values are not
  checked against each other, so a set of values that contradict each other opens as typed. For a pinout, **open** opens the pinout's page.

**open** needs the Virtual Desktop to be switched on, and **Allow agent control** to be enabled, in **Config → Apps & workspaces → Virtual Desktop**. Without them the agent gets a "policy denied" answer and gives you the numbers from **calculate** instead.
Other agents that reach AuraGo through A2A (agent-to-agent requests) may use search, describe, calculate, `table`, `pinout`, `decode` and `encode`, all of which only read, but they cannot open ECalc.

Prompts you can type:

- "What resistor do I need for a red LED at 20 mA on 5 V?" The agent calculates the series resistor with the **LED series resistor**
  calculator and reports the nearest standard value.
- "Open ECalc with the 555 astable for 1 kHz." The agent opens the **NE555 astable (oscillator)** calculator in the Virtual Desktop with
  the frequency filled in, if the Virtual Desktop and agent control are switched on.
- "Which AWG size has a diameter of about 2 mm?" The agent reads the **AWG wire gauges** table with a lookup and names the matching size.
- "What resistor is brown black red gold?" The agent decodes the colour bands with `decode` and reports the value and tolerance.
- "Which pin of a USB-A plug is ground?" The agent reads the pins of **USB 2.0 Type-A** with `pinout` and names pin 4, GND.

## Privacy and Safety

- **On your device.** The calculations in the app run in your browser. ECalc loads its catalog from your AuraGo server and sends none of
  your values anywhere. It loads no external fonts, libraries or services.
- **Agent tool.** The `ecalc` tool computes on your AuraGo server with the catalog built into AuraGo. It reads nothing from the network
  or from files. **open** works only while the Virtual Desktop is switched on and agent control is allowed.
- **Read-only.** ECalc only reads. A read-only Virtual Desktop does not change how it works.
- **Check what matters.** Each calculator names its source under **Explanation**. The results are only as good as the formula
  and your inputs. Check a design that matters against the datasheets of your parts. For a pinout, check the pin against the datasheet of your part before you wire or solder. Mains voltage is dangerous, and ECalc is
  no substitute for qualified electrical work.
- **Mains installations.** The **Cable voltage drop** calculator gives guide values for mains installations. Its page says that the
  design of a mains installation must follow the installation standard (for example DIN VDE 0100-520 or IEC 60364-5-52) and the local
  rules, and that a qualified electrician must carry it out and check it.

## When Something Goes Wrong

| Problem | What helps |
|---------|------------|
| "The ECalc catalog could not be loaded." | Click **Try again**. If it keeps failing, check that AuraGo is running and that you are still signed in, then reload the Virtual Desktop. |
| A field shows a message instead of a value | See the table in [Entering Values](#entering-values). |
| A number-system field shows an error | The digits must match the base: 0 and 1 for binary, 0 to 7 for octal, 0 to 9 and A to F for hexadecimal. The value must stay between 0 and 2^53 − 1 (9 007 199 254 740 991). The prefix of the field's base (`0x`, `0b` or `0o`) is optional. |
| A field is dimmed | The selected option does not use it. For DC in the **Cable voltage drop** calculator, cos φ is dimmed. Choose an option that uses the field if you need it. |
| The agent cannot open ECalc ("policy denied") | Switch on the Virtual Desktop and **Allow agent control** in **Config → Apps & workspaces → Virtual Desktop**. Until then the agent can still give you the numbers from **calculate**. |
| The favorites or the last values are gone | They live in the browser. A different browser, a private window or cleared browser data starts with empty ones. |
| The E-series value is far from the calculated one | Choose a series with more values, such as E96 or E192. |
| A table column is hidden | The column has no verified data: its cells could not be cross-checked, so they are left empty and the column is hidden. The line under the table says how many columns are hidden. |
| A finder shows a warning ("Not covered by the verified data") | The inputs lie outside the verified data, or no second source confirmed a value for this combination. Choose another combination; the finder highlights no row. |
| A code is rejected as "not cross-checked" or "ambiguous" | The symbol is not in the verified data ("not cross-checked"), or makers read it in conflicting ways ("ambiguous"). Read the marking on the part and check the datasheet. In the agent tool the answer has the code `unsupported`. |
| The pin table says "No pin matches the filter." | The filter text is not in the number, name, function, type, wire colour or notes of any pin of this variant. Clear the box, or press Escape in it. |
| The **Wire** column is missing | No pin of the variant has a wire colour, because the source gives none. The column appears only when a pin has one. |

---

**See also:** [Chapter 4: Web UI](./04-webui.md) · [Chapter 8: Integrations](./08-integrations.md) · [Chapter 14: Security](./14-security.md) · [Chapter 16: Troubleshooting](./16-troubleshooting.md) · [Chapter 22: Internal Tools](./22-internal-tools.md)

---

**Previous Chapter:** [Chapter 31: Pixel](./31-pixel.md)
**Next Chapter:** [Chapter 33: Aura Drift](./33-aura-drift.md)
